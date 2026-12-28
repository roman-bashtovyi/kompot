import { todayIn } from '../../shared/dates';
import { MAX_WISH_LINKS } from '../../shared/types';
import { announceIdea, announceTask, announceWish } from '../announce';
import type { Collection, SpaceStore } from '../data/store';
import { insertIdea, insertShopping, insertTask, insertWish, MAX_FILE_BYTES, splitShopping } from '../db';
import { filePath } from '../files';
import { linkPreview } from '../preview';
import { room } from '../room';
import { timezoneOf } from '../env';
import type { Space } from '../spaces';
import { botApi, escapeHtml, fetchFile } from '../telegram';
import { NOT_A_COMMAND_PLACE } from './messages';
import { findLinks, LINK, parseCommand, type Target } from './parse';

// Turning a bot message into a task, idea, wish or shopping items.

const TABLES: Record<Target, Collection> = { task: 'tasks', idea: 'ideas', wish: 'wishes', shopping: 'shopping' };

export interface AddContext {
  env: Env;
  space: Space;
  store: SpaceStore;
  userId: number;
  appUrl: string;
}

/**
 * Adds text to a collection, updates open apps, tells the other person, and
 * returns a confirmation for the chat (HTML).
 */
export async function addFromBot(ctx: AddContext, target: Target, text: string, photoFileId: string | null = null): Promise<string> {
  if (parseCommand(text)) return NOT_A_COMMAND_PLACE;
  const html = await insert(ctx, target, text, photoFileId);
  await room(ctx.env, ctx.space.id).changed(TABLES[target]);
  return html;
}

async function insert({ env, space, store, userId, appUrl }: AddContext, target: Target, text: string, photoFileId: string | null) {
  if (target === 'shopping') {
    const items = await insertShopping(store, splitShopping(text), userId);
    await room(env, space.id).queueShopping(space.id, userId, items.map((i) => i.id), appUrl);
    return `🛒 Додано в покупки:\n${items.map((i) => `• ${escapeHtml(i.title)}`).join('\n')}`;
  }
  if (target === 'wish') {
    const links = findLinks(text).slice(0, MAX_WISH_LINKS);
    // Without the links, and without the commas that stood between them.
    const words = text.replace(LINK, (link) => (links.includes(link) ? ' ' : link)).replace(/[ \t]+[,;]+(?=\s|$)/g, '');
    const rest = titleAndNotes(words);
    const url = links[0];
    const preview = url ? await linkPreview(url) : { title: null, image_url: null };
    // A photo sent along (usually a screenshot) wins over the page's picture.
    const photo = photoFileId ? await savePhoto(env, store, photoFileId, userId) : null;
    const title = rest.title || preview.title || (url ? new URL(url).hostname.replace(/^www\./, '') : 'Бажання з фото');
    const image = photo ?? preview.image_url;
    const wish = await insertWish(store, { owner_id: userId, title, links, price: null, images: image ? [image] : [], notes: rest.notes }, userId);
    await announceWish(env, space, wish, userId, appUrl);
    return `🎁 Додано у твій вішлист: <b>${escapeHtml(title)}</b>`;
  }
  const { title, notes } = titleAndNotes(text);
  if (target === 'idea') {
    const idea = await insertIdea(store, { title, notes, category: 'other' }, userId);
    await announceIdea(env, space, idea, userId, appUrl);
    return `💡 Додано в ідеї: <b>${escapeHtml(title)}</b>`;
  }
  const due = todayIn(timezoneOf(env));
  const task = await insertTask(store, { title, notes, assignee_id: userId, due_date: due, repeat_rule: null }, userId);
  await announceTask(env, space, task, userId, appUrl);
  return `📝 Додано в задачі на сьогодні: <b>${escapeHtml(title)}</b>`;
}

/** First line is the title, the rest goes to notes. */
function titleAndNotes(text: string) {
  const [first = '', ...rest] = text.trim().split('\n');
  return { title: first.trim().slice(0, 200), notes: rest.join('\n').trim().slice(0, 2000) };
}

/** Downloads a Telegram photo and keeps it as one of the space's pictures. */
async function savePhoto(env: Env, store: SpaceStore, fileId: string, userId: number): Promise<string | null> {
  try {
    const { file_path } = await botApi<{ file_path: string }>(env, 'getFile', { file_id: fileId });
    const res = await fetchFile(env, file_path);
    const bytes = res.ok ? await res.arrayBuffer() : null;
    if (!bytes || bytes.byteLength > MAX_FILE_BYTES) return null;
    return filePath(await store.insertFile(bytes, 'image/jpeg', userId));
  } catch (err) {
    console.warn('photo download failed', err);
    return null;
  }
}
