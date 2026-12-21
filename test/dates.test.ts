import { describe, expect, it } from 'vitest';
import { nextDate, todayIn } from '../src/shared/dates';

describe('nextDate', () => {
  it('moves daily and weekly tasks', () => {
    expect(nextDate('2026-12-31', 'daily')).toBe('2027-01-01');
    expect(nextDate('2026-12-28', 'weekly')).toBe('2027-01-04');
  });

  it('keeps the day of month, clamped to shorter months', () => {
    expect(nextDate('2026-12-15', 'monthly')).toBe('2027-01-15');
    expect(nextDate('2027-01-31', 'monthly')).toBe('2027-02-28');
    expect(nextDate('2028-01-31', 'monthly')).toBe('2028-02-29');
  });
});

describe('todayIn', () => {
  it('uses the given time zone', () => {
    const lateUtc = new Date('2026-12-20T23:30:00Z');
    expect(todayIn('UTC', lateUtc)).toBe('2026-12-20');
    expect(todayIn('Europe/Kyiv', lateUtc)).toBe('2026-12-21');
  });
});
