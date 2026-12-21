import { MAX_FILE_BYTES } from '../db';

// Pure helpers for the bot: no I/O, easy to test.

export type Target = 'task' | 'idea' | 'wish' | 'shopping';

const KEYWORDS: Record<string, Target> = {
  задача: 'task',
  задачу: 'task',
  завдання: 'task',
  зробити: 'task',
  ідея: 'idea',
  ідею: 'idea',
  бажання: 'wish',
  хочу: 'wish',
  вішлист: 'wish',
  купити: 'shopping',
  купи: 'shopping',
  покупки: 'shopping',
};

/** "Ідея: сходити на каток" → { target: 'idea', rest: 'сходити на каток' }. */
export function parseKeyword(text: string): { target: Target; rest: string } | null {
  const match = text.trim().match(/^([\p{L}']+)[\s:,.\-—–]*([\s\S]*)$/u);
  const target = match && KEYWORDS[match[1]!.toLowerCase()];
  return target ? { target, rest: match![2]!.trim() } : null;
}

export interface Entity {
  type: string;
  url?: string;
}

export interface PhotoSize {
  file_id: string;
  file_size?: number;
}

/** The biggest version of a photo that still fits our file limit. */
export function pickPhoto(sizes: PhotoSize[] | undefined): string | null {
  if (!sizes?.length) return null;
  const fitting = sizes.filter((s) => !s.file_size || s.file_size <= MAX_FILE_BYTES);
  return (fitting.at(-1) ?? sizes[0]!).file_id;
}

export interface MessageContent {
  text?: string;
  caption?: string;
  entities?: Entity[];
  caption_entities?: Entity[];
}

/**
 * Text or caption of a message (typed or forwarded), plus links hidden under
 * words ("ось ця куртка" with a link), so a forwarded product post keeps its URL.
 */
export function messageText(msg: MessageContent): string {
  const text = (msg.text ?? msg.caption ?? '').trim();
  const hidden = (msg.entities ?? msg.caption_entities ?? [])
    .filter((e) => e.type === 'text_link' && e.url && !text.includes(e.url))
    .map((e) => e.url!);
  return [text, ...new Set(hidden)].filter(Boolean).join('\n');
}

export type StartLink = { kind: 'join' | 'create'; code: string };

/**
 * The parameter of a t.me/<bot>?start=… link, which Telegram sends as
 * "/start <param>": j_<code> joins a space, c_<code> starts one.
 */
export function parseStart(text: string): StartLink | null {
  const match = text.trim().match(/^\/start(?:@\w+)?\s+([jc])_([A-Za-z0-9_-]{8,40})$/);
  if (!match) return null;
  return { kind: match[1] === 'j' ? 'join' : 'create', code: match[2]! };
}
