/**
 * The Bible on the watch (watch/App/Bible.swift), read from end to end on this
 * Mac: every word has a moment it's said at, the lines it's cut into are the
 * whole verse, and the verses start where the phone has them starting. The phone
 * cuts the same lines (src/listen/words.ts), so the two read alike.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PACKS } from '@bible-cli/scripture/packs';
import { unpackTimes, VOICES } from '@bible-cli/scripture/voices';
import { CHAPTERS, loadChapter } from '../src/data/bible';
import { spokenLines } from '../src/listen/words';
import { expoDatabase } from './native';

const app = path.join(__dirname, '..');
const swift = process.platform === 'darwin' && spawnSync('xcrun', ['-f', 'swiftc']).status === 0;
const dir = mkdtempSync(path.join(tmpdir(), 'watch-words-'));
const tool = path.join(dir, 'words');

interface Shown {
  voices: Array<Array<string | null>>;
  url: string;
  chapters: Array<{ at: number; verses: number; words: number; times: number; lines: number[]; longest: number; length: number; starts: Record<string, number>; wrong?: string }>;
  john: Array<{ text: string; from: number; to: number }>;
}
// the King James is fetched, and isn't in the repo
const bibles = { hays: path.join(app, 'assets/packs/bible-mobile-BSB.db'), david: path.join(app, 'packs/bible-mobile-KJV.db') };
vi.mock('@/data/packs', () => ({ isInstalled: () => true, openPack: async (id: string) => expoDatabase(new DatabaseSync(id === 'KJV' ? bibles.david : bibles.hays, { readOnly: true })) }));

describe.skipIf(!swift)('the Bible on the watch', () => {
  beforeAll(() => {
    execFileSync('xcrun', ['swiftc', '-O', path.join(app, 'watch/App/Bible.swift'), path.join(app, 'watch/test/words/main.swift'), '-o', tool], { stdio: 'pipe' });
  }, 180_000);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  for (const voice of VOICES) {
    it.skipIf(!existsSync(bibles[voice.id]))(`${voice.name}: every word of all 66 books`, async () => {
      const said = execFileSync(tool, [bibles[voice.id], path.join(app, 'watch/App/Times', `${voice.id}.words`), voice.id], { maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' });
      const w: Shown = JSON.parse(said);
      expect(w.url).toBe(`https://audio.biblecli.org/${voice.path(62, 3)}`);
      expect(w.voices.map(([id, name, bible, , perMinute]) => [id, name, bible, Number(perMinute)])).toEqual(VOICES.map((v) => [v.id, v.name, v.translation, v.perMinute]));
      expect(w.chapters).toHaveLength(1189);
      expect(w.chapters.filter((c) => c.wrong || c.words !== c.times)).toEqual([]);
      const db = new DatabaseSync(bibles[voice.id], { readOnly: true });
      expect(w.chapters.reduce((n, c) => n + c.verses, 0)).toBe((db.prepare('SELECT COUNT(*) AS n FROM verses').get() as { n: number }).n);
      // a line fits on a watch, three deep at the most
      expect(Math.max(...w.chapters.map((c) => c.longest))).toBeLessThan(60);
      const packed = JSON.parse(readFileSync(path.join(app, `../../packages/scripture/timings/${voice.id}.json`), 'utf8')) as Record<string, string[]>;
      const off: string[] = [];
      for (const c of w.chapters) {
        const times = unpackTimes(packed[Math.floor(c.at / 1000)]![(c.at % 1000) - 1]!);
        expect(Math.abs(times.duration - c.length)).toBeLessThan(0.06);
        times.starts.forEach((s, i) => {
          const there = c.starts[i + 1];
          if (s !== null && (there === undefined || Math.abs(there - s) > 0.06)) off.push(`${c.at}:${i + 1} ${s} ${there}`);
        });
      }
      expect(off).toEqual([]);
      const cut: string[] = [];
      for (const [i, { book, chapter }] of CHAPTERS.entries()) {
        const { verses } = await loadChapter(voice.translation, book, chapter);
        const mine = spokenLines(verses).flatMap((v) => v.lines.map((l) => l.from));
        if (mine.join() !== w.chapters[i]!.lines.join()) cut.push(`${book}:${chapter}`);
      }
      expect(cut).toEqual([]);
      expect(w.john.length).toBeGreaterThan(2);
      expect(w.john.every((l, i) => l.to >= l.from && (!i || l.from >= w.john[i - 1]!.to))).toBe(true);
    }, 60_000);
  }

  it('fetches the same King James as the phone', () => {
    const source = readFileSync(path.join(app, 'watch/App/Library.swift'), 'utf8');
    const kjv = /kjv = \(bytes: ([\d_]+), sha256: "([0-9a-f]{64})"\)/.exec(source)!;
    const pack = PACKS.KJV;
    expect([Number(kjv[1]!.replaceAll('_', '')), kjv[2]]).toEqual([pack.bytes, pack.sha256]);
    expect(source).toContain('https://packs.biblecli.org/1/bible-mobile-');
  });
});
