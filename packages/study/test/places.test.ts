/** Where you stopped, on two devices with a real database each. */
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncRecord } from '@bible-cli/api-schema';

type Study = typeof import('../src/index.ts');
/** A device of its own: the package keeps one database for each time it's loaded. */
async function device(db?: DatabaseSync): Promise<Study> {
  vi.resetModules();
  const s = await import('../src/index.ts');
  const { nodeDb, nodeHost } = await import('../src/node.ts');
  s.setHost(db ? { ...nodeHost(':memory:'), open: async () => nodeDb(db) } : nodeHost(':memory:'));
  await s.userDb();
  return s;
}

let phone: Study;
let laptop: Study;
let key: string;
const later = (s = 1) => vi.setSystemTime(Date.now() + s * 1000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2027, 0, 4, 9) });
  phone = await device();
  laptop = await device();
  key = phone.newKey();
});
afterEach(() => void vi.useRealTimers());

/** What's changed on one goes to the other. */
async function send(from: Study, to: Study): Promise<SyncRecord[]> {
  const all = await from.collectSync(key);
  await to.applySync(key, all);
  // and it knows that they've gone
  await from.applySync(key, all);
  return all;
}
const john = { book: 43, chapter: 3, verse: 16, translation: 'BSB' };
const romans = { book: 45, chapter: 8, verse: 12, translation: 'KJV' };
const heard = { ...john, voice: 'hays', time: 75.5 };

describe('where you stopped reading', () => {
  it('is the verse, on every device, in each book', async () => {
    await phone.keepPlace(john);
    later();
    await phone.keepPlace(romans);
    await send(phone, laptop);
    expect(await laptop.lastPlace()).toMatchObject(romans);
    expect(await laptop.lastPlace(43)).toMatchObject(john);
    expect(await laptop.lastPlace(1)).toBeNull();
  });

  it('is offered on the other device until it’s gone on from there', async () => {
    await phone.keepPlace(john);
    expect(await phone.placeElsewhere()).toBeNull();
    await send(phone, laptop);
    expect(await laptop.placeElsewhere()).toMatchObject(john);
    // going there isn't news to the phone, and it isn't offered again
    expect(await laptop.keepPlace(john)).toBe(false);
    expect(await laptop.placeElsewhere()).toBeNull();
    expect(await laptop.collectSync(key)).toEqual([]);
  });

  it('isn’t offered once you’ve said no, or read on somewhere else', async () => {
    await phone.keepPlace(john);
    await send(phone, laptop);
    await laptop.seePlace();
    expect(await laptop.placeElsewhere()).toBeNull();
    later();
    await phone.keepPlace({ ...john, verse: 20 });
    await send(phone, laptop);
    expect(await laptop.placeElsewhere()).toMatchObject({ verse: 20 });
    later();
    expect(await laptop.keepPlace(romans)).toBe(true);
    expect(await laptop.placeElsewhere()).toBeNull();
  });

  it('isn’t outdone by a window that only opened where it was', async () => {
    await laptop.keepPlace(john);
    await laptop.recordRead(43, 3, 'BSB');
    later(60);
    await phone.keepPlace(romans);
    later(60);
    // the laptop is opened again before it has heard, and stays on the page long enough to count
    expect(await laptop.keepPlace(john)).toBe(false);
    later(3600);
    await laptop.recordRead(43, 3, 'BSB');
    await send(phone, laptop);
    expect(await laptop.lastPlace()).toMatchObject(romans);
    expect(await laptop.placeElsewhere()).toMatchObject(romans);
  });

  it('comes back to the device it went out from without being offered there', async () => {
    await phone.keepPlace(john);
    const out = await phone.collectSync(key);
    await phone.applySync(key, out, undefined, true);
    expect(await phone.placeElsewhere()).toBeNull();
    // but one that was wiped, or is new, is told
    await phone.deleteAllLocalData();
    expect(await phone.lastPlace()).toBeNull();
    await phone.applySync(key, out);
    expect(await phone.placeElsewhere()).toMatchObject(john);
  });

  it('goes by the chapters read on a device that doesn’t say more', async () => {
    await laptop.keepPlace(john);
    later();
    await phone.recordRead(19, 23, 'WEB');
    await send(phone, laptop);
    expect(await laptop.lastPlace()).toMatchObject({ book: 19, chapter: 23, verse: 1, translation: 'WEB' });
    expect(await laptop.placeElsewhere()).toBeNull();
    later();
    await laptop.keepPlace({ book: 19, chapter: 24, verse: 3, translation: 'BSB' });
    expect(await laptop.lastPlace()).toMatchObject({ book: 19, chapter: 24, verse: 3 });
  });

  it('stays here while your history is paused', async () => {
    await laptop.keepPlace(john);
    await send(laptop, phone);
    later();
    await laptop.keepPlaceHere(romans);
    expect(await laptop.lastPlace()).toMatchObject(romans);
    expect(await laptop.lastPlace(43)).toMatchObject(john);
    expect(await laptop.collectSync(key)).toEqual([]);
  });

  it('says nothing to the gateway about which device it was, or what this one has seen', async () => {
    await phone.keepPlace(john);
    const [r] = await phone.collectSync(key);
    expect(r!.k).toBe('place/00000000000000000000000043');
    expect(Object.keys(phone.unlock(key, r!.k, r!.at, r!.box) as object).sort()).toEqual(['book', 'chapter', 'created_at', 'shut', 'time', 'translation', 'verse', 'voice']);
  });
});

describe('where you stopped listening', () => {
  it('goes along with you', async () => {
    expect(await phone.keepHeard(heard)).toBe(true);
    expect(await phone.keepHeard(heard)).toBe(false);
    expect(await phone.lastHeard()).toMatchObject({ ...heard, elsewhere: false, shut: false });
    await send(phone, laptop);
    expect(await laptop.lastHeard()).toMatchObject({ ...heard, elsewhere: true });
    // it isn't what you were reading
    expect(await laptop.lastPlace()).toBeNull();
    later();
    await laptop.keepHeard({ ...heard, chapter: 4, verse: 1, time: 0 });
    await send(laptop, phone);
    expect(await phone.lastHeard()).toMatchObject({ chapter: 4, verse: 1, time: 0, elsewhere: true });
  });

  it('put away on one is put away on all, until you listen again', async () => {
    await phone.keepHeard(heard);
    await send(phone, laptop);
    later();
    expect(await laptop.shutHeard()).toBe(true);
    expect(await laptop.shutHeard()).toBe(false);
    await send(laptop, phone);
    expect(await phone.lastHeard()).toMatchObject({ ...heard, shut: true });
    later();
    // at the very same moment of the recording, which is still news
    expect(await phone.keepHeard(heard)).toBe(true);
    await send(phone, laptop);
    expect(await laptop.lastHeard()).toMatchObject({ ...heard, elsewhere: true, shut: false });
  });

  it('is left alone when it can’t be read', async () => {
    const at = Date.now();
    const bad = [{ ...heard, voice: 'x y' }, { ...heard, time: -1 }, { ...heard, time: null }, { ...heard, chapter: 22 }, { ...heard, verse: 0 }, { ...heard, translation: 'NIV' }];
    for (const [i, b] of bad.entries()) await laptop.applySync(key, [{ k: `place/${laptop.HEARD_ID}`, at: at + i, box: laptop.lock(key, `place/${laptop.HEARD_ID}`, at + i, { ...b, created_at: at }) }]);
    // a book's place under another book's name
    const k = `place/${laptop.placeId(1)}`;
    await laptop.applySync(key, [{ k, at, box: laptop.lock(key, k, at, { ...john, created_at: at }) }]);
    expect(await laptop.lastHeard()).toBeNull();
    expect(await laptop.lastPlace()).toBeNull();
  });
});

describe('your reading history', () => {
  it('cleared, takes the places along, everywhere', async () => {
    await phone.keepPlace(john);
    await phone.keepHeard(heard);
    await phone.keepPlaceHere(romans);
    await send(phone, laptop);
    later();
    await phone.clearHistory();
    expect([await phone.lastPlace(), await phone.lastHeard()]).toEqual([null, null]);
    const gone = await send(phone, laptop);
    expect(gone.filter((r) => !r.k.startsWith('cleared/')).map((r) => phone.unlock(key, r.k, r.at, r.box))).toEqual([{ deleted: true }, { deleted: true }]);
    expect([await laptop.lastPlace(), await laptop.lastHeard(), await laptop.placeElsewhere()]).toEqual([null, null, null]);
    // and it starts again from there
    later();
    await laptop.keepPlace(john);
    await send(laptop, phone);
    expect(await phone.lastPlace()).toMatchObject(john);
  });

  it('cleared, takes the time each device kept along', async () => {
    const day = laptop.dayOf(Date.now());
    const spent = (book: number, heard_s = 0) => ({ day, book, read_s: 60, heard_s });
    await laptop.recordRead(43, 3, 'BSB');
    // a few seconds of listening, too short to be in the history
    await laptop.addTime([spent(43, 7), spent(45)]);
    await send(laptop, phone);
    await phone.addTime([spent(1)]);
    later();
    await phone.clearHistory();
    expect(await phone.hasTime()).toBe(false);
    // read while out of touch, which nobody has cleared
    await laptop.recordRead(1, 1, 'BSB');
    await laptop.addTime([spent(1)]);
    await send(phone, laptop);
    const year = await laptop.timeByBook(Number(day.slice(0, 4)));
    expect([year[0], year[42], year[44]]).toEqual([60, 0, 0]);
    // and it isn't cleared again by what it has heard already
    await laptop.addTime([spent(66)]);
    await send(laptop, phone);
    await send(phone, laptop);
    expect((await laptop.timeByBook(Number(day.slice(0, 4))))[65]).toBe(60);
  });

  it('loses a day’s time in a book with its last chapter, on every device', async () => {
    const day = laptop.dayOf(Date.now());
    await laptop.recordRead(43, 3, 'BSB');
    await laptop.recordRead(43, 4, 'BSB');
    await laptop.addTime([{ day, book: 43, read_s: 90, heard_s: 0 }]);
    await send(laptop, phone);
    for (const left of [true, false]) {
      later();
      await phone.deleteHistoryEntry((await phone.history())[0]!.id);
      await send(phone, laptop);
      expect(await laptop.hasTime()).toBe(left);
    }
  });

  it('forgets a chapter’s place with the last trace of the chapter', async () => {
    await phone.recordRead(43, 3, 'BSB');
    later(2 * 3600);
    await phone.recordRead(43, 3, 'BSB');
    await phone.keepPlace(john);
    await phone.keepHeard(heard);
    const [second, first] = await phone.history();
    await phone.deleteHistoryEntry(first!.id);
    expect(await phone.lastPlace()).toMatchObject(john);
    await phone.deleteHistoryEntry(second!.id);
    expect([await phone.lastPlace(), await phone.lastHeard()]).toEqual([null, null]);
  });

  it('that was erased doesn’t come back from a note of an earlier moment', async () => {
    const before = Date.now();
    await phone.keepHeard(heard);
    expect(await phone.heardErased()).toBe(0);
    await send(phone, laptop);
    later();
    await phone.clearHistory();
    expect(await phone.heardErased()).toBeGreaterThan(before);
    expect(await phone.keepHeard(heard, before)).toBe(false);
    expect(await phone.lastHeard()).toBeNull();
    // the other one hears that it was erased, too
    await send(phone, laptop);
    expect(await laptop.keepHeard(heard, before)).toBe(false);
    later();
    expect(await laptop.keepHeard(heard)).toBe(true);
    expect(await laptop.lastHeard()).toMatchObject(heard);
  });
});

/** As the last version without places left it: they and everything added since are gone. */
function asBefore(db: DatabaseSync) {
  const { user_version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  const since = ['DROP TABLE places;', 'DROP TABLE profile;', 'DROP TABLE aside_of; DROP TABLE aside; DROP TABLE erased; DROP TABLE cleared; ALTER TABLE synced DROP COLUMN base; ALTER TABLE synced DROP COLUMN words;'];
  db.exec(`${since.join(' ')} PRAGMA user_version = ${user_version - since.length};`);
}

it('a computer’s own places from before are kept, to the verse', async () => {
  const db = new DatabaseSync(':memory:');
  const old = await device(db);
  asBefore(db);
  await old.kvSet('terminalPlaces', { 43: { ...john, at: 1000 }, 45: { ...romans, at: 2000 } });
  const now = await device(db);
  expect(await now.lastPlace()).toEqual({ ...romans, at: 2000 });
  expect(await now.lastPlace(43)).toEqual({ ...john, at: 1000 });
  expect(await now.placeElsewhere()).toBeNull();
  expect(await now.kvGet('terminalPlaces')).toBeUndefined();
  expect((await now.collectSync(now.newKey())).length).toBe(2);
});

it('having none from before is fine', async () => {
  for (const value of ['null', '{}', undefined]) {
    const db = new DatabaseSync(':memory:');
    await device(db);
    asBefore(db);
    if (value) db.prepare("INSERT INTO kv (key, value) VALUES ('terminalPlaces', ?)").run(value);
    expect(await (await device(db)).lastPlace()).toBeNull();
  }
});
