import { notThere } from '@bible-cli/api-schema';
import { BOOKS, byBookNum, makeVerseId, parseRef, splitVerseId, type Book } from '@divine-creative-ministries/bible-core';
import { linesOf } from './lines.ts';
import { isInstalled, openPack, type TranslationId } from './packs.ts';
import { versesAsPrinted } from './printed.ts';

export interface VerseRow {
  verse_id: number;
  verse: number;
  text: string;
  bridge_end: number | null;
}

export interface ParagraphMark {
  verse_id: number;
  eng_offset: number;
  style: 'p' | 'q1' | 'q2' | 'b';
  /** a line that starts a new stanza, or the next part of a list */
  stanza?: boolean;
}

export interface ChapterData {
  translation: TranslationId;
  book: Book;
  chapter: number;
  verses: VerseRow[];
  headings: Map<number, string[]>; // verse_id → section headings before it
  paragraphs: ParagraphMark[];
}

/** Every chapter in canon order: the reader's horizontal pager index. */
export interface ChapterRef {
  book: number;
  chapter: number;
}
export const CHAPTERS: ChapterRef[] = BOOKS.flatMap((b) => Array.from({ length: b.chapters }, (_, i) => ({ book: b.bookNum, chapter: i + 1 })));
export const chapterIndex = (book: number, chapter: number): number => {
  const i = CHAPTERS.findIndex((c) => c.book === book && c.chapter === chapter);
  return i < 0 ? 0 : i;
};

/**
 * Psalm 119 names each stanza with its Hebrew letter. The pack stores the letter
 * as an HTML code, and runs the first one on from the title of the psalm.
 */
const headingLines = (text: string): string[] =>
  text.replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code))).split(/\s+(?=[\u05d0-\u05ea]\s)/);

const cache = new Map<string, Promise<ChapterData>>();

export function loadChapter(translation: TranslationId, book: number, chapter: number): Promise<ChapterData> {
  const key = `${translation}:${book}:${chapter}`;
  let p = cache.get(key);
  if (!p) {
    p = fetchChapter(translation, book, chapter);
    cache.set(key, p);
    p.catch(() => cache.delete(key));
    if (cache.size > 40) cache.delete(cache.keys().next().value!);
  }
  return p;
}

async function fetchChapter(translation: TranslationId, book: number, chapter: number): Promise<ChapterData> {
  const db = await openPack(translation);
  const lo = makeVerseId(book, chapter, 0);
  const hi = makeVerseId(book, chapter, 999);
  const verses = await db.getAllAsync<{ verse_id: number; text: string; bridge_end: number | null }>(
    'SELECT verse_id, text, bridge_end FROM verses WHERE verse_id BETWEEN ? AND ? ORDER BY verse_id',
    lo,
    hi,
  );
  const bsb = await openPack('BSB');
  const headings = new Map<number, string[]>();
  if (translation === 'BSB') {
    const rows = await bsb.getAllAsync<{ verse_id: number; text: string }>(
      'SELECT verse_id, text FROM headings WHERE verse_id BETWEEN ? AND ? ORDER BY verse_id, seq',
      lo,
      hi,
    );
    for (const r of rows) headings.set(r.verse_id, [...(headings.get(r.verse_id) ?? []), ...headingLines(r.text)]);
  }
  // Each version starts its paragraphs, and the lines of its poems and lists, where its publisher does.
  // The KJV has its own marks in the text (¶).
  const pilcrows = verses.filter((v) => v.text.startsWith('¶'));
  const own: ParagraphMark[] | null = pilcrows.length
    ? [{ verse_id: verses[0]!.verse_id, eng_offset: 0, style: 'p' }, ...pilcrows.map((v) => ({ verse_id: v.verse_id, eng_offset: 0, style: 'p' as const }))]
    : await linesOf(translation, book, chapter);
  // A chapter without any borrows the Berean's, and only the ones where a verse starts: its words fall elsewhere.
  const borrowed = async () =>
    (await bsb.getAllAsync<ParagraphMark>('SELECT verse_id, eng_offset, style FROM paragraphs WHERE verse_id BETWEEN ? AND ? ORDER BY verse_id, eng_offset', lo, hi)).filter((p) => translation === 'BSB' || p.eng_offset === 0);
  return {
    translation,
    book: byBookNum.get(book)!,
    chapter,
    verses: versesAsPrinted(translation, verses).map((v) => ({ ...v, verse: v.verse_id % 1000 })),
    headings,
    paragraphs: own ?? (await borrowed()),
  };
}

export interface SearchHit {
  verse_id: number;
  text: string;
}

/** A typed reference jumps; anything else is offline full-text search (FTS5). `wrong` is why it can't: "John 3 has 36 verses." */
export function asReference(q: string): { book: number; chapter: number; verse?: number; wrong: string | null } | null {
  try {
    const r = parseRef(q);
    const { bookNum, chapter, verse } = splitVerseId(r.start);
    return { book: bookNum, chapter: Math.max(1, chapter), verse: r.kind === 'verse' || r.kind === 'range' ? verse : undefined, wrong: notThere(r) };
  } catch {
    return null;
  }
}

/** The words a search looks for, without punctuation. */
export const searchWords = (q: string): string[] =>
  q
    .replace(/["“”]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}'’-]/gu, '').replace(/^['’-]+|['’-]+$/g, ''))
    .filter(Boolean);

// the last word matches as a prefix (search-as-you-type), unless it's asked for whole
const anyOrder = (words: string[], whole = false) => words.map((w, i) => `"${w}"${i === words.length - 1 && !whole ? '*' : ''}`).join(' ');
const asPhrase = (words: string[], whole = false) => `"${words.join(' ')}"${whole ? '' : '*'}`;

export interface SearchResult {
  /** verses with the words side by side come first, then the ones that have them all somewhere; each part in Bible order */
  hits: SearchHit[];
  total: number;
  /** how many of `total` have the words side by side */
  phrase: number;
}

export async function search(translation: TranslationId, q: string, opts: { scope?: { start: number; end: number }; limit?: number; whole?: boolean } = {}): Promise<SearchResult> {
  const words = searchWords(q);
  if (!words.length) return { hits: [], total: 0, phrase: 0 };
  const match = anyOrder(words, opts.whole);
  const phrase = asPhrase(words, opts.whole);
  const db = await openPack(translation);
  const lo = opts.scope?.start ?? 0;
  const hi = opts.scope?.end ?? 99_999_999;
  const hits = await db.getAllAsync<SearchHit>(
    `SELECT v.verse_id, v.text FROM verse_fts f JOIN verses v ON v.verse_id = f.rowid
      WHERE verse_fts MATCH ? AND f.rowid BETWEEN ? AND ?
      ORDER BY f.rowid IN (SELECT rowid FROM verse_fts WHERE verse_fts MATCH ?) DESC, f.rowid LIMIT ?`,
    match,
    lo,
    hi,
    phrase,
    opts.limit ?? 200,
  );
  const count = async (query: string) =>
    (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM verse_fts WHERE verse_fts MATCH ? AND rowid BETWEEN ? AND ?', query, lo, hi))?.n ?? 0;
  const total = await count(match);
  return { hits: versesAsPrinted(translation, hits), total, phrase: words.length > 1 ? await count(phrase) : total };
}

/** How many verses match in each book: the fan above the search results. Index 0 is Genesis. */
export async function searchByBook(translation: TranslationId, q: string, whole = false): Promise<number[]> {
  const out = new Array<number>(66).fill(0);
  const words = searchWords(q);
  if (!words.length) return out;
  const db = await openPack(translation);
  const rows = await db.getAllAsync<{ book: number; n: number }>('SELECT rowid / 1000000 AS book, COUNT(*) AS n FROM verse_fts WHERE verse_fts MATCH ? GROUP BY book', anyOrder(words, whole));
  for (const r of rows) if (r.book >= 1 && r.book <= 66) out[r.book - 1] = r.n;
  return out;
}

/** Text of a verse range in every installed translation (Compare). */
export async function compare(start: number, end: number, translations: TranslationId[]): Promise<Array<{ translation: TranslationId; verses: VerseRow[] }>> {
  const out: Array<{ translation: TranslationId; verses: VerseRow[] }> = [];
  for (const t of translations) {
    if (!isInstalled(t)) continue;
    const db = await openPack(t);
    const verses = await db.getAllAsync<VerseRow>(
      'SELECT verse_id, verse_id % 1000 AS verse, text, bridge_end FROM verses WHERE verse_id BETWEEN ? AND ? ORDER BY verse_id',
      start,
      end,
    );
    out.push({ translation: t, verses: versesAsPrinted(t, verses) });
  }
  return out;
}

export async function verseTexts(translation: TranslationId, start: number, end: number): Promise<VerseRow[]> {
  const db = await openPack(translation);
  return versesAsPrinted(
    translation,
    await db.getAllAsync<VerseRow>('SELECT verse_id, verse_id % 1000 AS verse, text, bridge_end FROM verses WHERE verse_id BETWEEN ? AND ? ORDER BY verse_id', start, end),
  );
}

export interface CrossRef {
  start: number;
  end: number;
  votes: number;
}

/** Passages linked to any of these verses, the most voted for first. */
export async function crossRefs(verses: number[]): Promise<CrossRef[]> {
  const db = await openPack('xref');
  // Several links can start at the same verse and end at different ones. SQLite fills
  // `end` from the row that has MAX(votes), so the span people agreed on most is the one shown.
  const rows = await db.getAllAsync<CrossRef & { top: number }>(
    `SELECT to_verse_start AS start, to_verse_end AS end, MAX(votes) AS top, SUM(votes) AS votes FROM cross_refs
      WHERE from_verse_id IN (${verses.map(() => '?').join(',')}) GROUP BY to_verse_start ORDER BY SUM(votes) DESC, to_verse_start`,
    ...verses,
  );
  return rows.filter((r) => !verses.includes(r.start)).map(({ start, end, votes }) => ({ start, end, votes }));
}
