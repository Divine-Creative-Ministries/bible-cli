/** What a year of reading adds up to. */
import { byBookNum } from '@divine-creative-ministries/bible-core';

/** Less than this in a year was a glance on the way somewhere else. */
const GLANCE = 60;

export interface YearOfReading {
  year: number;
  /** by book, Genesis first; glances are left out */
  seconds: number[];
  total: number;
  /** how many books */
  books: number;
  top: Array<{ book: number; name: string; time: string; seconds: number }>;
}

export function yearOf(year: number, byBook: readonly number[]): YearOfReading {
  const seconds = byBook.map((s) => (s >= GLANCE ? s : 0));
  const read = seconds.map((s, i) => ({ book: i + 1, seconds: s })).filter((b) => b.seconds);
  const top = [...read].sort((a, b) => b.seconds - a.seconds || a.book - b.book).slice(0, 3);
  return {
    year,
    seconds,
    total: seconds.reduce((a, b) => a + b, 0),
    books: read.length,
    top: top.map((b) => ({ ...b, name: byBookNum.get(b.book)?.name ?? '', time: spent(b.seconds) })),
  };
}

const parts = (s: number) => {
  const m = Math.floor(s / 60);
  // past ten hours nobody needs the minutes
  return m >= 600 ? [Math.floor(m / 60), 0] : [Math.floor(m / 60), m % 60];
};

/** "45m", "1h 20m", "11h" */
export function spent(s: number): string {
  const [h, m] = parts(s) as [number, number];
  return [h ? `${h}h` : '', m || !h ? `${m}m` : ''].filter(Boolean).join(' ');
}

/** "1 hour 20 minutes" */
export function spoken(s: number): string {
  const [h, m] = parts(s) as [number, number];
  const say = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  return [h ? say(h, 'hour') : '', m || !h ? say(m, 'minute') : ''].filter(Boolean).join(' ');
}

/**
 * How long each book's page is in the fan, from 0 to 1. Hours pull ahead
 * quickly, so they're softened here: the book you live in still stands tallest,
 * and the ones you visit can be seen.
 */
export function lengths(seconds: readonly number[]): number[] {
  const most = Math.max(...seconds, 1);
  return seconds.map((s) => (s ? (s / most) ** 0.6 : 0));
}
