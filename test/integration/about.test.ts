import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_ABOUT_ITEMS } from '../../src/shared/types';
import { ADMIN, botMessage, client, createCouple, migrate, startServer, type Server } from './helpers';

// "About me": each person writes their own lines, the partner reads them, and
// nobody outside the space sees them.

const [PARTNER, OTHER] = [2, 3];
let server: Server;
let db: D1Database;
const me = () => client(server, ADMIN);
const partner = () => client(server, PARTNER);

beforeAll(async () => {
  server = startServer();
  await server.listen();
  db = (await server.getWorker<Env>().getEnv()).DB;
  await migrate(db);
  await createCouple(server, db, ADMIN, PARTNER);
  // Someone with a space of their own.
  await botMessage(server, ADMIN, '/newcode');
  const code = (await db.prepare('SELECT code FROM space_codes WHERE used_by IS NULL').first<{ code: string }>())!.code;
  await botMessage(server, OTHER, `/start c_${code}`);
}, 60_000);

afterAll(() => server?.close());

describe('about me', () => {
  it('starts empty', async () => {
    expect((await me().get('/about')).data).toEqual({ mine: [], partner: [] });
  });

  it('is written by each person and read by both, in the order given', async () => {
    const lines = [
      { name: ' Розмір взуття ', value: ' 38 ' },
      { name: 'Зріст', value: '170 см' },
      { name: '', value: '  ' },
    ];
    const saved = [
      { name: 'Розмір взуття', value: '38' },
      { name: 'Зріст', value: '170 см' },
    ];
    expect((await me().put('/about', { items: lines })).data.mine).toEqual(saved);
    expect((await partner().get('/about')).data).toEqual({ mine: [], partner: saved });

    // Saving theirs leaves mine alone.
    await partner().put('/about', { items: [{ name: 'Кава', value: 'лате' }] });
    expect((await me().get('/about')).data).toEqual({ mine: saved, partner: [{ name: 'Кава', value: 'лате' }] });
  });

  it('is not shown to another couple', async () => {
    expect((await client(server, OTHER).get('/about')).data).toEqual({ mine: [], partner: [] });
  });

  it('refuses half-filled, oversized and malformed lines', async () => {
    const tooMany = Array.from({ length: MAX_ABOUT_ITEMS + 1 }, (_, i) => ({ name: `n${i}`, value: 'v' }));
    for (const items of [undefined, 'text', [null], [{ name: 'Зріст' }], [{ value: '170' }], [{ name: 'x'.repeat(41), value: 'v' }], tooMany]) {
      expect((await me().put('/about', { items })).status).toBe(400);
    }
  });

  it('can be cleared', async () => {
    expect((await me().put('/about', { items: [] })).data.mine).toEqual([]);
  });
});
