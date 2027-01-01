/** A passage set on its own: on a poster, in a notification, in a widget. */
import { verseTexts } from './bible.ts';
import type { TranslationId } from './packs.ts';
import { tidyQuote, withoutTitle } from './tidy.ts';

export { tidyQuote, withoutTitle };

export async function quote(translation: TranslationId, start: number, end = start): Promise<string> {
  const rows = await verseTexts(translation, start, end);
  return tidyQuote(rows.map((r) => withoutTitle(translation, r.verse_id, r.text)).join(' '));
}

/** A poster can hold fewer verses than somebody chose. */
export interface PosterWords {
  verses: number[];
  text: string;
}
/** more than anyone could read off a picture */
const MOST = 12;
/** Every way of cutting verses short to go on a poster, longest first. They're all from one chapter. */
export async function posterWords(translation: TranslationId, picked: readonly number[]): Promise<PosterWords[]> {
  const all = [...new Set(picked)].sort((a, b) => a - b).slice(0, MOST);
  if (!all.length) return [];
  const rows = await verseTexts(translation, all[0]!, all.at(-1)!);
  const text = new Map(rows.map((r) => [r.verse_id, withoutTitle(translation, r.verse_id, r.text)]));
  return all.map((_, i) => {
    const verses = all.slice(0, all.length - i);
    return { verses, text: tidyQuote(verses.map((v, n) => `${!n ? '' : v === verses[n - 1]! + 1 ? ' ' : ' … '}${text.get(v) ?? ''}`).join('')) };
  });
}
