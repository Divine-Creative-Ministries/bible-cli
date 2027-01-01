/**
 * Where a word is used, for a card or a page in a chat: a Greek or Hebrew one a
 * book at a time (show_word), and everywhere a translation says something in
 * English, counted for each book (show_everywhere). The Scripture tools find the
 * verses, and the words of them come from the chapters themselves, because a
 * search only gives a piece of a long verse.
 */
import { byBookNum, formatRange, splitVerseId } from '@divine-creative-ministries/bible-core';
import { markParts, READING_TRANSLATIONS, SAID_MAX, type Anchor, type ChapterPart, type EverywherePage, type Piece, type Place, type WordFacts, type WordUses } from '@bible-cli/api-schema';
import { passageName } from '@bible-cli/scripture/names';
import type { TranslationId } from '@bible-cli/scripture/packs';
import { withoutTitle } from '@bible-cli/scripture/tidy';
import type { PageSources } from './pages.ts';
import { bad, needed } from './report.ts';

type Sources = Pick<PageSources, 'look' | 'chapters'>;
/** How it stands in each verse that has it. */
type Found = Map<number, Set<string>>;

/** verses of a book that has it */
const USES = 60;
export const bookOf = (verse: number) => splitVerseId(verse).bookNum;
const nameOf = (book: number) => byBookNum.get(book)!.name;
export const most = (books: readonly number[]) => books.indexOf(Math.max(...books)) + 1;
/** The verse it was looked up from. A chapter or a book isn't one. */
export const verseAt = (at: Place | null, book: number) => (at && bookOf(at.start) === book && at.end % 1000 !== 999 ? at : null);

/** The words of one verse, on one line. */
const oneVerse = (parts: readonly ChapterPart[], verse: number): string =>
  parts.flatMap((p) => (typeof p === 'string' ? [] : (p.slice(1) as Piece[]).filter(([v]) => v === verse).map(([, , text]) => text.trim()))).join(' ');

/** The verses of one book, as many as a page holds. The one it was looked up from comes first. */
export async function inBook(book: number, found: Found, here: Anchor | null, more: boolean, translation: string, from: Sources): Promise<WordUses> {
  const isHere = (v: number) => !!here && v >= here.start && v <= here.end;
  const all = [...found.keys()].sort((x, y) => Number(isHere(y)) - Number(isHere(x)) || x - y);
  const some = all.slice(0, USES);
  const chapters = new Map(await Promise.all([...new Set(some.map((v) => Math.floor(v / 1000)))].map(async (c) => [c, await from.chapters(translation, book, c % 1000)] as const)));
  return {
    book,
    verses: some.map((v) => ({ ref: passageName(v), start: v, text: oneVerse(chapters.get(Math.floor(v / 1000))!, v % 1000), forms: [...found.get(v)!], ...(isHere(v) ? { here: true as const } : {}) })),
    more: more || all.length > some.length,
  };
}

/** A psalm's title comes along in its first verse, and goes when what was looked for isn't in it. */
export const titled = (uses: WordUses, translation: string): WordUses => ({
  ...uses,
  verses: uses.verses.map((u) => {
    const text = withoutTitle(translation as TranslationId, u.start, u.text);
    return markParts(text, u.forms).length > 1 ? { ...u, text } : u;
  }),
});

// ------------------------------------------------------- in Greek and Hebrew

/** The word as it stands, without the comma after it or the marks Hebrew is sung by. */
const plainForm = (surface: string) => surface.replace(/[֑-ֽ֯]/g, '').replace(/[\s,.;:··׃־¶;]+$/u, '');

/** Where a word is used, in the book it was looked up from, or the one that uses it most. */
export async function usesOf(word: WordFacts, at: Place | null, translation: string, from: Sources): Promise<WordUses | null> {
  const near = at ? bookOf(at.start) : 0;
  const book = word.books[near - 1] ? near : most(word.books);
  // the verse it was looked up from is asked for by itself: in a long book it can be past the ones we get
  const here = verseAt(at, book);
  const find = async (scope: string, limit: number) => {
    const { occurrences, truncated } = await from.look('lemma', { query: word.strongs, book: scope, limit });
    return { rows: (occurrences as Array<{ verse_id: number; surface: string }> | undefined) ?? [], more: truncated === true };
  };
  const [first, rest] = await Promise.all([here ? find(formatRange(here.start, here.end), USES) : null, find(nameOf(book), USES * 2)]).catch(() => [null, null]);
  const forms: Found = new Map();
  for (const r of [...(first?.rows ?? []), ...(rest?.rows ?? [])]) forms.set(r.verse_id, (forms.get(r.verse_id) ?? new Set()).add(plainForm(r.surface)));
  return rest && forms.size ? inBook(book, forms, here, rest.more, translation, from) : null;
}

// ---------------------------------------------------------------- in English

export interface Saying {
  words: string;
  forms: boolean;
}
/** What to look for everywhere, checked. The quotes around it aren't part of it, and neither is the comma after it. */
export function saying(args: Record<string, unknown>): Saying {
  const words = needed(args.words, SAID_MAX, "'words'").replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!words) return bad(`'words' needs a word or a phrase, e.g. "living water".`);
  if (/[\p{Script=Greek}\p{Script=Hebrew}]/u.test(words)) return bad(`'words' are looked for in an English translation. To show a Greek or Hebrew word, use show_word.`);
  return { words, forms: args.forms === true };
}

/** as many verses as one search gives */
const SEARCH = 500;
/** how many ways of saying it are named */
const WAYS = 8;

/** Everywhere a translation says it. */
export async function everywhere({ words, forms }: Saying, at: Place | null, translation: string, from: Sources): Promise<EverywherePage> {
  const ask = { query: words, phrase: true, translation, ...(forms ? { stem: true } : {}) };
  const find = async (scope: { book?: string }, limit: number) => {
    const { results, truncated } = await from.look('search', { ...ask, ...scope, limit });
    // what it found stands between >> and <<
    const rows = ((results as Array<{ verse_id: number; snippet: string }> | undefined) ?? []).map((r) => [r.verse_id, new Set([...r.snippet.matchAll(/>>(.+?)<</g)].map((m) => m[1]!))] as const);
    return { rows, more: truncated === true };
  };
  const { rows, more } = await find({}, SEARCH);
  const count = async (scope: { book?: string; translation?: string }) => Number((await from.look('search', { ...ask, ...scope, count: true })).matching_verses) || 0;
  const books = new Array<number>(66).fill(0);
  // that it's nowhere is an answer too, and so is who does say it
  if (!rows.length) {
    const others = await Promise.all(READING_TRANSLATIONS.filter((t) => t !== translation).map(async (t) => ({ translation: t as string, total: await count({ translation: t }) })));
    return { kind: 'everywhere', words, translation, forms: forms ? [] : null, total: 0, books, uses: null, elsewhere: others.filter((t) => t.total) };
  }
  for (const [v] of rows) books[bookOf(v) - 1]!++;
  // they come in the Bible's order, so the ones that didn't fit are in the last book we have, or after it
  const last = bookOf(rows.at(-1)![0]);
  if (more)
    await Promise.all(Array.from({ length: 66 - last + 1 }, (_, i) => last + i).map(async (book) => (books[book - 1] = await count({ book: nameOf(book) }))));
  const near = at ? bookOf(at.start) : 0;
  const book = books[near - 1] ? near : most(books);
  const whole = !more || book < last;
  const there = whole ? { rows: rows.filter(([v]) => bookOf(v) === book), more: false } : await find({ book: nameOf(book) }, SEARCH);
  const ways = new Map<string, number>();
  for (const [, said] of forms ? rows : []) for (const way of said) ways.set(way.toLowerCase(), (ways.get(way.toLowerCase()) ?? 0) + 1);
  const uses = await inBook(book, new Map(there.rows), verseAt(at, book), there.more, translation, from);
  return {
    kind: 'everywhere', words, translation, books,
    // even when there's only one: the next book is looked through the same way
    forms: forms ? [...ways].sort((a, b) => b[1] - a[1]).slice(0, WAYS).map(([way]) => way) : null,
    total: books.reduce((a, b) => a + b, 0),
    uses: titled(uses, translation),
  };
}
