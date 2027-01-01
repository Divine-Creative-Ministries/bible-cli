/** Days by this device's calendar, as "2026-12-23", and how they're said. A day is a day wherever you are when you look back at it, so none of this has a time in it. */
const two = (n: number) => String(n).padStart(2, '0');
/** "2026-12-23", by this device's calendar. */
export function dayOf(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Noon, so no clock change can move it to the day beside it. */
export const timeOf = (day: string): number => new Date(`${day}T12:00:00`).getTime();

/** A day there really is: not February 30. */
export function isRealDay(x: unknown): x is string {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const at = Date.parse(`${x}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === x;
}

/** "December 28", and the year once it isn't this one. */
export const dayName = (day: string, today: string, month: 'long' | 'short' = 'long'): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month, day: 'numeric', ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });

/** The same in a sentence: "today", "yesterday", "on December 28". */
export function onDay(day: string, today: string): string {
  if (day === today) return 'today';
  return day === dayOf(timeOf(today) - 86_400_000) ? 'yesterday' : `on ${dayName(day, today)}`;
}
