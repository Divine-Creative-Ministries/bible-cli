/**
 * Where you stopped, the same on all of your devices: the verse you'd read to
 * in each book, and the moment you were listening to.
 *
 * Each is one record that's written over, so there are never more than a book
 * has places. The later one wins (sync.ts). It's part of your reading history:
 * nothing is written while that's paused, and clearing it clears these. Agents
 * don't see them.
 */
import type { Value } from './host.ts';
import { history, kvGet, kvSet, userDb } from './shelf.ts';

export interface Place {
  book: number;
  chapter: number;
  verse: number;
  translation: string;
}
export interface PlaceAt extends Place {
  at: number;
}
/** The moment you were listening to. */
export interface HeardAt extends PlaceAt {
  voice: string;
  /** seconds into the recording */
  time: number;
  /** from another of your devices, and you haven't gone on from it on this one */
  elsewhere: boolean;
  /** you've put it away. Listening to that chapter again still picks it up */
  shut: boolean;
}
export type Heard = Omit<HeardAt, 'at' | 'elsewhere' | 'shut'>;

/** One for each book, by its number, and one for listening. An id has to look like all the others. */
export const placeId = (book: number): string => String(book).padStart(26, '0');
export const HEARD_ID = 'HEARD'.padStart(26, '0');

type Row = PlaceAt & { id: string; voice: string | null; time: number | null; shut: 0 | 1; seen: 0 | 1 };
const COLS = 'id, book, chapter, verse, translation, voice, time, shut, seen, updated_at AS at';
const one = async (id: string): Promise<Row | null> => (await userDb()).getFirstAsync<Row>(`SELECT ${COLS} FROM places WHERE id = ? AND deleted_at IS NULL`, id);
const newest = async (book?: number): Promise<Row | null> =>
  (await userDb()).getFirstAsync<Row>(`SELECT ${COLS} FROM places WHERE id != ? AND deleted_at IS NULL ${book ? 'AND book = ?' : ''} ORDER BY updated_at DESC, id DESC LIMIT 1`, HEARD_ID, ...(book ? [book] : []));

async function write(id: string, row: Omit<Heard, 'voice' | 'time'> & { voice: string | null; time: number | null }, now = Date.now()): Promise<void> {
  const cols: Record<string, Value> = { id, book: row.book, chapter: row.chapter, verse: row.verse, translation: row.translation, voice: row.voice, time: row.time, shut: 0, seen: 1, created_at: now, updated_at: now, deleted_at: null };
  const names = Object.keys(cols);
  await (await userDb()).runAsync(
    `INSERT INTO places (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})
     ON CONFLICT (id) DO UPDATE SET ${names.filter((c) => !['id', 'created_at', 'updated_at'].includes(c)).map((c) => `${c} = excluded.${c}`).join(', ')}, updated_at = MAX(excluded.updated_at, updated_at + 1)`,
    ...Object.values(cols),
  );
}
const see = async (id: string) => (await userDb()).runAsync('UPDATE places SET seen = 1 WHERE id = ?', id);

const same = (a: Place, b: Place) => a.book === b.book && a.chapter === b.chapter && a.verse === b.verse && a.translation === b.translation;

/** While your history is paused this device still opens where you left it, and tells nobody. */
const HERE = 'placeHere';
export const keepPlaceHere = (p: Place): Promise<void> => kvSet(HERE, { book: p.book, chapter: p.chapter, verse: p.verse, translation: p.translation, at: Date.now() } satisfies PlaceAt);

/** True when that's news to your other devices. Being where you already were isn't: a window that has only opened mustn't outdo what you've read since somewhere else. */
export async function keepPlace(p: Place): Promise<boolean> {
  const last = await newest();
  if (last && same(last, p)) {
    if (!last.seen) await see(last.id);
    return false;
  }
  await write(placeId(p.book), { ...p, voice: null, time: null });
  return true;
}

/** The last thing you were reading, in this book or in any, here or on another device. */
export async function lastPlace(book?: number): Promise<PlaceAt | null> {
  const [row, here] = await Promise.all([newest(book), kvGet<PlaceAt | null>(HERE)]);
  const mine = here && (!book || here.book === book) && here.at > (row?.at ?? 0) ? here : row;
  // A device with an older version only says which chapters were read. A chapter that has a place says no more than that
  const kept = new Map((await (await userDb()).getAllAsync<Row>(`SELECT ${COLS} FROM places WHERE id != ? AND deleted_at IS NULL`, HEARD_ID)).map((r) => [r.book, r.chapter]));
  const read = (await history(200)).find((e) => (!book || e.book === book) && kept.get(e.book) !== e.chapter && !(here && here.book === e.book && here.chapter === e.chapter));
  if (read && read.read_at > (mine?.at ?? 0)) return { book: read.book, chapter: read.chapter, verse: 1, translation: read.translation, at: read.read_at };
  return mine && { book: mine.book, chapter: mine.chapter, verse: mine.verse, translation: mine.translation, at: mine.at };
}

/** Where you've read to since on another of your devices. Null once you've gone on from it here, read on somewhere else, or said no. */
export async function placeElsewhere(): Promise<PlaceAt | null> {
  const [row, here] = await Promise.all([newest(), kvGet<PlaceAt | null>(HERE)]);
  return row && !row.seen && row.at > (here?.at ?? 0) ? { book: row.book, chapter: row.chapter, verse: row.verse, translation: row.translation, at: row.at } : null;
}
/** You know about it now, so this device doesn't bring it up again. */
export async function seePlace(): Promise<void> {
  const row = await newest();
  if (row && !row.seen) await see(row.id);
}
/** Where to open. It needn't be offered as well. */
export async function takePlace(): Promise<PlaceAt | null> {
  await seePlace();
  return lastPlace();
}

/** True when that's news to your other devices. `at` is for one that's only written down now, like from a watch: it doesn't outdo what you've listened to since. */
export async function keepHeard(h: Heard, at?: number): Promise<boolean> {
  const time = Math.max(0, Math.round(h.time * 10) / 10);
  const last = await one(HEARD_ID);
  if (at !== undefined && at <= (last?.at ?? (await heardErased()))) return false;
  if (last && !last.shut && same(last, h) && last.voice === h.voice && last.time === time) {
    if (!last.seen) await see(HEARD_ID);
    return false;
  }
  await write(HEARD_ID, { ...h, time }, at);
  return true;
}
/** The last thing you were listening to, here or on another device. */
export async function lastHeard(): Promise<HeardAt | null> {
  const r = await one(HEARD_ID);
  return r && r.voice !== null && r.time !== null ? { book: r.book, chapter: r.chapter, verse: r.verse, translation: r.translation, voice: r.voice, time: r.time, at: r.at, elsewhere: !r.seen, shut: !!r.shut } : null;
}
/** When it was erased along with your history, on any device. 0 when it's there, or never was. */
export async function heardErased(): Promise<number> {
  return (await (await userDb()).getFirstAsync<{ at: number }>('SELECT updated_at AS at FROM places WHERE id = ? AND deleted_at IS NOT NULL', HEARD_ID))?.at ?? 0;
}
/** You've put it away, so none of your devices holds it out to you. True when that's news to them. */
export async function shutHeard(): Promise<boolean> {
  const r = await one(HEARD_ID);
  if (!r || r.shut) return false;
  await (await userDb()).runAsync('UPDATE places SET shut = 1, seen = 1, updated_at = MAX(?, updated_at + 1) WHERE id = ?', Date.now(), HEARD_ID);
  return true;
}
