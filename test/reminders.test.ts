import { describe, expect, it } from 'vitest';
import type { Task } from '../src/shared/types';
import { isDue, localNow, morningMessage } from '../src/worker/reminders';
import { formatTime, parseTime } from '../src/shared/settings';

const task = (title: string, due_date: string, assignee_id: number | null = 1) => ({ title, due_date, assignee_id }) as Task;

describe('reminders', () => {
  it('knows the local date and time in each time zone', () => {
    const now = new Date('2026-01-15T06:20:00Z');
    expect(localNow('Europe/Kyiv', now)).toEqual({ date: '2026-01-15', minutes: 8 * 60 + 20 });
    expect(localNow('America/Toronto', now)).toEqual({ date: '2026-01-15', minutes: 60 + 20 });
    expect(localNow('Pacific/Auckland', now).date).toBe('2026-01-15');
    expect(localNow('America/Los_Angeles', now).date).toBe('2026-01-14');
  });

  it('follows daylight saving time in Kyiv', () => {
    expect(localNow('Europe/Kyiv', new Date('2027-01-15T06:00:00Z')).minutes).toBe(8 * 60);
    expect(localNow('Europe/Kyiv', new Date('2027-07-15T05:00:00Z')).minutes).toBe(8 * 60);
  });

  it('sends on time and catches up for an hour, never early', () => {
    expect(isDue(480, 475)).toBe(false);
    expect(isDue(480, 480)).toBe(true);
    expect(isDue(480, 535)).toBe(true);
    expect(isDue(480, 540)).toBe(false);
  });

  it('puts times on the 5 minute grid, rounding up', () => {
    expect(parseTime('7:42')).toBe(465);
    expect(formatTime(465)).toBe('07:45');
    expect(parseTime('18:00')).toBe(1080);
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('завтра')).toBeNull();
  });

  it('lists today and overdue tasks, and marks shared ones', () => {
    const text = morningMessage([task('Сьогодні', '2026-01-15'), task('Учора', '2026-01-14', null)], '2026-01-15')!;
    expect(text).toContain('<b>На сьогодні</b>\n• Сьогодні');
    expect(text).toContain('<b>Прострочено</b>\n• Учора <i>(спільна)</i>');
  });

  it('sends nothing when nothing is due, and escapes titles', () => {
    expect(morningMessage([], '2026-01-15')).toBeNull();
    expect(morningMessage([task('<b>x</b>', '2026-01-15')], '2026-01-15')).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});
