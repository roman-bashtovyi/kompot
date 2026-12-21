import { describe, expect, it } from 'vitest';
import { fileKeyOf, signFileLink, verifyFileLink } from '../src/worker/files';

const TOKEN = '123456:TEST-token';
const KEY = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('signed picture links', () => {
  it('verifies its own links until they expire', async () => {
    const now = 1_800_000_000;
    const url = new URL(await signFileLink(TOKEN, KEY, now), 'https://x');
    const [e, s] = [url.searchParams.get('e')!, url.searchParams.get('s')!];
    expect(await verifyFileLink(TOKEN, KEY, e, s, now)).toBe(true);
    expect(await verifyFileLink(TOKEN, KEY, e, s, Number(e) + 1)).toBe(false);
    expect(await verifyFileLink('other:token', KEY, e, s, now)).toBe(false);
    expect(await verifyFileLink(TOKEN, KEY.replace('0f', '1f'), e, s, now)).toBe(false);
  });

  it('keeps a link stable for a whole day, so it can be cached', async () => {
    expect(await signFileLink(TOKEN, KEY, 1_800_000_100)).toBe(await signFileLink(TOKEN, KEY, 1_800_000_900));
  });

  it('recognises only our own picture paths', () => {
    expect(fileKeyOf(`/api/files/${KEY}`)).toBe(KEY);
    expect(fileKeyOf(`/api/files/${KEY}?e=1&s=2`)).toBe(KEY);
    expect(fileKeyOf(`https://evil.example/api/files/${KEY}`)).toBeNull();
    expect(fileKeyOf('/api/files/../secrets')).toBeNull();
  });
});
