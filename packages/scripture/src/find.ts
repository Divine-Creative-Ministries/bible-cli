/**
 * Finding a verse by what you remember of it: "the man who climbed a tree to
 * see Jesus", "don't worry about tomorrow", a quote with half the words wrong.
 *
 * The Bible doesn't change, so all of the understanding is worked out ahead of
 * time (tools/search). The pack lists, for every word somebody might type, the
 * verses it points to and how strongly. Searching is adding those up. There is
 * no model on the device, nothing is sent anywhere, and it takes a few
 * milliseconds.
 */
import { BOOKS } from '@divine-creative-ministries/bible-core';
import { openPack, type PackDb, type TranslationId } from './packs.ts';
import { versesAsPrinted } from './printed.ts';

export interface Match {
  verse_id: number;
  text: string;
  /** the title over that part of the chapter, or '' */
  title: string;
  /** where the words that were typed are in `text`, in whatever form it has them: [start, end) */
  said: Array<[number, number]>;
  /** near enough to the best one to be what was meant */
  likely: boolean;
}

interface Points {
  /** places in `ids` */
  at: Uint16Array;
  /** how strongly, 1 to 255 */
  by: Uint8Array;
}

interface Index {
  db: PackDb;
  ids: Uint32Array;
  /** which titled part of a chapter each verse is in; one answer is given for each */
  part: Uint16Array;
  titles: string[];
  /** every word that points anywhere → its entry in `points`. Forms of a word share one. */
  words: Map<string, number>;
  /** the same words in order, for finishing the one being typed */
  sorted: string[];
  points: Map<number, Points>;
  /** one number for each verse, kept to add into */
  sums: Float32Array;
}

const whole = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

async function load(): Promise<Index> {
  const db = await openPack('search');
  const rows = await db.getAllAsync<{ name: string; data: Uint8Array | string }>('SELECT name, data FROM lists');
  const list = new Map(rows.map((r) => [r.name, r.data]));
  const words = new Map<string, number>();
  const sorted: string[] = [];
  // one line for each entry: its number is the line, and the words on it share it
  (list.get('words') as string).split('\n').forEach((line, i) => {
    for (const w of line.split(' ')) {
      words.set(w, i);
      sorted.push(w);
    }
  });
  const ids = new Uint32Array(whole(list.get('verses') as Uint8Array));
  return {
    db,
    ids,
    part: new Uint16Array(whole(list.get('parts') as Uint8Array)),
    titles: (list.get('titles') as string).split('\n'),
    words,
    sorted: sorted.sort(),
    points: new Map(),
    sums: new Float32Array(ids.length),
  };
}

let index: Promise<Index> | null = null;
/** Opens the index. Calling this as a search screen appears means the first letter doesn't wait for it. */
export function readyToFind(): Promise<Index> {
  if (!index) {
    index = load();
    index.catch(() => (index = null));
  }
  return index;
}
/** For tests, which use more than one. */
export const forgetIndex = () => void (index = null);

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = '. . twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
/** 5000 → five thousand */
export function inWords(n: number): string[] {
  if (n < 20) return [ONES[n]!];
  if (n < 100) return [TENS[Math.floor(n / 10)]!, ...(n % 10 ? inWords(n % 10) : [])];
  if (n < 1000) return [...inWords(Math.floor(n / 100)), 'hundred', ...(n % 100 ? inWords(n % 100) : [])];
  return n < 1_000_000 ? [...inWords(Math.floor(n / 1000)), 'thousand', ...(n % 1000 ? inWords(n % 1000) : [])] : [];
}

/** The words typed, the way the index spells them: small letters, no accents, no apostrophes. */
export const plainWords = (q: string): string[] =>
  q
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/[’‘`]/g, "'")
    .replace(/'s\b/g, '')
    .replace(/'/g, '')
    .match(/[a-z0-9]+/g) ?? [];

/** Words about searching, not about the verse. The index leaves them out: NOISE in tools/search/build.py. */
const ABOUT_SEARCHING = new Set('verse verses bible scripture scriptures passage passages chapter chapters quote quotes'.split(' '));
const words = (s: string) => new Set(s.split(' '));
const OPENERS = words('is are does did doesnt didnt isnt i im hey ok okay so um uh whats what wheres where which who find show looking trying is theres there the that a this some bible verse verses scripture passage story quote');
const ASKING = words('doesnt didnt isnt i im me hey ok okay so um uh kind kinda sort of vaguely remember think thinking heard trying to find looking for show know whats what wheres where which is was are theres there does do did the that this a an some one it in from bible verse verses scripture scriptures passage passages chapter part story quote say says said talk talks');
/** These only ask when one of `JOINING` comes next: "the part where", but not "part the sea". */
const MAYBE = words('part story one say says said talk talks');
const JOINING = words('where when about that with in from how like');

/** Takes off the asking: "what's that verse about being anxious for nothing" → being anxious for nothing */
export function withoutAsking(all: string[]): string[] {
  if (!OPENERS.has(all[0] ?? '')) return all;
  let from = 0;
  for (let i = 0; i < all.length && ASKING.has(all[i]!); i++) {
    const w = all[i]!;
    const next = all[i + 1] ?? '';
    if (ABOUT_SEARCHING.has(w) || (MAYBE.has(w) && (JOINING.has(next) || (w === 'story' && next === 'of')))) from = i + 1;
  }
  if (!from) return all;
  while (JOINING.has(all[from]!) || ['of', 'for', 'say', 'says', 'said', 'saying', 'talks', 'goes', 'is', 'it'].includes(all[from]!)) from++;
  return from < all.length ? all.slice(from) : all;
}

/** Each book's name as it's typed, without its number, and the books that share it. */
const BOOK_NAMES = new Map<string, number[]>();
for (const b of BOOKS) {
  const name = plainWords(b.name).filter((w) => !/^\d$/.test(w)).join(' ');
  for (const n of name === 'psalms' ? ['psalms', 'psalm'] : [name]) BOOK_NAMES.set(n, [...(BOOK_NAMES.get(n) ?? []), b.bookNum]);
}
/** Where somebody says it is: "that part in Romans where…", "Psalm 23 shepherd". */
export function placeNamed(all: string[]): { books: number[]; chapter?: number; rest: string[] } {
  for (let i = 0; i < all.length; i++) {
    const books = BOOK_NAMES.get(all[i]!);
    if (!books) continue;
    let from = /^(1|2|3|first|second|third|1st|2nd|3rd)$/.test(all[i - 1] ?? '') ? i - 1 : i;
    const chapter = /^\d{1,3}$/.test(all[i + 1] ?? '') ? Number(all[i + 1]) : undefined;
    const before = all[from - 1] ?? '';
    // Mark, Job and Ruth are people too, and "from John the Baptist" is about him
    const said = ['in', 'from'].includes(before) || (before === 'of' && ['book', 'gospel', 'letter'].includes(all[from - 2] ?? ''));
    if (!chapter && (!said || all[i + 1] === 'the')) continue;
    if (said) from--;
    const rest = [...all.slice(0, from), ...all.slice(i + (chapter ? 2 : 1))];
    if (rest.length) return { books, chapter, rest };
  }
  return { books: [], rest: all };
}

/** How many letters apart two words are, counting two swapped letters as one. Stops caring past `most`. */
export function lettersApart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      row.push(d);
      if (d < least) least = d;
    }
    if (least > most) return most + 1;
    before = last;
    last = row;
  }
  return last[b.length]!;
}

/** The known words nearest to one that isn't: "philipians" → philippians. */
function nearest(ix: Index, word: string): string[] {
  const most = word.length < 4 ? 0 : word.length < 7 ? 1 : 2;
  let best = most;
  let found: string[] = [];
  if (!most) return found;
  for (const w of ix.sorted) {
    // a slip is rarely in the first letter
    if (w[0] !== word[0] || Math.abs(w.length - word.length) > best) continue;
    const d = lettersApart(word, w, best);
    if (d > best) continue;
    if (d < best) found = [];
    best = d;
    found.push(w);
  }
  return found.slice(0, 4);
}

/** Known words that start with what's typed so far. */
function finishing(ix: Index, start: string): string[] {
  let lo = 0;
  let hi = ix.sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ix.sorted[mid]! < start) lo = mid + 1;
    else hi = mid;
  }
  const out: string[] = [];
  while (lo < ix.sorted.length && out.length < 24 && ix.sorted[lo]!.startsWith(start)) out.push(ix.sorted[lo++]!);
  return out;
}

interface Wanted {
  /** what to look up, and how much each counts */
  terms: Map<number, number>;
  /** the part of the Bible they said it's in */
  books: number[];
  chapter?: number;
  /** most of the words mean nothing here */
  strange: boolean;
}
function understand(ix: Index, q: string): Wanted {
  const all = plainWords(q);
  const typing = !/\s$/.test(q);
  const last = all[all.length - 1];
  const { books, chapter, rest } = placeNamed(all);
  const said = withoutAsking(rest);
  const terms = new Map<number, number>();
  let strange = 0;
  const add = (w: string, by: number) => {
    const t = ix.words.get(w);
    if (t !== undefined) terms.set(t, Math.max(terms.get(t) ?? 0, by));
  };
  said.forEach((w, i) => {
    if (ABOUT_SEARCHING.has(w)) return;
    if (/^\d+$/.test(w)) for (const x of inWords(Number(w))) add(x, 1);
    if (ix.words.has(w)) return add(w, 1);
    let near = typing && i === said.length - 1 && w === last && w.length > 1 ? finishing(ix, w) : [];
    if (!near.length) {
      strange++;
      near = nearest(ix, w);
    }
    // several guesses at one word count for less than the word itself
    const kinds = new Set(near.map((x) => ix.words.get(x)));
    for (const x of near) add(x, kinds.size > 1 ? 0.5 : 0.9);
  });
  return { terms, books, chapter, strange: strange * 2 >= said.length };
}

/** What those words point at. Each is kept once it's looked up, until there are too many to keep. */
export async function pointsFor(ix: Index, wanted: number[]): Promise<Map<number, Points>> {
  const out = new Map<number, Points>();
  const missing: number[] = [];
  for (const t of wanted) {
    const kept = ix.points.get(t);
    if (kept) out.set(t, kept);
    else missing.push(t);
  }
  if (!missing.length) return out;
  const rows = await ix.db.getAllAsync<{ word: number; at: Uint8Array; strength: Uint8Array }>(
    `SELECT word, at, strength FROM points WHERE word IN (${missing.map(() => '?').join(',')})`,
    ...missing,
  );
  if (ix.points.size > 600) ix.points.clear();
  for (const r of rows) {
    const p = { at: new Uint16Array(whole(r.at)), by: r.strength };
    out.set(r.word, p);
    ix.points.set(r.word, p);
  }
  return out;
}

/** Below this, words that are mostly guesses only brush past a verse: "netflix password reset". The most one word can add is 255. */
const TOO_FAINT = 70;
/**
 * How near the best score a verse has to come. On the tuning questions the right one was at least
 * LIKELY of the best 94 times in 100, and nothing right was ever lost below WORTH_SHOWING.
 */
const LIKELY = 0.8;
const WORTH_SHOWING = 0.6;

export interface Found {
  verse_id: number;
  score: number;
  title: string;
  likely: boolean;
}

interface Where {
  scope?: { start: number; end: number };
  limit?: number;
}

/** The verses that best fit what somebody remembers, best first, one for each part of a chapter. */
export async function findVerses(q: string, opts: Where = {}): Promise<Found[]> {
  const ix = await readyToFind();
  const { terms, books, chapter, strange } = understand(ix, q);
  if (!terms.size) return [];
  const points = await pointsFor(ix, [...terms.keys()]);
  // nothing below waits, so two searches can't add into the same sums
  const { sums, ids, part } = ix;
  sums.fill(0);
  for (const [t, by] of terms) {
    const p = points.get(t);
    if (!p) continue;
    const { at, by: strength } = p;
    for (let i = 0; i < at.length; i++) sums[at[i]!]! += strength[i]! * by;
  }
  // people get the place wrong too, so it only counts for more
  if (books.length)
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]!;
      if (books.includes(Math.floor(id / 1e6))) sums[i]! *= chapter && chapter === Math.floor(id / 1000) % 1000 ? 2 : 1.5;
    }
  const lo = opts.scope?.start ?? 0;
  const hi = opts.scope?.end ?? 99_999_999;
  const best = new Map<number, number>();
  for (let i = 0; i < ids.length; i++) {
    const s = sums[i]!;
    if (s <= 0 || ids[i]! < lo || ids[i]! > hi) continue;
    const had = best.get(part[i]!);
    if (had === undefined || s > sums[had]!) best.set(part[i]!, i);
  }
  const order = [...best.values()].sort((a, b) => sums[b]! - sums[a]! || a - b);
  const top = order.length ? sums[order[0]!]! : 0;
  if (strange && top < TOO_FAINT) return [];
  return order
    .slice(0, opts.limit ?? 20)
    .filter((i) => sums[i]! >= top * WORTH_SHOWING)
    .map((i) => ({ verse_id: ids[i]!, score: sums[i]!, title: ix.titles[part[i]!] ?? '', likely: sums[i]! >= top * LIKELY }));
}

/** Words too small to point out in a verse, unless they're all there is. */
export const LITTLE = 'a an the this that these those of to in on at by for from with into up down out and or but nor so if as than then i me my he him his she her it its we us our you your they them their who whom which what when where how why be have do did will would shall should can could may might must not no all some'.split(' ');

/** Where a verse has the words that were typed, or other forms of them. */
function saidIn(ix: Index, text: string, terms: Set<number>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const m of text.matchAll(/[\p{L}\p{N}]+(?:['’]\p{L}+)*/gu)) {
    const t = ix.words.get(plainWords(m[0])[0] ?? '');
    if (t !== undefined && terms.has(t)) out.push([m.index, m.index + m[0].length]);
  }
  return out;
}

/** The same, with the words of a translation. A verse that translation leaves out isn't offered. */
export async function find(translation: TranslationId, q: string, opts: Where = {}): Promise<Match[]> {
  const verses = await findVerses(q, opts);
  if (!verses.length) return [];
  const [ix, db] = await Promise.all([readyToFind(), openPack(translation)]);
  const little = new Set(LITTLE.map((w) => ix.words.get(w)));
  const all = [...understand(ix, q).terms.keys()];
  const telling = all.filter((t) => !little.has(t));
  const terms = new Set(telling.length ? telling : all);
  const rows = await db.getAllAsync<{ verse_id: number; text: string }>(
    `SELECT verse_id, text FROM verses WHERE verse_id IN (${verses.map(() => '?').join(',')})`,
    ...verses.map((v) => v.verse_id),
  );
  const texts = new Map(versesAsPrinted(translation, rows).map((r) => [r.verse_id, r.text]));
  return verses.flatMap(({ verse_id, title, likely }) => {
    const text = texts.get(verse_id);
    return text ? [{ verse_id, text, title, likely, said: saidIn(ix, text, terms) }] : [];
  });
}
