/**
 * Where each version's publisher starts a paragraph, or a line of a poem or a
 * list (lines/, made by tools/lines). They come with the app, in the helps pack.
 */
import type { ParagraphMark } from './bible.ts';
import { isInstalled, openPack, type TranslationId } from './packs.ts';

/** Verse by verse: "0p 18q1 43+q2" is where each starts and what it is, and "+" is a new stanza. */
type Book = Record<string, string>;

/** the books read last, taken apart already */
const shelf = new Map<string, Promise<Book | null>>();
const KEPT = 4;

function bookOf(translation: TranslationId, book: number): Promise<Book | null> {
  const name = `lines/book-${String(book).padStart(2, '0')}-${translation.toLowerCase()}.json`;
  let got = shelf.get(name);
  if (!got) {
    got = openPack('helps')
      .then((db) => db.getFirstAsync<{ json: string }>('SELECT json FROM files WHERE name = ?', name))
      .then((row) => (row ? (JSON.parse(row.json) as Book) : null));
    shelf.set(name, got);
    got.catch(() => shelf.delete(name));
    if (shelf.size > KEPT) shelf.delete(shelf.keys().next().value!);
  }
  return got;
}

export const marksIn = (verse: number, line: string): ParagraphMark[] =>
  [...line.matchAll(/(\d+)(\+?)(p|q1|q2)\b/g)].map(([, at, stanza, style]) => ({ verse_id: verse, eng_offset: Number(at), style: style as ParagraphMark['style'], ...(stanza ? { stanza: true } : {}) }));

/** A chapter's, in order. Null when this device or this version hasn't got them. */
export async function linesOf(translation: TranslationId, book: number, chapter: number): Promise<ParagraphMark[] | null> {
  if (!isInstalled('helps')) return null;
  const all = await bookOf(translation, book).catch(() => null);
  if (!all) return null;
  const from = (book * 1000 + chapter) * 1000;
  const out: ParagraphMark[] = [];
  for (let v = from; v < from + 200; v++) if (all[v]) out.push(...marksIn(v, all[v]!));
  return out;
}
