import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOUBTED, doubtedAt, fileOf, footnotes, lettersIn, VERSIONS, type Version } from '../src/index.ts';

const data = join(import.meta.dirname, '../data');
const read = async (file: string): Promise<unknown> => JSON.parse(readFileSync(join(data, file), 'utf8'));
const notes = footnotes(read);
const versions = Object.keys(VERSIONS) as Version[];
const one = (verse: number) => ({ start: verse, end: verse });

describe('the data', () => {
  it('has a file for every book of every version', () => {
    const wanted = versions.flatMap((v) => Array.from({ length: 66 }, (_, i) => fileOf(v, i + 1)));
    expect(readdirSync(data).sort()).toEqual(wanted.sort());
  });
  it('has nothing left of the markup it was made from, and no note without words', async () => {
    for (const file of readdirSync(data)) {
      const book = Number(file.slice(5, 7));
      for (const [verse, all] of Object.entries((await read(file)) as Record<string, Array<[string, string]>>)) {
        expect(Math.floor(Number(verse) / 1e6), `${file} ${verse}`).toBe(book);
        for (const [on, words] of all) {
          expect(words.length, `${file} ${verse}`).toBeGreaterThan(1);
          expect(`${on} ${words}`, `${file} ${verse}`).not.toMatch(/\\|\s{2}|¶|\bundefined\b/);
          // every link closes, and leads to a verse of the Bible
          expect(words.replace(/\{\d{7,8}(?:-\d{7,8})?\|[^{}|]+\}/g, ''), `${file} ${verse}`).not.toMatch(/[{}|]/);
          expect((words.match(/_/g) ?? []).length % 2, `${file} ${verse}: ${words}`).toBe(0);
        }
      }
    }
  });
});

describe('the notes on a passage', () => {
  it('are the open version’s own, in order', async () => {
    const [bsb] = await notes.on('BSB', one(1001006));
    expect(bsb).toMatchObject({ version: 'BSB', verse: 1001006 });
    expect(bsb!.words).toMatch(/^Or _a canopy_/);
    expect((await notes.on('KJV', one(1001006)))[0]).toEqual({ version: 'KJV', verse: 1001006, on: 'firmament', words: 'Heb. expansion' });
    const chapter = await notes.on('BSB', { start: 43001001, end: 43001999 });
    expect(chapter.length).toBeGreaterThan(5);
    expect(chapter.map((n) => n.verse)).toEqual(chapter.map((n) => n.verse).sort((a, b) => a - b));
  });
  it('say in every version where some early manuscripts don’t have it, and say it once', async () => {
    for (const version of versions)
      for (const [from, asked] of [
        [41016008, one(41016015)],
        [41016008, { start: 41016001, end: 41016999 }],
        [43007052, { start: 43007001, end: 43007999 }],
        [43007052, one(43007053)],
        [43007052, { start: 43008001, end: 43008999 }],
      ] as const) {
        const said = (await notes.on(version, asked)).filter((n) => n.words.startsWith('Some early manuscripts'));
        expect(said, `${version} ${asked.start}`).toHaveLength(1);
        expect(said[0]).toMatchObject({ version: 'BSB', verse: from });
      }
    expect((await notes.on('KJV', [43008001, 43008030])).filter((n) => n.version !== 'KJV')).toHaveLength(1);
    expect((await notes.on('KJV', [43007001, 43008030])).filter((n) => n.version !== 'KJV')).toEqual([]);
    expect((await notes.on('KJV', one(43008012))).filter((n) => n.version !== 'KJV')).toEqual([]);
  });
});

describe('the notes on verses picked one by one', () => {
  it('leave out what’s between them', async () => {
    const all = await notes.on('BSB', [43001005, 43001018]);
    expect([...new Set(all.map((n) => n.verse))]).toEqual([43001005, 43001018]);
  });
});

describe('the line on the page', () => {
  it('opens a passage, and says so again at the top of the chapter it goes on in', () => {
    expect([41016009, 43007053, 43008001].map((v) => doubtedAt(v)?.start)).toEqual([41016009, 43007053, 43007053]);
    expect([41016001, 41016008, 41016010, 43007052, 43008002, 43008012, 43009001].map(doubtedAt)).toEqual(Array(7).fill(undefined));
  });
  it('is the Berean translators’ own sentence', async () => {
    for (const d of DOUBTED) {
      const [note] = (await notes.on('BSB', one(d.from))).filter((n) => n.words.startsWith('Some early'));
      expect(note!.words.replace(/\{\d+\|([^}]*)\}/g, '$1').startsWith(d.says), d.says).toBe(true);
    }
  });
});

describe('the letters in them', () => {
  const said = (version: Version, words: string) => lettersIn([{ version, verse: 1001001, on: '', words }]);
  it('are explained when they’re there, and MT by whose note it is', () => {
    expect(said('BSB', 'LXX _Your enemies take Your cities in vain_')).toEqual(['LXX is the Septuagint, the Old Testament in Greek.']);
    expect(said('BSB', 'Hebrew; MT _him_')[0]).toMatch(/Masoretic/);
    expect(said('WEB', 'MT and TR read “him”')[0]).toMatch(/Majority/);
    expect(said('KJV', 'Heb. expansion')).toEqual(['Heb. is what the Hebrew says word for word.']);
    expect(said('BSB', 'NE, WH, BYZ, and TR _LORD_').at(-1)).toBe('NE and WH are printed editions of the Greek New Testament.');
    expect(said('BSB', 'WH _in tongues_')).toEqual(['WH is a printed edition of the Greek New Testament.']);
    expect(said('KJV', 'Or, a canopy')).toEqual([]);
  });
  it('are all known, but for four that the translators don’t explain themselves', async () => {
    const plain = new Set(['LORD', 'YHWH', 'BC', 'AD', 'THE', 'KING', 'OF', 'JEWS', 'GOD', 'AM', 'WHO', 'WILL', 'BE', 'WHAT', 'YAH']);
    const unknown = new Set<string>();
    for (const version of ['BSB', 'WEB'] as const)
      for (let book = 1; book <= 66; book++)
        for (const n of await notes.on(version, { start: book * 1e6, end: book * 1e6 + 999999 }))
          for (const [letters] of n.words.matchAll(/(?<![\p{L}])[A-Z]{2,}(?![\p{L}])/gu)) if (!plain.has(letters) && !lettersIn([{ ...n, words: letters }]).length) unknown.add(`${version} ${letters}`);
    expect([...unknown].sort()).toEqual(['BSB HF', 'BSB PT', 'WEB FH', 'WEB RP']);
  });
});
