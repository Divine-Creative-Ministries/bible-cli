/**
 * Echoes: where else in the Bible a chapter's words are heard. Which passages
 * those are comes from packages/study-notes (tools/echoes.py). Here they get the
 * words of the Bible that's open, with the ones both verses have picked out
 * (heard.ts).
 */
import { verseTexts } from './bible.ts';
import { heardIn, type Echoing } from './heard.ts';
import { helpsInstalled, theNotes } from './helps.ts';
import type { TranslationId } from './packs.ts';
import { tidyQuote, withoutTitle } from './tidy.ts';

export { clearest, heardIn, stem, type Echoing, type Heard, type Said } from './heard.ts';

/** The echoes of a chapter, or of some of its verses, by the verse here that's heard. They have no words where the Bible that's open doesn't. */
export async function echoesOf(translation: TranslationId, chapter: number, verses?: ReadonlySet<number>): Promise<Echoing[]> {
  if (!helpsInstalled()) return [];
  const all = (await theNotes().echoes(chapter)).filter((e) => !verses || verses.has(e.here));
  const text = new Map<number, string>();
  await Promise.all(
    [...new Set(all.flatMap((e) => [e.here, e.there]))].map(async (v) => {
      const [row] = await verseTexts(translation, v, v);
      if (row) text.set(v, tidyQuote(withoutTitle(translation, v, row.text)));
    }),
  );
  const out = new Map<number, Echoing>();
  for (const e of all) {
    const words = text.get(e.here) ?? '';
    if (!out.has(e.here)) out.set(e.here, { verse: e.here, words, heard: [] });
    out.get(e.here)!.heard.push({ ...e, words: heardIn(words, text.get(e.there) ?? '') });
  }
  return [...out.values()].sort((a, b) => a.verse - b.verse);
}
