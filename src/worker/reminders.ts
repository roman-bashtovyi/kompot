import type { Task } from '../shared/types';
import { parseTime } from '../shared/settings';
import { timezoneOf } from './env';
import { botApi, escapeHtml } from './telegram';

// Runs every 5 minutes (cron in wrangler.jsonc) and sends two kinds of messages:
// - the morning digest, at the time each person chose (members.remind_at);
// - reminders on single tasks, at their remind_time on the due date.
// A message that is up to an hour late is still sent (a missed cron run is
// caught up once); older ones are dropped. This is the one place that reads
// across spaces, and it only puts one space's tasks into a message for that
// space's members.

const dayMonth = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** How late a reminder may still go out. */
const CATCH_UP_MINUTES = 60;

/** The local date (YYYY-MM-DD) and minutes after midnight in a time zone. */
export function localNow(zone: string, now: Date): { date: string; minutes: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** True when `at` (minutes) has come today and is less than an hour ago. */
export const isDue = (at: number, nowMinutes: number) => nowMinutes >= at && nowMinutes - at < CATCH_UP_MINUTES;

/** The app's address, read once per Worker instance from the bot's menu button (set by `npm run bot:setup`). */
let appUrlCache: string | undefined;
async function appUrlOf(env: Env): Promise<string | undefined> {
  appUrlCache ??= (await botApi<{ web_app?: { url: string } }>(env, 'getChatMenuButton', {}).catch(() => null))?.web_app?.url;
  return appUrlCache;
}

export async function sendReminders(env: Env, now = new Date()): Promise<void> {
  const ctx = { env, now, zone: timezoneOf(env), appUrl: await appUrlOf(env) };

  await sendMorningDigests(ctx);
  await sendTaskReminders(ctx);
  if (now.getUTCHours() === 0 && now.getUTCMinutes() < 5) await removeUnusedFiles(env.DB);
}

interface RunContext {
  env: Env;
  now: Date;
  /** The app's time zone (see wrangler.jsonc). */
  zone: string;
  appUrl: string | undefined;
}

// ---- Morning digest ---------------------------------------------------------

async function sendMorningDigests({ env, now, zone, appUrl }: RunContext) {
  const { results: people } = await env.DB.prepare(
    'SELECT user_id, space_id, remind_at, reminded_on FROM members WHERE remind_at IS NOT NULL',
  ).all<{ user_id: number; space_id: number; remind_at: number; reminded_on: string | null }>();

  const tasksBySpace = new Map<number, Promise<Task[]>>();
  for (const person of people) {
    const local = localNow(zone, now);
    if (person.reminded_on === local.date || !isDue(person.remind_at, local.minutes)) continue;
    // Marked first: a failed send (e.g. the bot is blocked) must not repeat every 5 minutes.
    await env.DB.prepare('UPDATE members SET reminded_on = ? WHERE user_id = ?').bind(local.date, person.user_id).run();

    if (!tasksBySpace.has(person.space_id)) tasksBySpace.set(person.space_id, openTasksDue(env.DB, person.space_id, local.date));
    const tasks = (await tasksBySpace.get(person.space_id)!).filter((t) => t.assignee_id === person.user_id || t.assignee_id === null);
    const text = morningMessage(tasks, local.date);
    if (text) await send(env, person.user_id, text, appUrl);
  }
}

async function openTasksDue(db: D1Database, spaceId: number, today: string): Promise<Task[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM tasks
       WHERE space_id = ? AND done_at IS NULL AND archived_at IS NULL AND deleted_at IS NULL AND due_date <= ?
       ORDER BY due_date, created_at`,
    )
    .bind(spaceId, today)
    .all<Task>();
  return results;
}

/** The digest for one person, or null when nothing is due. */
export function morningMessage(tasks: Task[], today: string): string | null {
  if (!tasks.length) return null;
  const line = (t: Task) => `• ${escapeHtml(t.title)}${t.assignee_id === null ? ' <i>(спільна)</i>' : ''}`;
  const todays = tasks.filter((t) => t.due_date === today);
  const overdue = tasks.filter((t) => t.due_date! < today);
  const parts = ['Доброго ранку!'];
  if (todays.length) parts.push(`<b>На сьогодні</b>\n${todays.slice(0, 15).map(line).join('\n')}`);
  if (overdue.length) {
    parts.push(
      `<b>Прострочено</b>\n${overdue
        .slice(0, 15)
        .map((t) => `${line(t)} · ${dayMonth.format(new Date(`${t.due_date}T00:00:00Z`))}`)
        .join('\n')}`,
    );
  }
  return parts.join('\n\n');
}

// ---- Reminders on tasks -----------------------------------------------------

async function sendTaskReminders({ env, now, zone, appUrl }: RunContext) {
  const latest = localNow(zone, now).date;
  const { results: tasks } = await env.DB.prepare(
    `SELECT * FROM tasks
     WHERE remind_time IS NOT NULL AND reminded_at IS NULL AND done_at IS NULL
       AND archived_at IS NULL AND deleted_at IS NULL AND due_date <= ?`,
  )
    .bind(latest)
    .all<Task & { space_id: number }>();

  for (const task of tasks) {
    const local = localNow(zone, now);
    const at = parseTime(task.remind_time!) ?? 0;
    const missed = task.due_date! < local.date || (task.due_date === local.date && local.minutes - at >= CATCH_UP_MINUTES);
    const due = task.due_date === local.date && isDue(at, local.minutes);
    if (!due && !missed) continue;
    await env.DB.prepare('UPDATE tasks SET reminded_at = ? WHERE id = ?').bind(now.getTime(), task.id).run();
    if (missed) continue;

    const people =
      task.assignee_id !== null
        ? [task.assignee_id]
        : (await env.DB.prepare('SELECT user_id FROM members WHERE space_id = ?').bind(task.space_id).all<{ user_id: number }>()).results.map((m) => m.user_id);
    const shared = task.assignee_id === null ? ' <i>(спільна)</i>' : '';
    for (const userId of people) await send(env, userId, `⏰ Нагадування:\n<b>${escapeHtml(task.title)}</b>${shared}`, appUrl);
  }
}

// ---- Helpers ----------------------------------------------------------------

function send(env: Env, chatId: number, text: string, appUrl: string | undefined) {
  return botApi(env, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    ...(appUrl && { reply_markup: { inline_keyboard: [[{ text: 'Відкрити Компот', web_app: { url: appUrl } }]] } }),
  }).catch((err) => console.warn('reminder failed', chatId, err));
}

/**
 * Pictures no wish points to any more (removed from a wish, or its wish deleted
 * for good), older than a day so a wish still being edited keeps its uploads.
 */
function removeUnusedFiles(db: D1Database) {
  return db
    .prepare(
      `DELETE FROM files WHERE created_at < ?
       AND '/api/files/' || key NOT IN (SELECT photo.value FROM wishes, json_each(wishes.images) AS photo)`,
    )
    .bind(Date.now() - 86_400_000)
    .run();
}
