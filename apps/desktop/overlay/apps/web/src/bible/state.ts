/** Where you are in the window: the room you're in, the page that's open, and what's picked on it. */
import type { HighlightKey, NoteType } from '@bible-cli/api-schema';
import type { TranslationId } from '@bible-cli/scripture/packs';
import { chapterName, passageName } from '@bible-cli/scripture/names';
import { byBookNum, BOOKS } from '@divine-creative-ministries/bible-core';
import { create } from 'zustand';
import { covers } from '~/bible/place';
import { pathOf, stopName, type Stop } from './around/stops';
import { desk } from './desk';

export type Where =
  | { room: 'bible' }
  | { room: 'journal'; tab?: 'highlights' | 'notes' | 'prayers' | 'research' | 'deleted'; /** the one that's open, under Notes */ folder?: string }
  | { room: 'questions'; id?: string }
  /** all of them, or one. `day` is one you've just read, for what comes after it */
  | { room: 'plans'; id?: string; day?: number }
  /** one that's connected, or an app to connect: the empty name is all of them */
  | { room: 'agents'; id?: string; connect?: string }
  | { room: 'report'; id: string }
  /** people, places, journeys and finds, without a passage */
  | { room: 'browse'; stop: Stop }
  | { room: 'account' };
export type RoomName = Where['room'];
/** what brought somebody to the login page */
export type LoginWhy = 'in' | 'save' | 'back' | 'add';
/** a page about logging in: the ways to do it, or what's left to do after it */
export type LoginPanel = LoginWhy | 'locked' | 'recovery';
/** what the corner of the sidebar opens over the window */
export type MeOverAt = 'profile' | 'logOut' | { login: LoginPanel | 'device' };
export type SideTab = 'around' | 'links' | 'words' | 'compare' | 'notes';

export interface Spot {
  book: number;
  chapter: number;
}
interface Trip {
  start: number;
  end: number;
  /** each arrival is its own, even at the same verse */
  n: number;
}
export interface PageLook {
  size: number;
  spacing: 'compact' | 'normal' | 'airy';
  lines: boolean;
  headings: boolean;
  /** your notes: a mark on their last verse, how each one starts, or nothing */
  notes: 'marks' | 'lines' | 'hidden';
  /** the Greek or Hebrew under every verse */
  words: boolean;
  /** another version is open next to the one you read, and which one that is */
  two: boolean;
  second: TranslationId;
}
/** The version open next to `first`. Coming from a link, the first can be the one the second was. */
export const secondTo = (first: TranslationId, { two, second }: PageLook): TranslationId | null => (!two ? null : second !== first ? second : first === 'BSB' ? 'KJV' : 'BSB');
export const SIZES = [15, 17, 19, 21, 23, 26, 29, 33];
export const LEADS = { compact: 1.45, normal: 1.62, airy: 1.85 } as const;

interface State {
  ready: boolean;
  where: Where;
  spot: Spot;
  translation: TranslationId;
  /** the verse at the top of the page */
  verse: number;
  trip: Trip | null;
  past: Array<{ where: Where; spot: Spot; verse: number }>;
  picked: number[];
  /** the last one was picked in the second version */
  inSecond: boolean;
  side: SideTab | null;
  /** what's open over the passage under Around: somebody it names, then an article about them */
  around: Stop[];
  /** the verse whose words are open: the word under `off` letters in, one of them by name, or the first with this number. `greek` is the Septuagint's */
  word: { verse: number; off?: number; key?: string; strongs?: string; greek?: boolean } | null;
  /** what's being looked up from the English side, in which translation, and the word that's open from it */
  lexicon: { q: string; t?: TranslationId; word?: { strongs: string; english?: string } } | null;
  /** a verse's words in the order the English reads */
  englishOrder: boolean;
  /** its English on the page, which can be in more than one place */
  held: { verse: number; spans: ReadonlyArray<{ start: number; end: number }> } | null;
  /** what's laid over the window */
  over: null | 'books' | 'go' | MeOverAt | { note: { id?: string; start?: number; end?: number; type?: NoteType; folder?: string; question?: string; body?: string; /** the report it's about, and what it's about in it, a sentence to a line */ report?: string; quote?: string; /** with the way to share it open over it */ share?: boolean } } | { question: { verses?: number[]; answer?: string; id?: string } } | { code: 'device' | 'agent'; given?: string } | 'consent' | 'highlights' | { kind: HighlightKey } | { folder: string | 'new' } | { answered: string };
  look: PageLook;
  /** with a talk open: is the room beside it, and how much of the window does it have */
  beside: boolean;
  split: number;
  /** there's room for both */
  fits: boolean;
  /** goes up each time you go somewhere, so a talk that's in the way can make room */
  came: number;
  /** something that just happened, in a few words. `undo` is a change of an agent's that can be taken back, and `open` goes to it, or does what `does` says */
  word_: { text: string; go?: Where; open?: () => void; does?: string; undo?: string } | null;
}

export const useRoom = create<State>(() => ({
  ready: false,
  where: { room: 'bible' },
  spot: { book: 43, chapter: 1 },
  translation: 'BSB',
  verse: 1,
  trip: null,
  past: [],
  picked: [],
  inSecond: false,
  side: null,
  around: [],
  word: null,
  lexicon: null,
  englishOrder: false,
  held: null,
  over: null,
  look: { size: 3, spacing: 'normal', lines: false, headings: true, notes: 'marks', words: false, two: false, second: 'KJV' },
  beside: true,
  split: 0.56,
  fits: false,
  came: 0,
  word_: null,
}));
const get = useRoom.getState;
const set = useRoom.setState;

interface Kept {
  translation?: TranslationId;
  look?: PageLook;
  beside?: boolean;
  split?: number;
  englishOrder?: boolean;
}
let started: Promise<void> | null = null;
let opened: Spot | null = null;
/** The page is the one the window opened with, and nobody has gone anywhere yet. */
export const asOpened = (): boolean => get().spot === opened;
/** The page that's there now is the one the window opened with. */
export const openedHere = (): void => void (opened = get().spot);
// coming back to it later is going somewhere, too
useRoom.subscribe(({ spot }) => void (spot !== opened && (opened = null)));
/** Opens where you stopped, on this computer or another device. `going` when the window is on its way to another page, so that you're still told where you've read to since. */
export const start = (going = false): Promise<void> =>
  (started ??= (async () => {
    const [kept, last] = await Promise.all([desk.setting('window') as Promise<Kept | undefined>, going ? desk.lastPlace() : desk.takePlace()]);
    if (last) opened = { book: last.book, chapter: last.chapter };
    set({
      ready: true,
      ...(kept?.look ? { look: { ...get().look, ...kept.look } } : null),
      ...(kept?.beside !== undefined ? { beside: kept.beside } : null),
      ...(kept?.split ? { split: kept.split } : null),
      ...(kept?.englishOrder ? { englishOrder: true } : null),
      ...(kept?.translation ? { translation: kept.translation } : null),
      ...(last ? { spot: opened!, verse: last.verse, trip: last.verse > 1 ? { start: idOf(last.book, last.chapter, last.verse), end: 0, n: 1 } : null } : null),
    });
  })().catch((e) => {
    console.error(e);
    set({ ready: true });
  }));
/** The study has only just come from another device, and so has the place you stopped at. */
export const startAgain = (): Promise<void> => ((started = null), start());
let soon: ReturnType<typeof setTimeout>;
const keep = () => {
  clearTimeout(soon);
  soon = setTimeout(() => {
    const { translation, look, beside, split, englishOrder } = get();
    void desk.keepSetting('window', { translation, look, beside, split, englishOrder } satisfies Kept);
  }, 300);
};

export const idOf = (book: number, chapter: number, verse: number): number => book * 1e6 + chapter * 1e3 + verse;
export const spotOf = (verse: number): Spot => ({ book: Math.floor(verse / 1e6), chapter: Math.max(1, Math.floor(verse / 1e3) % 1e3) });
const which = (w: Where) => [w.room, 'id' in w ? w.id : undefined, 'connect' in w ? w.connect : undefined, 'stop' in w ? pathOf(w.stop) : undefined, 'tab' in w && w.tab === 'deleted' ? w.tab : undefined].join('\n');
const same = (a: Where, b: Where) => which(a) === which(b);
const remember = () => {
  const { where, spot, verse, past } = get();
  return [...past.slice(-40), { where, spot, verse }];
};
const cleared = { picked: [] as number[], inSecond: false, word: null, held: null, around: [] as Stop[] };

/** To another room. The one you were in is a step back. */
export function go(where: Where): void {
  const now = get();
  const came = now.came + 1;
  // a page of Browse that's open stays as far down as it was
  if (same(now.where, where)) return set({ where: where.room === 'browse' ? now.where : where, over: null, beside: true, came });
  set({ where, past: remember(), over: null, beside: true, came });
  keep();
}
/** What lies over the page is put away when it's the page you're going to. */
const seen = () => (get().side === 'around' && covers() ? { side: null } : null);
/** Opens a passage and shows where it is. */
export function openAt(first: number, last = first): void {
  const spot = spotOf(first);
  const now = get();
  const here = now.where.room === 'bible' && now.spot.book === spot.book && now.spot.chapter === spot.chapter;
  set({
    where: { room: 'bible' },
    spot,
    verse: Math.max(1, first % 1000),
    trip: { start: first % 1000 ? first : first + 1, end: first % 1000 ? last : 0, n: (now.trip?.n ?? 0) + 1 },
    past: here ? now.past : remember(),
    over: null,
    beside: true,
    came: now.came + 1,
    ...cleared,
    ...seen(),
  });
}
export const openChapter = (book: number, chapter: number): void => openAt(idOf(book, chapter, 0));
/** Back to where you were, page and verse. */
export function back(): void {
  const { past, trip, came } = get();
  const to = past.at(-1);
  if (!to) return;
  set({ where: to.where, spot: to.spot, verse: to.verse, past: past.slice(0, -1), trip: to.verse > 1 ? { start: idOf(to.spot.book, to.spot.chapter, to.verse), end: 0, n: (trip?.n ?? 0) + 1 } : null, over: null, beside: true, came: came + 1, ...cleared, ...seen() });
}
const ROOMS: Record<RoomName, string> = { bible: 'Bible', journal: 'Journal', questions: 'Questions', plans: 'Plans', agents: 'Agents', report: 'the report', account: 'Settings', browse: 'Browse' };
export const nameOf = (p: { where: Where; spot: Spot }): string => (p.where.room === 'bible' ? chapterName(p.spot.book, p.spot.chapter) : p.where.room === 'browse' ? stopName(p.where.stop) : ROOMS[p.where.room]);

/** The next chapter, on into the next book. */
export function chapterBeside({ book, chapter }: Spot, by: 1 | -1): Spot | null {
  const at = chapter + by;
  if (at >= 1 && at <= byBookNum.get(book)!.chapters) return { book, chapter: at };
  const next = byBookNum.get(book + by);
  return next ? { book: next.bookNum, chapter: by > 0 ? 1 : next.chapters } : null;
}
export function turn(by: 1 | -1): void {
  const to = chapterBeside(get().spot, by);
  if (to) set({ spot: to, verse: 1, trip: null, ...cleared });
}

export function setTranslation(translation: TranslationId): void {
  // a word that's open is a word of the verse, whichever page it's beside. Letters counted on the old page aren't
  const { word, look, translation: was } = get();
  set({
    translation,
    held: null,
    inSecond: false,
    // the two change places when it's the second one you asked for
    ...(translation === secondTo(was, look) ? { look: { ...look, second: was } } : null),
    ...(word?.off !== undefined ? { word: { verse: word.verse } } : null),
  });
  keep();
}
export function setLook(p: Partial<PageLook>): void {
  set({ look: { ...get().look, ...p } });
  keep();
}
export function setBeside(beside: boolean): void {
  set({ beside });
  keep();
}
export function setSplit(split: number): void {
  set({ split: Math.min(0.74, Math.max(0.3, split)) });
  keep();
}
export function setEnglishOrder(englishOrder: boolean): void {
  set({ englishOrder });
  keep();
}
/** Looks a word up, beside whatever page is open. */
export function lookUp(q: string, word?: { strongs: string; english?: string }): void {
  if (get().where.room !== 'bible') go({ room: 'bible' });
  set({ side: 'words', word: null, held: null, over: null, lexicon: { q, ...(word ? { word } : null) } });
}
/** Shows a verse on the page, and its words beside it. */
export function openWords(word: NonNullable<State['word']>): void {
  openAt(word.verse);
  set({ side: 'words', word });
}
export function lay(over: State['over']): void {
  set({ over });
}
export function showSide(side: SideTab | null): void {
  set(side === 'words' ? { side } : { side, word: null, held: null, around: [] });
}
/** Opens somebody, a place or whatever else a passage leads to, over what's around the passage. A word that led here is still open under Words. */
export function goAround(stop: Stop): void {
  const { side, around } = get();
  set({ side: 'around', around: side === 'around' ? [...around, stop] : [stop], held: null });
}
export const backAround = (): void => set({ around: get().around.slice(0, -1) });
/** Reads a passage where it is, and what's open beside the page stays. */
export function readBeside(first: number, last = first): void {
  const { around } = get();
  openAt(first, last);
  set({ around });
}
/** A passage, with what's around it beside the page. */
export function lookAround(first: number, last = first): void {
  openAt(first, last);
  set({ side: 'around', around: [{ at: 'verses', verses: { start: first, end: last } }] });
}
export function tell(text: string, where?: Where): void {
  set({ word_: { text, ...(where ? { go: where } : null) } });
}

/** Picks verses the way files are picked: one adds to the ones you have, Shift takes everything between. */
export function pick(verse: number, through: boolean, all: readonly number[], inSecond = false): void {
  const { picked } = get();
  // what's said about a word is put down, so the side goes on to these
  const put = (picked: number[]) => set({ ...cleared, lexicon: null, picked, inSecond });
  if (through && picked.length) {
    // by number, because the first one can be a verse only the other version has
    const [a, z] = [picked[0]!, verse].sort((x, y) => x - y) as [number, number];
    return put([...new Set([picked[0]!, ...all.filter((v) => v >= a && v <= z)])].sort((x, y) => x - y));
  }
  put(picked.includes(verse) ? picked.filter((v) => v !== verse) : [...picked, verse].sort((a, b) => a - b));
}
export const pickAll = (picked: number[]): void => set(picked.length ? { ...cleared, picked } : { picked });

/** Picked verses as runs of neighbors: 5, 6, 7, 10 is 5–7 and 10. */
export function spans(verses: readonly number[]): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  for (const v of verses) {
    const last = out.at(-1);
    if (last && v === last.end + 1) last.end = v;
    else out.push({ start: v, end: v });
  }
  return out;
}
export function pickedName(verses: readonly number[]): string {
  const [first, ...rest] = spans(verses);
  if (!first) return '';
  return passageName(first.start, first.end) + rest.map((s) => `, ${s.start % 1000}${s.end > s.start ? `–${s.end % 1000}` : ''}`).join('');
}
export const bookCount = BOOKS.length;
