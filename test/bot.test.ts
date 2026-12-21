import { describe, expect, it } from 'vitest';
import { messageText, parseCommand, parseKeyword, pickPhoto, parseStart } from '../src/worker/bot/parse';
import { splitShopping } from '../src/worker/db';

describe('parseKeyword', () => {
  it('finds the keyword and the rest', () => {
    expect(parseKeyword('Ідея: сходити на каток')).toEqual({ target: 'idea', rest: 'сходити на каток' });
    expect(parseKeyword('задача купити батарейки')).toEqual({ target: 'task', rest: 'купити батарейки' });
    expect(parseKeyword('купити молоко, хліб')).toEqual({ target: 'shopping', rest: 'молоко, хліб' });
    expect(parseKeyword('бажання https://example.com/x')).toEqual({ target: 'wish', rest: 'https://example.com/x' });
  });

  it('keeps multi-line text after the keyword', () => {
    expect(parseKeyword('задача Поїздка\nвзяти намет')?.rest).toBe('Поїздка\nвзяти намет');
  });

  it('ignores text without a keyword', () => {
    expect(parseKeyword('Привіт, як справи?')).toBeNull();
    expect(parseKeyword('https://example.com')).toBeNull();
  });
});

describe('splitShopping', () => {
  it('splits by commas, semicolons and lines', () => {
    expect(splitShopping('молоко, хліб;сир\n  яйця  ,')).toEqual(['молоко', 'хліб', 'сир', 'яйця']);
  });
});

describe('messageText', () => {
  it('uses the caption of a forwarded photo', () => {
    expect(messageText({ caption: 'Гарна лампа' })).toBe('Гарна лампа');
  });

  it('adds links hidden under words', () => {
    const msg = { text: 'Ось ця куртка', entities: [{ type: 'text_link', url: 'https://shop.example/jacket' }, { type: 'bold' }] };
    expect(messageText(msg)).toBe('Ось ця куртка\nhttps://shop.example/jacket');
  });

  it("doesn't repeat a link that is already in the text", () => {
    const msg = { text: 'https://a.example/x', entities: [{ type: 'text_link', url: 'https://a.example/x' }] };
    expect(messageText(msg)).toBe('https://a.example/x');
  });
});

describe('pickPhoto', () => {
  it('takes the biggest size that fits', () => {
    const sizes = [
      { file_id: 's', file_size: 10_000 },
      { file_id: 'm', file_size: 200_000 },
      { file_id: 'xl', file_size: 3_000_000 },
    ];
    expect(pickPhoto(sizes)).toBe('m');
    expect(pickPhoto(undefined)).toBeNull();
  });
});

describe('parseStart', () => {
  it('reads invite and create links', () => {
    expect(parseStart('/start j_abcDEF12_-x')).toEqual({ kind: 'join', code: 'abcDEF12_-x' });
    expect(parseStart('/start c_0123456789abcdef')).toEqual({ kind: 'create', code: '0123456789abcdef' });
  });

  it('ignores a plain /start and anything malformed', () => {
    expect(parseStart('/start')).toBeNull();
    expect(parseStart('/start x_abcdefgh')).toBeNull();
    expect(parseStart('/start j_short')).toBeNull();
    expect(parseStart('/start j_has spaces')).toBeNull();
    expect(parseStart('задача /start j_abcdefgh')).toBeNull();
  });
});

describe('parseCommand', () => {
  it('reads commands, also mistyped or addressed to the bot', () => {
    expect(parseCommand('/newcode')).toEqual({ name: 'newcode', args: '' });
    expect(parseCommand(' /newcode. ')).toEqual({ name: 'newcode', args: '' });
    expect(parseCommand('/Reminder@kompot_bot 7:30')).toEqual({ name: 'reminder', args: '7:30' });
    expect(parseCommand('/start j_abcdefgh')).toEqual({ name: 'start', args: 'j_abcdefgh' });
  });

  it('treats anything starting with a slash as a command', () => {
    expect(parseCommand('/')).toEqual({ name: '', args: '' });
    expect(parseCommand('/ купити хліб')?.name).toBe('');
    expect(parseCommand('/щось')?.name).toBe('');
  });

  it('leaves ordinary text alone', () => {
    expect(parseCommand('купити хліб')).toBeNull();
    expect(parseCommand('https://example.com/a/b')).toBeNull();
    expect(parseCommand('бажання /newcode')).toBeNull();
  });
});
