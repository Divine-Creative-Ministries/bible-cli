/**
 * Where the text itself starts a new paragraph, so that reading can follow the
 * scene and not the chapter number. Chapters came in the thirteenth century. The
 * Hebrew's own marks are far older, and 182 times they run straight across a chapter
 * line: Isaiah 53 is the second half of a paragraph that starts at 52:13.
 *
 * Data from before data-v0.4.0 has no such table. Then everything here says nothing,
 * and reading goes by chapters as it did.
 */
import { formatRange } from '@divine-creative-ministries/bible-core/format';
import { splitVerseId } from './canon.js';
import { openCore } from './db/index.js';
import type { Range } from './study/check.js';

/**
 * The longest paragraph we call a scene. Ruth has one mark, at its end, and Genesis 41 to
 * 44 none: a stretch like that is a book or a cycle, and its chapters divide it better.
 */
const LONGEST_SCENE = 60;

let known: boolean | undefined;
export function hasParagraphs(): boolean {
  known ??= openCore().prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'paragraphs'").get() !== undefined;
  return known;
}

/** Verses in a range that start a paragraph. */
export function paragraphStarts(start: number, end: number): Set<number> {
  if (!hasParagraphs()) return new Set();
  return new Set((openCore().prepare('SELECT verse_id v FROM paragraphs WHERE verse_id BETWEEN ? AND ?').all(start, end) as Array<{ v: number }>).map((r) => r.v));
}

/** The paragraph a verse stands in. Nothing for a book without marks, like the Psalms. */
export function paragraphOf(verse: number): Range | undefined {
  if (!hasParagraphs()) return undefined;
  const db = openCore();
  const { bookNum } = splitVerseId(verse);
  const [first, last] = [bookNum * 1_000_000, bookNum * 1_000_000 + 999_999];
  const one = (sql: string, ...args: number[]): number | null => (db.prepare(sql).get(...args) as { v: number | null }).v;
  if (one('SELECT MIN(verse_id) v FROM paragraphs WHERE verse_id BETWEEN ? AND ?', first, last) === null) return undefined;
  const start = one('SELECT MAX(verse_id) v FROM paragraphs WHERE verse_id BETWEEN ? AND ?', first, verse) ?? one('SELECT MIN(verse_id) v FROM verses WHERE verse_id BETWEEN ? AND ? AND verse > 0', first, last)!;
  const next = one('SELECT MIN(verse_id) v FROM paragraphs WHERE verse_id > ? AND verse_id <= ?', verse, last);
  const end = one('SELECT MAX(verse_id) v FROM verses WHERE verse_id >= ? AND verse_id < ? AND verse > 0', start, next ?? last + 1)!;
  return { start, end };
}

/** The same, when it's short enough to be one scene. */
export function sceneOf(verse: number): Range | undefined {
  const at = paragraphOf(verse);
  if (!at) return undefined;
  const { n } = openCore().prepare('SELECT COUNT(*) n FROM verses WHERE verse_id BETWEEN ? AND ? AND verse > 0').get(at.start, at.end) as { n: number };
  return n <= LONGEST_SCENE ? at : undefined;
}

/** Whole chapters, and the rest of the scenes they begin and end in the middle of. */
export function wholeScenes(chapters: Range): Range & { from?: Range; into?: Range } {
  const db = openCore();
  const { a, z } = db.prepare('SELECT MIN(verse_id) a, MAX(verse_id) z FROM verses WHERE verse_id BETWEEN ? AND ? AND verse > 0').get(chapters.start, chapters.end) as { a: number | null; z: number | null };
  if (a === null || z === null) return chapters;
  const from = sceneOf(a);
  const into = sceneOf(z);
  return {
    start: from && from.start < a ? from.start : chapters.start,
    end: into && into.end > z ? into.end : chapters.end,
    ...(from && from.start < a ? { from } : {}),
    ...(into && into.end > z ? { into } : {}),
  };
}

/** Whose marks they are, which a reader has to know to weigh them. */
export const markedBy = (verse: number): string => (verse < 40_000_000 ? 'the Hebrew text' : 'the SBL Greek New Testament, a modern edition,');

/** "as the Hebrew text marks it", for verses that may be on both sides. */
export function asMarked(verses: number[], it: string): string {
  const old = verses.some((v) => v < 40_000_000);
  if (old && verses.some((v) => v > 40_000_000)) return `as the Hebrew text marks ${it} in the Old Testament, and the SBL Greek New Testament, a modern edition, in the New`;
  return `as ${markedBy(verses[0]!)} marks ${it}`;
}

/** "Isaiah 52:13–53:12, as the Hebrew text marks it", for the paragraphs a few passages stand in. */
export function paragraphsAround(passages: Range[]): string | undefined {
  const around = new Map<number, Range>();
  for (const { start, end } of passages) {
    const at = sceneOf(start);
    // a passage that's longer than its paragraph has its own shape
    if (at && at.end >= end && (at.start < start || at.end > end)) around.set(at.start, at);
  }
  if (around.size === 0) return undefined;
  const all = [...around.values()].sort((a, z) => a.start - z.start);
  return `${all.map(rangeText).join('; ')}, ${asMarked(all.map((r) => r.start), all.length === 1 ? 'it' : 'them')}`;
}

export const rangeText = (r: Range): string => formatRange(r.start, r.end);
