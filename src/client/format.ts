const dayMonth = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'short' });
const weekday = new Intl.DateTimeFormat('uk', { weekday: 'long' });

/** YYYY-MM-DD in local time, `days` from today. */
export function isoDate(days = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const offset = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 10);
}

/** The next Saturday after today. */
export function weekendDate(): string {
  const day = new Date().getDay(); // 0 = Sunday, 6 = Saturday
  return isoDate(6 - day || 7);
}

export type DueBucket = 'overdue' | 'today' | 'tomorrow' | 'later' | 'none';

export function dueBucket(due: string | null): DueBucket {
  if (!due) return 'none';
  const today = isoDate();
  if (due < today) return 'overdue';
  if (due === today) return 'today';
  if (due === isoDate(1)) return 'tomorrow';
  return 'later';
}

/** "Сьогодні", "Завтра", "субота" (within a week) or "25 груд.". */
export function dueText(due: string): string {
  const bucket = dueBucket(due);
  if (bucket === 'today') return 'Сьогодні';
  if (bucket === 'tomorrow') return 'Завтра';
  const date = new Date(`${due}T12:00:00`);
  if (bucket === 'later' && due <= isoDate(6)) return weekday.format(date);
  return dayMonth.format(date);
}

export function domain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** What a card says about the links: "shop.example +2". */
export function linkSummary(links: string[]): string {
  if (!links.length) return '';
  const first = domain(links[0]!);
  return links.length > 1 ? `${first} +${links.length - 1}` : first;
}

/** The part after the domain, which tells variants in one shop apart. */
export function linkPath(url: string): string {
  try {
    const { pathname, search } = new URL(url);
    return pathname === '/' && !search ? '' : decodeURI(pathname + search);
  } catch {
    return '';
  }
}

export function greeting(hour = new Date().getHours()): string {
  if (hour < 5) return 'Доброї ночі';
  if (hour < 12) return 'Доброго ранку';
  if (hour < 18) return 'Доброго дня';
  return 'Доброго вечора';
}
