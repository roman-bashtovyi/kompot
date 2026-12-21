import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import type { Me, User } from '../shared/types';
import { ideas } from './api/ideas';
import { shopping } from './api/shopping';
import { settings } from './api/settings';
import { tasks } from './api/tasks';
import { wishes } from './api/wishes';
import { safeEqual, validateInitData, type InitDataUser } from './auth';
import { COLLECTIONS, SpaceStore, type Collection } from './data/store';
import { MAX_FILE_BYTES } from './db';
import type { AppEnv } from './env';
import { signFileLink, verifyFileLink } from './files';
import { overLimit } from './ratelimit';
import { inviteCodeOf, partnerOf, spaceOf } from './spaces';
import { idParam } from './input';
import { handleUpdate, type Update } from './bot';
import { sendReminders } from './reminders';
import { room } from './room';
import { botApi, startLink } from './telegram';

export { Room } from './room';

const app = new Hono<AppEnv>();

// Defaults for every response from the worker (static files get theirs from public/_headers).
app.use(async (c, next) => {
  await next();
  if (c.res.status === 101) return; // A WebSocket handshake is passed through untouched.
  c.header('x-content-type-options', 'nosniff');
  c.header('referrer-policy', 'no-referrer');
  if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store');
});

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: 'Something went wrong' }, 500);
});

// ---- Telegram webhook -------------------------------------------------------

app.post('/bot/webhook', async (c) => {
  // Telegram sends back the secret we gave it in setWebhook. No secret configured: no webhook.
  const secret = c.env.WEBHOOK_SECRET;
  if (!secret || !(await safeEqual(c.req.header('x-telegram-bot-api-secret-token') ?? '', secret))) return c.body(null, 401);
  const update = await c.req.json<Update>();
  // Telegram retries a webhook that fails, so log errors instead of failing.
  try {
    // Names for notifications ("<name> додає…") and for the partner's header in the app.
    const from = update.message?.from;
    if (from) await saveUser(c.env.DB, from);
    await handleUpdate(c.env, update, new URL('/', c.req.url).toString());
  } catch (err) {
    console.error('bot update failed', err);
  }
  return c.body(null, 200);
});


// ---- Uploaded pictures ------------------------------------------------------

// <img> tags can't send our auth header, so pictures are served by signed,
// expiring links that the API hands only to members of the picture's space.
app.get('/api/files/:key', async (c) => {
  const key = c.req.param('key');
  const { e = '', s = '' } = c.req.query();
  if (!(await verifyFileLink(c.env.BOT_TOKEN, key, e, s))) return c.body(null, 404);
  const row = await c.env.DB.prepare('SELECT mime, data FROM files WHERE key = ?').bind(key).first<{ mime: string; data: ArrayBuffer | number[] }>();
  if (!row) return c.body(null, 404);
  const bytes = row.data instanceof ArrayBuffer ? row.data : new Uint8Array(row.data).buffer;
  const maxAge = Math.max(0, Number(e) - Math.floor(Date.now() / 1000));
  return c.body(bytes, 200, {
    'content-type': row.mime,
    'content-disposition': 'inline',
    'content-security-policy': "default-src 'none'; sandbox",
    'cache-control': `private, max-age=${maxAge}, immutable`,
  });
});

// ---- Mini App API -----------------------------------------------------------

/** Who is calling: validated Telegram initData, or the dev user on localhost. */
async function identify(env: Env, url: string, initData: string | null): Promise<InitDataUser | null> {
  if (initData) return validateInitData(initData, env.BOT_TOKEN);
  if (env.DEV_USER_ID && ['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
    // Local development in a normal browser (see .dev.vars.example).
    const id = Number(env.DEV_USER_ID);
    const known = await env.DB.prepare('SELECT first_name FROM users WHERE id = ?').bind(id).first<{ first_name: string }>();
    return { id, first_name: known?.first_name ?? `Dev ${id}` };
  }
  return null;
}

/** Every API call: a valid Telegram signature, within the rate limit, and a member of some space. */
const auth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('authorization') ?? '';
  const user = await identify(c.env, c.req.url, header.startsWith('tma ') ? header.slice(4) : null);
  if (!user) return c.json({ error: 'Unauthorized' }, 401);
  if (await overLimit(c.env.API_LIMITER, user.id)) return c.json({ error: 'Too many requests' }, 429);
  const space = await spaceOf(c.env.DB, user.id);
  if (!space) return c.json({ error: 'Not in a space', code: 'no_space', user_id: user.id }, 403);
  c.set('user', user);
  c.set('space', space);
  c.set('store', new SpaceStore(c.env.DB, space.id));
  await next();
});

// ---- Live updates -----------------------------------------------------------

/**
 * WebSocket into the caller's space room. Browsers can't set headers on a WebSocket,
 * so the app sends its initData as the second subprotocol (base64url):
 * `new WebSocket(url, ['kompot', token])`. Nothing secret ends up in the URL.
 */
app.get('/api/live', async (c) => {
  if (c.req.header('upgrade') !== 'websocket') return c.json({ error: 'WebSocket expected' }, 426);
  const [name, token] = (c.req.header('sec-websocket-protocol') ?? '').split(',').map((p) => p.trim());
  if (name !== 'kompot') return c.json({ error: 'Unknown protocol' }, 400);
  const user = await identify(c.env, c.req.url, token ? fromBase64Url(token) : null);
  if (!user) return c.json({ error: 'Unauthorized' }, 401);
  const space = await spaceOf(c.env.DB, user.id);
  if (!space) return c.json({ error: 'Not in a space' }, 403);
  return room(c.env, space.id).fetch(c.req.raw);
});

function fromBase64Url(token: string): string | null {
  try {
    const binary = atob(token.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder().decode(Uint8Array.from(binary, (ch) => ch.charCodeAt(0)));
  } catch {
    return null;
  }
}

const api = new Hono<AppEnv>();
api.use(auth);

// After any successful change to a collection, tell the other phone which one.
api.use(async (c, next) => {
  await next();
  const name = c.req.path.split('/')[2] as Collection;
  if (c.req.method !== 'GET' && c.res.ok && COLLECTIONS.includes(name)) {
    c.executionCtx.waitUntil(room(c.env, c.var.space.id).changed(name, c.req.header('x-client-id') ?? ''));
  }
});

api.get('/me', async (c) => {
  const me = await saveUser(c.env.DB, c.var.user);
  const otherId = partnerOf(c.var.space, me.id);
  const partner = otherId
    ? ((await c.env.DB.prepare('SELECT id, first_name, username, photo_url FROM users WHERE id = ?')
        .bind(otherId)
        .first<User>()) ?? { id: otherId, first_name: 'Партнер', username: null, photo_url: null })
    : null;
  // While the second person hasn't joined, the app offers to send them the link.
  const code = partner ? null : await inviteCodeOf(c.env.DB, c.var.space);
  const invite_link = code ? await startLink(c.env.BOT_TOKEN, `j_${code}`).catch(() => null) : null;
  return c.json({ me, partner, invite_link } satisfies Me);
});

/**
 * Profile photo of someone in the caller's space, fetched through the bot. The file URL
 * contains the bot token, so the image is streamed from here instead.
 */
api.get('/avatar/:id', async (c) => {
  const id = idParam(c.req.param('id'));
  if (!c.var.space.members.includes(id)) return c.json({ error: 'Not found' }, 404);
  try {
    const { photos } = await botApi<{ photos: { file_id: string; width: number }[][] }>(c.env.BOT_TOKEN, 'getUserProfilePhotos', {
      user_id: id,
      limit: 1,
    });
    const sizes = photos[0];
    if (!sizes?.length) return c.json({ error: 'No photo' }, 404);
    // The smallest size that is still sharp at 2x for a 40px avatar.
    const size = sizes.find((s) => s.width >= 160) ?? sizes[sizes.length - 1]!;
    const { file_path } = await botApi<{ file_path: string }>(c.env.BOT_TOKEN, 'getFile', { file_id: size.file_id });
    const image = await fetch(`https://api.telegram.org/file/bot${c.env.BOT_TOKEN}/${file_path}`);
    if (!image.ok) return c.json({ error: 'No photo' }, 404);
    return new Response(image.body, {
      headers: { 'content-type': image.headers.get('content-type') ?? 'image/jpeg', 'cache-control': 'private, max-age=21600' },
    });
  } catch {
    // Hidden by privacy settings, or never opened the bot: the app shows initials.
    return c.json({ error: 'No photo' }, 404);
  }
});

/** Upload a picture (already resized on the phone). Returns { url }. */
api.post('/files', async (c) => {
  const mime = c.req.header('content-type') ?? '';
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) return c.json({ error: 'JPEG, PNG or WebP expected' }, 415);
  // Refuse an oversized upload before reading it.
  if (Number(c.req.header('content-length') ?? 0) > MAX_FILE_BYTES) return c.json({ error: 'Picture is too large' }, 413);
  const bytes = await c.req.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > MAX_FILE_BYTES) return c.json({ error: 'Picture is too large' }, 413);
  const key = await c.var.store.insertFile(bytes, mime, c.var.user.id);
  // The app shows this link and saves it with the wish; the server stores only the path.
  return c.json({ url: await signFileLink(c.env.BOT_TOKEN, key) }, 201);
});

api.route('/tasks', tasks);
api.route('/shopping', shopping);
api.route('/wishes', wishes);
api.route('/ideas', ideas);
api.route('/settings', settings);

app.route('/api', api);

async function saveUser(db: D1Database, u: InitDataUser): Promise<User> {
  const user: User = { id: u.id, first_name: u.first_name, username: u.username ?? null, photo_url: u.photo_url ?? null };
  await db
    .prepare(
      `INSERT INTO users (id, first_name, username, photo_url, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT (id) DO UPDATE SET first_name = ?2, username = ?3, photo_url = COALESCE(?4, photo_url), updated_at = ?5`,
    )
    .bind(user.id, user.first_name, user.username, user.photo_url, Date.now())
    .run();
  return user;
}

export default {
  fetch: app.fetch,
  // Every 5 minutes: morning digests and reminders on tasks that are due now.
  scheduled: (controller, env, ctx) => ctx.waitUntil(sendReminders(env, new Date(controller.scheduledTime))),
} satisfies ExportedHandler<Env>;
