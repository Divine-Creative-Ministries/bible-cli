/**
 * Getting from place to place. `openAt` lands on a verse and remembers where
 * you were, so looking something up never costs you your spot.
 */
import { AccessibilityInfo, Keyboard, type EmitterSubscription } from 'react-native';
import { router } from 'expo-router';
import { splitVerseId } from '@divine-creative-ministries/bible-core';
import { chapterIndex, loadChapter } from '@/data/bible';
import { settings, updateSettings } from '@/data/settings';
import { chapterName, passageName } from '@/lib/names';
import { createStore } from '@/lib/store';
import { clearSelection } from './selection';

const chapterKey = (book: number, chapter: number) => book * 1000 + chapter;

/** Where the reader should settle once the chapter is on the page. */
export interface Arrival {
  /** book * 1000 + chapter */
  chapter: number;
  /** the verses to mark, and to settle on */
  start?: number;
  end?: number;
  /** going back settles here instead, where the page was when you left */
  y?: number;
  /** tells two trips to the same verse apart */
  trip: number;
}
export const arrival = createStore<Arrival | null>(null);

/** Somewhere you left by following a verse. */
export interface Place {
  book: number;
  chapter: number;
  /** the verse you followed a link from, when there was one */
  verse?: number;
  y?: number;
  /** the verse that was at the top of the page */
  place?: number | null;
  /** pager index of the chapter you went to */
  landed: number;
}
export const trail = createStore<Place[]>([]);
const LONGEST = 20;

/** How far down each open chapter is scrolled, kept by the pages themselves. */
export const scrolledTo = new Map<number, number>();

/** When whatever was open over the tabs was last closed for a link. That can be in the middle of a note, and the note keeps itself then: `kept` is when it has. */
export const cleared: { at: number; kept: Promise<unknown> | null } = { at: 0, kept: null };

/** The keyboard, all the way down. A page that opens while it's moving would leave room for it. */
const keyboardGone = () =>
  new Promise<void>((done) => {
    const down: EmitterSubscription = Keyboard.addListener('keyboardDidHide', () => over());
    const over = () => {
      down.remove();
      done();
    };
    setTimeout(over, 700);
    Keyboard.dismiss();
  });

/** Closes whatever is open over the tabs, for something a link from another app opens. */
export async function clearTheWay(): Promise<void> {
  if (!router.canDismiss()) return;
  cleared.at = Date.now();
  cleared.kept = null;
  const typing = Keyboard.isVisible();
  router.dismissAll();
  // the same note may be about to open again, and should have in it what was just written
  await (typing ? keyboardGone() : new Promise((r) => setTimeout(r, 50)));
  await cleared.kept;
}

let trips = 0;
/** a whole chapter opens at its first line, with nothing marked */
const TOP = { y: 0 };

/** Finishes when nothing is open over the page any more, so something else can open there. */
function show(book: number, chapter: number, where: Omit<Arrival, 'chapter' | 'trip'>, place = where.start ?? null): Promise<void> {
  clearSelection();
  // ask for this one before the chapters on either side of it do
  loadChapter(settings.get().translation, book, chapter).catch(() => {}); // the page shows its own error
  arrival.set({ ...where, chapter: chapterKey(book, chapter), trip: ++trips });
  updateSettings({ position: { book, chapter }, place });
  const clear = clearTheWay();
  router.navigate('/');
  return clear;
}

/** Open the reader at a passage, from anywhere in the app. `from` is the verse whose link you followed. Wait for it before opening something over the passage. */
export function openAt(start: number, opts: { end?: number; from?: number } = {}): Promise<void> {
  const { bookNum: book, chapter: ch, verse } = splitVerseId(start);
  const chapter = Math.max(1, ch);
  const { position: here, place } = settings.get();
  const from = opts.from && Math.floor(opts.from / 1000) === chapterKey(here.book, here.chapter) ? opts.from : undefined;
  const y = scrolledTo.get(chapterKey(here.book, here.chapter));
  trail.set((t) => [...t, { ...here, verse: from, y, place, landed: chapterIndex(book, chapter) }].slice(-LONGEST));
  const there = show(book, chapter, verse ? { start, end: opts.end ?? start } : TOP);
  AccessibilityInfo.announceForAccessibility(verse ? passageName(start, opts.end ?? start) : chapterName(book, chapter));
  return there;
}

/** Open a whole chapter to read it. A fresh start, so there's nowhere to go back to. */
export function openChapter(book: number, chapter: number) {
  trail.set([]);
  void show(book, Math.max(1, chapter), TOP);
}

/** Pick up where you stopped, with the cursor beside the line. Not a trip, so there's no way back to offer. */
export function resumeAt(verse: number) {
  const { bookNum, chapter, verse: v } = splitVerseId(verse);
  trail.set([]);
  void show(bookNum, Math.max(1, chapter), v > 1 ? { start: verse, end: verse } : TOP);
}

/** The app opens on the page you left, at the verse you left it at. */
export function openWhereYouStopped() {
  const { position, place } = settings.get();
  const chapter = chapterKey(position.book, position.chapter);
  if (place && place % 1000 > 1 && Math.floor(place / 1000) === chapter) arrival.set({ chapter, start: place, end: place, trip: ++trips });
}

/** Returns false when there's nowhere to go back to. */
export function goBack(): boolean {
  const place = trail.get().at(-1);
  if (!place) return false;
  trail.set((t) => t.slice(0, -1));
  // a page that never moved has no y: that's the top, or the verse when we know it
  void show(place.book, place.chapter, { y: place.y ?? (place.verse ? undefined : 0), start: place.verse, end: place.verse }, place.place ?? place.verse ?? null);
  return true;
}

/** Finishes "Back to …" */
export function placeName(p: Place): string {
  if (p.verse) return passageName(p.verse);
  return chapterIndex(p.book, p.chapter) === p.landed ? 'where you were' : chapterName(p.book, p.chapter);
}

/** You turned the page yourself: the mark goes, and two chapters on so does the way back. */
export function wander(index: number) {
  arrival.set(null);
  const last = trail.get().at(-1);
  if (last && Math.abs(index - last.landed) > 1) trail.set([]);
}
