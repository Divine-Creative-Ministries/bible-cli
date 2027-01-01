/**
 * Counts the time a chapter is really in front of you. The rules live here,
 * apart from the app, so they can be tested:
 *
 * - It counts between two looks at the clock, never from one long gap. A phone
 *   that slept in between owes you nothing.
 * - Without a touch for a while, nobody is reading, however bright the page is.
 * - Time goes to the day and the book it was spent in.
 */

import { dayOf, type Spent } from '@bible-cli/study';

/** Look at the clock at least this often. A longer gap means the app was asleep. */
export const BEAT = 5_000;
const ASLEEP = BEAT * 3;
/** How long a page may lie still before it stops counting. */
export const IDLE = 5 * 60_000;

export { dayOf, type Spent };

export function createClock() {
  /** milliseconds not handed over yet, by day and book */
  const owed = new Map<string, { day: string; book: number; read: number; heard: number }>();
  let open: number | null = null;
  let looked = 0;
  let touched = -Infinity;

  const add = (at: number, book: number, read: number, heard: number) => {
    const day = dayOf(at);
    const key = `${day} ${book}`;
    const was = owed.get(key) ?? { day, book, read: 0, heard: 0 };
    owed.set(key, { ...was, read: was.read + read, heard: was.heard + heard });
  };

  return {
    /** What's open from this moment on: a book, or null for anything that isn't Scripture. */
    look(now: number, book: number | null) {
      const gap = now - looked;
      if (open && gap > 0 && gap <= ASLEEP) {
        const spent = Math.min(now, touched + IDLE) - looked;
        if (spent > 0) add(looked, open, spent, 0);
      }
      open = book;
      looked = now;
    },
    touch(now: number) {
      // settle what came before by the old touch, so a long rest isn't counted by the one that ends it
      this.look(now, open);
      touched = now;
    },
    hear(now: number, book: number, ms: number) {
      if (ms > 0) add(now, book, 0, ms);
    },
    /** Whole seconds to write down. What's left over stays here for next time. */
    take(): Spent[] {
      const out: Spent[] = [];
      for (const [key, t] of owed) {
        const read_s = Math.floor(t.read / 1000);
        const heard_s = Math.floor(t.heard / 1000);
        if (read_s || heard_s) out.push({ day: t.day, book: t.book, read_s, heard_s });
        const rest = { ...t, read: t.read - read_s * 1000, heard: t.heard - heard_s * 1000 };
        if (rest.read || rest.heard) owed.set(key, rest);
        else owed.delete(key);
      }
      return out;
    },
    /** It couldn't be written down after all. */
    giveBack(spent: Spent[]) {
      for (const t of spent) {
        const key = `${t.day} ${t.book}`;
        const was = owed.get(key) ?? { day: t.day, book: t.book, read: 0, heard: 0 };
        owed.set(key, { ...was, read: was.read + t.read_s * 1000, heard: was.heard + t.heard_s * 1000 });
      }
    },
    /** Forget anything not written down yet. */
    drop() {
      owed.clear();
    },
  };
}

/** The one the app runs on. */
export const clock = createClock();
