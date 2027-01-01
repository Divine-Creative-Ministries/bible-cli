/** Finds the references in what people and agents write, so they can be opened. */
import { notThere } from '@bible-cli/api-schema';
import { BOOKS, parseRef } from '@divine-creative-ministries/bible-core';

const names = [...new Set(BOOKS.flatMap((b) => [b.name, b.osis, ...b.aliases]))]
  .filter((n) => n.length > 2)
  .sort((a, b) => b.length - a.length)
  .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/^([1-3])\s*/, '$1\\s?').replace(/ /g, '\\s'));
// the verse is asked for: "Job 3" or "Mark 4" in a sentence is as often something else
const REF = new RegExp(`(?<![\\p{L}\\d])(?:${names.join('|')})\\.?\\s?\\d{1,3}[:.]\\d{1,3}(?:\\s?[-–]\\s?\\d{1,3}(?::\\d{1,3})?)?(?!\\d)`, 'giu');

export interface Found {
  at: number;
  end: number;
  start: number;
  stop: number;
}
export function refsIn(text: string): Found[] {
  const out: Found[] = [];
  for (const m of text.matchAll(REF)) {
    try {
      const r = parseRef(m[0].replace(/[–]/g, '-'));
      if (!notThere(r)) out.push({ at: m.index, end: m.index + m[0].length, start: r.start, stop: r.end });
    } catch {
      // looked like one, and isn't
    }
  }
  return out;
}

/** The passages in "John 15:5–7, 10, BSB", which is how a talk says what it's about. */
export function anchorsIn(on: string): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  for (const part of on.replace(/, [A-Z]+$/, '').split(/[;,]\s*/)) {
    const before = out.at(-1);
    // "10" after "John 15:5–7" is in the same chapter
    const words = before && /^\d+(\s?[-–]\s?\d+)?$/.test(part) ? `${BOOKS[Math.floor(before.start / 1e6) - 1]!.name} ${Math.floor(before.start / 1e3) % 1e3}:${part}` : part;
    try {
      const r = parseRef(words.replace(/–/g, '-'));
      if (!notThere(r)) out.push({ start: r.start, end: r.end });
    } catch {
      // not a passage
    }
  }
  return out;
}
