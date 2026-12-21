import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, botMessage, client, createCouple, failedSends, migrate, startServer, type Server } from './helpers';

// Settings, notification toggles, the morning digest and reminders on tasks.
// Telegram can't be reached from tests, so every message the Worker sends fails
// and is logged; the tests count those log lines and check what was marked as sent.

let server: Server;
let db: D1Database;
const PARTNER = 2;
const first = (sql: string, ...params: unknown[]) => db.prepare(sql).bind(...params).first<any>();

beforeAll(async () => {
  server = startServer();
  await server.listen();
  db = (await server.getWorker<Env>().getEnv()).DB;
  await migrate(db);
  await createCouple(server, db, ADMIN, PARTNER);
}, 60_000);

afterAll(() => server?.close());
beforeEach(() => server.clearLogs());

/** Runs the cron as if it were this moment (UTC). */
const cron = (iso: string) => server.getWorker().scheduled({ cron: '*/5 * * * *', scheduledTime: new Date(iso) });
/** Waits for waitUntil() work (notifications) to finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

describe('settings', () => {
  it('start with an 8:00 reminder and every notification on', async () => {
    expect((await client(server, ADMIN).get('/settings')).data).toEqual({
      remind_at: '08:00',
      notify: { tasks: true, wishes: true, ideas: true, shopping: true },
    });
  });

  it('are personal: one person’s changes don’t touch the other’s', async () => {
    const res = await client(server, ADMIN).put('/settings', { remind_at: '7:42', notify: { ideas: false } });
    expect(res.data.remind_at).toBe('07:45'); // rounded up to the 5 minute grid
    expect(res.data.notify).toEqual({ tasks: true, wishes: true, ideas: false, shopping: true });
    expect((await client(server, PARTNER).get('/settings')).data.remind_at).toBe('08:00');
  });

  it('can turn the reminder off', async () => {
    expect((await client(server, PARTNER).put('/settings', { remind_at: null })).data.remind_at).toBeNull();
    await client(server, PARTNER).put('/settings', { remind_at: '08:00' });
  });

  it('reject bad input', async () => {
    const a = client(server, ADMIN);
    for (const body of [{ remind_at: '25:00' }, { remind_at: 7 }, { notify: { secret: true } }, { notify: { tasks: 'yes' } }]) {
      expect((await a.put('/settings', body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it('need a space', async () => {
    expect((await client(server, 99).put('/settings', { remind_at: null })).status).toBe(403);
  });

  it('can be changed with /reminder in the bot', async () => {
    await botMessage(server, PARTNER, '/reminder 6:30');
    expect((await first('SELECT remind_at FROM members WHERE user_id = ?', PARTNER)).remind_at).toBe(390);
    await botMessage(server, PARTNER, '/reminder off');
    expect((await first('SELECT remind_at FROM members WHERE user_id = ?', PARTNER)).remind_at).toBeNull();
    await botMessage(server, PARTNER, '/reminder 08:00');
  });
});

describe('notification toggles', () => {
  it('silence only the kinds the partner turned off', async () => {
    // The admin turned ideas off above. The partner adds an idea and a wish.
    await client(server, PARTNER).post('/ideas', { title: 'Кіно', category: 'other' });
    await settle();
    expect(failedSends(server, 'notification failed')).toBe(0);

    await client(server, PARTNER).post('/wishes', { title: 'Плед', owner_id: null });
    await settle();
    expect(failedSends(server, 'notification failed')).toBe(1);
  });
});

describe('morning digest', () => {
  it('goes out at each person’s time, once a day, and catches up within an hour', async () => {
    await client(server, ADMIN).put('/settings', { remind_at: '07:45', notify: { ideas: true } });
    await client(server, ADMIN).post('/tasks', { title: 'Сьогоднішня', due_date: '2027-01-15', assignee_id: null });
    const remindedOn = async (id: number) => (await first('SELECT reminded_on FROM members WHERE user_id = ?', id)).reminded_on;

    await cron('2027-01-15T05:40:00Z'); // 07:40 in Kyiv (the default TIMEZONE): too early for everyone
    expect(await remindedOn(ADMIN)).toBeNull();

    await cron('2027-01-15T05:45:00Z'); // 07:45: the admin's time
    expect(await remindedOn(ADMIN)).toBe('2027-01-15');
    expect(await remindedOn(PARTNER)).toBeNull();
    expect(failedSends(server, `reminder failed ${ADMIN}`)).toBe(1);

    await cron('2027-01-15T06:20:00Z'); // the partner's 8:00 run was missed: caught up at 08:20
    expect(await remindedOn(PARTNER)).toBe('2027-01-15');
    expect(failedSends(server, `reminder failed ${ADMIN}`)).toBe(1); // not twice
  });

  it('is skipped when it is more than an hour late, or off', async () => {
    await db.prepare('UPDATE members SET reminded_on = NULL').run();
    await client(server, PARTNER).put('/settings', { remind_at: null });
    await cron('2027-01-16T07:00:00Z'); // 09:00 in Kyiv: 75 minutes after the admin's 07:45
    expect(failedSends(server, 'reminder failed')).toBe(0);
  });
});

describe('reminders on tasks', () => {
  it('need a due date and a valid time', async () => {
    const a = client(server, ADMIN);
    expect((await a.post('/tasks', { title: 'x', remind_time: '18:00' })).status).toBe(400);
    expect((await a.post('/tasks', { title: 'x', due_date: '2027-02-01', remind_time: '18:61' })).status).toBe(400);
  });

  it('ring once at the time, for the assignee only', async () => {
    const task = (await client(server, ADMIN).post('/tasks', { title: 'Подзвонити', due_date: '2027-02-01', remind_time: '18:00', assignee_id: PARTNER })).data;
    expect(task.remind_time).toBe('18:00');

    await cron('2027-02-01T15:55:00Z'); // 17:55 in Kyiv
    expect((await first('SELECT reminded_at FROM tasks WHERE id = ?', task.id)).reminded_at).toBeNull();

    await cron('2027-02-01T16:00:00Z'); // 18:00
    expect((await first('SELECT reminded_at FROM tasks WHERE id = ?', task.id)).reminded_at).not.toBeNull();
    expect(failedSends(server, `reminder failed ${PARTNER}`)).toBe(1);
    expect(failedSends(server, `reminder failed ${ADMIN}`)).toBe(0);

    await cron('2027-02-01T16:05:00Z');
    expect(failedSends(server, `reminder failed ${PARTNER}`)).toBe(1);
  });

  it('ring for both people on a shared task, and not at all when done', async () => {
    const shared = (await client(server, ADMIN).post('/tasks', { title: 'Разом', due_date: '2027-02-02', remind_time: '09:00', assignee_id: null })).data;
    const done = (await client(server, ADMIN).post('/tasks', { title: 'Вже', due_date: '2027-02-02', remind_time: '09:00', assignee_id: ADMIN })).data;
    await client(server, ADMIN).post(`/tasks/${done.id}/toggle`);

    await cron('2027-02-02T07:00:00Z'); // 09:00 in Kyiv
    expect(failedSends(server, `reminder failed ${ADMIN}`)).toBe(1);
    expect(failedSends(server, `reminder failed ${PARTNER}`)).toBe(1);
    expect((await first('SELECT reminded_at FROM tasks WHERE id = ?', done.id)).reminded_at).toBeNull();
    expect((await first('SELECT reminded_at FROM tasks WHERE id = ?', shared.id)).reminded_at).not.toBeNull();
  });

  it('ring again after the time is changed, and carry over to the next repeat', async () => {
    const task = (await client(server, ADMIN).post('/tasks', { title: 'Ліки', due_date: '2027-02-03', remind_time: '08:00', repeat_rule: 'daily', assignee_id: ADMIN })).data;
    await cron('2027-02-03T06:00:00Z');
    expect((await first('SELECT reminded_at FROM tasks WHERE id = ?', task.id)).reminded_at).not.toBeNull();

    await client(server, ADMIN).put(`/tasks/${task.id}`, { ...task, remind_time: '20:00' });
    expect((await first('SELECT reminded_at FROM tasks WHERE id = ?', task.id)).reminded_at).toBeNull();

    await client(server, ADMIN).post(`/tasks/${task.id}/toggle`);
    const next = await first("SELECT due_date, remind_time, reminded_at FROM tasks WHERE title = 'Ліки' AND done_at IS NULL");
    expect(next).toEqual({ due_date: '2027-02-04', remind_time: '20:00', reminded_at: null });
  });
});
