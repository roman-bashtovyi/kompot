// Validates Telegram Mini App initData on the server.
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app

export interface InitDataUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

const encoder = new TextEncoder();

function hmacKey(secret: BufferSource): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

/**
 * Returns the Telegram user when initData is signed with our bot token and is
 * not older than maxAgeSeconds; otherwise null. Telegram signs fresh initData
 * every time the Mini App is opened, so a day is plenty.
 */
export async function validateInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = 24 * 3600,
  nowSeconds = Date.now() / 1000,
): Promise<InitDataUser | null> {
  const params = new URLSearchParams(initData);
  const hash = hexToBytes(params.get('hash') ?? '');
  if (!hash) return null;
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const secretKey = await crypto.subtle.sign('HMAC', await hmacKey(encoder.encode('WebAppData')), encoder.encode(botToken));
  // subtle.verify compares in constant time.
  const valid = await crypto.subtle.verify('HMAC', await hmacKey(secretKey), hash, encoder.encode(dataCheckString));
  if (!valid) return null;

  const authDate = Number(params.get('auth_date'));
  if (!Number.isFinite(authDate) || nowSeconds - authDate > maxAgeSeconds) return null;

  try {
    const user = JSON.parse(params.get('user') ?? '') as InitDataUser;
    return typeof user.id === 'number' ? user : null;
  } catch {
    return null;
  }
}

/**
 * Compares two secrets in constant time: both are hashed with a throwaway key,
 * so the comparison doesn't depend on their length or on where they differ.
 */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const key = await hmacKey(crypto.getRandomValues(new Uint8Array(32)));
  const sign = async (text: string) => new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(text)));
  const [x, y] = await Promise.all([sign(a), sign(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}
