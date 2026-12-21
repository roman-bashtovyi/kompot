import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, botMessage, client, initData, migrate, startServer, WEBHOOK_SECRET, type Server } from './helpers';

// Two couples on one deployment must never see or touch each other's data.

let server: Server;
let db: D1Database;
const first = (sql: string, ...params: unknown[]) => db.prepare(sql).bind(...params).first<any>();

// Couple A: the admin (1) and their partner (2). Couple B: 3 and 4. 5 is a stranger.
const [A1, A2, B1, B2, STRANGER] = [ADMIN, 2, 3, 4, 5];

beforeAll(async () => {
  server = startServer();
  await server.listen();
  db = (await server.getWorker<Env>().getEnv()).DB;
  await migrate(db);

  await botMessage(server, A1, '/start'); // the admin gets a space
  const a = await first('SELECT invite_code FROM spaces WHERE created_by = ?', A1);
  await botMessage(server, A2, `/start j_${a.invite_code}`);

  await botMessage(server, A1, '/newcode'); // a one-time link for another couple
  const code = await first('SELECT code FROM space_codes WHERE used_by IS NULL');
  await botMessage(server, B1, `/start c_${code.code}`);
  const b = await first('SELECT invite_code FROM spaces WHERE created_by = ?', B1);
  await botMessage(server, B2, `/start j_${b.invite_code}`);
}, 60_000);

afterAll(() => server?.close());

describe('getting into a space', () => {
  it('puts both couples into their own spaces', async () => {
    const spaceOf = async (id: number) => (await first('SELECT space_id FROM members WHERE user_id = ?', id))?.space_id;
    expect(await spaceOf(A1)).toBe(await spaceOf(A2));
    expect(await spaceOf(B1)).toBe(await spaceOf(B2));
    expect(await spaceOf(A1)).not.toBe(await spaceOf(B1));
    expect(await spaceOf(STRANGER)).toBeUndefined();
  });

  it('turns strangers away', async () => {
    expect((await client(server, STRANGER).get('/me')).data.code).toBe('no_space');
    await botMessage(server, STRANGER, '/start');
    expect(await first('SELECT 1 AS x FROM members WHERE user_id = ?', STRANGER)).toBeNull();
  });

  it('rejects a forged signature', async () => {
    const res = await server.fetch('http://localhost/api/me', { headers: { authorization: 'tma user=%7B%22id%22%3A1%7D&hash=00' } });
    expect(res.status).toBe(401);
  });

  it('does not let a third person into a full space or reuse a code', async () => {
    const b = await first('SELECT invite_code FROM spaces s JOIN members m ON m.space_id = s.id WHERE m.user_id = ?', B1);
    expect(b.invite_code).toBeNull();
    const used = await first('SELECT code FROM space_codes WHERE used_by IS NOT NULL');
    await botMessage(server, STRANGER, `/start c_${used.code}`);
    expect(await first('SELECT 1 AS x FROM members WHERE user_id = ?', STRANGER)).toBeNull();
  });

  it('refuses webhook calls without the secret', async () => {
    expect(await botMessage(server, A1, '/start', 'wrong')).toBe(401);
  });
});

describe('isolation between spaces', () => {
  it('keeps lists, edits, toggles, archive and trash inside a space', async () => {
    const a = client(server, A1);
    const b = client(server, B1);
    const task = (await a.post('/tasks', { title: 'Only for couple A', assignee_id: A2 })).data;
    expect(task.assignee_id).toBe(A2);

    expect((await b.get('/tasks')).data.map((t: any) => t.id)).not.toContain(task.id);
    expect((await b.put(`/tasks/${task.id}`, { title: 'taken over' })).status).toBe(404);
    expect((await b.post(`/tasks/${task.id}/toggle`)).status).toBe(404);
    expect((await b.post(`/tasks/${task.id}/archive`)).status).toBe(404);
    await b.delete(`/tasks/${task.id}`);
    expect((await b.post(`/tasks/${task.id}/restore`)).status).toBe(404);
    await b.post('/tasks/archive-done');

    const stored = await first('SELECT title, done_at, archived_at, deleted_at FROM tasks WHERE id = ?', task.id);
    expect(stored).toEqual({ title: 'Only for couple A', done_at: null, archived_at: null, deleted_at: null });
  });

  it('does not let anyone assign to a person from another space', async () => {
    expect((await client(server, B1).post('/tasks', { title: 'x', assignee_id: A1 })).status).toBe(400);
    expect((await client(server, B1).post('/wishes', { title: 'x', owner_id: A2 })).status).toBe(400);
  });

  it('files bot messages into the sender’s space', async () => {
    await botMessage(server, B2, 'купити помело, фейхоа');
    const titles = (rows: any[]) => rows.map((r) => r.title);
    expect(titles((await client(server, B1).get('/shopping')).data)).toEqual(expect.arrayContaining(['помело', 'фейхоа']));
    expect(titles((await client(server, A1).get('/shopping')).data)).not.toContain('помело');
  });

  it('only shows avatars of people in your space', async () => {
    expect((await client(server, B1).get(`/avatar/${A1}`)).status).toBe(404);
  });

  it('requires a space for every row', async () => {
    await expect(db.prepare("INSERT INTO ideas (title, created_by, created_at) VALUES ('orphan', 1, 0)").run()).rejects.toThrow(/NOT NULL/);
  });
});

describe('pictures', () => {
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0));

  it('are served only by a valid signed link', async () => {
    const a = client(server, A1);
    const { url } = (await a.post('/files', png, { 'content-type': 'image/png' })).data;
    expect(url).toMatch(/^\/api\/files\/[0-9a-f-]{36}\?e=\d+&s=[0-9a-f]{64}$/);

    expect((await server.fetch(`http://localhost${url}`)).status).toBe(200);
    expect((await server.fetch(`http://localhost${url.split('?')[0]}`)).status).toBe(404);
    const tampered = url.slice(0, -1) + (url.endsWith('0') ? '1' : '0');
    expect((await server.fetch(`http://localhost${tampered}`)).status).toBe(404);

    // Saved as a plain path, handed out signed again.
    const wish = (await a.post('/wishes', { title: 'With a photo', images: [url] })).data;
    expect(JSON.parse((await first('SELECT images FROM wishes WHERE id = ?', wish.id)).images)).toEqual([url.split('?')[0]]);
    expect(wish.images[0]).toMatch(/\?e=\d+&s=/);

    // The other couple can't attach it to their wish to get a link of their own.
    expect((await client(server, B1).post('/wishes', { title: 'Not ours', images: [url] })).status).toBe(400);
  });
});

describe('leaving', () => {
  it('lets one partner leave and opens a new invite', async () => {
    await db.prepare("UPDATE spaces SET invite_code = NULL").run();
    await botMessage(server, B2, '/leave'); // asks first
    expect((await client(server, B2).get('/me')).status).toBe(200);

    await pressButton(B2, 'leave:yes');
    expect((await client(server, B2).get('/me')).data.code).toBe('no_space');
    const b = await first('SELECT s.invite_code FROM spaces s JOIN members m ON m.space_id = s.id WHERE m.user_id = ?', B1);
    expect(b.invite_code).toMatch(/^[A-Za-z0-9_-]{16}$/);
  });

  it('deletes the space and everything in it when the last person leaves', async () => {
    const spaceId = (await first('SELECT space_id FROM members WHERE user_id = ?', B1)).space_id;
    await pressButton(B1, 'leave:yes');
    expect(await first('SELECT 1 AS x FROM spaces WHERE id = ?', spaceId)).toBeNull();
    expect((await first('SELECT COUNT(*) AS n FROM shopping WHERE space_id = ?', spaceId)).n).toBe(0);
  });
});

async function pressButton(id: number, data: string) {
  await server.fetch('http://localhost/bot/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': WEBHOOK_SECRET },
    body: JSON.stringify({
      update_id: 2,
      callback_query: { id: 'q', from: { id, first_name: `User ${id}` }, data, message: { message_id: 9, chat: { id, type: 'private' } } },
    }),
  });
}

describe('rate limit', () => {
  it('answers 429 after too many requests from one person', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 130; i++) statuses.push((await client(server, A1).get('/ideas')).status);
    expect(statuses).toContain(429);
    expect(statuses[0]).toBe(200);
  });
});
