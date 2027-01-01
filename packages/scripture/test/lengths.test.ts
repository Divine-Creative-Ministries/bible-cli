/** The table of how many verses each chapter has is what the Bible that comes with the apps has. */
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { lastVerse, notThere } from '@bible-cli/api-schema';
import { BOOKS, parseRef } from '@divine-creative-ministries/bible-core';
import { describe, expect, it } from 'vitest';
import { PACKS } from '../src/packs.ts';

describe('how long each chapter is', () => {
  it('is what the BSB has', () => {
    const db = new DatabaseSync(join(import.meta.dirname, '../../../apps/mobile/assets/packs', PACKS.BSB.file), { readOnly: true });
    const rows = db.prepare('SELECT verse_id / 1000 AS chapter, MAX(COALESCE(bridge_end, verse_id)) % 1000 AS last FROM verses GROUP BY 1').all() as Array<{ chapter: number; last: number }>;
    expect(rows).toHaveLength(BOOKS.reduce((n, b) => n + b.chapters, 0));
    const others = rows.filter((r) => lastVerse(Math.floor(r.chapter / 1000), r.chapter % 1000) !== r.last);
    // the WEB has the end of the letter after 14:23, where some of the manuscripts do
    expect(others).toEqual([{ chapter: 45014, last: 23 }]);
    expect(lastVerse(45, 14)).toBe(26);
  });
});

describe('a passage that isn’t in the Bible', () => {
  const at = (start: number, end = start) => notThere({ start, end });
  it('is turned down with how long the chapter is', () => {
    expect(at(43003999)).toBe('John 3 has 36 verses.');
    expect(at(43003016, 43003999)).toBe('John 3 has 36 verses.');
    expect(at(43003016, 43004055)).toBe('John 4 has 54 verses.');
    expect(at(19023007)).toBe('Psalm 23 has 6 verses.');
    expect(at(65001026)).toBe('Jude has 25 verses.');
    // what "John 3:1000" comes to
    expect(at(43004000)).toBe('There’s no such verse.');
    expect(at(43022001)).toBe('There’s no such chapter.');
  });
  it('isn’t one with the last verse, a title, a whole chapter or chapters together', () => {
    for (const said of ['John 3:16-end', 'John 3:16-4:end', 'Jude 20-end', 'John 3', 'Genesis 1-3']) expect([said, notThere(parseRef(said))]).toEqual([said, null]);
    for (const said of ['John 3:end', 'John 3:16-999', 'John 3:40-end']) expect([said, notThere(parseRef(said))]).toEqual([said, 'John 3 has 36 verses.']);
    for (const [start, end] of [[43003036, 43003036], [19023000, 19023000], [43003000, 43003999], [43003000, 43004999], [43003030, 43004010], [65001000, 65001999]] as const) expect(at(start, end)).toBeNull();
  });
});
