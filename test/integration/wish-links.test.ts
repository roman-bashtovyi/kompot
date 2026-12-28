import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_WISH_LINKS } from '../../src/shared/types';
import { ADMIN, botMessage, client, createCouple, FakeTelegram, migrate, startServer, type Server } from './helpers';

// Several links on a wish, and the move from one link per wish.

const PARTNER = 2;
let telegram: FakeTelegram;
let server: Server;
let db: D1Database;
const me = () => client(server, ADMIN);
const stored = async (title: string): Promise<string[]> =>
  JSON.parse((await db.prepare('SELECT links FROM wishes WHERE title = ?').bind(title).first<{ links: string }>())!.links);

beforeAll(async () => {
  telegram = new FakeTelegram();
  server = startServer({ TELEGRAM_API_URL: await telegram.start() });
  await server.listen();
  db = (await server.getWorker<Env>().getEnv()).DB;
  // Everything up to 1.1, then wishes with the old single link, then the rest.
  await migrate(db, (file) => file < '0013');
  await createCouple(server, db, ADMIN, PARTNER);
  const space = (await db.prepare('SELECT space_id FROM members WHERE user_id = ?').bind(ADMIN).first<{ space_id: number }>())!.space_id;
  const old = db.prepare('INSERT INTO wishes (space_id, title, url, created_by, created_at) VALUES (?, ?, ?, ?, 1)');
  await old.bind(space, 'Old wish', 'https://shop.example/bag?size=m&c=%D1%87', ADMIN).run();
  await old.bind(space, 'Old wish without a link', null, ADMIN).run();
  await old.bind(space, 'Old wish with an empty link', '', ADMIN).run();
  await migrate(db, (file) => file >= '0013');
}, 60_000);

afterAll(() => {
  server?.close();
  telegram?.close();
});

describe('moving to several links', () => {
  it('keeps the link an existing wish had, exactly as it was', async () => {
    const wishes = (await me().get('/wishes')).data as { title: string; links: string[] }[];
    const links = Object.fromEntries(wishes.map((w) => [w.title, w.links]));
    expect(links).toEqual({
      'Old wish': ['https://shop.example/bag?size=m&c=%D1%87'],
      'Old wish without a link': [],
      'Old wish with an empty link': [],
    });
    expect(wishes[0]).not.toHaveProperty('url');
  });

  it('refuses anything but a list in the column', async () => {
    await expect(db.prepare("UPDATE wishes SET links = '{}'").run()).rejects.toThrow(/CHECK/);
  });
});

describe('links on a wish', () => {
  it('are saved in order, without empty ones and repeats', async () => {
    const [a, b] = ['https://a.example/red', 'https://b.example/blue'];
    const res = await me().post('/wishes', { title: 'Кросівки', links: [a, '', b, a, '  '] });
    expect(res.status).toBe(201);
    expect(res.data.links).toEqual([a, b]);
    expect(await stored('Кросівки')).toEqual([a, b]);

    const edited = await me().put(`/wishes/${res.data.id}`, { title: 'Кросівки', links: [b, 'https://c.example/green'] });
    expect(edited.data.links).toEqual([b, 'https://c.example/green']);

    const cleared = await me().put(`/wishes/${res.data.id}`, { title: 'Кросівки', links: [] });
    expect(cleared.data.links).toEqual([]);
  });

  it(`are limited to ${MAX_WISH_LINKS}`, async () => {
    const links = Array.from({ length: MAX_WISH_LINKS + 1 }, (_, i) => `https://shop.example/${i}`);
    expect((await me().post('/wishes', { title: 'Too many', links })).status).toBe(400);
    expect((await me().post('/wishes', { title: 'Just enough', links: links.slice(1) })).data.links).toHaveLength(MAX_WISH_LINKS);
  });

  it('must be a list of web links', async () => {
    for (const links of ['https://shop.example/a', [42], ['javascript:alert(1)'], ['just words']]) {
      expect((await me().post('/wishes', { title: 'Bad', links })).status).toBe(400);
    }
  });

  it('are saved with https:// when typed without it', async () => {
    const res = await me().post('/wishes', { title: 'Без протоколу', links: ['shop.example/bag', ' www.shop.example '] });
    expect(res.data.links).toEqual(['https://shop.example/bag', 'https://www.shop.example/']);
  });

  it('are all taken from a message to the bot', async () => {
    // .invalid never resolves, so no page is fetched and the title comes from the message.
    await botMessage(server, ADMIN, 'бажання Сумка https://a.invalid/bag, https://b.invalid/bag\nчорна');
    expect(await stored('Сумка')).toEqual(['https://a.invalid/bag', 'https://b.invalid/bag']);
    const wish = await db.prepare("SELECT notes FROM wishes WHERE title = 'Сумка'").first<{ notes: string }>();
    expect(wish!.notes).toBe('чорна');
  });
});
