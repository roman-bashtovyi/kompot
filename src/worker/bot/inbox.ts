import { addFromBot, type AddContext } from './add';
import type { CallbackQuery, Chat, Message } from './chat';
import { NEEDS_TEXT, TARGET_NAMES } from './messages';
import { parseKeyword, type Target } from './parse';

// The bot as an inbox. A message lands where its first word says; a message
// that is only a keyword (the comment Telegram sends before a forward) sets
// where the next one goes; anything else waits for "Куди додати?" buttons.
// The inbox table is per person, not per space: it holds unsent drafts.

/** How long a lone keyword waits for the message it belongs to. */
const PENDING_MS = 2 * 60_000;
/** Unanswered "where to?" questions are cleaned up after this. */
const INBOX_KEEP_MS = 7 * 86_400_000;

export async function handleInbox(chat: Chat, ctx: AddContext, msg: Message, text: string, photo: string | null): Promise<void> {
  const db = chat.env.DB;
  const userId = chat.from.id;
  const keyword = parseKeyword(text);
  const clearPending = () => db.prepare('DELETE FROM inbox WHERE user_id = ? AND target IS NOT NULL').bind(userId).run();
  const add = (target: Target, body: string) => (target !== 'wish' && !body ? NEEDS_TEXT : addFromBot(ctx, target, body, photo));

  // Only a keyword: the next message goes there.
  if (keyword && !keyword.rest && !photo) {
    await clearPending();
    // Saved before the hint is sent, so a failed send can't lose the keyword.
    const row = await db
      .prepare('INSERT INTO inbox (user_id, text, created_at, target) VALUES (?, ?, ?, ?) RETURNING id')
      .bind(userId, '', Date.now(), keyword.target)
      .first<{ id: number }>();
    const hint = await chat.send(`Перешли або напиши, що додати в ${TARGET_NAMES[keyword.target]}.`);
    await db.prepare('UPDATE inbox SET prompt_id = ? WHERE id = ?').bind(hint.message_id, row!.id).run();
    return;
  }

  if (keyword) {
    await clearPending();
    await chat.send(await add(keyword.target, keyword.rest), [[chat.openButton()]]);
    return;
  }

  const pending = await db
    .prepare('SELECT target, prompt_id FROM inbox WHERE user_id = ? AND target IS NOT NULL AND created_at > ? ORDER BY id DESC LIMIT 1')
    .bind(userId, Date.now() - PENDING_MS)
    .first<{ target: Target; prompt_id: number | null }>();
  if (pending) {
    await clearPending();
    const html = await add(pending.target, text);
    // Turn the hint into the confirmation, so the chat stays tidy.
    if (pending.prompt_id) await chat.edit(pending.prompt_id, html, [[chat.openButton()]]);
    else await chat.send(html, [[chat.openButton()]]);
    return;
  }

  // No keyword: keep the message and ask where it goes. A photo alone can only be a wish.
  const row = await db
    .prepare('INSERT INTO inbox (user_id, text, photo_file_id, created_at) VALUES (?, ?, ?, ?) RETURNING id')
    .bind(userId, text.slice(0, 4000), photo, Date.now())
    .first<{ id: number }>();
  const button = (label: string, target: Target) => ({ text: label, callback_data: `add:${target}:${row!.id}` });
  const skip = { text: 'Не треба', callback_data: `skip:${row!.id}` };
  await chat.send(
    text ? 'Куди додати?' : 'Додати у вішлист?',
    text
      ? [[button('Задача', 'task'), button('Покупки', 'shopping')], [button('Бажання', 'wish'), button('Ідея', 'idea')], [skip]]
      : [[button('Так, у вішлист', 'wish'), skip]],
    { reply_parameters: { message_id: msg.message_id } },
  );
}

/** A press on "Куди додати?". Returns false when the button isn't an inbox button. */
export async function handleInboxChoice(chat: Chat, ctx: AddContext, query: CallbackQuery): Promise<boolean> {
  const [action, target, id] = (query.data ?? '').split(':');
  if (action !== 'add' && action !== 'skip') return false;
  const db = chat.env.DB;
  const inboxId = Number(action === 'skip' ? target : id);
  const row = await db
    .prepare('SELECT text, photo_file_id FROM inbox WHERE id = ? AND user_id = ? AND target IS NULL')
    .bind(inboxId, chat.from.id)
    .first<{ text: string; photo_file_id: string | null }>();
  await db.prepare('DELETE FROM inbox WHERE (id = ? AND user_id = ?) OR created_at < ?').bind(inboxId, chat.from.id, Date.now() - INBOX_KEEP_MS).run();

  let html = 'Гаразд, не додаю.';
  let added = false;
  if (action === 'add' && row && target && target in TARGET_NAMES) {
    if (target !== 'wish' && !row.text) {
      html = NEEDS_TEXT;
    } else {
      html = await addFromBot(ctx, target as Target, row.text, row.photo_file_id);
      added = true;
    }
  } else if (action === 'add') {
    html = 'Це повідомлення вже оброблене.';
  }
  if (query.message) await chat.edit(query.message.message_id, html, added ? [[chat.openButton()]] : undefined);
  return true;
}
