import { describe, expect, it } from 'vitest';
import { linkPath, linkSummary } from '../src/client/format';
import { opensInForm } from '../src/shared/wishes';
import { findLinks } from '../src/worker/bot/parse';

describe('opening a wish', () => {
  it('goes straight to the form for a new one and my own', () => {
    expect(opensInForm(null, 1)).toBe(true);
    expect(opensInForm({ owner_id: 1 }, 1)).toBe(true);
  });

  it("shows my partner's and shared ones to read first", () => {
    expect(opensInForm({ owner_id: 2 }, 1)).toBe(false);
    expect(opensInForm({ owner_id: null }, 1)).toBe(false);
  });
});

describe('links on a wish', () => {
  it('are summed up on the card by the first shop and how many more', () => {
    expect(linkSummary([])).toBe('');
    expect(linkSummary(['https://www.shop.example/a'])).toBe('shop.example');
    expect(linkSummary(['https://a.example/x', 'https://b.example/y', 'https://c.example/z'])).toBe('a.example +2');
  });

  it('are told apart by the rest of the address', () => {
    expect(linkPath('https://a.example/')).toBe('');
    expect(linkPath('https://a.example/%D0%BA%D1%83%D1%80%D1%82%D0%BA%D0%B0?color=red')).toBe('/куртка?color=red');
    // A broken escape doesn't break the page.
    expect(linkPath('https://a.example/100%')).toBe('');
  });

  it('are all found in a bot message, without the punctuation around them', () => {
    expect(findLinks('Куртка https://a.example/x, або https://a.example/x?c=2.\nhttps://a.example/x')).toEqual([
      'https://a.example/x',
      'https://a.example/x?c=2',
    ]);
    expect(findLinks('без посилань')).toEqual([]);
  });
});
