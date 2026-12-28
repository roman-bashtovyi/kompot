import type { Settings } from '../shared/settings';
import type { About, AboutItem, Idea, IdeaInput, LinkPreview, Me, ShoppingInput, ShoppingItem, Task, TaskInput, Wish, WishInput } from '../shared/types';
import { tg } from './tg';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** Identifies this open app, so the live channel doesn't echo our own changes back. */
export const CLIENT_ID = crypto.randomUUID();

async function request<T>(method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-client-id': CLIENT_ID, ...extraHeaders };
  // The server checks this signature to know who we are.
  if (tg.initData) headers.authorization = `tma ${tg.initData}`;

  const res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new ApiError(res.status, String(data.error ?? res.statusText), data);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Same REST shape for every collection. */
function collection<T extends { id: number }, Input>(name: string) {
  return {
    list: () => request<T[]>('GET', `/${name}`),
    create: (input: Input) => request<T>('POST', `/${name}`, input),
    update: (id: number, input: Input) => request<T>('PUT', `/${name}/${id}`, input),
    toggle: (id: number) => request<T>('POST', `/${name}/${id}/toggle`),
    archive: (id: number) => request<T>('POST', `/${name}/${id}/archive`),
    remove: (id: number) => request<void>('DELETE', `/${name}/${id}`),
    restore: (id: number) => request<T>('POST', `/${name}/${id}/restore`),
    archiveDone: () => request<{ archived: number }>('POST', `/${name}/archive-done`),
  };
}

const avatars = new Map<number, Promise<string | null>>();

export const api = {
  me: () => request<Me>('GET', '/me'),
  /** Telegram profile photo as an object URL, or null. Fetched once per session. */
  avatar(userId: number): Promise<string | null> {
    if (!avatars.has(userId)) {
      const headers: Record<string, string> = tg.initData ? { authorization: `tma ${tg.initData}` } : {};
      avatars.set(
        userId,
        fetch(`/api/avatar/${userId}`, { headers })
          .then((res) => (res.ok ? res.blob() : null))
          .then((blob) => (blob ? URL.createObjectURL(blob) : null))
          .catch(() => null),
      );
    }
    return avatars.get(userId)!;
  },
  /** Uploads a picture and returns its URL (/api/files/…). */
  async uploadImage(blob: Blob): Promise<string> {
    const headers: Record<string, string> = { 'content-type': blob.type };
    if (tg.initData) headers.authorization = `tma ${tg.initData}`;
    const res = await fetch('/api/files', { method: 'POST', headers, body: blob });
    if (!res.ok) throw new ApiError(res.status, 'Upload failed');
    return ((await res.json()) as { url: string }).url;
  },
  settings: {
    get: () => request<Settings>('GET', '/settings'),
    /** Partial update; returns all settings as saved. */
    update: (change: { remind_at?: string | null; notify?: Partial<Settings['notify']> }) => request<Settings>('PUT', '/settings', change),
  },
  about: {
    get: () => request<About>('GET', '/about'),
    /** Replaces my own lines; returns both people's. */
    save: (items: AboutItem[]) => request<About>('PUT', '/about', { items }),
  },
  tasks: collection<Task, TaskInput>('tasks'),
  shopping: {
    ...collection<ShoppingItem, ShoppingInput>('shopping'),
    /** "молоко, хліб" adds two items. */
    add: (text: string) => request<ShoppingItem[]>('POST', '/shopping', { title: text }),
    clearDone: () => request<{ cleared: number }>('POST', '/shopping/clear-done'),
  },
  ideas: collection<Idea, IdeaInput>('ideas'),
  wishes: {
    ...collection<Wish, WishInput>('wishes'),
    preview: (url: string) => request<LinkPreview>('GET', `/wishes/preview?url=${encodeURIComponent(url)}`),
  },
};

export type Collection<T extends { id: number }, Input> = ReturnType<typeof collection<T, Input>>;
