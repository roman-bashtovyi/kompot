import type { NotificationKind } from '../shared/settings';
import type { Idea, Task, Wish } from '../shared/types';
import { wantsNotification } from './settings';
import { partnerOf, type Space } from './spaces';
import { escapeHtml, sendWithAppButton } from './telegram';

// Bot messages to the other person about what one of you added.
// Present tense ("додає") keeps the texts the same whoever writes them.

async function nameOf(db: D1Database, id: number): Promise<string> {
  const row = await db.prepare('SELECT first_name FROM users WHERE id = ?').bind(id).first<{ first_name: string }>();
  return escapeHtml(row?.first_name ?? 'Партнер');
}

/**
 * Sends a message to the other person in the space, if they want this kind
 * of message (settings). Never throws: a missed notice isn't worth failing a save.
 */
export async function tellPartner(
  env: Env,
  space: Space,
  kind: NotificationKind,
  actorId: number,
  html: (name: string) => string,
  appUrl: string,
): Promise<void> {
  const partner = partnerOf(space, actorId);
  if (!partner) return;
  try {
    if (!(await wantsNotification(env.DB, partner, kind))) return;
    await sendWithAppButton(env, partner, html(await nameOf(env.DB, actorId)), appUrl);
  } catch (err) {
    // Usually means that person hasn't pressed Start in the bot yet.
    console.warn('notification failed', err);
  }
}

export function announceTask(env: Env, space: Space, task: Task, actorId: number, appUrl: string) {
  const title = `<b>${escapeHtml(task.title)}</b>`;
  return tellPartner(
    env,
    space,
    'tasks',
    actorId,
    (name) =>
      task.assignee_id === actorId
        ? `📝 ${name} записує собі задачу:\n${title}`
        : task.assignee_id === null
          ? `📝 Нова спільна задача від ${name}:\n${title}`
          : `📝 Нова задача для тебе від ${name}:\n${title}`,
    appUrl,
  );
}

export function announceWish(env: Env, space: Space, wish: Wish, actorId: number, appUrl: string) {
  const list = wish.owner_id === actorId ? 'свій вішлист' : wish.owner_id === null ? 'спільний вішлист' : 'твій вішлист';
  return tellPartner(env, space, 'wishes', actorId, (name) => `🎁 ${name} додає у ${list}:\n<b>${escapeHtml(wish.title)}</b>`, appUrl);
}

export function announceIdea(env: Env, space: Space, idea: Idea, actorId: number, appUrl: string) {
  return tellPartner(env, space, 'ideas', actorId, (name) => `💡 Нова ідея від ${name}:\n<b>${escapeHtml(idea.title)}</b>`, appUrl);
}

export function announceShopping(env: Env, space: Space, titles: string[], actorId: number, appUrl: string) {
  const list = titles.map((t) => `• ${escapeHtml(t)}`).join('\n');
  return tellPartner(env, space, 'shopping', actorId, (name) => `🛒 ${name} додає в покупки:\n${list}`, appUrl);
}
