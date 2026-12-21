import { describe, expect, it } from 'vitest';
import { newCode, partnerOf } from '../src/worker/spaces';

describe('spaces', () => {
  it('makes codes that fit a Telegram start parameter', () => {
    const codes = new Set(Array.from({ length: 200 }, newCode));
    expect(codes.size).toBe(200);
    for (const code of codes) expect(code).toMatch(/^[A-Za-z0-9_-]{16}$/);
  });

  it('finds the other person in a space', () => {
    expect(partnerOf({ id: 1, members: [10, 20] }, 10)).toBe(20);
    expect(partnerOf({ id: 1, members: [10, 20] }, 20)).toBe(10);
    expect(partnerOf({ id: 1, members: [10] }, 10)).toBeNull();
  });
});
