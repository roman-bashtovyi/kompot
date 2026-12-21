import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_WISH_IMAGES } from '../../src/shared/types';
import { ADMIN, client, createCouple, FakeTelegram, migrate, startServer, WEBHOOK_SECRET, type Server } from './helpers';

// Several photos on a wish: limits, who may use which picture, the move from
// one photo per wish, and the nightly clean-up of pictures nobody uses.

const PARTNER = 2;
const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0));

let telegram: FakeTelegram;
let server: Server;
let db: D1Database;
const first = (sql: string, ...params: unknown[]) => db.prepare(sql).bind(...params).first<any>();
const me = () => client(server, ADMIN);
const upload = async (id = ADMIN): Promise<string> => (await client(server, id).post('/files', png, { 'content-type': 'image/png' })).data.url;
const plain = (url: string) => url.split('?')[0]!;
const stored = async (id: number): Promise<string[]> => JSON.parse((await first('SELECT images FROM wishes WHERE id = ?', id)).images);

beforeAll(async () => {
  telegram = new FakeTelegram();
  server = startServer({ TELEGRAM_API_URL: await telegram.start() });
  await server.listen();
  db = (await server.getWorker<Env>().getEnv()).DB;
  // Everything up to 1.0, then a wish with the old single photo, then the rest.
  await migrate(db, (file) => file < '0012');
  await createCouple(server, db, ADMIN, PARTNER);
  const space = (await first('SELECT space_id FROM members WHERE user_id = ?', ADMIN)).space_id;
  await db
    .prepare("INSERT INTO wishes (space_id, title, image_url, created_by, created_at) VALUES (?, 'Old wish', 'https://shop.example/bag.jpg', ?, 1)")
    .bind(space, ADMIN)
    .run();
  await db.prepare("INSERT INTO wishes (space_id, title, created_by, created_at) VALUES (?, 'Old wish without a photo', ?, 2)").bind(space, ADMIN).run();
  await migrate(db, (file) => file >= '0012');
}, 60_000);

afterAll(() => {
  server?.close();
  telegram?.close();
});

describe('moving to several photos', () => {
  it('keeps the photo an existing wish had as its first one', async () => {
    const wishes = (await me().get('/wishes')).data as { title: string; images: string[] }[];
    expect(wishes.find((w) => w.title === 'Old wish')!.images).toEqual(['https://shop.example/bag.jpg']);
    expect(wishes.find((w) => w.title === 'Old wish without a photo')!.images).toEqual([]);
    expect(wishes[0]).not.toHaveProperty('image_url');
  });

  it('refuses anything but a list in the column', async () => {
    await expect(db.prepare("UPDATE wishes SET images = '{}'").run()).rejects.toThrow(/CHECK/);
  });
});

describe('photos on a wish', () => {
  it('are saved in order as plain paths and handed out as signed links', async () => {
    const [a, b] = [await upload(), await upload(PARTNER)];
    const res = await me().post('/wishes', { title: 'Кросівки', images: [a, 'https://shop.example/red.jpg', b, a] });
    expect(res.status).toBe(201);
    // The repeat is dropped; both partners' uploads belong to the space.
    expect(await stored(res.data.id)).toEqual([plain(a), 'https://shop.example/red.jpg', plain(b)]);
    expect(res.data.images[0]).toMatch(/^\/api\/files\/[0-9a-f-]{36}\?e=\d+&s=[0-9a-f]{64}$/);
    expect(res.data.images[1]).toBe('https://shop.example/red.jpg');
    expect((await server.fetch(`http://localhost${res.data.images[2]}`)).status).toBe(200);

    // Editing keeps the new order; the signed links the app shows are accepted back.
    const edited = await me().put(`/wishes/${res.data.id}`, { title: 'Кросівки', images: [res.data.images[2], res.data.images[0]] });
    expect(edited.status).toBe(200);
    expect(await stored(res.data.id)).toEqual([plain(b), plain(a)]);
  });

  it(`are limited to ${MAX_WISH_IMAGES}`, async () => {
    const links = Array.from({ length: MAX_WISH_IMAGES + 1 }, (_, i) => `https://shop.example/${i}.jpg`);
    expect((await me().post('/wishes', { title: 'Too many', images: links })).status).toBe(400);
    const ok = await me().post('/wishes', { title: 'Just enough', images: links.slice(0, MAX_WISH_IMAGES) });
    expect(ok.data.images).toHaveLength(MAX_WISH_IMAGES);
  });

  it('must be a list of links', async () => {
    for (const images of ['https://shop.example/a.jpg', [42], ['javascript:alert(1)'], ['/api/files/not-a-key'], [null]]) {
      expect((await me().post('/wishes', { title: 'Bad', images })).status).toBe(400);
    }
  });

  it('can only be pictures uploaded in this space', async () => {
    // Another couple's picture is checked in spaces.test.ts; here, a key that doesn't exist.
    const madeUp = '/api/files/0f8fad5b-d9cb-469f-a165-70867728950e';
    expect((await me().post('/wishes', { title: 'Made up', images: [madeUp] })).status).toBe(400);
  });

  it('come from a photo sent to the bot', async () => {
    const res = await server.fetch('http://localhost/bot/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': WEBHOOK_SECRET },
      body: JSON.stringify({
        update_id: 9,
        message: {
          message_id: 9,
          chat: { id: ADMIN, type: 'private' },
          from: { id: ADMIN, first_name: 'Роман' },
          caption: 'бажання Сумка',
          photo: [{ file_id: 'photo-1', file_unique_id: 'u1', width: 800, height: 600, file_size: 10 }],
        },
      }),
    });
    expect(res.status).toBe(200);
    const wish = await first("SELECT images FROM wishes WHERE title = 'Сумка'");
    expect(JSON.parse(wish.images)).toEqual([expect.stringMatching(/^\/api\/files\/[0-9a-f-]{36}$/)]);
  });
});

describe('clean-up of unused pictures', () => {
  it('keeps every photo of a wish and removes the ones no wish uses', async () => {
    const [kept, second, unused] = [await upload(), await upload(), await upload()];
    await me().post('/wishes', { title: 'Two photos', images: [kept, second] });
    await db.prepare('UPDATE files SET created_at = 0').run(); // older than a day

    await server.getWorker().scheduled({ cron: '*/5 * * * *', scheduledTime: new Date('2027-01-10T00:00:00Z') });
    const exists = async (url: string) => !!(await first('SELECT 1 AS x FROM files WHERE key = ?', plain(url).slice('/api/files/'.length)));
    expect(await exists(kept)).toBe(true);
    expect(await exists(second)).toBe(true);
    expect(await exists(unused)).toBe(false);
  });
});
