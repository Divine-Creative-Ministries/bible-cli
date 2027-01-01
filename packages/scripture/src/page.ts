/**
 * Where in the Bible a page is, from the words a camera read off it: a page of
 * somebody's own Bible in any English translation, a verse on a card, or a
 * reference on a church slide.
 *
 * A stretch of the page points at chapters the same way a remembered phrase does
 * (./find). The likeliest few are then read beside the page, word by word, which
 * says where it starts, where it stops, and whether it was the right place.
 */
import { BOOKS, lookupBook, parseRef } from '@divine-creative-ministries/bible-core';
import { findVerses, LITTLE, plainWords, pointsFor, readyToFind } from './find.ts';
import { openPack } from './packs.ts';

export interface Spot {
  start: number;
  end: number;
  /** how it was found: by what the page says, or because the page names it */
  by: 'words' | 'name';
}
export interface PageFound {
  /** best first */
  spots: Spot[];
  /** the first one is where this page is, and there's nothing to choose between */
  sure: boolean;
}

/** Words in one stretch, and how far on the next one starts. */
const STRETCH = 14;
const STEP = 7;
/** Enough of a page to know where it is. The rest of it only says where it stops. */
const ENOUGH = 250;
/** The share of a page's words that finds its place in the BSB: when it's plainly the passage, and when it's worth a mention. */
const GOOD = 0.3;
const FAINT = 0.16;
/** Below this many words in place, a good share is only luck. */
const FEWEST = 3.5;
/** What a word said another way costs, and one that's only in one of them. They're cheap: no two translations agree for long. */
const MISS = 0.2;
const SKIP = 0.12;
/** What one word has to add on its own, on average, before a guess is worth making. */
const MEANT = 45;

const little = new Set(LITTLE);
const chapterOf = (verse: number) => Math.floor(verse / 1000);

/** What the page says, in the order it's read: no verse numbers, and words split over two lines made whole. */
export function pageWords(lines: readonly string[]): string[] {
  const text = lines.join('\n').replace(/(\p{L})[-‐¬]\n(\p{Ll})/gu, '$1$2');
  return plainWords(text)
    .map((w) => w.replace(/^\d+|\d+$/g, ''))
    .filter(Boolean);
}

/** Every book name and short form that's long enough not to be some other word. */
const NAMES = [...new Set(BOOKS.flatMap((b) => [b.name, b.osis, b.usfm, ...b.aliases, ...(b.bookNum === 19 ? ['Psalm'] : [])]).map((n) => n.replace(/^[123] ?/, '')))]
  .filter((n) => n.length > 1 && !/^(i+[a-z]|is|am|act|joe|na|ob|pr|song)/i.test(n))
  .concat('Isaiah', 'Isa', 'Amos', 'Acts', 'Act', 'Joel', 'Song of Solomon', 'Song of Songs', 'Song', 'Nahum', 'Nah', 'Obadiah', 'Obad', 'Proverbs', 'Prov', 'Prv')
  .sort((a, b) => b.length - a.length);
const BOOK = `(?:(?:[123]|I{1,3}|1st|2nd|3rd|First|Second|Third)[ .]{0,2})?(?:${NAMES.join('|')})`;
const REFERENCE = new RegExp(`(?<![\\p{L}\\d])(${BOOK})\\.?\\s{0,2}(\\d{1,3})\\s?[:.]\\s?(\\d{1,3})(?:\\s?[-–—]\\s?(\\d{1,3})(?:\\s?[:.]\\s?(\\d{1,3}))?)?(?!\\d)`, 'giu');
const HEADING = new RegExp(`^\\W*(?:(\\d{1,4})\\W+)?(${BOOK})\\W*?(?:\\s(\\d{1,3})(?:\\s?[-–—]\\s?\\d{1,3})?)?(?:\\W+(\\d{1,4}))?\\W*$`, 'iu');

const bookNamed = (name: string) => lookupBook(name.replace(/^(\d)(?:st|nd|rd)/i, '$1').replace(/\s+/g, ' ').trim());
const asRange = (text: string): Spot | null => {
  try {
    const { start, end } = parseRef(text);
    return { start, end, by: 'name' };
  } catch {
    return null;
  }
};

/** Passages the page names: "Romans 8:28-30" anywhere, and "Psalm 23" when it has a line to itself. */
export function namedOn(lines: readonly string[]): Spot[] {
  const out: Spot[] = [];
  const add = (s: Spot | null) => s && !out.some((o) => o.start === s.start && o.end === s.end) && out.push(s);
  for (const line of lines) {
    const whole = [...line.matchAll(REFERENCE)];
    for (const [, name, chapter, verse, to, toVerse] of whole) {
      const book = bookNamed(name!);
      if (!book) continue;
      const from = `${book.name} ${chapter}:${verse}`;
      add((to && asRange(`${from}-${to}${toVerse ? `:${toVerse}` : ''}`)) || asRange(from));
    }
    const alone = whole.length ? null : HEADING.exec(line);
    // a number before the name is a page's, and so is the last of two
    const book = alone && bookNamed(alone[2]!);
    if (book && alone[3]) add(asRange(book.chapters === 1 ? book.name : `${book.name} ${alone[3]}`));
  }
  return out;
}

/** The book at the top or the foot of a printed page: "ROMANS 8", "1022 PSALMS". */
function runningHead(lines: readonly string[]): number | null {
  for (const line of [...lines.slice(0, 3), ...lines.slice(-2)]) {
    const book = bookNamed(HEADING.exec(line)?.[2] ?? '');
    if (book) return book.bookNum;
  }
  return null;
}

interface Fit {
  /** the share of the page that fits, 1 when every word of it does */
  share: number;
  /** how many words that is, with the little ones counting for less */
  words: number;
  start: number;
  end: number;
}

/** Two texts side by side: the longest run of one that keeps finding its place in the other, whatever either leaves out. */
function fit(words: readonly string[], page: readonly number[], text: readonly number[], verse: readonly number[]): Fit {
  const weight = words.map((w) => (little.has(w) ? 0.3 : 1));
  const all = weight.reduce((a, b) => a + b, 0);
  const n = text.length;
  // the row above, and where the run in each of its places began
  let was = new Float32Array(n + 1);
  let now = new Float32Array(n + 1);
  let wasFrom = new Int32Array(n + 1);
  let nowFrom = new Int32Array(n + 1);
  let best = 0;
  let from = 0;
  let to = 0;
  for (let i = 0; i < page.length; i++) {
    const w = page[i]!;
    const by = weight[i]!;
    now[0] = 0;
    for (let j = 1; j <= n; j++) {
      const same = text[j - 1] === w;
      let s = was[j - 1]! + (same ? by : -MISS);
      let f = was[j - 1]! > 0 ? wasFrom[j - 1]! : j - 1;
      const skipped = was[j]! - SKIP;
      if (skipped > s) {
        s = skipped;
        f = wasFrom[j]!;
      }
      const left = now[j - 1]! - SKIP;
      if (left > s) {
        s = left;
        f = nowFrom[j - 1]!;
      }
      if (s <= 0) {
        s = 0;
        f = j;
      }
      now[j] = s;
      nowFrom[j] = f;
      if (s > best) {
        best = s;
        from = f;
        to = j - 1;
      }
    }
    [was, now] = [now, was];
    [wasFrom, nowFrom] = [nowFrom, wasFrom];
  }
  return { share: all ? best / all : 0, words: best, start: verse[from] ?? 0, end: verse[to] ?? 0 };
}

/** Finds the page. `lines` is what was read, a line or a paragraph at a time, in the order it's read. */
export async function findPage(lines: readonly string[]): Promise<PageFound> {
  const named = namedOn(lines);
  const everything = pageWords(lines).slice(0, 1200);
  const words = everything.slice(0, ENOUGH);
  const ix = await readyToFind();
  const telling = words.filter((w) => !little.has(w)).length;
  // too little to line up with anything
  if (telling < 4) return named.length ? { spots: named, sure: named.length === 1 } : { spots: await meant(words), sure: false };

  const ids = words.map((w) => ix.words.get(w));
  const points = await pointsFor(ix, [...new Set(ids.filter((id, i) => id !== undefined && !little.has(words[i]!)) as number[])]);
  const chapters = new Map<number, number>();
  const { sums } = ix;
  for (let at = 0; at === 0 || at + STEP < words.length; at += STEP) {
    sums.fill(0);
    for (const id of new Set(ids.slice(at, at + STRETCH))) {
      const p = id === undefined ? undefined : points.get(id);
      if (p) for (let i = 0; i < p.at.length; i++) sums[p.at[i]!]! += p.by[i]!;
    }
    let top = 0;
    for (let i = 0; i < sums.length; i++) if (sums[i]! > top) top = sums[i]!;
    if (!top) continue;
    const here = new Map<number, number>();
    for (let i = 0; i < sums.length; i++) {
      const near = sums[i]! / top;
      if (near < 0.55) continue;
      const c = chapterOf(ix.ids[i]!);
      if (near > (here.get(c) ?? 0)) here.set(c, near);
    }
    for (const [c, near] of here) chapters.set(c, (chapters.get(c) ?? 0) + near * near);
  }
  const head = runningHead(lines);
  if (head) for (const [c, n] of chapters) if (Math.floor(c / 1000) === head) chapters.set(c, n * 1.5);
  // a short piece of text could be from more places, and takes less reading
  const tries = Math.min(20, Math.max(4, Math.round(1500 / words.length)));
  const likeliest = [...chapters].sort((a, b) => b[1] - a[1]).slice(0, tries).map(([c]) => c);

  // the same number for every form of a word, and one of its own for a word the index doesn't have
  const own = new Map<string, number>();
  const number = (w: string) => ix.words.get(w) ?? own.get(w) ?? (own.set(w, -1 - own.size), -own.size);
  const db = await openPack('BSB');
  const beside = async (some: string[], c: number, after: number): Promise<Fit> => {
    const rows = await db.getAllAsync<{ verse_id: number; text: string }>('SELECT verse_id, text FROM verses WHERE verse_id BETWEEN ? AND ? ORDER BY verse_id', (c - 1) * 1000, (c + after + 1) * 1000 - 1);
    const text: number[] = [];
    const verse: number[] = [];
    for (const r of rows)
      for (const w of plainWords(r.text)) {
        text.push(number(w));
        verse.push(r.verse_id);
      }
    return fit(some, some.map(number), text, verse);
  };
  const fits: Fit[] = [];
  for (const c of likeliest) {
    // a page often starts in the chapter before, or runs on into the next
    const f = await beside(words, c, 1);
    if (f.share >= FAINT && f.words >= FEWEST && !fits.some((x) => x.start <= f.end && f.start <= x.end)) fits.push(f);
  }
  const numbers = new Set((lines.join(' ').match(/\d+/g) ?? []).map(Number));
  /** the same words can be in two places: the book at the top of the page and the verse numbers on it say which */
  const lean = (f: Fit) => {
    let on = 0;
    for (let v = f.start; v <= f.end; v++) if (numbers.has(v % 1000)) on++;
    const verses = Math.max(1, Math.min(200, f.end - f.start + 1));
    return f.share * (Math.floor(f.start / 1e6) === head ? 1.2 : 1) * (1 + 0.4 * Math.min(1, on / verses));
  };
  fits.sort((a, b) => lean(b) - lean(a));
  const [best, next] = fits;
  if (best && best.share >= GOOD && (!next || lean(best) > lean(next) * 1.25)) {
    let { end } = best;
    if (everything.length > words.length) {
      const f = await beside(everything, chapterOf(best.start), 3);
      if (f.start <= end && f.end > end) end = f.end;
    }
    return { spots: [{ start: best.start, end, by: 'words' }], sure: true };
  }
  const found = fits.filter((f) => lean(f) >= lean(best!) * 0.6 && (!named.length || f.share >= GOOD)).map(({ start, end }): Spot => ({ start, end, by: 'words' }));
  const spots = [...named, ...found.filter((f) => !named.some((n) => n.start <= f.end && f.start <= n.end))].slice(0, 6);
  return { spots: spots.length ? spots : await meant(words), sure: spots.length === 1 && spots[0]!.by === 'name' };
}

/** A few words in an English too free to line up, or too few of them: what they'd find if you typed them. */
async function meant(words: readonly string[]): Promise<Spot[]> {
  if (words.length < 3 || words.length > 60) return [];
  const telling = words.filter((w) => !little.has(w)).length;
  // the space says the last word is finished
  const all = await findVerses(`${words.join(' ')} `, { limit: 3 });
  return all.filter((v) => v.likely && v.score >= telling * MEANT).map((v) => ({ start: v.verse_id, end: v.verse_id, by: 'words' }));
}
