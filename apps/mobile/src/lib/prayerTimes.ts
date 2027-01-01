/**
 * When you asked to be reminded to pray, and what each reminder says. The rules
 * live here, apart from the phone's own schedule, so they can be tested:
 *
 * - One time brings one notification. Prayers you chose the same time for come
 *   together, not one after another.
 * - One that comes every day takes one place in the phone's schedule, however
 *   long it goes on. An iPhone has 64.
 */

export interface Reminder {
  /** the time of day, as "08:00" */
  time: string;
  /** days of the week, where 0 is Sunday */
  days: number[];
}
/** By the prayer each is for, or ALL. */
export type Reminders = Record<string, Reminder>;
/** The one that's for praying at all, and not for one prayer. */
export const ALL = 'all';
export const WEEK = [0, 1, 2, 3, 4, 5, 6];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** One notification that comes round again and again. */
export interface Due {
  /** 0 is Sunday. Null is every day */
  weekday: number | null;
  time: string;
  /** the prayers it's for. None when it's only for praying at all */
  prayers: string[];
}

/** What the phone has to be told. `praying` is what you're praying for now, so one that was answered or deleted has stopped. */
export function dueFor(reminders: Reminders, praying: readonly string[]): Due[] {
  const keys = [ALL, ...praying].filter((k) => Object.hasOwn(reminders, k));
  const out: Due[] = [];
  for (const time of [...new Set(keys.map((k) => reminders[k]!.time))].sort()) {
    const on = WEEK.map((day) => keys.filter((k) => reminders[k]!.time === time && reminders[k]!.days.includes(day)));
    const due = (weekday: number | null, of: string[]) => of.length && out.push({ weekday, time, prayers: of.filter((k) => k !== ALL) });
    if (on.every((of) => of.join() === on[0]!.join())) due(null, on[0]!);
    else on.forEach((of, day) => due(day, of));
  }
  return out;
}

/** Under "Time to pray". The one for praying at all names nothing, so it's safe on a screen others can see. */
export function reminderBody(names: readonly string[]): string {
  if (!names.length) return 'Your list is here when you’re ready.';
  if (names.length > 3) return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
  return listed(names);
}

const listed = (names: readonly string[]) => [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and ');

/** "Every day", "Weekdays", "Mondays and Thursdays", "Mon, Wed and Fri", "Every day but Sunday" */
export function daysSaid(days: readonly number[]): string {
  const d = WEEK.filter((x) => days.includes(x));
  if (d.length === 7) return 'Every day';
  if (d.join() === '1,2,3,4,5') return 'Weekdays';
  if (d.join() === '0,6') return 'Weekends';
  const short = (x: number) => DAY_NAMES[x]!.slice(0, 3);
  const off = WEEK.filter((x) => !d.includes(x));
  if (off.length === 1) return `Every day but ${DAY_NAMES[off[0]!]}`;
  if (off.length === 2) return `Every day but ${listed(off.map(short))}`;
  return listed(d.map((x) => (d.length > 2 ? short(x) : `${DAY_NAMES[x]}s`)));
}
