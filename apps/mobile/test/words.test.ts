/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { CHAPTERS, loadChapter } from '../src/data/bible';
import { chapterTimes, VOICES } from '../src/data/narration';
import { lastBegun, spokenLines, wordStarts } from '../src/listen/words';
import { expoDatabase } from './native';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
// the King James is fetched, and isn't in the repo
const bible = (id: string) => file(id === 'BSB' ? '../assets/packs/bible-mobile-BSB.db' : `../packs/bible-mobile-${id}.db`);
vi.mock('@/data/packs', () => ({ isInstalled: () => true, openPack: async (id: string) => expoDatabase(new DatabaseSync(bible(id), { readOnly: true })) }));
vi.stubGlobal('require', createRequire(file('../src/data/narration.ts')));

const cut = (text: string) => spokenLines([{ verse_id: 43003016, text }]).flatMap((v) => v.lines);

describe('the lines a verse is said in', () => {
  it('ends them where the voice stops for breath', () => {
    expect(cut('For God so loved the world that He gave His one and only Son, that everyone who believes in Him shall not perish but have eternal life.').map((l) => l.text)).toEqual([
      'For God so loved the world',
      'that He gave His one and only Son,',
      'that everyone who believes',
      'in Him shall not perish but have eternal life.',
    ]);
  });

  it('knows where each word is, with a dash ending one', () => {
    const [line] = cut('the Spirit—and life');
    expect(line).toEqual({ id: 0, text: 'the Spirit—and life', from: 0, ends: [3, 11, 14, 19] });
  });

  it('goes on counting from one verse to the next', () => {
    const verses = spokenLines([
      { verse_id: 43011034, text: '“Where have you put him?” He asked.' },
      { verse_id: 43011035, text: 'Jesus wept.' },
    ]);
    expect(verses.map((v) => v.lines.map((l) => [l.id, l.from, l.ends.length]))).toEqual([
      [
        [0, 0, 5],
        [1, 5, 2],
      ],
      [[2, 7, 2]],
    ]);
  });
});

describe('when a word is said', () => {
  it('unpacks the steps between words, however long', () => {
    // two chapters: words at 1.0, 1.5 and 20.0 seconds, then one at 0.5
    const bytes = new Uint8Array([2, 0, 0, 0, 20, 0, 0, 0, 0, 0, 0, 0, 24, 0, 0, 0, 0, 0, 0, 0, 20, 10, 255, 115, 10]);
    expect(wordStarts(bytes, 0)).toEqual([1, 1.5, 20]);
    expect(wordStarts(bytes, 1)).toEqual([0.5]);
  });

  it('finds the last that has begun', () => {
    expect([0, 1, 1.4, 1.5, 3, 9].map((t) => lastBegun([1, 1.5, 1.5, 4], t))).toEqual([-1, 0, 0, 2, 2, 3]);
    expect(lastBegun([], 5)).toBe(-1);
  });
});

for (const voice of VOICES) {
  it.skipIf(!existsSync(bible(voice.translation)))(`${voice.name}: every word on the phone has a time, in order, and the verses begin where they should`, async () => {
    const bytes = new Uint8Array(readFileSync(file(`../watch/App/Times/${voice.id}.words`)));
    const wrong: string[] = [];
    for (const [i, { book, chapter }] of CHAPTERS.entries()) {
      const verses = spokenLines((await loadChapter(voice.translation, book, chapter)).verses);
      const lines = verses.flatMap((v) => v.lines);
      const starts = wordStarts(bytes, i);
      const last = lines.at(-1)!;
      if (starts.length !== last.from + last.ends.length) wrong.push(`${book}:${chapter} has other words`);
      if (starts.some((s, n) => s < (starts[n - 1] ?? 0))) wrong.push(`${book}:${chapter} is out of order`);
      const times = chapterTimes(voice.id, book, chapter)!;
      for (const v of verses) {
        if (v.lines.map((l) => l.text).join('').replace(/\s/g, '') !== v.text.replace(/\s/g, '')) wrong.push(`${book}:${chapter}:${v.verse} lost a word`);
        const start = v.verse ? times.starts[v.verse - 1] : null;
        if (start != null && Math.abs(starts[v.lines[0]!.from]! - start) > 0.06) wrong.push(`${book}:${chapter}:${v.verse} starts at another time`);
      }
    }
    expect(wrong).toEqual([]);
  });
}
