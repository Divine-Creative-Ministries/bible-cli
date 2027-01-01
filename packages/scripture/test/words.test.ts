import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadChapter } from '../src/bible.ts';
import { PACKS, setPacks, type PackDb, type PackId, type TranslationId } from '../src/packs.ts';
import { chapterInterlinear, formNotes, inEnglishOrder, interlinear, outline, partInSentence, pieces, placesUsed, putAs, shortVerse, studyWord, verseRoles, waysPut, wordAt, wordsUnder } from '../src/words.ts';

const db = (d: DatabaseSync): PackDb => ({
  getAllAsync: async <T>(sql: string, ...args: Array<string | number>) => d.prepare(sql).all(...args) as T[],
  getFirstAsync: async <T>(sql: string, ...args: Array<string | number>) => (d.prepare(sql).get(...args) as T | undefined) ?? null,
});

/** Numbers as the pack keeps them, seven bits at a time. */
function packed(...ns: number[]) {
  const out: number[] = [];
  for (let n of ns) {
    for (; n > 127; n >>= 7) out.push((n & 127) | 128);
    out.push(n);
  }
  return new Uint8Array(out);
}
const fold = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n);

const V = 43_003_016;
const TEXT = 'He did not much love the world, he gave.';
/** οὐ ἀγάπη-loved κόσμον ἔδωκεν, and an ἀγαπάω with a letter to its number three verses on. */
function small() {
  const originals = new DatabaseSync(':memory:');
  originals.exec(`
    CREATE TABLE morphs (morph_id INTEGER PRIMARY KEY, code TEXT, lang TEXT, pos TEXT, person TEXT, gender TEXT, number_ TEXT, gcase TEXT, tense TEXT, voice TEXT, mood TEXT, stem TEXT, state TEXT, degree TEXT);
    CREATE TABLE words (verse_id INTEGER, word_num INTEGER, part_num INTEGER, lang TEXT, surface TEXT, translit TEXT, lemma TEXT, strongs TEXT, gloss TEXT, morph_id INTEGER, is_default INTEGER);
    CREATE TABLE bsb_words (verse_id INTEGER, src_idx INTEGER, strongs TEXT, word_num INTEGER, word_verse_id INTEGER, eng_start INTEGER, eng_end INTEGER, kind INTEGER);
    CREATE TABLE bsb_supplied (verse_id INTEGER, eng_start INTEGER, eng_end INTEGER, src_idx INTEGER);`);
  originals.exec("INSERT INTO morphs (morph_id, code, lang, pos, tense, voice, mood) VALUES (1, 'V-AAI-3S', 'G', 'verb', 'aorist', 'active', 'indicative')");
  const word = originals.prepare("INSERT INTO words VALUES (?1,?2,1,?3,?4,?5,?6,?7,?8,CASE WHEN ?7 GLOB 'G0025*' OR ?7 = 'G1325' THEN 1 END,1)");
  word.run(V, 1, 'G', 'οὐ', 'ou', 'οὐ', 'G3756', 'not');
  word.run(V, 2, 'G', 'ἠγάπησεν,', 'ēgapēsen', 'ἀγαπάω', 'G0025', 'loved');
  word.run(V, 3, 'G', 'κόσμον', 'kosmon', 'κόσμος', 'G2889', 'world');
  word.run(V, 4, 'G', 'ἔδωκεν.', 'edōken', 'δίδωμι', 'G1325', 'gave');
  word.run(V + 3, 1, 'G', 'ἠγάπησαν', 'ēgapēsan', 'ἀγαπάω', 'G0025G', 'loved');
  word.run(V + 1000, 1, 'G', 'ἀγαπᾷ', 'agapa', 'ἀγαπάω', 'G0025', 'loves');
  word.run(45_005_008, 1, 'G', 'ἀγαπῶν', 'agapōn', 'ἀγαπάω', 'G0025', 'loving');
  const words = new DatabaseSync(':memory:');
  words.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE links (translation TEXT, verse_id INTEGER, spans BLOB);
    CREATE TABLE elsewhere (translation TEXT, verse_id INTEGER, start INTEGER, end INTEGER, strongs TEXT);
    CREATE TABLE renderings (translation TEXT, strongs TEXT, total INTEGER, kind INTEGER, ways TEXT);
    CREATE TABLE roles (verse_id INTEGER, words BLOB);
    CREATE TABLE strongs (strongs TEXT, lemma TEXT, translit TEXT, say TEXT, main TEXT, origin TEXT, means TEXT, kjv TEXT, built TEXT);
    CREATE TABLE lexicon (strongs TEXT, source TEXT, entries TEXT);
    INSERT INTO meta VALUES ('says', '{"did":4,"he":3,"and":2,"the":1}');
    INSERT INTO renderings VALUES ('KJV', 'G0025', 143, 5, '[["love",130,["loved","loveth"]],["beloved",7,[]]]');
    INSERT INTO elsewhere VALUES ('KJV', ${V}, 11, 15, 'G4183');
    INSERT INTO strongs VALUES
      ('G0025', 'ἀγαπάω', 'agapáō', 'ag-ap-ah''-o', 'to love', 'perhaps from [[G5368]]', 'to love (in a social or moral sense), compare [[G5368]]', '(be-)love(-ed)', 'G0026 G9999'),
      ('G0026', 'ἀγάπη', 'agápē', 'ag-ah''-pay', '', 'from [[G0025]]', 'love, i.e. affection or benevolence', 'charity, love', ''),
      ('G5368', 'φιλέω', 'philéō', 'fil-eh''-o', 'to love', '', 'to be a friend to', 'kiss, love', '');`);
  words.prepare('INSERT INTO lexicon VALUES (?,?,?)').run('G0025', 'tbesg', JSON.stringify([{ pos: '', main: 'to love', head: '', lines: [[0, '1', 'of men', '*of men* {43003016}'], [1, 'a', 'to one another', 'to one another']] }]));
  // "did … love" is one word in two places; "not" sits between
  words.prepare('INSERT INTO links VALUES (?,?,?)').run('KJV', V, packed(3, 3, fold(2), 1, 3, fold(1), 6, 4, fold(2), 1, 9, fold(3), 2, 7, fold(4)));
  words.prepare('INSERT INTO links VALUES (?,?,?)').run('KJV', V + 3, packed(0, 9, fold(1)));
  words.prepare('INSERT INTO links VALUES (?,?,?)').run('KJV', V + 1000, packed(200, 3, fold(-1), 4, 4, fold(1)));
  words.prepare('INSERT INTO roles VALUES (?,?)').run(V, packed(fold(2), 2, 1, fold(3), 4, 1, fold(4), 2, 2));
  const KJV = new DatabaseSync(':memory:');
  KJV.exec('CREATE TABLE verses (verse_id INTEGER PRIMARY KEY, text TEXT)');
  const verse = KJV.prepare('INSERT INTO verses VALUES (?,?)');
  verse.run(V, TEXT);
  verse.run(V + 3, 'and loved darkness');
  verse.run(V + 1000, `${'x'.repeat(207)}love him`);
  return { originals, words, KJV };
}
const lend = (packs: Partial<Record<PackId, DatabaseSync>>) =>
  setPacks({ installed: (id) => !!packs[id], open: (id) => (packs[id] ? Promise.resolve(db(packs[id])) : Promise.reject(new Error(`${id} is not downloaded`))) });

describe('the words behind a verse', () => {
  beforeEach(() => lend(small()));

  it('gives each word its English, in one piece or two', async () => {
    const il = await interlinear('KJV', V);
    expect(il.words.map((w) => [w.surface, w.eng])).toEqual([['οὐ', 'not'], ['ἠγάπησεν', 'did … love'], ['κόσμον', 'the world'], ['ἔδωκεν', 'he gave']]);
  });

  it('finds the word under a finger, and says when there is none', async () => {
    const il = await interlinear('KJV', V);
    const at = (s: string) => wordAt(il, TEXT.indexOf(s));
    expect(at('did')).toMatchObject({ word: { word_num: 2 }, span: { start: 3, end: 6 } });
    expect(at('love')).toMatchObject({ word: { word_num: 2 } });
    expect(at('not')).toMatchObject({ word: { word_num: 1 } });
    expect(at('much')).toEqual({ strongs: 'G4183', span: { start: 11, end: 15 } });
    expect(at('He did')).toBeNull();
  });

  it('reads in English order too: a word in two pieces comes twice, and so does what no word is behind', async () => {
    const { steps, silent } = inEnglishOrder(await interlinear('KJV', V));
    expect(steps.map((s) => [s.text, s.word?.surface ?? s.strongs ?? null])).toEqual([
      ['He', null],
      ['did', 'ἠγάπησεν'],
      ['not', 'οὐ'],
      ['much', 'G4183'],
      ['love', 'ἠγάπησεν'],
      ['the world,', 'κόσμον'],
      ['he gave.', 'ἔδωκεν'],
    ]);
    expect(silent).toEqual([]);
    expect(new Set(steps.map((s) => s.key)).size).toBe(steps.length);
  });

  it('puts the words under each verse of a chapter, in their own order or in the English one', async () => {
    const own = await wordsUnder('KJV', 43, 3, false);
    expect(own.map((v) => v.verse)).toEqual([V, V + 3]);
    expect(own[0]!.steps.map((s) => [s.word?.surface, s.text])).toEqual([['οὐ', 'not'], ['ἠγάπησεν', 'loved'], ['κόσμον', 'world'], ['ἔδωκεν', 'gave']]);
    const english = await wordsUnder('KJV', 43, 3, true);
    expect(english[0]!.steps.map((s) => [s.text, s.word?.surface ?? s.strongs ?? null])).toEqual(inEnglishOrder(await interlinear('KJV', V)).steps.map((s) => [s.text, s.word?.surface ?? s.strongs ?? null]));
    expect(own[0]!.steps[1]!.word).toEqual({ key: `${V}:2`, surface: 'ἠγάπησεν', translit: expect.any(String), greek: true });
  });

  it('says what a word does in its own part of the sentence', async () => {
    const il = await interlinear('KJV', V);
    const roles = await verseRoles(V);
    const part = (n: number) => partInSentence(il, roles, `${V}:${n}`);
    expect(part(2)).toBe('To whom or what: “the world”');
    expect(part(3)).toBe('The object of “did … love”');
    expect(part(4)).toBeNull(); // a verb with nothing else in its clause
    expect(part(1)).toBeNull();
  });
});

describe('what a word means', () => {
  beforeEach(() => lend(small()));

  it('brings its family with it, and leaves out one it does not have', async () => {
    const w = (await studyWord('G0025G'))!;
    expect(w).toMatchObject({ strongs: 'G25', lemma: 'ἀγαπάω', main: 'to love' });
    expect(w.from.map((k) => k.lemma)).toEqual(['φιλέω']);
    expect(w.built).toEqual([{ strongs: 'G0026', lemma: 'ἀγάπη', translit: 'agápē', means: 'love' }]);
    expect(w.means).toEqual([{ t: 'text', s: 'to love (in a social or moral sense), compare ' }, { t: 'word', strongs: 'G5368', s: 'φιλέω' }]);
    expect(w.lexicon!.entries[0]!.lines[1]).toEqual({ depth: 1, label: 'a', short: 'to one another', text: 'to one another' });
    expect(await studyWord('G4000')).toBeNull();
  });

  it('reads the marks in a definition', () => {
    // a number after Hebrew stays after it
    expect(pieces('consecutive וְרָעָה, 1 singular')).toEqual([{ t: 'text', s: 'consecutive וְרָעָה\u200e, 1 singular' }]);
    expect(pieces('*love* to God {5006005}; {5006007}, *see {1001001}*')).toEqual([
      { t: 'bold', s: 'love' },
      { t: 'text', s: ' to God ' },
      { t: 'verse', v: 5_006_005, s: 'Deut 6:5' },
      { t: 'text', s: '; ' },
      { t: 'verse', v: 5_006_007, s: '6:7' },
      { t: 'text', s: ', ' },
      { t: 'bold', s: 'see ' },
      { t: 'verse', v: 1_001_001, s: 'Gen 1:1' },
    ]);
    expect(shortVerse(62_004_008)).toBe('1 John 4:8');
  });

  it('numbers the meanings', () => {
    const line = (depth: number, label: string, short: string) => ({ depth, label, short, text: short });
    const entry = (main: string, ...lines: ReturnType<typeof line>[]) => ({ pos: '', main, head: '', lines });
    // a 1 with nothing beside it goes on the line of its a
    expect(outline([entry('beginning', line(0, '1', ''), line(1, 'a', 'of a kingdom'), line(1, 'b', 'of fruits'), line(0, '2', 'the best'))]).map((l) => `${l.depth} ${l.over ?? ''}${l.label} ${l.says}`)).toEqual(['1 1a Of a kingdom', '1 b Of fruits', '0 2 The best']);
    // a level the lexicon skipped leaves no gap
    expect(outline([entry('this', line(0, '1', 'as a noun'), line(1, 'a', ''), line(3, 'α', 'before the noun'), line(3, 'β', 'after the noun'))]).map((l) => `${l.depth} ${l.over ?? ''}${l.label} ${l.says}`)).toEqual(['0 1 As a noun', '2 aα Before the noun', '2 β After the noun']);
    // a kind of verb says what kind it is
    expect(outline([entry('create', line(0, 'Niphal', ''), line(1, '1', 'be created'))]).map((l) => `${l.label}: ${l.says}`)).toEqual(['Niphal: done to someone, or to oneself', '1: Be created']);
    // two words spelled alike
    expect(outline([entry('ram', line(0, '1', 'as food')), entry('pillar')]).map((l) => `${l.depth} ${l.label} ${l.says}`)).toEqual(['0 I Ram', '1 1 As food', '0 II Pillar']);
    expect(outline([entry('kindness', line(0, 'I', 'of man'), line(1, '1', 'favours'), line(0, 'II', 'of God')), entry('shame')]).map((l) => `${l.depth} ${l.label}: ${l.says}`)).toEqual(['0 Kindness: ', '1 I: Of man', '2 1: Favours', '1 II: Of God', '0 Shame: ']);
    expect(outline([entry('Yahweh', line(0, '2', 'the phrase'))]).map((l) => l.says)).toEqual(['Yahweh', 'The phrase']);
  });

  it('puts grammar in plain words, by language', () => {
    expect(formNotes({ parsing: 'Perfect · active', lang: 'G' })).toEqual([{ name: 'Perfect', means: 'done, with a result that lasts' }, { name: 'active', means: null }]);
    expect(formNotes({ parsing: 'Qal · perfect', lang: 'A' })[1]!.means).toBe('a whole action, usually finished');
    expect(formNotes({ parsing: '', lang: 'H' })).toEqual([]);
  });
});

describe('how it is put, and where', () => {
  beforeEach(() => lend(small()));

  it('counts the ways', async () => {
    expect(await waysPut('KJV', 'G25')).toEqual({ total: 143, ways: [{ word: 'love', count: 130, also: ['loved', 'loveth'], kind: 5 }, { word: 'beloved', count: 7, also: [], kind: 5 }] });
    expect(await waysPut('KJV', 'G4000')).toEqual({ total: 0, ways: [] });
    const says = { was: 4, he: 3, him: 3, into: 2, the: 1, of: 1, this: 1 };
    expect(putAs('He loveth', says)).toBe('loveth');
    expect(putAs("into the king's", says)).toBe('king');
    expect(putAs('he was', says)).toBe('was');
    expect(putAs('of him', says)).toBe('him');
    expect(putAs('Day by day', { ...says, by: 2 })).toBe('day');
    // a word that's mostly "into" is still that beside a "him"
    expect(putAs('into him', says, 2)).toBe('into');
    expect(putAs('into this way', says, 2)).toBe('way');
  });

  it('lists the places, some at a time, leaving out a verse the translation does not have', async () => {
    const first = await placesUsed('G0025', 'KJV', { limit: 2 });
    expect(first.places.map((p) => [p.verseId, p.spans.map((s) => p.text.slice(s.start, s.end))])).toEqual([[V, ['did', 'love']], [V + 3, ['and loved']]]);
    const rest = await placesUsed('G0025', 'KJV', { limit: 2, after: first.next! });
    expect(rest.places.map((p) => [p.verseId, p.spans.map((s) => p.text.slice(s.start, s.end))])).toEqual([[V + 1000, ['love']]]);
    expect(rest.next).toBeNull();
  });

  it('keeps to a book, and to one way of putting it', async () => {
    expect((await placesUsed('G0025', 'KJV', { book: 45 })).places).toEqual([]);
    const put = { word: 'Loved', count: 1, also: [], kind: 5 };
    expect((await placesUsed('G0025', 'KJV', { book: 43, way: put })).places.map((p) => p.verseId)).toEqual([V + 3]);
  });

  it('keeps to the places it means one thing, some at a time', async () => {
    const only = [{ verse: V, word: 2 }, { verse: V + 1000, word: 1 }];
    const first = await placesUsed('G0025', 'KJV', { only, limit: 1 });
    expect(first.places.map((p) => [p.verseId, p.spans.map((s) => p.text.slice(s.start, s.end))])).toEqual([[V, ['did', 'love']]]);
    expect((await placesUsed('G0025', 'KJV', { only, limit: 1, after: first.next! })).places.map((p) => p.verseId)).toEqual([V + 1000]);
    // another word of the same verse isn't lit
    expect((await placesUsed('G0025', 'KJV', { only: [{ verse: V, word: 4 }] })).places[0]!.spans).toEqual([]);
    expect((await placesUsed('G0025', 'KJV', { only, book: 45 })).places).toEqual([]);
  });
});

const file = (id: PackId) => ['assets/packs', 'packs'].map((d) => join(import.meta.dirname, '../../../apps/mobile', d, PACKS[id].file)).find((p) => existsSync(p));
const REAL: PackId[] = ['words', 'originals', 'BSB', 'KJV', 'WEB', 'ASV'];
describe.skipIf(!REAL.every(file))('the real packs', () => {
  beforeEach(() => lend(Object.fromEntries(REAL.map((id) => [id, new DatabaseSync(file(id)!, { readOnly: true })]))));
  const held = async (t: TranslationId, v: number, word: string) => {
    const il = await interlinear(t, v);
    const hit = wordAt(il, il.text.indexOf(word));
    return hit && 'word' in hit ? hit.word.strongs.slice(0, 5) : hit;
  };

  it.each([
    ['KJV', V, 'loved', 'G0025'],
    ['WEB', V, 'world', 'G2889'],
    ['ASV', V, 'believeth', 'G4100'],
    ['BSB', V, 'perish', 'G0622'],
    ['KJV', 1_001_001, 'created', 'H1254'],
    ['WEB', 1_001_001, 'heavens', 'H8064'],
    ['ASV', 19_023_001, 'shepherd', 'H7462'],
    ['KJV', 46_013_004, 'Charity', 'G0026'],
    ['WEB', 33_006_008, 'mercy', 'H2617'],
  ] as const)('%s %i: holding “%s” opens %s', async (t, v, word, strongs) => {
    expect(await held(t, v, word)).toBe(strongs);
  });

  it('counts from the same place as the page, which leaves out the KJV’s paragraph marks', async () => {
    const page = await loadChapter('KJV', 43, 3);
    const il = await interlinear('KJV', V);
    expect(il.text).toBe(page.verses[15]!.text);
    const loved = wordAt(il, page.verses[15]!.text.indexOf('loved'));
    expect(loved && 'span' in loved ? il.text.slice(loved.span.start, loved.span.end) : '').toBe('loved');
    const [place] = (await placesUsed('G0025', 'KJV', { book: 43 })).places;
    expect(place!.verseId).toBe(V);
    expect(place!.spans.map((s) => place!.text.slice(s.start, s.end))).toEqual(['loved']);
  });

  it.each(['BSB', 'KJV', 'WEB', 'ASV'] as const)('%s: English order is the verse as it reads, and leaves no word out', async (t) => {
    const close = (x: string) => x.replace(/\s+/g, '');
    for (const [book, chapter] of [[1, 6], [19, 3], [23, 53], [43, 3], [45, 8]] as const)
      for (const il of (await chapterInterlinear(t, book, chapter)).values()) {
        const { steps, silent } = inEnglishOrder(il);
        expect(close(steps.map((s) => s.text).join(''))).toBe(close(il.text));
        expect(new Set([...steps.flatMap((s) => (s.word ? [s.word.key] : [])), ...silent.map((w) => w.key)])).toEqual(new Set(il.words.map((w) => w.key)));
      }
  });

  it('puts a psalm’s title only under a version that has it, so every word there can be opened', async () => {
    for (const t of ['BSB', 'KJV', 'WEB', 'ASV'] as const)
      for (const english of [false, true]) {
        const [first] = await wordsUnder(t, 19, 23, english);
        const known = new Set((await interlinear(t, 19_023_001)).words.map((w) => w.key));
        expect(first!.steps.filter((s) => s.word && !known.has(s.word.key)).map((s) => s.text), t).toEqual([]);
        expect(first!.steps.some((s) => s.word?.key === '19023000:1'), t).toBe(t === 'BSB');
      }
  });
  it('keeps the brackets around a word the Hebrew doesn’t have', async () => {
    const [, second] = await wordsUnder('BSB', 1, 1, false);
    expect(second!.steps.map((s) => s.text)).toContain('[was] over');
    for (const [book, chapter] of [[1, 1], [19, 23], [43, 3]] as const)
      for (const { steps } of await wordsUnder('BSB', book, chapter, false)) for (const { text } of steps) expect(text.split('[').length, text).toBe(text.split(']').length);
  });

  it('finds the small Hebrew words the KJV’s numbers leave out', async () => {
    const behind = async (verse: number) => inEnglishOrder(await interlinear('KJV', verse)).steps.filter((x) => x.word).map((x) => [x.text, x.word!.strongs.slice(0, 5)]);
    // "and that every imagination of the thoughts of his heart was only evil continually"
    expect((await behind(1_006_005)).find(([text]) => /every/.test(text!))?.[1]).toBe('H3605');
    // the ten words: "Thou shalt not kill"
    for (const v of [13, 14, 15]) expect(await behind(2_020_000 + v)).toContainEqual(['not', 'H3808']);
    expect((await behind(1_011_002))[0]).toEqual(['And it came to pass,', 'H1961']);
    expect((await behind(23_007_014)).find(([text]) => /^Behold/.test(text!))?.[1]).toBe('H2009');
  });

  it('knows “my”, “us” and “our” in the KJV’s New Testament', async () => {
    const said = async (verse: number, english: string) => {
      const il = await interlinear('KJV', verse);
      const at = wordAt(il, il.text.indexOf(english));
      return at && 'word' in at ? at.word.surface : null;
    };
    expect(await said(40_006_009, 'Our')).toBe('ἡμῶν'); // "Our Father which art in heaven"
    expect(await said(40_006_011, 'us')).toBe('ἡμῖν');
    expect(await said(40_003_017, 'my')).toBe('μου'); // "This is my beloved Son"
  });

  it('gives a chapter the same words as each of its verses', async () => {
    for (const t of ['BSB', 'KJV'] as const) for (const [verseId, il] of await chapterInterlinear(t, 19, 51)) expect(il).toEqual(await interlinear(t, verseId));
  });

  it('keeps the dictionary’s own divisions: kindness “of man”, and “of God”', async () => {
    const tops = async (s: string) => outline((await studyWord(s))!.lexicon!.entries).filter((l) => /^[IVX]+$/.test(l.label)).map((l) => `${l.label} ${l.says}`);
    expect(await tops('H2617')).toEqual(['I Of man', 'II Of God: kindness, lovingkindness in condescending to the needs of his creatures']);
    expect(await tops('H1285')).toEqual(['I Between men', 'II Between God and man', 'III Phrases']);
  });
  it('says what each form of a verb means, when the dictionary does', async () => {
    const form = async (s: string, label: string) => outline((await studyWord(s))!.lexicon!.entries).find((l) => l.label === label)?.says;
    expect(await form('H6912', 'Niphal')).toBe('be buried');
    expect(await form('H4135', 'Niphal')).toMatch(/be circumcised|circumcise/);
  });
  it('gives a person or a place by name, not by what the name is made from', async () => {
    const main = async (s: string) => (await studyWord(s))!.main;
    expect(await Promise.all(['H1661', 'H7927', 'H0121', 'H4429', 'H8339'].map(main))).toEqual(['Gath', 'Shechem', 'Adam', 'Melech', 'Sheshbazzar']);
    // the word it's made from keeps its meaning, and so does what the dictionary says under the name
    expect(await main('H4428')).toBe('king');
    expect(outline((await studyWord('H1661'))!.lexicon!.entries).map((l) => l.says)).toEqual(['Wine-press']);
    // that one's entry was about another word
    expect((await studyWord('H8339'))!.lexicon).toBeNull();
  });

  it('leaves the scholars’ asides out of the short meanings', async () => {
    const says = outline((await studyWord('G4983'))!.lexicon!.entries).map((l) => l.says);
    expect(says).toEqual(expect.arrayContaining(['Of the bodies of animals: living', 'Of inanimate objects', 'Of any corporeal substance']));
    // they're still in the entry itself
    expect(JSON.stringify((await studyWord('G4983'))!.lexicon!.entries)).toContain('Plato');
    const all = new DatabaseSync(file('words')!, { readOnly: true }).prepare('SELECT entries FROM lexicon').all() as Array<{ entries: string }>;
    const short = all.flatMap((r) => (JSON.parse(r.entries) as Array<{ lines: Array<[number, string, string, string]> }>).flatMap((e) => e.lines.map((l) => l[2])));
    expect(short.filter((x) => x.split('(').length !== x.split(')').length || /and elsewhere\)|\bll?\. ?with\b/.test(x))).toEqual([]);
  });

  it('spells Hebrew the way it’s said', async () => expect((await studyWord('H2617'))!.translit).toBe('chesed'));

  it('calls people and places what they’re called now', async () => {
    const mains = Object.fromEntries(await Promise.all(['H3091', 'H0053', 'H1835', 'H1008', 'H0085', 'H4709', 'H3097'].map(async (s) => [s, (await studyWord(s))!.main])));
    expect(mains).toEqual({ H3091: 'Joshua', H0053: 'Absalom', H1835: 'Dan', H1008: 'Bethel', H0085: 'Abraham', H4709: 'Mizpah', H3097: 'Joab' });
  });

  it('writes two Greek words that ran together once, and studies the one that isn’t “and”', async () => {
    const { words } = await interlinear('KJV', 43_015_004);
    expect(words[3]).toMatchObject({ surface: 'κἀγὼ', translit: 'kagō', strongs: 'G1473', gloss: 'and I myself', eng: 'and I' });
  });

  it('opens the right entry for words the source files under more than one', async () => {
    const mains = async (s: string) => (await studyWord(s))!.lexicon!.entries.map((e) => e.main);
    expect(await mains('H0430')).toEqual(['God']);
    expect((await mains('H5892'))[0]).toBe('city, town');
    expect((await mains('H7965'))[0]).toMatch(/peace/);
  });

  it('has something to say about every word it is likely to be asked about', async () => {
    const d = new DatabaseSync(file('originals')!, { readOnly: true });
    const common = d.prepare("SELECT substr(strongs, 1, 5) AS s, COUNT(*) AS n FROM words WHERE strongs IS NOT NULL AND strongs NOT GLOB 'H9*' AND is_default = 1 GROUP BY s HAVING n >= 50").all() as Array<{ s: string }>;
    const missing: string[] = [];
    for (const { s } of common) {
      const w = await studyWord(s);
      if (!w?.lemma || !(w.main || w.means.length)) missing.push(s);
    }
    expect(missing.length / common.length).toBeLessThan(0.02);
  });
});
