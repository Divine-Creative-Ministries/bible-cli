/** Your prayers as a page shows them: the ones you're praying for, the ones that were answered, and what's said about each. */
import type { Note } from '@bible-cli/api-schema';
import { dayName, onDay } from './days.ts';

type Prayer = Pick<Note, 'id' | 'type' | 'created_at' | 'prayed' | 'answered_on' | 'answer'>;

/** The newest first of what you're praying for. It never changes places when you mark one, so the list stays where your thumb is. What was answered goes by when it was. */
export function prayersIn<N extends Prayer>(notes: readonly N[]): { open: N[]; answered: N[] } {
  const all = notes.filter((n) => n.type === 'prayer').sort((a, b) => b.created_at - a.created_at);
  return { open: all.filter((n) => !n.answered_on), answered: all.filter((n) => n.answered_on).sort((a, b) => b.answered_on!.localeCompare(a.answered_on!)) };
}

/** "Prayed today", "Prayed on December 3", or "Prayed 6 times since December 3". Null before the first time. */
export const prayedLine = (days: readonly string[] | undefined, today: string): string | null => prayedSince(days?.length ?? 0, days?.[0], today);
/** The same, when all that's known is how often it was and the first day. */
export function prayedSince(times: number, first: string | null | undefined, today: string): string | null {
  if (!times || !first) return null;
  return times === 1 ? `Prayed ${onDay(first, today)}` : `Prayed ${times} times since ${dayName(first, today)}`;
}

/** "Answered today", "Answered on December 28" */
export const answeredLine = (day: string, today: string): string => `Answered ${onDay(day, today)}`;

/** The days themselves, a month at a time with the latest first: December, the 3rd, 8th and 12th. */
export function prayedMonths(days: readonly string[], today: string): Array<{ month: string; days: number[] }> {
  const out = new Map<string, number[]>();
  for (const d of [...days].sort().reverse()) {
    const month = new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', ...(d.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });
    out.set(month, [Number(d.slice(8)), ...(out.get(month) ?? [])]);
  }
  return [...out].map(([month, of]) => ({ month, days: of }));
}
