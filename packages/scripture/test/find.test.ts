import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { find, findVerses, forgetIndex, inWords, lettersApart, placeNamed, plainWords, withoutAsking } from '../src/find.ts';
import { PACKS, setPacks, type PackDb, type PackId } from '../src/packs.ts';

const db = (d: DatabaseSync): PackDb => ({
  getAllAsync: async <T>(sql: string, ...args: Array<string | number>) => d.prepare(sql).all(...args) as T[],
  getFirstAsync: async <T>(sql: string, ...args: Array<string | number>) => (d.prepare(sql).get(...args) as T | undefined) ?? null,
});
const lend = (packs: Partial<Record<PackId, DatabaseSync>>) =>
  setPacks({ installed: (id) => !!packs[id], open: (id) => (packs[id] ? Promise.resolve(db(packs[id])) : Promise.reject(new Error(`${id} is not downloaded`))) });
afterEach(forgetIndex);

/** Five verses in four parts, and a few words that point at them, with more that all point at the first. */
function small(more: readonly string[] = []) {
  const search = new DatabaseSync(':memory:');
  search.exec('CREATE TABLE lists (name TEXT PRIMARY KEY, data BLOB NOT NULL); CREATE TABLE points (word INTEGER PRIMARY KEY, at BLOB NOT NULL, strength BLOB NOT NULL);');
  const verses = [1_022_013, 42_019_004, 42_019_005, 43_003_016, 45_008_028];
  const points: Array<[words: string, at: Record<number, number>]> = [
    ['climb climbed', { 1: 250, 2: 60 }],
    ['tree trees', { 1: 200, 0: 40 }],
    ['zacchaeus', { 1: 255, 2: 255 }],
    ['love loved loves', { 3: 240, 4: 120 }],
    ['world', { 3: 200 }],
    ['good', { 4: 220, 3: 100 }],
    ['the', { 0: 5, 1: 5, 2: 5, 3: 5, 4: 5 }],
    ['faint', { 0: 20 }],
    ['five', { 2: 90 }],
    ['thousand', { 2: 90 }],
    ...more.map((w): [string, Record<number, number>] => [w, { 0: 1 }]),
  ];
  const list = search.prepare('INSERT INTO lists VALUES (?, ?)');
  list.run('words', points.map(([w]) => w).join('\n'));
  list.run('verses', new Uint8Array(Uint32Array.from(verses).buffer));
  list.run('parts', new Uint8Array(Uint16Array.from([0, 1, 1, 2, 3]).buffer));
  list.run('titles', ['The Ram', 'Zacchaeus', 'Born Again', ''].join('\n'));
  const point = search.prepare('INSERT INTO points VALUES (?, ?, ?)');
  points.forEach(([, at], i) => point.run(i, new Uint8Array(Uint16Array.from(Object.keys(at).map(Number)).buffer), Uint8Array.from(Object.values(at))));
  const BSB = new DatabaseSync(':memory:');
  BSB.exec(`CREATE TABLE verses (verse_id INTEGER PRIMARY KEY, text TEXT);
    INSERT INTO verses VALUES (42019004, '¶ So he ran on ahead and climbed a sycamore tree'), (43003016, 'For God so loved the world'), (45008028, 'works all things together for the good of those who love Him');`);
  return { search, BSB };
}

describe('reading what was typed', () => {
  it('spells words the way the index does', () => {
    expect(plainWords('Don’t WORRY, about the king’s 5,000 cafés')).toEqual(['dont', 'worry', 'about', 'the', 'king', '5000', 'cafes']);
    expect([5, 40, 144, 5000, 144_000].map((n) => inWords(n).join(' '))).toEqual(['five', 'forty', 'one hundred forty four', 'five thousand', 'one hundred forty four thousand']);
  });

  it('counts slips of the thumb', () => {
    expect(lettersApart('jeremiah', 'jeremiah', 2)).toBe(0);
    expect(lettersApart('jerimiah', 'jeremiah', 2)).toBe(1);
    expect(lettersApart('jeremaih', 'jeremiah', 2)).toBe(1);
    expect(lettersApart('jonah', 'jeremiah', 2)).toBe(3);
  });

  it('takes off the asking and keeps the verse', () => {
    const left = (q: string) => withoutAsking(plainWords(q)).join(' ');
    expect(left('I kind of remember the verse about being anxious for nothing')).toBe('being anxious for nothing');
    expect(left('where does it say that God knows my name')).toBe('god knows my name');
    expect(left('what does the bible say about tattoos')).toBe('tattoos');
    expect(left('is there a verse for a new mom')).toBe('a new mom');
    expect(left('the story of the prodigal son')).toBe('the prodigal son');
    // these are the verse
    for (const q of ['part the red sea', 'the one who endures to the end', 'say the word and my servant will be healed', 'who is my neighbor', 'all scripture is inspired', 'what is the bible'])
      expect(left(q)).toBe(q);
  });

  it('hears where somebody says it is, and knows Mark can be a person', () => {
    const place = (q: string) => placeNamed(plainWords(q));
    expect(place('in romans all things work together')).toEqual({ books: [45], chapter: undefined, rest: ['all', 'things', 'work', 'together'] });
    expect(place('Psalm 23 shepherd')).toEqual({ books: [19], chapter: 23, rest: ['shepherd'] });
    expect(place('love in first corinthians').books).toEqual([46, 47]);
    for (const q of ['from john the baptist', 'the mark of the beast', 'job loses everything', 'john 3', 'ruth and boaz']) expect(place(q).books, q).toEqual([]);
  });
});

describe('finding a verse', () => {
  it('adds up what the words point at, and answers once for each part', async () => {
    lend(small());
    const found = await findVerses('the man who climbed a tree');
    expect(found.map((f) => [f.verse_id, f.title, f.likely])).toEqual([[42_019_004, 'Zacchaeus', true]]);
  });

  it('finishes the word being typed, and forgives a slip in one that is done', async () => {
    lend(small());
    expect((await findVerses('zacch'))[0]?.verse_id).toBe(42_019_004);
    expect(await findVerses('zacch ')).toEqual([]);
    expect((await findVerses('zachaeus '))[0]?.verse_id).toBe(42_019_004);
  });

  it('reads numbers as words', async () => {
    lend(small());
    expect((await findVerses('5,000'))[0]?.verse_id).toBe(42_019_005);
  });

  it('keeps to the part of the Bible asked for', async () => {
    lend(small());
    expect((await findVerses('love', { scope: { start: 45_000_000, end: 45_999_999 } })).map((f) => f.verse_id)).toEqual([45_008_028]);
  });

  it('leans toward the book that was named', async () => {
    lend(small());
    // the two are level until somebody says which
    expect((await findVerses('good love in romans'))[0]?.verse_id).toBe(45_008_028);
    expect((await findVerses('good love in john'))[0]?.verse_id).toBe(43_003_016);
  });

  it('would rather say nothing than guess', async () => {
    lend(small());
    expect(await findVerses('')).toEqual([]);
    expect(await findVerses('xylophone')).toEqual([]);
    expect(await findVerses('feint xylophone')).toEqual([]);
  });

  it('shows the words of the translation, and where the telling ones are', async () => {
    lend(small());
    const [match] = await find('BSB', 'the climb trees');
    expect(match!.text).toBe('So he ran on ahead and climbed a sycamore tree');
    expect(match!.said.map(([a, b]) => match!.text.slice(a, b))).toEqual(['climbed', 'tree']);
  });

  it('leaves out a verse the translation does not have', async () => {
    lend(small());
    expect(await findVerses('five thousand')).toHaveLength(1);
    expect(await find('BSB', 'five thousand')).toEqual([]);
  });

  it('finds the same thing however much was searched for before', async () => {
    const others = Array.from({ length: 700 }, (_, i) => `zz${inWords(i).join('')}`);
    lend(small(others));
    // what was looked up is kept, until there are too many to keep. The words being searched for must not go with them
    for (const w of others) expect((await findVerses(`${w} love `))[0]?.verse_id, w).toBe(43_003_016);
  });

  it('can be asked again after the index was not there', async () => {
    lend({});
    await expect(findVerses('tree')).rejects.toThrow('not downloaded');
    lend(small());
    expect(await findVerses('tree')).not.toEqual([]);
  });
});

const PACK = join(import.meta.dirname, '../../../apps/mobile/assets/packs', PACKS.search.file);
describe.skipIf(!existsSync(PACK))('the real index', () => {
  const real = () => lend({ search: new DatabaseSync(PACK, { readOnly: true }) });

  it.each([
    ['blind', 0.94],
    ['tune', 0.91],
  ])('gets %s.json right in the first three', async (name, floor) => {
    real();
    const asked = JSON.parse(readFileSync(join(import.meta.dirname, `../tools/search/${name}.json`), 'utf8')) as Array<{ q: string; ok: Array<[number, number]> }>;
    let right = 0;
    for (const { q, ok } of asked) if ((await findVerses(q, { limit: 3 })).some(({ verse_id: v }) => ok.some(([a, b]) => v >= a && v <= b))) right++;
    expect(right / asked.length).toBeGreaterThanOrEqual(floor);
  });

  it('has nothing to say when none of the words mean anything to it', async () => {
    real();
    for (const q of ['netflix password reset', 'asdfgh qwerty zxcv', 'iphone bluetooth']) expect(await findVerses(q), q).toEqual([]);
  });
});
