import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, botMessage, createCouple, migrate, startServer, WEBHOOK_SECRET, type Server } from './helpers';

// Bot commands must never end up in a list, however they are typed.

let server: Server;
let db: D1Database;
const PARTNER = 2;
const count = async (table: string) => (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
const everything = async () => ({ tasks: await count('tasks'), wishes: await count('wishes'), ideas: await count('ideas'), shopping: await count('shopping') });

beforeAll(async () => {
  server = startServer();
  await server.listen();
  db = (await server.getWorker<Env>().getEnv()).DB;
  await migrate(db);
  await createCouple(server, db, ADMIN, PARTNER);
}, 60_000);

afterAll(() => server?.close());

describe('commands', () => {
  it('never become tasks, wishes, ideas or shopping, even mistyped', async () => {
    const before = await everything();
    for (const text of ['/newcode.', '/newcode', '/unknown', '/', '/ купити хліб', '/Reminder@kompot_bot', '/start@kompot_bot']) {
      await botMessage(server, PARTNER, text);
    }
    expect(await everything()).toEqual(before);
    expect(await count('inbox')).toBe(0); // no "where to add?" question either
  });

  it('are not swallowed by a waiting keyword', async () => {
    const before = await everything();
    await botMessage(server, PARTNER, 'бажання'); // the next message would go to the wishlist...
    await botMessage(server, PARTNER, '/newcode.'); // ...but a command doesn't
    expect(await everything()).toEqual(before);
    await botMessage(server, PARTNER, 'Плед'); // the keyword still applies to the next real message
    expect((await everything()).wishes).toBe(before.wishes + 1);
  });

  it('are refused from an old "where to add?" question', async () => {
    const { id } = (await db.prepare("INSERT INTO inbox (user_id, text, created_at) VALUES (?, '/newcode', ?) RETURNING id").bind(PARTNER, Date.now()).first<{ id: number }>())!;
    const before = await everything();
    await server.fetch('http://localhost/bot/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': WEBHOOK_SECRET },
      body: JSON.stringify({
        update_id: 3,
        callback_query: { id: 'q', from: { id: PARTNER, first_name: 'User 2' }, data: `add:wish:${id}`, message: { message_id: 5, chat: { id: PARTNER, type: 'private' } } },
      }),
    });
    expect(await everything()).toEqual(before);
  });

  it('still work when typed with punctuation', async () => {
    await botMessage(server, ADMIN, '/newcode.');
    expect(await count('space_codes')).toBe(1);
    await botMessage(server, PARTNER, '/reminder 6:30.');
    expect((await db.prepare('SELECT remind_at FROM members WHERE user_id = ?').bind(PARTNER).first<{ remind_at: number }>())!.remind_at).toBe(390);
  });
});

