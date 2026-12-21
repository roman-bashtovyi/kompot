import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTestHarness } from 'wrangler';

// Runs the real Worker (workerd, local D1, Durable Objects) and talks to it
// over HTTP, the way Telegram and the Mini App do.

export const BOT_TOKEN = '123456:integration-test-token';
export const WEBHOOK_SECRET = 'integration-webhook-secret';
export const ADMIN = 1;

export function startServer() {
  return createTestHarness({
    workers: [
      {
        configPath: './wrangler.jsonc',
        secrets: { BOT_TOKEN, WEBHOOK_SECRET, ADMIN_IDS: String(ADMIN), DEV_USER_ID: '' },
      },
    ],
  });
}

export type Server = ReturnType<typeof startServer>;

/** Applies migrations/*.sql in order to the local database. */
export async function migrate(db: D1Database) {
  const dir = join(process.cwd(), 'migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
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
export function client(server: Server, id: number) {
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await server.fetch(`http://localhost/api${path}`, {
      method,
      headers: { authorization: `tma ${await initData(id)}`, 'content-type': 'application/json', ...headers },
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
export async function botMessage(server: Server, id: number, text: string, secret = WEBHOOK_SECRET) {
  const res = await server.fetch('http://localhost/bot/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret },
    body: JSON.stringify({ update_id: 1, message: { message_id: 1, chat: { id, type: 'private' }, from: { id, first_name: `User ${id}` }, text } }),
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
