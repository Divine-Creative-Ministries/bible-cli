/** Writes down the time spent in each book, a little at a time. Nothing here is ever sent anywhere. */
import { clock } from '@/lib/clock';
import { settings } from './settings';
import { addTime } from './user';

/** A recording can play for hours with the phone locked, and the app may never be opened again after. */
const HEARD_MS = 30_000;
let heard = 0;

/** A recording was heard for this long. */
export function heardFor(book: number, ms: number): void {
  if (settings.get().pauseHistory) return;
  clock.hear(Date.now(), book, ms);
  heard += ms;
  if (heard >= HEARD_MS) void writeTime();
}

let writing: Promise<void> = Promise.resolve();
/** Puts what's been counted so far into the database. */
export function writeTime(): Promise<void> {
  heard = 0;
  writing = writing.then(async () => {
    const spent = clock.take();
    if (!spent.length) return;
    try {
      await addTime(spent);
    } catch {
      clock.giveBack(spent);
    }
  });
  return writing;
}
