/** Who or where a name in the text is. Lends the shared code the phone's packs. */
import { CREDIT } from '@bible-cli/dictionary';
import { SOURCES } from '@bible-cli/facts';
import { helpsInstalled, theDictionary } from '@bible-cli/scripture/helps';
import { whoIs, type Said, type Who } from '@bible-cli/scripture/who';
import { verseTexts } from './bible';
import type { TranslationId } from './packs';

export type { Said, Who } from '@bible-cli/scripture/who';

/** Nobody, when it can't be told: the Greek or Hebrew under it still stands by itself. */
export const whoFor = (said: Said): Promise<Who[]> => whoIs(said, helpsInstalled() ? theDictionary() : null).catch(() => []);

/** The name at a place in a verse, going by its English alone, for a phone without the Greek and Hebrew. */
export async function whoAt(translation: TranslationId, verse: number, at: number): Promise<Who[]> {
  const [row] = await verseTexts(translation, verse, verse);
  const word = [...(row?.text ?? '').matchAll(/[\p{L}\p{M}’'-]+/gu)].find((m) => at >= m.index && at < m.index + m[0].length);
  if (!row || !word || !/^\p{Lu}/u.test(word[0])) return [];
  return whoFor({ verses: [verse], strongs: '', form: '', eng: word[0], text: row.text, spans: [{ start: word.index, end: word.index + word[0].length }] });
}

/** Where what the sheet says about them comes from. */
export const whoCredit = (who: readonly Who[]): string => {
  const named = who.filter((w) => w.to.at === 'named');
  // "James@Mat.4.21" is somebody
  const place = (w: Who) => !w.to.id.includes('@');
  return [named.some((w) => !place(w)) && SOURCES.person, named.some(place) && SOURCES.place, who.some((w) => w.short) && CREDIT].filter(Boolean).join(' ');
};
