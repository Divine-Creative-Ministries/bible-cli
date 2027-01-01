/// <reference types="node" />
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { CHAPTERS, loadChapter } from '../src/data/bible';
import { bookMinutes, chapterTimes, startOf, unpackTimes, verseAt, voiceFor, VOICES } from '../src/data/narration';
import { expoDatabase } from './native';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
// the Bibles people have on their phones, so the times are held against the words they see
vi.mock('@/data/packs', () => ({ isInstalled: () => true, openPack: async (id: string) => expoDatabase(new DatabaseSync(file(id === 'BSB' ? '../assets/packs/bible-mobile-BSB.db' : `../packs/bible-mobile-${id}.db`), { readOnly: true })) }));
// Metro turns this into part of the bundle; here it reads the file
vi.stubGlobal('require', createRequire(file('../src/data/narration.ts')));

describe('verse times', () => {
  // ten seconds long; verse 1 at 2.0, verse 2 at 5.0, no verse 3, verse 4 at 7.5
  const times = unpackTimes('100 20 30 - 25');

  it('unpacks the steps between verses', () => {
    expect(times).toEqual({ duration: 10, starts: [2, 5, null, 7.5] });
  });

  it('knows which verse is being read', () => {
    expect([0, 1.5, 2, 4.7, 5, 7.2, 7.5, 60].map((s) => verseAt(times, s))).toEqual([0, 0, 1, 1, 2, 2, 4, 4]);
  });

  it('starts a missing verse at the next one, and anything past the end at the end', () => {
    expect([1, 2, 3, 4, 5].map((v) => startOf(times, v))).toEqual([2, 5, 7.5, 7.5, 10]);
  });
});

describe('who reads', () => {
  it('reads the words on the page when a voice can, whichever you chose last', () => {
    expect(voiceFor(null, 'BSB').id).toBe('hays');
    expect(voiceFor(null, 'KJV').id).toBe('david');
    expect(voiceFor('hays', 'KJV').id).toBe('david');
    expect(voiceFor('david', 'BSB').id).toBe('hays');
  });

  it('is the voice you chose for a translation nobody reads, then the first', () => {
    expect(voiceFor('david', 'ASV').id).toBe('david');
    expect(voiceFor(null, 'WEB').id).toBe(VOICES[0]!.id);
  });
});

for (const voice of VOICES) {
  describe(`${voice.name}, all the way through`, () => {
    it('has a time for every verse of every chapter, in order and inside the recording', async () => {
      const wrong: string[] = [];
      for (const { book, chapter } of CHAPTERS) {
        const times = chapterTimes(voice.id, book, chapter);
        const where = `${book}:${chapter}`;
        if (!times) {
          wrong.push(`${where} has no times`);
          continue;
        }
        const { verses } = await loadChapter(voice.translation, book, chapter);
        const read = times.starts.flatMap((s, i) => (s === null ? [] : [i + 1]));
        // the KJV keeps a psalm's title as verse 0, which is what 0 means in the recording too: before verse 1
        const written = verses.map((v) => v.verse_id % 1000).filter((v) => v > 0);
        if (read.join() !== written.join()) wrong.push(`${where} has other verses`);
        const at = times.starts.filter((s): s is number => s !== null);
        if (at.some((s, i) => s < (at[i - 1] ?? 0)) || at.at(-1)! >= times.duration) wrong.push(`${where} is out of order`);
      }
      expect(wrong).toEqual([]);
    });

    it('takes days to hear, not hours', () => {
      const hours = Array.from({ length: 66 }, (_, i) => bookMinutes(voice.id, i + 1)).reduce((a, b) => a + b) / 60;
      expect(hours).toBeGreaterThan(60);
      expect(hours).toBeLessThan(110);
    });

    it('names its files the way the recordings are named', () => {
      expect(voice.path(43, 3)).toMatch(/43_Jhn_003/);
      expect(voice.path(19, 119)).toMatch(/19_Psa_119/);
    });
  });
}
