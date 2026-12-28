// Shapes shared by the worker (API) and the Mini App.
// Timestamps are unix milliseconds. A null owner/assignee means "shared by both".

import type { RepeatRule } from './dates';

export type UserId = number;

export interface User {
  id: UserId;
  first_name: string;
  username: string | null;
  photo_url: string | null;
}

export interface Me {
  me: User;
  /** Null until the second person joins the space. */
  partner: User | null;
  /** The partner's invite link while they haven't joined yet. */
  invite_link: string | null;
}

export interface Task {
  id: number;
  title: string;
  notes: string;
  assignee_id: UserId | null;
  due_date: string | null; // YYYY-MM-DD; required when the task repeats
  repeat_rule: RepeatRule | null;
  /** "HH:MM": the bot reminds on the due date at this local time. Needs a due date. */
  remind_time: string | null;
  created_by: UserId;
  created_at: number;
  done_at: number | null;
  done_by: UserId | null;
  archived_at: number | null;
}

export interface Wish {
  id: number;
  owner_id: UserId | null;
  title: string;
  /** Where to buy it: shops or variants, in the order added. */
  links: string[];
  price: string | null;
  /** Photo links in display order; the first one is the cover. */
  images: string[];
  notes: string;
  created_by: UserId;
  created_at: number;
  done_at: number | null;
  archived_at: number | null;
}

export const IDEA_CATEGORIES = {
  trip: { label: 'Поїхати' },
  do: { label: 'Зробити' },
  food: { label: 'Скуштувати' },
  other: { label: 'Інше' },
} as const;

export type IdeaCategory = keyof typeof IDEA_CATEGORIES;

export interface Idea {
  id: number;
  title: string;
  notes: string;
  category: IdeaCategory;
  created_by: UserId;
  created_at: number;
  done_at: number | null;
  archived_at: number | null;
}

export interface ShoppingItem {
  id: number;
  title: string;
  created_by: UserId;
  created_at: number;
  done_at: number | null; // In the basket.
  archived_at: number | null;
}

export type TaskInput = Pick<Task, 'title' | 'notes' | 'assignee_id' | 'due_date' | 'repeat_rule' | 'remind_time'>;
export type ShoppingInput = Pick<ShoppingItem, 'title'>;
export type WishInput = Pick<Wish, 'owner_id' | 'title' | 'links' | 'price' | 'images' | 'notes'>;

/** How many photos one wish can have. */
export const MAX_WISH_IMAGES = 10;

/** One line of "About me": a name the person chose and its value. */
export interface AboutItem {
  name: string;
  value: string;
}

/** What each of the two has written about themselves. */
export interface About {
  mine: AboutItem[];
  partner: AboutItem[];
}

export const MAX_ABOUT_ITEMS = 30;
export const MAX_ABOUT_NAME = 40;
export const MAX_ABOUT_VALUE = 200;

/** How many links one wish can have. */
export const MAX_WISH_LINKS = 10;
export type IdeaInput = Pick<Idea, 'title' | 'notes' | 'category'>;

export interface LinkPreview {
  title: string | null;
  image_url: string | null;
}
