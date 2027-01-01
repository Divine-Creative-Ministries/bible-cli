/** The whole Bible on this phone, read aloud, to have with no connection. It's all of it or none: anything not here streams. */
import { Directory, File, Paths } from 'expo-file-system';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { createStore } from '@/lib/store';
import { CHAPTERS } from './bible';
import { openLine, type Line, type Now } from './line';
import { bookMinutes, chapterUrl, voiceById, VOICES, type VoiceId } from './narration';
import { downloadPack, isInstalled, PACKS, type PackId } from './packs';
import { settings } from './settings';

/** How much of a voice is here. */
export interface Whole {
  /** how many of each book's chapters are here; index 0 is Genesis */
  books: number[];
  /** in bytes */
  here: number;
  /** it was asked for, and there's more to come */
  coming: boolean;
  trouble: 'room' | 'full' | 'lost' | null;
}
const none = (): Whole => ({ books: Array.from({ length: 66 }, () => 0), here: 0, coming: false, trouble: null });
export const whole = createStore<Record<VoiceId, Whole>>({ hays: none(), david: none() });
const patch = (voice: VoiceId, p: Partial<Whole>) => whole.set((all) => ({ ...all, [voice]: { ...all[voice], ...p } }));

export const CHAPTERS_IN_ALL = CHAPTERS.length;
export const chaptersHere = (w: Whole): number => w.books.reduce((a, b) => a + b, 0);
export const allHere = (w: Whole): boolean => chaptersHere(w) >= CHAPTERS_IN_ALL;

const root = () => new Directory(Paths.document, 'audio');
const folderOf = (voice: VoiceId) => `audio/${voice}`;
const nameOf = (book: number, chapter: number) => `${book}-${chapter}`;
const fileOf = (voice: VoiceId, book: number, chapter: number) => new File(root(), voice, `${nameOf(book, chapter)}.mp3`);
const has = (f: File) => f.exists && f.size > 0;

/** The recordings were made again, louder, and one kept before that plays until the new one has come. */
const LOUDER = Date.parse('2026-12-29T23:00:00Z');

// ------------------------------------------------------------- where to play from

/** The next chapter waits here while this one finishes, so the voice carries on with the phone locked. */
const soon = () => new Directory(Paths.cache, 'listen');
const soonOf = (voice: VoiceId, book: number, chapter: number) => new File(soon(), `${voice}-${book}-${chapter}.mp3`);

/** The chapter on this phone, or where to stream it from. */
export function sourceOf(voice: VoiceId, book: number, chapter: number): string {
  for (const f of [fileOf(voice, book, chapter), soonOf(voice, book, chapter)]) if (has(f)) return f.uri;
  return chapterUrl(voice, book, chapter);
}

export async function fetchSoon(voice: VoiceId, book: number, chapter: number, playing: string): Promise<void> {
  if (sourceOf(voice, book, chapter).startsWith('file:')) return;
  soon().create({ intermediates: true, idempotent: true });
  // only the chapter being heard is still needed
  for (const f of soon().list()) if (f.uri !== playing) f.delete();
  const part = new File(soon(), `${voice}-${book}-${chapter}.part`);
  if (part.exists) part.delete();
  await File.downloadFileAsync(chapterUrl(voice, book, chapter), part);
  await part.move(soonOf(voice, book, chapter));
}

// ------------------------------------------------------------- all of it

/** What goes with a voice: the words it reads, and what's under them. */
const packsFor = (voice: VoiceId): PackId[] => [voiceById(voice).translation, 'originals', 'xref'];
/** The packs of it that aren't here. */
export const packsLeft = (voice: VoiceId): PackId[] => packsFor(voice).filter((id) => !PACKS[id].bundled && !isInstalled(id));

let sizes: Partial<Record<VoiceId, number>> = {};
/** About how much room a voice takes, in MB. */
export const audioMB = (voice: VoiceId): number => (sizes[voice] ??= Array.from({ length: 66 }, (_, i) => bookMinutes(voice, i + 1)).reduce((a, b) => a + b, 0) * voiceById(voice).perMinute);
/** How much is still to come, in MB, the packs with it. */
export function leftMB(voice: VoiceId, w: Whole): number {
  const share = w.books.reduce((sum, done, i) => sum + bookMinutes(voice, i + 1) * (1 - Math.min(1, done / (byBookNum.get(i + 1)?.chapters ?? 1))), 0);
  return share * voiceById(voice).perMinute + packsLeft(voice).reduce((sum, id) => sum + PACKS[id].sizeMB, 0);
}

/** The book you're in comes first, and the rest in their order. */
export const inOrder = (first: number): Array<{ book: number; chapter: number }> => [...CHAPTERS.filter((c) => c.book === first), ...CHAPTERS.filter((c) => c.book !== first)];

const known = (voice: string): voice is VoiceId => VOICES.some((v) => v.id === voice);
/** the packs come once something else has, so they aren't fetched over a connection the recordings wait to get off */
const withWords = new Set<VoiceId>();
const getWords = (voice: VoiceId) => {
  if (withWords.has(voice)) return;
  withWords.add(voice);
  for (const id of packsLeft(voice)) void downloadPack(id);
};

/** the chapters that are here, so one that comes while the phone is being looked through isn't counted twice */
const names: Record<VoiceId, Set<string>> = { hays: new Set(), david: new Set() };

let line: Line | null = null;
const theLine = (): Line =>
  (line ??= openLine({
    came({ voice, name, bytes }) {
      if (!known(voice) || names[voice].has(name)) return;
      names[voice].add(name);
      const book = Number(name.split('-')[0]);
      const w = whole.get()[voice];
      const next = { ...w, books: w.books.map((n, i) => (i === book - 1 ? n + 1 : n)), here: w.here + bytes, trouble: null };
      patch(voice, { ...next, coming: w.coming && !allHere(next) });
      getWords(voice);
    },
    missed({ voice, why }) {
      if (known(voice)) patch(voice, { trouble: why, ...(why === 'full' && { coming: false }) });
    },
  }));
/** What's on its way this moment. */
export const onTheLine = (): Now => theLine().now();

/** Look at what's on this phone. */
function look(voice: VoiceId): void {
  const w = none();
  names[voice].clear();
  for (const [name, bytes] of Object.entries(theLine().kept(folderOf(voice), LOUDER))) {
    const book = Number(/^(\d+)-\d+$/.exec(name)?.[1]);
    if (!(book >= 1 && book <= 66)) continue;
    names[voice].add(name);
    w.books[book - 1]! += 1;
    w.here += bytes;
  }
  patch(voice, { books: w.books, here: w.here });
}

const ask = (voice: VoiceId) => theLine().want(voice, folderOf(voice), LOUDER, inOrder(settings.get().position.book).map(({ book, chapter }) => ({ name: nameOf(book, chapter), url: chapterUrl(voice, book, chapter) })));

/** When the app starts: what's here, and going on with what was asked for. */
export function findKept(): void {
  void clearAway();
  const wanted = theLine().wanted();
  for (const { id } of VOICES) {
    look(id);
    if (!wanted.includes(id) || allHere(whole.get()[id])) continue;
    patch(id, { coming: true });
    ask(id);
  }
}

export function keepBible(voice: VoiceId): void {
  const w = whole.get()[voice];
  if (w.coming) return;
  // and some left over, for the photos and notes that come after it
  if (Paths.availableDiskSpace / 1e6 < leftMB(voice, w) + 500) return patch(voice, { trouble: 'room' });
  withWords.delete(voice);
  if (allHere(w)) return getWords(voice);
  patch(voice, { coming: true, trouble: null });
  ask(voice);
}

/** What has come stays. */
export function stopBible(voice: VoiceId): void {
  theLine().stop(voice);
  patch(voice, { coming: false, trouble: null });
}

const GONE = '-gone-';
/** Deleting a thousand files at once holds the whole app still, so they go a few at a time. What's left when the app is shut goes the next time. */
async function clearAway(): Promise<void> {
  if (!root().exists) return;
  for (const dir of root().list()) {
    if (!(dir instanceof Directory) || !dir.name.includes(GONE) || !dir.exists) continue;
    let n = 0;
    for (const f of dir.list()) {
      if (f.exists) f.delete();
      if (++n % 10 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    if (dir.exists) dir.delete();
  }
}

/** The recordings off this phone. The words stay. */
export function dropBible(voice: VoiceId): void {
  stopBible(voice);
  const dir = new Directory(root(), voice);
  // out of the way at once, so nothing plays from it or counts it
  if (dir.exists) dir.rename(`${voice}${GONE}${Date.now()}`);
  names[voice].clear();
  patch(voice, none());
  void clearAway();
}

/** Every recording off this phone. */
export function forgetKept(): void {
  for (const v of VOICES) dropBible(v.id);
}
