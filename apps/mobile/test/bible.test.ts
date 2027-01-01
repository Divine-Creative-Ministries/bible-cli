import { beforeAll, describe, expect, it, vi } from 'vitest';
import { crossRefs, loadChapter, search, searchByBook, searchWords } from '@/data/bible';
import { expoDatabase } from './native';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/data/packs', () => ({ isInstalled: () => true, openPack: async () => db.current }));

// the tables the packs are built with, holding a few verses
beforeAll(() => {
  const pack = new DatabaseSync(':memory:');
  pack.exec(`
    CREATE TABLE verses (verse_id INTEGER PRIMARY KEY, text TEXT NOT NULL, bridge_end INTEGER);
    CREATE TABLE paragraphs (verse_id INTEGER, eng_offset INTEGER, style TEXT);
    CREATE TABLE headings (verse_id INTEGER, seq INTEGER, text TEXT);
    CREATE TABLE cross_refs (from_verse_id INTEGER, to_verse_start INTEGER, to_verse_end INTEGER, votes INTEGER);
    CREATE VIRTUAL TABLE verse_fts USING fts5(text, content='verses', content_rowid='verse_id', tokenize = "unicode61 remove_diacritics 2 tokenchars '-'");`);
  const verses: Array<[number, string]> = [
    [1_001_020, 'And God said, “Let the waters teem with living creatures, and let birds fly above the earth.”'],
    [24_002_013, '“For My people have committed two evils: They have forsaken Me, the fountain of living water.”'],
    [43_004_010, 'You would have asked Him, and He would have given you living water.'],
    [43_007_038, '“Streams of living water will flow from within him.”'],
    [66_007_017, 'He will lead them to springs of living water, and the living will be glad.'],
    [66_022_001, 'Then the angel showed me a river of the water of life, and the living saw it.'],
    [19_119_001, 'Blessed are those whose way is blameless.'],
    [19_119_009, 'How can a young man keep his way pure?'],
  ];
  for (const [id, text] of verses) pack.prepare('INSERT INTO verses VALUES (?,?,NULL)').run(id, text);
  pack.exec(`INSERT INTO verse_fts(verse_fts) VALUES('rebuild');
    INSERT INTO headings VALUES (19119001, 0, 'Your Word Is a Lamp to My Feet &#1488; ALEPH'), (19119009, 0, '&#1489; BETH');
    INSERT INTO cross_refs VALUES
      (43003016, 45005008, 45005008, 900), (43003016, 62004009, 62004010, 700), (43003016, 62004009, 62004009, 40), (43003016, 43003017, 43003017, 30),
      (43003017, 45005008, 45005011, 20), (43003017, 42019010, 42019010, 800);`);
  db.current = expoDatabase(pack);
});

describe('search', () => {
  it('puts the exact phrase first, then the words apart, each in Bible order', async () => {
    const r = await search('BSB', 'living water');
    expect(r.hits.map((h) => h.verse_id)).toEqual([24_002_013, 43_004_010, 43_007_038, 66_007_017, 1_001_020, 66_022_001]);
    expect(r).toMatchObject({ total: 6, phrase: 4 });
  });

  it('counts only what the chosen part of the Bible has', async () => {
    const r = await search('BSB', 'living water', { scope: { start: 40_000_000, end: 66_999_999 }, limit: 2 });
    expect(r.hits.map((h) => h.verse_id)).toEqual([43_004_010, 43_007_038]);
    expect(r).toMatchObject({ total: 4, phrase: 3 });
    expect((await searchByBook('BSB', 'living water'))[42]).toBe(2);
  });

  it('still finds a word while it’s being typed', async () => {
    expect((await search('BSB', 'living wat')).phrase).toBe(4);
    expect(await search('BSB', 'blameless')).toMatchObject({ total: 1, phrase: 1 });
  });

  it('copes with punctuation on its own', async () => {
    for (const q of ['"', '  ', '’', '" OR *', '-', '(living']) await expect(search('BSB', q)).resolves.toBeDefined();
    expect(searchWords('“Living water,” - he said')).toEqual(['Living', 'water', 'he', 'said']);
  });
});

it('shows Psalm 119’s Hebrew letters, and keeps the first apart from the title', async () => {
  const { headings } = await loadChapter('BSB', 19, 119);
  expect(headings.get(19_119_001)).toEqual(['Your Word Is a Lamp to My Feet', 'א ALEPH']);
  expect(headings.get(19_119_009)).toEqual(['ב BETH']);
});

describe('cross-references', () => {
  it('lists the strongest first, with the span most people chose', async () => {
    expect(await crossRefs([43_003_016])).toEqual([
      { start: 45_005_008, end: 45_005_008, votes: 900 },
      { start: 62_004_009, end: 62_004_010, votes: 740 },
      { start: 43_003_017, end: 43_003_017, votes: 30 },
    ]);
  });

  it('adds up several verses, and leaves out the ones you started from', async () => {
    expect((await crossRefs([43_003_016, 43_003_017])).map((r) => [r.start, r.end, r.votes])).toEqual([
      [45_005_008, 45_005_008, 920],
      [42_019_010, 42_019_010, 800],
      [62_004_009, 62_004_010, 740],
    ]);
  });
});
