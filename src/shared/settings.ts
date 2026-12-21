// Personal settings shared by the API, the bot and the app.

export const NOTIFICATION_KINDS = ['tasks', 'wishes', 'ideas', 'shopping'] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface Settings {
  /** "HH:MM" local time of the morning reminder, or null when it's off. */
  remind_at: string | null;
  /** Messages about what the partner adds, by kind. */
  notify: Record<NotificationKind, boolean>;
}

/** The cron runs every 5 minutes, so reminder times are on a 5 minute grid. */
export const REMINDER_STEP = 5;

/** "7:42" → 465 (07:45): rounded up to the grid, so a reminder never comes early. Null if not a time. */
export function parseTime(text: string): number | null {
  const match = /^(\d{1,2})[:.](\d{2})$/.exec(text.trim());
  if (!match) return null;
  const [hours, minutes] = [Number(match[1]), Number(match[2])];
  if (hours > 23 || minutes > 59) return null;
  return Math.min(Math.ceil((hours * 60 + minutes) / REMINDER_STEP) * REMINDER_STEP, 24 * 60 - REMINDER_STEP);
}

/** 465 → "07:45". */
export function formatTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
