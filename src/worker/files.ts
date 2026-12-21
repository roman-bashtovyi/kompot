// Uploaded pictures are only shown to members of their space. An <img> tag
// can't send our auth header, so the API hands out signed links instead:
// /api/files/<key>?e=<expires>&s=<signature>. A link stays valid for one to
// two days and is the same for a whole UTC day, so the browser can cache it.

const encoder = new TextEncoder();
const DAY = 86_400;
const STORED = /^\/api\/files\/([0-9a-f-]{36})(?:\?.*)?$/;

/** The key of one of our pictures, from its stored path or a signed link; null for anything else. */
export function fileKeyOf(url: string): string | null {
  return STORED.exec(url)?.[1] ?? null;
}

export const filePath = (key: string) => `/api/files/${key}`;

async function signingKey(botToken: string): Promise<CryptoKey> {
  // Derived from the bot token, so there is no extra secret to manage.
  const base = await crypto.subtle.importKey('raw', encoder.encode(botToken), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const derived = await crypto.subtle.sign('HMAC', base, encoder.encode('kompot:file-links'));
  return crypto.subtle.importKey('raw', derived, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

const toHex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function signFileLink(botToken: string, key: string, nowSeconds = Date.now() / 1000): Promise<string> {
  const expires = (Math.floor(nowSeconds / DAY) + 2) * DAY;
  const signature = await crypto.subtle.sign('HMAC', await signingKey(botToken), encoder.encode(`${key}.${expires}`));
  return `${filePath(key)}?e=${expires}&s=${toHex(signature)}`;
}

/** True when the link was signed by us and hasn't expired. */
export async function verifyFileLink(botToken: string, key: string, expires: string, signature: string, nowSeconds = Date.now() / 1000): Promise<boolean> {
  const exp = Number(expires);
  if (!Number.isSafeInteger(exp) || exp < nowSeconds || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const bytes = Uint8Array.from(signature.match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.verify('HMAC', await signingKey(botToken), bytes, encoder.encode(`${key}.${exp}`));
}

/** Replaces our stored picture path with a signed link before a row goes to the app. */
export async function withSignedImage<T extends { image_url: string | null }>(botToken: string, row: T): Promise<T> {
  const key = row.image_url && fileKeyOf(row.image_url);
  return key ? { ...row, image_url: await signFileLink(botToken, key) } : row;
}
