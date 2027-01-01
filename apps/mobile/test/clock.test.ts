import './native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readBackup, restoreBackup } from '@/data/backup';
import { DEFAULT_SETTINGS, settings } from '@/data/settings';
import { collectStudy } from '@/data/user';
import * as user from '@/data/user';
import { BEAT, clock as shared, createClock, dayOf, IDLE } from '@/lib/clock';
import { spoken, spent, yearOf } from '@bible-cli/study';

vi.mock('@/data/packs', () => ({ TRANSLATIONS: ['BSB', 'KJV', 'WEB', 'ASV'], isInstalled: (t: string) => t === 'BSB' }));

const NOON = new Date(2026, 11, 23, 12).getTime();
const TODAY = '2026-12-23';

/** Looks at the clock every beat, the way the app does. */
function stay(clock: ReturnType<typeof createClock>, from: number, ms: number, book: number | null) {
  for (let t = from; t <= from + ms; t += BEAT) clock.look(t, book);
  return from + ms;
}

describe('the reading clock', () => {
  it('counts the time a book is open', () => {
    const clock = createClock();
    clock.touch(NOON);
    stay(clock, NOON, 60_000, 43);
    expect(clock.take()).toEqual([{ day: TODAY, book: 43, read_s: 60, heard_s: 0 }]);
    expect(clock.take()).toEqual([]);
  });

  it('gives each book its own time when the page turns to another', () => {
    const clock = createClock();
    clock.touch(NOON);
    clock.look(NOON, 1);
    clock.look(NOON + 4000, 2);
    clock.look(NOON + 5000, null);
    clock.look(NOON + 9000, null);
    expect(clock.take()).toEqual([
      { day: TODAY, book: 1, read_s: 4, heard_s: 0 },
      { day: TODAY, book: 2, read_s: 1, heard_s: 0 },
    ]);
  });

  it('counts nothing for a phone that slept', () => {
    const clock = createClock();
    clock.touch(NOON);
    clock.look(NOON, 43);
    clock.look(NOON + 3 * 3600_000, 43);
    expect(clock.take()).toEqual([]);
  });

  it('stops when nobody has touched it for a while, and starts again when somebody does', () => {
    const clock = createClock();
    clock.touch(NOON);
    const later = stay(clock, NOON, 60 * 60_000, 19);
    clock.touch(later);
    stay(clock, later, 10_000, 19);
    expect(clock.take()).toEqual([{ day: TODAY, book: 19, read_s: IDLE / 1000 + 10, heard_s: 0 }]);
  });

  it('is not fooled by a clock set back', () => {
    const clock = createClock();
    clock.touch(NOON);
    clock.look(NOON, 43);
    clock.look(NOON - 5000, 43);
    expect(clock.take()).toEqual([]);
  });

  it('keeps the part of a second for next time, and takes back what could not be written', () => {
    const clock = createClock();
    clock.hear(NOON, 45, 1600);
    const first = clock.take();
    expect(first).toEqual([{ day: TODAY, book: 45, read_s: 0, heard_s: 1 }]);
    clock.giveBack(first);
    clock.hear(NOON, 45, 400);
    expect(clock.take()).toEqual([{ day: TODAY, book: 45, read_s: 0, heard_s: 2 }]);
  });
});

describe('time on the phone', () => {
  beforeEach(async () => {
    await user.deleteAllLocalData();
    settings.set({ ...DEFAULT_SETTINGS });
  });
  const add = (book: number, read_s: number, day = TODAY) => user.addTime([{ day, book, read_s, heard_s: 0 }]);

  it('adds up by book within a year', async () => {
    await add(19, 100);
    await user.addTime([{ day: TODAY, book: 19, read_s: 20, heard_s: 30 }]);
    await add(19, 999, '2025-12-31');
    await add(66, 5, '2026-01-01');
    const all = await user.timeByBook(2026);
    expect(all[18]).toBe(150);
    expect(all[65]).toBe(5);
    expect(all.reduce((a, b) => a + b)).toBe(155);
    expect((await user.timeByBook(2025))[18]).toBe(999);
  });

  it('goes with the history when that is cleared, and with everything else', async () => {
    await add(19, 100);
    shared.hear(Date.now(), 19, 5000);
    await user.clearHistory();
    expect(await user.timeByBook(2026)).toEqual(new Array(66).fill(0));
    expect(shared.take()).toEqual([]);
    await add(19, 100);
    await user.deleteAllLocalData();
    expect(await user.timeByBook(2026)).toEqual(new Array(66).fill(0));
  });

  it('loses a book’s day with the last entry for it', async () => {
    const day = dayOf(Date.now());
    await user.recordRead(22, 1, 'BSB');
    await user.recordRead(22, 2, 'BSB');
    await add(22, 100, day);
    await add(23, 50, day);
    const [a, b] = await user.history();
    await user.deleteHistoryEntry(a!.id);
    expect((await user.timeByBook(new Date().getFullYear()))[21]).toBe(100);
    await user.deleteHistoryEntry(b!.id);
    const left = await user.timeByBook(new Date().getFullYear());
    expect([left[21], left[22]]).toEqual([0, 50]);
  });

  it('comes back from a backup once, however often it is restored', async () => {
    await add(19, 100);
    const file = JSON.stringify(await user.exportAll());
    await user.deleteAllLocalData();
    await add(19, 40);
    await restoreBackup(readBackup(file));
    await restoreBackup(readBackup(file));
    expect((await user.timeByBook(2026))[18]).toBe(100);
  });

  it('refuses days and amounts that could not have happened', () => {
    const good = { day: '2026-02-28', book: 1, read_s: 10, heard_s: 0 };
    const reading_time = [good, { ...good, day: '2026-02-30' }, { ...good, day: '2031-01-01' }, { ...good, book: 67 }, { ...good, read_s: 90_000 }, { ...good, read_s: 1.5 }, { ...good, heard_s: undefined }, { ...good, day: "x'; DROP" }];
    expect(readBackup(JSON.stringify({ format: 'bible-cli-export', version: 1, reading_time }), NOON).time).toEqual([good]);
    expect(readBackup(JSON.stringify({ format: 'bible-cli-export', version: 1 }), NOON).time).toEqual([]);
  });

  it('is never part of what goes to agents', async () => {
    await add(19, 4242);
    await user.recordRead(19, 1, 'BSB');
    expect(JSON.stringify(await collectStudy(null))).not.toMatch(/4242|read_s|reading_time/);
  });
});

describe('a year of reading', () => {
  it('names the three books with the most time, and leaves out a glance', () => {
    const s = new Array<number>(66).fill(0);
    s[18] = 39_600;
    s[42] = 4800;
    s[44] = 2700;
    s[0] = 120;
    s[1] = 59;
    const y = yearOf(2026, s);
    expect(y.top.map((b) => `${b.name} ${b.time}`)).toEqual(['Psalms 11h', 'John 1h 20m', 'Romans 45m']);
    expect(y.books).toBe(4);
    expect(y.seconds[1]).toBe(0);
  });
  it('says times the way people do', () => {
    expect([60, 3599, 3600, 5400, 35_999, 36_000].map(spent)).toEqual(['1m', '59m', '1h', '1h 30m', '9h 59m', '10h']);
    expect([60, 3600, 5460, 36_000].map(spoken)).toEqual(['1 minute', '1 hour', '1 hour 31 minutes', '10 hours']);
  });
});
