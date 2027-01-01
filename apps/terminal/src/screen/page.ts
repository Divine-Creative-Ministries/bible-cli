/**
 * A chapter as lines on a page. Verses keep their number in the margin, one to
 * a paragraph so the eye can find them, with a blank line where the text starts
 * a new thought.
 */
import type { ChapterData, OrigWord } from '@bible-cli/scripture';
import { lines } from '../look/width.ts';

export type Line =
  | { kind: 'gap' }
  | { kind: 'head'; text: string }
  /** letters `start` to `end` of a verse */
  | { kind: 'verse'; verse: number; start: number; end: number; first: boolean }
  /** the verse in Greek or Hebrew, under the English */
  | { kind: 'original'; verse: number; text: string };

export const MARGIN = 4;

export function pageLines(c: ChapterData, room: number, original?: Map<number, OrigWord[]>): Line[] {
  const starts = new Set(c.paragraphs.filter((p) => p.eng_offset === 0).map((p) => p.verse_id));
  const out: Line[] = [];
  const gap = () => out.length && out.at(-1)!.kind !== 'gap' && out.push({ kind: 'gap' });
  c.verses.forEach((v, i) => {
    const heads = c.headings.get(v.verse_id) ?? [];
    if (heads.length || starts.has(v.verse_id)) gap();
    for (const h of heads) for (const l of lines(h, room)) out.push({ kind: 'head', text: h.slice(l.start, l.end).trimEnd() });
    lines(v.text, room - MARGIN).forEach((l, n) => out.push({ kind: 'verse', verse: i, start: l.start, end: l.end, first: n === 0 }));
    const words = original?.get(v.verse_id);
    if (words?.length) {
      const text = words.map((w) => w.surface).join(' ');
      for (const l of lines(text, room - MARGIN)) out.push({ kind: 'original', verse: i, text: text.slice(l.start, l.end).trimEnd() });
      out.push({ kind: 'gap' });
    }
  });
  if (out[0]?.kind === 'gap') out.shift();
  while (out.at(-1)?.kind === 'gap') out.pop();
  return out;
}

export interface Stop {
  start: number;
  end: number;
  /** which of the verse's Greek or Hebrew words this is, when that's known */
  word: number | null;
}
const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}’'-]*/gu;
/** Where Tab stops in a verse: the English for each Greek or Hebrew word, or each English word when there's nothing under it. */
export function stops(text: string, spans: Array<{ start: number; end: number } | null> | null): Stop[] {
  if (spans?.some(Boolean)) {
    return spans
      .flatMap((s, i) => (s && s.end > s.start ? [{ ...s, word: i }] : []))
      .sort((a, b) => a.start - b.start || a.end - b.end);
  }
  return [...text.matchAll(WORD)].map((m) => ({ start: m.index, end: m.index + m[0].length, word: null }));
}

/** The first line to show so that lines `from` to `to` are on screen, moving no more than it must. */
export function follow(top: number, height: number, total: number, from: number, to: number): number {
  const margin = Math.min(2, Math.floor(height / 4));
  if (from - margin < top) top = from - margin;
  else if (to + margin >= top + height) top = Math.min(from, to + margin - height + 1);
  return Math.max(0, Math.min(top, total - height));
}
