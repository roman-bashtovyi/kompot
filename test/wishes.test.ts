import { describe, expect, it } from 'vitest';
import { linkPath, linkSummary } from '../src/client/format';
import { linkToPreview, opensInForm, toLink } from '../src/shared/wishes';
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

describe('a typed link', () => {
  it('gets https:// when it was left out', () => {
    expect(toLink(' rozetka.com.ua/ua/p1/ ')).toBe('https://rozetka.com.ua/ua/p1/');
    expect(toLink('www.shop.example')).toBe('https://www.shop.example/');
    expect(toLink('магазин.укр/товар?id=1')).toMatch(/^https:\/\/xn--/);
    expect(toLink('http://shop.example/a')).toBe('http://shop.example/a');
  });

  it('is refused when it is not a web address', () => {
    for (const text of ['', 'куртка', 'shop', 'Куртка shop.example', 'javascript:alert(1)', 'mailto:a@shop.example', 'a@shop.example']) {
      expect(toLink(text)).toBeNull();
    }
  });
});

describe('the name and photo from a page', () => {
  it('are looked up for a new first link only', () => {
    expect(linkToPreview(['shop.example/a'], [])).toBe('https://shop.example/a');
    expect(linkToPreview(['https://shop.example/b'], ['https://shop.example/a'])).toBe('https://shop.example/b');
    expect(linkToPreview(['', 'https://shop.example/a'], ['https://shop.example/a'])).toBe('');
    expect(linkToPreview([''], [])).toBe('');
  });

  it("don't bring back a removed photo when a saved wish is opened again", () => {
    expect(linkToPreview(['https://shop.example/a', 'https://shop.example/c'], ['https://shop.example/a'])).toBe('');
  });
});
