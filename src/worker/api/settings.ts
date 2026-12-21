import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { NOTIFICATION_KINDS, parseTime, type NotificationKind } from '../../shared/settings';
import type { AppEnv } from '../env';
import { body } from '../input';
import { setNotifications, setReminder, settingsOf } from '../settings';

export const settings = new Hono<AppEnv>();

const bad = (message: string) => new HTTPException(400, { message });

settings.get('/', async (c) => c.json(await settingsOf(c.env, c.var.user.id)));

/**
 * Partial update: any of
 * { remind_at: "07:30" | null, notify: { tasks: false, ... } }.
 */
settings.put('/', async (c) => {
  const data = await body(c.req);
  const me = c.var.user.id;

  if ('remind_at' in data) {
    const minutes = typeof data.remind_at === 'string' ? parseTime(data.remind_at) : null;
    if (data.remind_at !== null && minutes === null) throw bad('remind_at must be HH:MM or null');
    await setReminder(c.env.DB, me, minutes);
  }

  if ('notify' in data) {
    const notify = data.notify as Record<string, unknown> | null;
    if (!notify || typeof notify !== 'object' || Object.entries(notify).some(([k, v]) => !NOTIFICATION_KINDS.includes(k as NotificationKind) || typeof v !== 'boolean')) {
      throw bad(`notify must map ${NOTIFICATION_KINDS.join(', ')} to true or false`);
    }
    await setNotifications(c.env.DB, me, notify as Partial<Record<NotificationKind, boolean>>);
  }

  return c.json(await settingsOf(c.env, me));
});
