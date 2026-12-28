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

/** A link in running text; punctuation after it ("https://a.example/x, or") isn't part of it. */
export const LINK = /https?:\/\/\S*[^\s.,;!?]/g;

/** Every link in the text, once each, in the order written. */
export function findLinks(text: string): string[] {
  return [...new Set(text.match(LINK) ?? [])];
}

export interface Command {
  /** Lower case, without the slash and the bot's @username: "reminder". Empty for a lone "/". */
  name: string;
  /** Everything after it: "7:30". */
  args: string;
}

/**
 * Any text that starts with "/" is a command and never lands in a list, even
 * when it's mistyped: "/newcode.", "/Reminder@kompot_bot 7:30", "/ ".
 */
export function parseCommand(text: string): Command | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) return null;
  const match = /^\/([A-Za-z0-9_]*)(?:@\w+)?([\s\S]*)$/.exec(trimmed)!;
  // Strip punctuation glued to the name ("/newcode.") along with the spaces.
  return { name: match[1]!.toLowerCase(), args: match[2]!.replace(/^[\s.,!?;:]+/, '').trim() };
}

export type StartLink = { kind: 'join' | 'create'; code: string };

/** The parameter of a t.me/<bot>?start=<param> link: j_<code> joins a space, c_<code> starts one. */
export function parseStartParam(param: string): StartLink | null {
  const match = param.trim().match(/^([jc])_([A-Za-z0-9_-]{8,40})$/);
  if (!match) return null;
  return { kind: match[1] === 'j' ? 'join' : 'create', code: match[2]! };
}

/** The same, from the whole message: Telegram sends the link as "/start <param>". */
export function parseStart(text: string): StartLink | null {
  const command = parseCommand(text);
  return command?.name === 'start' ? parseStartParam(command.args) : null;
}
