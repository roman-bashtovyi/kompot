import { readdirSync, readFileSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { createTestHarness } from 'wrangler';

// Runs the real Worker (workerd, local D1, Durable Objects) and talks to it
// over HTTP, the way Telegram and the Mini App do.

export const BOT_TOKEN = '123456:integration-test-token';
export const WEBHOOK_SECRET = 'integration-webhook-secret';
export const ADMIN = 1;

/** Starts the Worker. Pass vars to override wrangler.jsonc, e.g. a FakeTelegram's url. */
export function startServer(vars: Record<string, string> = {}) {
  return createTestHarness({
    workers: [
      {
        configPath: './wrangler.jsonc',
        vars,
        secrets: { BOT_TOKEN, WEBHOOK_SECRET, ADMIN_IDS: String(ADMIN), DEV_USER_ID: '' },
      },
    ],
  });
}

/** A message the Worker sent through the Bot API. */
export interface SentMessage {
  chat_id: number;
  text: string;
  parse_mode?: string;
  reply_markup?: { inline_keyboard: { text: string; web_app?: { url: string }; callback_data?: string }[][] };
}

/** The address the fake gives as the Mini App's, like the bot's menu button does. */
export const APP_URL = 'https://kompot.test/';

/**
 * A local stand-in for Telegram's Bot API (the Worker uses it through
 * TELEGRAM_API_URL). It answers the calls the app makes and records every
 * sendMessage, so tests can check who got which text.
 */
export class FakeTelegram {
  readonly sent: SentMessage[] = [];
  private http: HttpServer | null = null;
  private nextId = 1;

  async start(): Promise<string> {
    this.http = createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        if (req.url?.includes('/file/')) return void res.end('fake-photo');
        const method = req.url?.split('/').pop() ?? '';
        const body = raw ? JSON.parse(raw) : {};
        if (method === 'sendMessage') this.sent.push(body as SentMessage);
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ ok: true, result: this.answer(method) }));
      });
    });
    await new Promise<void>((resolve) => this.http!.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(this.http.address() as AddressInfo).port}`;
  }

  private answer(method: string): unknown {
    switch (method) {
      case 'sendMessage':
      case 'editMessageText':
        return { message_id: this.nextId++ };
      case 'getMe':
        return { id: 123456, is_bot: true, username: 'kompot_test_bot' };
      case 'getChatMenuButton':
        return { type: 'web_app', text: 'Компот', web_app: { url: APP_URL } };
      case 'getFile':
        return { file_path: 'photos/test.jpg' };
      default:
        return true;
    }
  }

  /** Messages sent to one chat, oldest first. */
  to(chatId: number): SentMessage[] {
    return this.sent.filter((m) => m.chat_id === chatId);
  }

  /** The texts sent to one chat, oldest first. */
  texts(chatId: number): string[] {
    return this.to(chatId).map((m) => m.text);
  }

  clear() {
    this.sent.length = 0;
  }

  close() {
    this.http?.close();
  }
}

export type Server = ReturnType<typeof startServer>;

/** Applies migrations/*.sql in order to the local database; `which` picks some of them. */
export async function migrate(db: D1Database, which: (file: string) => boolean = () => true) {
  const dir = join(process.cwd(), 'migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql') && which(f)).sort()) {
    const statements = readFileSync(join(dir, file), 'utf8')
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
      .split(/;\s*(?:\n|$)/)
      .map((s) => s.trim())
      .filter(Boolean);
    await db.batch(statements.map((sql) => db.prepare(sql)));
  }
}

const encoder = new TextEncoder();
async function hmac(key: BufferSource, data: string) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, encoder.encode(data)));
}

/** Mini App initData signed the way Telegram signs it. */
export async function initData(id: number, firstName = `User ${id}`): Promise<string> {
  const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: firstName }) });
  const check = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = await hmac(encoder.encode('WebAppData'), BOT_TOKEN);
  params.set('hash', Buffer.from(await hmac(secret, check)).toString('hex'));
  return params.toString();
}

/** An API client acting as one Telegram user. */
export function client(server: Server, id: number, firstName?: string) {
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await server.fetch(`http://localhost/api${path}`, {
      method,
      headers: { authorization: `tma ${await initData(id, firstName)}`, 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, data: text ? (JSON.parse(text) as any) : null };
  };
  return {
    get: (path: string) => call('GET', path),
    post: (path: string, body?: unknown, headers?: Record<string, string>) => call('POST', path, body, headers),
    put: (path: string, body: unknown) => call('PUT', path, body),
    delete: (path: string) => call('DELETE', path),
  };
}

/** Sends a private message to the bot as one Telegram user. */
export async function botMessage(server: Server, id: number, text: string, secret = WEBHOOK_SECRET, firstName = `User ${id}`) {
  const res = await server.fetch('http://localhost/bot/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret },
    body: JSON.stringify({ update_id: 1, message: { message_id: 1, chat: { id, type: 'private' }, from: { id, first_name: firstName }, text } }),
  });
  return res.status;
}

/** Presses an inline button under one of the bot's messages, as one Telegram user. */
export async function botButton(server: Server, id: number, data: string, firstName = `User ${id}`) {
  const res = await server.fetch('http://localhost/bot/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': WEBHOOK_SECRET },
    body: JSON.stringify({
      update_id: 2,
      callback_query: { id: 'q1', from: { id, first_name: firstName }, data, message: { message_id: 1, chat: { id, type: 'private' } } },
    }),
  });
  return res.status;
}

/** The admin starts a space and a partner joins it. Returns the space id. */
export async function createCouple(server: Server, db: D1Database, admin: number, partner: number): Promise<number> {
  await botMessage(server, admin, '/start');
  const { id, invite_code } = (await db.prepare('SELECT id, invite_code FROM spaces WHERE created_by = ?').bind(admin).first<{ id: number; invite_code: string }>())!;
  await botMessage(server, partner, `/start j_${invite_code}`);
  return id;
}

/** Messages the Worker tried to send through Telegram (they fail in tests and are logged). */
export function failedSends(server: Server, marker: string): number {
  return server.getLogs().filter((log) => log.message.includes(marker)).length;
}
