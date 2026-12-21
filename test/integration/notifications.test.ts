import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, APP_URL, botButton, botMessage, client, createCouple, FakeTelegram, migrate, startServer, type Server } from './helpers';

// What the other person actually receives: the text, the chat it goes to and
// the button. The Worker talks to a local fake of the Bot API that records
// every sendMessage.

const ROMAN = ADMIN;
const OLYA = 2;
const NAMES: Record<number, string> = { [ROMAN]: 'Роман', [OLYA]: 'Оля' };

let telegram: FakeTelegram;
let server: Server;
let db: D1Database;

const as = (id: number) => client(server, id, NAMES[id]);
const bot = (id: number, text: string) => botMessage(server, id, text, undefined, NAMES[id]);

/** Waits until `count` messages have reached a chat (waitUntil() work runs after the response). */
async function received(chatId: number, count = 1, timeoutMs = 5_000): Promise<string[]> {
  const start = Date.now();
  while (telegram.to(chatId).length < count && Date.now() - start < timeoutMs) await new Promise((r) => setTimeout(r, 50));
  return telegram.texts(chatId);
}

/** Gives background sends time to happen, for tests that expect none. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 400));

/** Runs the cron as if it were this moment (UTC). */
const cron = (iso: string) => server.getWorker().scheduled({ cron: '*/5 * * * *', scheduledTime: new Date(iso) });

beforeAll(async () => {
  telegram = new FakeTelegram();
  const url = await telegram.start();
  // A short shopping digest, so the test doesn't wait three minutes.
  server = startServer({ TELEGRAM_API_URL: url, SHOPPING_QUIET_SECONDS: '1', SHOPPING_MAX_WAIT_SECONDS: '3' });
  await server.listen();
  db = (await server.getWorker<Env>().getEnv()).DB;
  await migrate(db);
  await createCouple(server, db, ROMAN, OLYA);
  // Both names are saved the way the app saves them: on the first API call.
  await as(ROMAN).get('/me');
  await as(OLYA).get('/me');
}, 60_000);

afterAll(() => {
  server?.close();
  telegram?.close();
});

beforeEach(() => telegram.clear());

describe('tasks', () => {
  it('tell the partner about a task for them, with a button that opens the app', async () => {
    await as(ROMAN).post('/tasks', { title: 'Купити квіти', assignee_id: OLYA });
    expect(await received(OLYA)).toEqual(['📝 Нова задача для тебе від Роман:\n<b>Купити квіти</b>']);
    const [message] = telegram.to(OLYA);
    expect(message!.parse_mode).toBe('HTML');
    expect(message!.reply_markup!.inline_keyboard).toEqual([[{ text: 'Відкрити', web_app: { url: 'http://localhost/' } }]]);
    await settle();
    expect(telegram.to(ROMAN)).toEqual([]);
  });

  it('say whose task it is: the author’s own or a shared one', async () => {
    await as(ROMAN).post('/tasks', { title: 'Записатися до лікаря', assignee_id: ROMAN });
    await received(OLYA, 1);
    await as(ROMAN).post('/tasks', { title: 'Прибрати на балконі', assignee_id: null });
    expect(await received(OLYA, 2)).toEqual([
      '📝 Роман записує собі задачу:\n<b>Записатися до лікаря</b>',
      '📝 Нова спільна задача від Роман:\n<b>Прибрати на балконі</b>',
    ]);
  });

  it('tell the author when the other person finishes their task, and only then', async () => {
    const task = (await as(ROMAN).post('/tasks', { title: 'Забрати посилку', assignee_id: OLYA })).data;
    await received(OLYA);
    telegram.clear();

    await as(OLYA).post(`/tasks/${task.id}/toggle`);
    expect(await received(ROMAN)).toEqual(['✅ Виконано:\n<b>Забрати посилку</b>']);

    telegram.clear();
    await as(OLYA).post(`/tasks/${task.id}/toggle`); // undone again: nothing to say
    const own = (await as(ROMAN).post('/tasks', { title: 'Своя', assignee_id: ROMAN })).data;
    await received(OLYA);
    telegram.clear();
    await as(ROMAN).post(`/tasks/${own.id}/toggle`); // the author finishes their own task
    await settle();
    expect(telegram.sent).toEqual([]);
  });
});

describe('wishes and ideas', () => {
  it('name whose wishlist the wish went to', async () => {
    await as(ROMAN).post('/wishes', { title: 'Навушники', owner_id: ROMAN });
    await received(OLYA, 1);
    await as(ROMAN).post('/wishes', { title: 'Кавоварка', owner_id: null });
    await received(OLYA, 2);
    await as(ROMAN).post('/wishes', { title: 'Шарф', owner_id: OLYA });
    expect(await received(OLYA, 3)).toEqual([
      '🎁 Роман додає у свій вішлист:\n<b>Навушники</b>',
      '🎁 Роман додає у спільний вішлист:\n<b>Кавоварка</b>',
      '🎁 Роман додає у твій вішлист:\n<b>Шарф</b>',
    ]);
  });

  it('tell the partner about a new idea', async () => {
    await as(OLYA).post('/ideas', { title: 'Сходити в кіно', category: 'other' });
    expect(await received(ROMAN)).toEqual(['💡 Нова ідея від Оля:\n<b>Сходити в кіно</b>']);
    await settle();
    expect(telegram.to(OLYA)).toEqual([]);
  });

  it('escape names and titles, so they can’t break the message', async () => {
    const renamed = client(server, ROMAN, 'Ром<ан> & Ко');
    await renamed.get('/me'); // the app saves the Telegram name when it opens
    await renamed.post('/ideas', { title: '<b>Пікнік</b> & шашлик', category: 'other' });
    expect(await received(OLYA)).toEqual(['💡 Нова ідея від Ром&lt;ан&gt; &amp; Ко:\n<b>&lt;b&gt;Пікнік&lt;/b&gt; &amp; шашлик</b>']);
    await as(ROMAN).get('/me'); // the name back as it was
  });
});

describe('notification settings', () => {
  it('turn off one kind of message and leave the rest', async () => {
    await as(OLYA).put('/settings', { notify: { ideas: false, wishes: false } });
    await as(ROMAN).post('/ideas', { title: 'Тиха ідея', category: 'other' });
    await as(ROMAN).post('/wishes', { title: 'Тихе бажання', owner_id: ROMAN });
    await as(ROMAN).post('/tasks', { title: 'Чутна задача', assignee_id: OLYA });
    await received(OLYA);
    await settle();
    expect(telegram.texts(OLYA)).toEqual(['📝 Нова задача для тебе від Роман:\n<b>Чутна задача</b>']);

    await as(OLYA).put('/settings', { notify: { ideas: true, wishes: true } });
  });

  it('are per person: one person’s choice doesn’t mute the other', async () => {
    await as(ROMAN).put('/settings', { notify: { tasks: false } });
    await as(OLYA).post('/tasks', { title: 'Для Романа', assignee_id: ROMAN });
    await as(ROMAN).post('/tasks', { title: 'Для Олі', assignee_id: OLYA });
    await received(OLYA);
    await settle();
    expect(telegram.to(ROMAN)).toEqual([]);
    expect(telegram.texts(OLYA)).toEqual(['📝 Нова задача для тебе від Роман:\n<b>Для Олі</b>']);
    await as(ROMAN).put('/settings', { notify: { tasks: true } });
  });
});

describe('shopping digest', () => {
  it('sends one message with what is still to buy', async () => {
    const first = (await as(ROMAN).post('/shopping', { title: 'молоко, хліб' })).data;
    const more = (await as(ROMAN).post('/shopping', { title: 'сир' })).data;
    await as(OLYA).post(`/shopping/${first[1].id}/toggle`); // хліб is already bought
    await as(ROMAN).delete(`/shopping/${more[0].id}`); // сир was a mistake
    expect(telegram.to(OLYA)).toEqual([]); // nothing yet: the digest waits for a quiet moment

    expect(await received(OLYA)).toEqual(['🛒 Роман додає в покупки:\n• молоко']);
    await settle();
    expect(telegram.texts(OLYA)).toHaveLength(1);
    expect(telegram.to(ROMAN)).toEqual([]);
  });

  it('doesn’t wait forever while items keep coming', async () => {
    // Each addition restarts the quiet timer (1 s here), but the digest goes out
    // at the latest 3 s after the first item (SHOPPING_MAX_WAIT_SECONDS).
    for (const title of ['рис', 'чай', 'мед', 'сіль', 'цукор', 'кава', 'какао']) {
      await as(ROMAN).post('/shopping', { title });
      await new Promise((r) => setTimeout(r, 600));
    }
    const [digest] = await received(OLYA, 1, 0);
    expect(digest).toMatch(/^🛒 Роман додає в покупки:\n• рис\n• чай/);
    await received(OLYA, 2); // the rest follow in a second message
    expect(telegram.texts(OLYA).join('\n').match(/• /g)).toHaveLength(7);
  });

  it('sends nothing when everything was bought before it went out', async () => {
    const [item] = (await as(ROMAN).post('/shopping', { title: 'батарейки' })).data;
    await as(ROMAN).post(`/shopping/${item.id}/toggle`);
    await new Promise((r) => setTimeout(r, 2_000));
    expect(telegram.sent).toEqual([]);
  });

  it('respects the shopping switch', async () => {
    await as(OLYA).put('/settings', { notify: { shopping: false } });
    await as(ROMAN).post('/shopping', { title: 'гречка' });
    await new Promise((r) => setTimeout(r, 2_000));
    expect(telegram.to(OLYA)).toEqual([]);
    await as(OLYA).put('/settings', { notify: { shopping: true } });
  });
});

describe('messages to the bot', () => {
  it('confirm to the sender and tell the partner', async () => {
    await bot(ROMAN, 'задача Винести сміття');
    expect(await received(ROMAN)).toEqual(['📝 Додано в задачі на сьогодні: <b>Винести сміття</b>']);
    expect(await received(OLYA)).toEqual(['📝 Роман записує собі задачу:\n<b>Винести сміття</b>']);

    telegram.clear();
    await bot(OLYA, 'ідея Поїхати на море');
    expect(await received(ROMAN)).toEqual(['💡 Нова ідея від Оля:\n<b>Поїхати на море</b>']);

    telegram.clear();
    await bot(ROMAN, 'покупки яйця, масло');
    expect(await received(ROMAN)).toEqual(['🛒 Додано в покупки:\n• яйця\n• масло']);
    expect(await received(OLYA)).toEqual(['🛒 Роман додає в покупки:\n• яйця\n• масло']);
  });

  it('go where the sender picks with the “Куди додати?” buttons', async () => {
    await bot(ROMAN, 'Кросівки для бігу');
    expect(await received(ROMAN)).toEqual(['Куди додати?']);
    const buttons = telegram.to(ROMAN)[0]!.reply_markup!.inline_keyboard.flat();
    const wish = buttons.find((b) => b.text === 'Бажання')!.callback_data!;

    await botButton(server, ROMAN, wish, NAMES[ROMAN]);
    expect(await received(OLYA)).toEqual(['🎁 Роман додає у свій вішлист:\n<b>Кросівки для бігу</b>']);
  });
});

describe('reminders', () => {
  beforeAll(async () => {
    // Start the cron tests from an empty task list.
    await db.prepare('UPDATE tasks SET deleted_at = 1').run();
  });

  it('send each person a morning digest of their own and shared tasks', async () => {
    await as(ROMAN).post('/tasks', { title: 'Здати звіт', assignee_id: ROMAN, due_date: '2027-03-10' });
    await as(ROMAN).post('/tasks', { title: 'Оплатити інтернет', assignee_id: null, due_date: '2027-03-10' });
    await as(ROMAN).post('/tasks', { title: 'Полагодити кран', assignee_id: ROMAN, due_date: '2027-03-08' });
    await as(ROMAN).post('/tasks', { title: 'Манікюр', assignee_id: OLYA, due_date: '2027-03-10' });
    await as(ROMAN).post('/tasks', { title: 'Колись потім', assignee_id: ROMAN, due_date: '2027-03-11' });
    await settle();
    telegram.clear();

    await cron('2027-03-10T06:00:00Z'); // 08:00 in Kyiv, everyone’s default time
    expect(telegram.texts(ROMAN)).toEqual([
      'Доброго ранку!\n\n' +
        '<b>На сьогодні</b>\n• Здати звіт\n• Оплатити інтернет <i>(спільна)</i>\n\n' +
        '<b>Прострочено</b>\n• Полагодити кран · 8 бер.',
    ]);
    expect(telegram.texts(OLYA)).toEqual(['Доброго ранку!\n\n<b>На сьогодні</b>\n• Оплатити інтернет <i>(спільна)</i>\n• Манікюр']);
    expect(telegram.to(OLYA)[0]!.reply_markup!.inline_keyboard).toEqual([[{ text: 'Відкрити Компот', web_app: { url: APP_URL } }]]);
  });

  it('skip the digest when nothing is due', async () => {
    await db.prepare('UPDATE tasks SET deleted_at = 1').run();
    await cron('2027-03-12T06:00:00Z');
    expect(telegram.sent).toEqual([]);
  });

  it('remind the assignee at the task’s time, or both people on a shared task', async () => {
    await as(ROMAN).post('/tasks', { title: 'Подзвонити мамі', assignee_id: OLYA, due_date: '2027-03-15', remind_time: '18:00' });
    await as(OLYA).post('/tasks', { title: 'Вечеря з друзями', assignee_id: null, due_date: '2027-03-15', remind_time: '18:00' });
    await settle();
    telegram.clear();

    await cron('2027-03-15T16:00:00Z'); // 18:00 in Kyiv
    expect(telegram.texts(OLYA)).toEqual(['⏰ Нагадування:\n<b>Подзвонити мамі</b>', '⏰ Нагадування:\n<b>Вечеря з друзями</b> <i>(спільна)</i>']);
    expect(telegram.texts(ROMAN)).toEqual(['⏰ Нагадування:\n<b>Вечеря з друзями</b> <i>(спільна)</i>']);
  });
});
