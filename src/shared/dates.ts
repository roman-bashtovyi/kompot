// Date helpers shared by the worker and the app. Dates are YYYY-MM-DD strings.

export const REPEAT_RULES = {
  daily: 'Щодня',
  weekly: 'Щотижня',
  monthly: 'Щомісяця',
} as const;

export type RepeatRule = keyof typeof REPEAT_RULES;

/** The next date for a repeating task. Monthly keeps the day, clamped to the month's end. */
export function nextDate(date: string, rule: RepeatRule): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  if (rule === 'monthly') {
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return iso(new Date(Date.UTC(y, m, Math.min(d, lastDay))));
  }
  return iso(new Date(Date.UTC(y, m - 1, d + (rule === 'daily' ? 1 : 7))));
}

/** Today's date in a time zone, e.g. "Europe/Kyiv". */
export function todayIn(timeZone: string, now = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}
