import type { RepeatRule } from '../shared/dates';
import type { Idea, IdeaCategory, ShoppingItem, Task, Wish } from '../shared/types';
import type { SpaceStore } from './data/store';

// Inserts shared by the API and the bot.

export function insertTask(
  store: SpaceStore,
  t: {
    title: string;
    notes: string;
    assignee_id: number | null;
    due_date: string | null;
    repeat_rule: RepeatRule | null;
    remind_time?: string | null;
  },
  by: number,
) {
  const { title, notes, assignee_id, due_date, repeat_rule, remind_time = null } = t;
  return store.insert<Task>('tasks', { title, notes, assignee_id, due_date, repeat_rule, remind_time, created_by: by, created_at: Date.now() });
}

export function insertWish(
  store: SpaceStore,
  w: { owner_id: number | null; title: string; url: string | null; price: string | null; image_url: string | null; notes: string },
  by: number,
) {
  return store.insert<Wish>('wishes', { ...w, created_by: by, created_at: Date.now() });
}

export function insertIdea(store: SpaceStore, i: { title: string; notes: string; category: IdeaCategory }, by: number) {
  return store.insert<Idea>('ideas', { ...i, created_by: by, created_at: Date.now() });
}

/** "молоко, хліб\nсир" → three items. */
export function splitShopping(text: string): string[] {
  return text
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50)
    .map((s) => s.slice(0, 200));
}

export function insertShopping(store: SpaceStore, titles: string[], by: number): Promise<ShoppingItem[]> {
  const now = Date.now();
  // created_at + i keeps the typed order.
  return store.insertMany<ShoppingItem>('shopping', titles.map((title, i) => ({ title, created_by: by, created_at: now + i })));
}

export const MAX_FILE_BYTES = 1_500_000; // D1 rows are capped at 2 MB.
