import { formatTime, NOTIFICATION_KINDS, type NotificationKind, type Settings } from '../shared/settings';


// Personal settings, stored on the person's members row.

interface SettingsRow {
  remind_at: number | null;
  notify_tasks: number;
  notify_wishes: number;
  notify_ideas: number;
  notify_shopping: number;
}

export async function settingsOf(env: Env, userId: number): Promise<Settings> {
  const row = await env.DB.prepare('SELECT remind_at, notify_tasks, notify_wishes, notify_ideas, notify_shopping FROM members WHERE user_id = ?')
    .bind(userId)
    .first<SettingsRow>();
  const notify = Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, row ? row[`notify_${k}`] === 1 : true])) as Settings['notify'];
  return { remind_at: row?.remind_at == null ? null : formatTime(row.remind_at), notify };
}

/** Minutes after local midnight, or null to turn the morning reminder off. */
export async function setReminder(db: D1Database, userId: number, minutes: number | null): Promise<void> {
  await db.prepare('UPDATE members SET remind_at = ? WHERE user_id = ?').bind(minutes, userId).run();
}

export async function setNotifications(db: D1Database, userId: number, notify: Partial<Record<NotificationKind, boolean>>): Promise<void> {
  const kinds = NOTIFICATION_KINDS.filter((k) => typeof notify[k] === 'boolean');
  if (!kinds.length) return;
  await db
    .prepare(`UPDATE members SET ${kinds.map((k) => `notify_${k} = ?`).join(', ')} WHERE user_id = ?`)
    .bind(...kinds.map((k) => (notify[k] ? 1 : 0)), userId)
    .run();
}

/** Whether this person wants messages about this kind of addition. */
export async function wantsNotification(db: D1Database, userId: number, kind: NotificationKind): Promise<boolean> {
  const row = await db.prepare(`SELECT notify_${kind} AS on_ FROM members WHERE user_id = ?`).bind(userId).first<{ on_: number }>();
  return row?.on_ === 1;
}
