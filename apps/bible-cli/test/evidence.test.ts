import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import { byKey, bySense, cut, expectedByChance, plainGloss, standsOut, usesOfRun } from '../src/evidence.js';
import { whatNameIs } from '../src/commands/discover.js';
import { ask, makeLittleBible, type Answer } from './fixtures/little-bible.js';

describe('a list that stops', () => {
  it('says how much of it is there, and what to do for the rest', () => {
    expect(cut(121, 30, 'Raise --limit.')).toEqual({ total: 121, shown: 30, truncated: true, hint: 'Raise --limit.' });
    expect(cut(4, 4, 'Raise --limit.')).toEqual({ total: 4, shown: 4, truncated: false });
  });
});

describe("Strong's numbers", () => {
  it('keeps Hebrew and Greek apart, which share their numbers', () => {
    expect(byKey('H4102')).toEqual({ sql: "strongs_num = ? AND strongs_suffix IS NULL AND lang IN ('H','A')", args: [4102] });
    expect(byKey('G4102', 'w')).toEqual({ sql: "w.strongs_num = ? AND w.strongs_suffix IS NULL AND w.lang = 'G'", args: [4102] });
  });
  it('takes a plain number for every sense of the word, and a lettered one for its own', () => {
    expect(bySense('H2617').sql).not.toContain('strongs_suffix');
    expect(bySense('H2617A')).toEqual({ sql: "strongs_num = ? AND strongs_suffix = ? AND lang IN ('H','A')", args: [2617, 'A'] });
  });
});

describe('shared wording and chance', () => {
  const pairs = 138_000 * 464_000;
  it('expects "I, the word, the" many times over, and "seated at my right hand" never', () => {
    expect(expectedByChance([2583, 19_800, 331, 19_800], 138_000, pairs)).toBeGreaterThan(1);
    expect(expectedByChance([91, 1497, 54, 1497, 5], 138_000, pairs)).toBeLessThan(0.01);
  });
  it('reads a lemma written as several words as one', () => {
    const uses: Record<string, number> = { κυριοσ: 717, 'επω ερω ειπον': 930, μου: 564 };
    expect(usesOfRun('επω ερω ειπον κυριοσ μου', (w) => uses[w] ?? 0)).toEqual([930, 717, 564]);
  });
  it("doesn't call a word nobody uses a common one", () => {
    expect(usesOfRun('αβγ κυριοσ', (w) => (w === 'κυριοσ' ? 717 : 0))).toEqual([0, 717]);
  });
});

describe('words that stand out', () => {
  it('puts a word a chapter keeps using before one that is only rare', () => {
    // "wood" five times in Genesis 22, and "bound", which is there once and nowhere else
    expect(standsOut(5, 330, 152, 300_000)).toBeGreaterThan(standsOut(1, 330, 1, 300_000));
  });
  it('is nothing for a word used no more than anywhere else', () => {
    expect(standsOut(10, 330, 9091, 300_000)).toBe(0);
  });
  it("drops the verse's punctuation from a gloss", () => {
    expect(plainGloss('of faith,')).toBe('of faith');
    expect(plainGloss('[the] LORD.”')).toBe('[the] LORD');
  });
});

describe('who a name is', () => {
  it("says what the source says, and not the date it guesses", () => {
    expect(whatNameIs('x\tKing of Israel living at the time of Divided Monarchy', 'Zechariah')).toBe('King of Israel');
    expect(whatNameIs('x\tZechariah', 'Zechariah')).toBeNull();
  });
});

describe('the commands, on a little Bible', () => {
  let dir: string;
  const bible = (...args: string[]): Promise<Answer> => ask(dir, ...args);
  beforeAll(() => {
    dir = makeLittleBible();
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  describe('survey', () => {
    it('finds the Hebrew word and the Greek one behind an English word, each in its own testament', async () => {
      const { data } = await bible('survey', 'covenant');
      expect(data.mode).toBe('english');
      expect(data.dossiers.map((d: { strongs: string }) => d.strongs)).toEqual(['H1285', 'G1242']);
      // the object marker is in every verse of covenant, and in most of the others
      expect(data.underlying_original_words.map((w: { strongs: string }) => w.strongs)).not.toContain('H0853');
      expect(data.underlying_original_words[0]).toMatchObject({ strongs: 'H1285', n: 8, of: 8, testament: 'OT' });
    });
    it('takes "sin" for sin, and names the desert too', async () => {
      const { data } = await bible('survey', 'sin');
      expect(data.mode).toBe('english');
      expect(data.dossiers[0].strongs).toBe('H2403');
      expect(data.spelled_the_same).toMatchObject([{ strongs: 'H5512' }]);
      expect(data.with_other_forms).toBeGreaterThan(data.verses_containing);
    });
    it("takes a Hebrew word in English letters for the Hebrew word", async () => {
      const { data } = await bible('survey', 'chesed');
      expect(data.mode).toBe('lemma-or-translit');
      expect(data.dossiers[0]).toMatchObject({ strongs: 'H2617', total: 3, senses: [{ strongs: 'H2617A', n: 2 }, { strongs: 'H2617B', n: 1 }] });
    });
    it("doesn't give a Greek number a Hebrew word's meaning", async () => {
      const { data } = await bible('survey', 'G4102');
      expect(data.dossier).toMatchObject({ lemma: 'πίστις', short_gloss: 'faith', total: 3, by_testament: { OT: 0, NT: 3 } });
    });
    it('says which translation has a word this one lacks', async () => {
      const { code, error } = await bible('survey', 'lovingkindness');
      expect(code).toBe(1);
      expect(error).toContain('KJV (1 verse)');
    });
    it('gives a passage the words it leans on, and how much each section leaves out', async () => {
      const { data } = await bible('survey', 'Genesis 9', '-l', '1');
      expect(data.distinctive_vocabulary).toMatchObject([{ strongs: 'H1285', here: 8, corpus: 8 }]);
      expect(data.totals).toMatchObject({ distinctive_vocabulary: 3, top_cross_refs: 6 });
    });
  });

  describe('counting', () => {
    it('counts a name of two words once', async () => {
      expect((await bible('freq', '--strongs', 'H1008')).data.total).toBe(2);
      expect((await bible('survey', 'H1008')).data.dossier).toMatchObject({ total: 2, gloss_range: [{ gloss: 'Beth-el', n: 2 }] });
      const { data } = await bible('lemma', 'H1008');
      expect(data.total).toBe(2);
      expect(data.occurrences).toHaveLength(2);
      expect(data.occurrences[0].gloss).toBe('Beth-el');
    });
    it('takes a lettered number, in either case, and only counts that sense', async () => {
      for (const n of ['H2617A', 'h2617a']) expect((await bible('freq', '--strongs', n)).data.total).toBe(2);
      expect((await bible('word', 'H2617b')).data.results).toMatchObject([{ strongs: 'H2617B', usage: { total: 1 } }]);
    });
    it('gives one result for a word, with every sense in it', async () => {
      const { data } = await bible('word', 'חסד');
      expect(data.results).toHaveLength(1);
      expect(data.results[0]).toMatchObject({ strongs: 'H2617', usage: { total: 3 }, senses: [{ n: 2 }, { n: 1 }] });
    });
    it("counts the Greek words numbered like Hebrew's prefixes", async () => {
      const { data } = await bible('cooccur', 'Rev 5:11');
      expect(data.vocabulary).toMatchObject([{ strongs: 'G9001', in_corpus: 1 }]);
    });
  });

  describe('nothing found', () => {
    it('is an answer when the word is real', async () => {
      const none = await bible('lemma', 'H1285', '--book', 'Ruth');
      expect(none).toMatchObject({ code: 0, data: { total: 0, occurrences: [] } });
      expect(none.data.note).toContain('Ruth');
      expect(await bible('freq', '--strongs', 'H1086')).toMatchObject({ code: 0, data: { total: 0, distribution: [] } });
      expect(await bible('name', 'Nobody')).toMatchObject({ code: 0, data: { total: 0, individuals: [] } });
    });
    it('is an error when the question is wrong', async () => {
      expect((await bible('lemma', 'H8888')).code).toBe(1);
      expect((await bible('freq', '--strongs', 'H8888')).code).toBe(1);
      expect((await bible('cooccur', '--strongs', 'H1285', '--strongs', 'H8888')).error).toContain('H8888');
      expect((await bible('grep-morph', '--stem', 'nifal')).error).toContain('Options: qal');
    });
  });

  describe('connections', () => {
    it('says how many cross-references it kept back, and why', async () => {
      const { data } = await bible('xref', 'Gen 9:17', '-l', '3');
      expect(data).toMatchObject({ total: 4, shown: 3, truncated: true, with_fewer_votes: 2 });
    });
    it('says how many verses match a search that stops early', async () => {
      expect((await bible('search', 'covenant', '-l', '5')).data).toMatchObject({ matching_verses: 12, count_shown: 5, truncated: true });
    });
    it('counts every verse two words share, and not only the ones it lists', async () => {
      const { data } = await bible('cooccur', '--strongs', 'H1285', '--strongs', 'H0853', '-l', '3');
      expect(data).toMatchObject({ total: 8, shown: 3, truncated: true, by_book: [{ book: 'Genesis', n: 8 }] });
      expect(data.locations).toHaveLength(3);
    });
    it("names a quotation readers found where the Septuagint's words don't match", async () => {
      for (const ref of ['Matt 27:46', 'Ps 22:1']) {
        const { code, data } = await bible('quotes', ref);
        expect(code).toBe(0);
        expect(data).toMatchObject({ parallels: [], total: 0, also_linked_by_readers: [{ votes: 83 }] });
      }
    });
    it('expects a Hebrew formula only in the Hebrew text', async () => {
      const { data } = await bible('pattern', '--formula', 'H0853 H1285');
      // Genesis has 157 of the little Bible's 179 Hebrew words. Counting the Greek
      // with them would have it expect 5 here.
      expect(data).toMatchObject({ total_matches: 8, distribution: [{ book: 'Genesis', observed: 8, expected: 7 }] });
      expect((await bible('pattern', '--formula', 'H0853 G1242')).error).toContain('mixes Hebrew and Greek');
      expect(await bible('pattern', '--formula', 'H1285 H0853')).toMatchObject({ code: 0, data: { total: 0, verses_with_all_the_words: 8 } });
    });
  });

  describe('clauses', () => {
    it("finds a subject the verb only implies, says where it's named, and counts what nobody names", async () => {
      const { data } = await bible('syntax', '--subject', 'H430', '--verb', 'H2142');
      expect(data).toMatchObject({ total: 2, written: 1, subject_not_named: 1 });
      expect(data.clauses.map((c: { ref: string }) => c.ref)).toEqual(['Genesis 8:1', 'Genesis 9:17']);
      expect(data.clauses[0].roles.s).toEqual([{ surface: 'אֱלֹהִים', lemma: 'אֱלֹהִים', strongs: 'H0430' }]);
      expect(data.clauses[1].roles.s).toMatchObject([{ strongs: 'H0430', english: 'God', named_in: 'Genesis 8:1' }]);
      expect(data.note).toContain("1 of the 2 doesn't write the word");
      expect(data.note).toContain('1 more clause fits everything but the subject');
    });
    it('finds an object that is only a pronoun', async () => {
      const { data } = await bible('syntax', '--object', 'H1285', '--verb', 'H2142');
      expect(data).toMatchObject({ total: 1, written: 0, clauses: [{ ref: 'Genesis 9:17' }] });
    });
    it("finds a sense by the words table's letter, whatever the trees call it", async () => {
      expect((await bible('syntax', '--object', 'H2617A')).data.clauses).toMatchObject([{ ref: 'Ruth 1:8' }]);
      expect((await bible('syntax', '--object', 'H2617B')).data.clauses).toMatchObject([{ ref: 'Proverbs 14:34' }]);
      // the letter is looked for where God is named, not where the verb is
      expect((await bible('syntax', '--subject', 'H0430G', '--verb', 'H2142')).data.total).toBe(2);
    });
    it('says who a verb is about in the words themselves', async () => {
      const { data } = await bible('interlinear', 'Gen 9:17');
      expect(data.words[0].refers_to).toMatchObject([{ english: 'God', named_in: 'Genesis 8:1' }]);
      expect(data.note).toContain('interpretation');
      expect((await bible('interlinear', 'Gen 8:1')).data).not.toHaveProperty('note');
    });
  });

  describe("the Septuagint's words", () => {
    it('are given for a Hebrew word, with the forms that have no number apart', async () => {
      const { data } = await bible('word', 'H1285');
      expect(data.results[0].in_the_septuagint).toEqual({
        matched: 8,
        of: 8,
        different_words: 1,
        words: [{ strongs: 'G1242', lemma: 'διαθήκη', gloss: 'covenant', n: 7 }],
        without_number: { n: 1, forms: [{ greek: 'συνωμόται', n: 1 }] },
      });
      expect((await bible('survey', 'H1285')).data.dossier.in_the_septuagint.words).toHaveLength(1);
      expect((await bible('interlinear', 'Gen 9:9')).data.words[3].septuagint).toEqual({ greek: 'διαθήκην', strongs: 'G1242' });
    });
    it('are turned round for a Greek one', async () => {
      const { data } = await bible('word', 'G1242');
      expect(data.results[0].hebrew_it_translates).toMatchObject({ matched: 7, words: [{ strongs: 'H1285', n: 7 }] });
      expect(data.results[0]).not.toHaveProperty('in_the_septuagint');
    });
    it('lead from a passage to the other testament, and only there', async () => {
      const { data } = await bible('similar', 'Gen 9:9', '--cross-language');
      expect(data).toMatchObject({ total: 1, results: [{ ref: 'Hebrews 13:20' }] });
      expect((await bible('similar', 'Heb 11:1', '--cross-language')).data).toMatchObject({ total: 0, results: [] });
    });
  });

  describe('with clause data from before the links', () => {
    let old: string;
    beforeAll(() => {
      old = makeLittleBible({ older: true });
    });
    afterAll(() => fs.rmSync(old, { recursive: true, force: true }));
    it('still finds what is written, counts the rest, and says what would tell', async () => {
      const { data } = await ask(old, 'syntax', '--subject', 'H430', '--verb', 'H2142');
      expect(data).toMatchObject({ total: 1, subject_not_named: 2 });
      expect(data.note).toContain('bible db download-syntax');
      expect(data).not.toHaveProperty('written');
    });
    it('answers the rest without them', async () => {
      expect((await ask(old, 'word', 'H1285')).data.results[0]).not.toHaveProperty('in_the_septuagint');
      expect((await ask(old, 'interlinear', 'Gen 9:17')).data).not.toHaveProperty('note');
      expect((await ask(old, 'similar', 'Gen 9:9', '--cross-language')).code).toBe(0);
    });
  });

  describe('several passages at once', () => {
    const refs = (verses: Array<{ ref: string }>): string[] => verses.map((v) => v.ref);
    it('come in the order they were asked for, each verse once', async () => {
      const { data } = await bible('passage', 'Ruth 1:8, 2:20; Genesis 9:9-11; Genesis 9:10');
      expect(refs(data.passages[0].verses)).toEqual(['Ruth 1:8', 'Ruth 2:20', 'Genesis 9:9', 'Genesis 9:10', 'Genesis 9:11']);
      expect(data.ref).toContain('Ruth 1:8; Ruth 2:20; Genesis 9:9');
      expect(data.whole).toContain('read "Ruth 1; Ruth 2; Genesis 9"');
    });
    it('leave one passage as it always was, and say nothing about a chapter that came whole', async () => {
      const { data } = await bible('passage', 'Genesis 9');
      expect(data.passages[0].verses).toHaveLength(9);
      expect(data).not.toHaveProperty('whole');
      expect((await bible('passage', 'Ruth 1:99')).error).toContain('does not exist');
    });
    it('stop at what an answer can hold', async () => {
      const many = Array.from({ length: 61 }, (_, i) => `Genesis 1:${(i % 30) + 1}`).join('; ');
      expect((await bible('passage', many)).error).toContain("That's 61 passages");
      expect((await bible('interlinear', 'Genesis 1:1-20; Matthew 1:1-11')).error).toContain('31 verses requested, max 30');
    });
    it('are whole chapters when they are read, each once', async () => {
      const { data } = await bible('read', 'Genesis 9:17; Ruth 1:8; Genesis 9');
      expect(refs(data.chapters)).toEqual(['Genesis 9', 'Ruth 1']);
      expect(data.chapters[0].text).toContain('[9]');
    });
    it('go word by word, with what a word has and not what it has not', async () => {
      const { data } = await bible('interlinear', 'Genesis 9:17; Hebrews 11:1');
      expect([...new Set(refs(data.words))]).toEqual(['Genesis 9:17', 'Hebrews 11:1']);
      expect(data.words[0]).toMatchObject({ strongs: 'H2142', pos: 'verb', is_default: 1, refers_to: [{ english: 'God' }] });
      for (const w of data.words) expect(Object.values(w)).not.toContain(null);
      // a verse that's in two of the passages comes once, with every word it has, in the order they're read
      const { data: twice } = await bible('interlinear', 'Revelation 22:21; Genesis 9:17; Revelation 22:21');
      expect(twice.words.map((w: { strongs: string }) => w.strongs)).toEqual(['G3588', 'G3588', 'G0281', 'H2142', 'H0853']);
      expect((await bible('original', 'Revelation 22:21')).data.verses[0].text).toBe('ὁ ὁ Ἀμήν');
    });
    it('are said to be too many where only one fits', async () => {
      expect((await bible('compare', 'Genesis 9:17; Hebrews 11:1')).error).toContain('one at a time');
      expect((await bible('compare', 'Genesis 9:17; the ark')).error).toContain('Cannot parse');
    });
  });

  it('gives every chapter the words it leans on in an outline', async () => {
    const { data } = await bible('outline', 'Genesis');
    expect(data.chapters.find((c: { ref: string }) => c.ref === 'Genesis 9').distinctive).toMatch(/^בְּרִית “covenant” ×8/);
  });
});
