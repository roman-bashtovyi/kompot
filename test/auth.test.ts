import { describe, expect, it } from 'vitest';
import { validateInitData, safeEqual } from '../src/worker/auth';

const TOKEN = '123456:TEST-token';
const enc = new TextEncoder();

async function hmac(key: BufferSource, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

/** Builds initData the way Telegram does. */
async function sign(fields: Record<string, string>, token = TOKEN): Promise<string> {
  const check = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join('\n');
  const secret = await hmac(enc.encode('WebAppData'), token);
  const hash = [...new Uint8Array(await hmac(secret, check))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return new URLSearchParams({ ...fields, hash }).toString();
}

const now = 1_800_000_000;
const user = JSON.stringify({ id: 42, first_name: 'Андрій', username: 'andrii' });

describe('validateInitData', () => {
  it('accepts data signed with our token', async () => {
    const data = await sign({ auth_date: String(now), query_id: 'AAA', user });
    expect(await validateInitData(data, TOKEN, 3600, now)).toMatchObject({ id: 42, first_name: 'Андрій' });
  });

  it('rejects data signed with another token', async () => {
    const data = await sign({ auth_date: String(now), user }, '999:other');
    expect(await validateInitData(data, TOKEN, 3600, now)).toBeNull();
  });

  it('rejects tampered data', async () => {
    const data = await sign({ auth_date: String(now), user });
    const tampered = data.replace('42', '43');
    expect(await validateInitData(tampered, TOKEN, 3600, now)).toBeNull();
  });

  it('rejects expired data', async () => {
    const data = await sign({ auth_date: String(now - 7200), user });
    expect(await validateInitData(data, TOKEN, 3600, now)).toBeNull();
  });

  it('rejects data without a hash', async () => {
    expect(await validateInitData(`auth_date=${now}&user=${encodeURIComponent(user)}`, TOKEN, 3600, now)).toBeNull();
  });
});

describe('safeEqual', () => {
  it('matches only identical strings', async () => {
    expect(await safeEqual('secret-value', 'secret-value')).toBe(true);
    expect(await safeEqual('secret-value', 'secret-valuE')).toBe(false);
    expect(await safeEqual('secret', 'secret-value')).toBe(false);
    expect(await safeEqual('', 'secret')).toBe(false);
  });
});
