import { HTTPException } from 'hono/http-exception';
import { formatTime, parseTime } from '../shared/settings';
import { MAX_ABOUT_ITEMS, MAX_ABOUT_NAME, MAX_ABOUT_VALUE, type AboutItem } from '../shared/types';
import { toLink } from '../shared/wishes';
import { filePath, fileKeyOf } from './files';

// Small, explicit validators for request bodies. Each throws a 400 on bad input.

function bad(message: string): never {
  throw new HTTPException(400, { message });
}

export async function body(req: { json(): Promise<unknown> }): Promise<Record<string, unknown>> {
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) bad('JSON object expected');
  return data as Record<string, unknown>;
}

export function requiredText(value: unknown, field: string, max: number): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) bad(`${field} is required`);
  if (text.length > max) bad(`${field} is too long`);
  return text;
}

export function optionalText(value: unknown, field: string, max: number): string | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') bad(`${field} must be a string`);
  const text = value.trim();
  if (text.length > max) bad(`${field} is too long`);
  return text || null;
}

export function optionalUrl(value: unknown, field: string): string | null {
  const text = optionalText(value, field, 2000);
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.toString();
  } catch {
    // Fall through.
  }
  bad(`${field} must be a link`);
}

/**
 * A list of picture links: pages' pictures or our uploaded files. A signed link
 * the app got from us is stored as the plain path (/api/files/<uuid>); it is
 * re-signed on the way out. Repeats are dropped, the order is kept.
 */
export function imageList(value: unknown, field: string, max: number): string[] {
  if (value == null) return [];
  if (!Array.isArray(value)) bad(`${field} must be a list of links`);
  const images = [
    ...new Set(
      value.map((item) => {
        const key = typeof item === 'string' ? fileKeyOf(item) : null;
        const link = key ? filePath(key) : optionalUrl(item, field);
        if (!link) bad(`${field} must be a list of links`);
        return link;
      }),
    ),
  ];
  if (images.length > max) bad(`${field} can have at most ${max} pictures`);
  return images;
}

/**
 * A list of web links, with or without https://; empty entries and repeats are
 * dropped, the order is kept.
 */
export function linkList(value: unknown, field: string, max: number): string[] {
  if (value == null) return [];
  if (!Array.isArray(value)) bad(`${field} must be a list of links`);
  const typed = value.map((item) => optionalText(item, field, 2000)).filter((item) => item !== null);
  const links = [...new Set(typed.map((item) => toLink(item) ?? bad(`${field} must be a list of links`)))];
  if (links.length > max) bad(`${field} can have at most ${max} links`);
  return links;
}

/** "About me" lines: each needs both a name and a value; blank lines are dropped. */
export function aboutList(value: unknown, field: string): AboutItem[] {
  if (!Array.isArray(value)) bad(`${field} must be a list`);
  const items = value.flatMap((item) => {
    if (!item || typeof item !== 'object') bad(`${field} must be a list of names and values`);
    const raw = item as Record<string, unknown>;
    const name = optionalText(raw.name, `${field}.name`, MAX_ABOUT_NAME);
    const text = optionalText(raw.value, `${field}.value`, MAX_ABOUT_VALUE);
    if (!name && !text) return [];
    if (!name || !text) bad(`${field} need both a name and a value`);
    return [{ name, value: text }];
  });
  if (items.length > MAX_ABOUT_ITEMS) bad(`${field} can have at most ${MAX_ABOUT_ITEMS} lines`);
  return items;
}

export function optionalDate(value: unknown, field: string): string | null {
  const text = optionalText(value, field, 10);
  if (text && !/^\d{4}-\d{2}-\d{2}$/.test(text)) bad(`${field} must be YYYY-MM-DD`);
  return text;
}

/** "HH:MM" on the reminder grid, or null. */
export function optionalTime(value: unknown, field: string): string | null {
  const text = optionalText(value, field, 5);
  if (!text) return null;
  const minutes = parseTime(text);
  if (minutes === null) bad(`${field} must be HH:MM`);
  return formatTime(minutes);
}

export function requiredDate(value: unknown, field: string): string {
  const date = optionalDate(value, field);
  if (!date) bad(`${field} is required`);
  return date;
}

/** Someone in the caller's space, or null for "both of us". */
export function personOrShared(value: unknown, field: string, members: number[]): number | null {
  if (value == null) return null;
  if (typeof value === 'number' && members.includes(value)) return value;
  bad(`${field} must be one of us or null`);
}

export function oneOf<T extends string>(value: unknown, field: string, options: readonly T[]): T {
  if (typeof value === 'string' && (options as readonly string[]).includes(value)) return value as T;
  bad(`${field} must be one of: ${options.join(', ')}`);
}

export function idParam(value: string | undefined): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) bad('Bad id');
  return id;
}
