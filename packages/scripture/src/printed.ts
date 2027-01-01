/**
 * A verse's words, without what isn't part of them. The packs keep the King
 * James's own mark for a new paragraph. When the World English and the American
 * Standard were made into packs, a few of the publishers' marks for how a line is
 * set were left in the words: "saying, i1 Holy, holy, holy", and at the end of a
 * stanza of Psalm 119 the letter over the next, "c ב BETH.".
 */
import type { TranslationId } from './packs.ts';

const LEFT_IN = /^¶\s*|\s+(?:i1?|c [\u0590-\u05ff] [A-Z]+\.)(?=\s|$)/g;

export interface Printed {
  text: string;
  /** Takes places counted in the pack's text to where they are in this one. */
  moved<T extends { start: number; end: number }>(spans: T[]): T[];
}

export function asPrinted(raw: string): Printed {
  const cuts = [...raw.matchAll(LEFT_IN)].map((m) => ({ at: m.index, long: m[0].length }));
  if (!cuts.length) return { text: raw, moved: (spans) => spans };
  const now = (n: number) => cuts.reduce((to, c) => to - Math.max(0, Math.min(c.long, n - c.at)), n);
  return {
    text: raw.replace(LEFT_IN, ''),
    moved: (spans) => spans.map((s) => ({ ...s, start: now(s.start), end: now(s.end) })).filter((s) => s.end > s.start),
  };
}

/** The last letter over a stanza of Psalm 119, which the World English pack has where a psalm's title goes. */
const NOT_A_TITLE = 19_119_000;
/** The American Standard's closes Habakkuk 3, and its pack has it where a title goes too. */
const CLOSING = { from: 35_003_000, to: 35_003_019, text: 'For the Chief Musician, on my stringed instruments.' };

/** The same for verses as they come out of a pack, each under its own number. */
export function versesAsPrinted<T extends { verse_id: number; text: string }>(translation: TranslationId, rows: T[]): T[] {
  return rows
    .filter((r) => !(translation === 'WEB' && r.verse_id === NOT_A_TITLE) && !(translation === 'ASV' && r.verse_id === CLOSING.from))
    .map((r) => {
      const { text } = asPrinted(r.text);
      const whole = translation === 'ASV' && r.verse_id === CLOSING.to && !text.endsWith(CLOSING.text) ? `${text} ${CLOSING.text}` : text;
      return whole === r.text ? r : { ...r, text: whole };
    });
}
