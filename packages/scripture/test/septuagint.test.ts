import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import { forgetSpellings, lookUp, wayInEnglish, wordsWritten } from '../src/lexicon.ts';
import { distribution, romanize, verseWords } from '../src/originals.ts';
import { PACKS, setPacks, type PackDb, type PackId } from '../src/packs.ts';
import { acrossTestaments, brentonPuts, echoes, findWord, greekVerse, numbered, placesAnywhere, studyAnyWord, wholeBible } from '../src/septuagint.ts';
import { inEnglishOrder, interlinear, placesUsed } from '../src/words.ts';

const db = (d: DatabaseSync): PackDb => ({
  getAllAsync: async <T>(sql: string, ...args: Array<string | number>) => d.prepare(sql).all(...args) as T[],
  getFirstAsync: async <T>(sql: string, ...args: Array<string | number>) => (d.prepare(sql).get(...args) as T | undefined) ?? null,
});
const file = (id: PackId) => ['assets/packs', 'packs'].map((d) => join(import.meta.dirname, '../../../apps/mobile', d, PACKS[id].file)).find((p) => existsSync(p));
const REAL: PackId[] = ['lxx', 'words', 'originals', 'helps', 'BSB', 'KJV'];
const packs: Partial<Record<PackId, DatabaseSync>> = {};
const open = (...ids: PackId[]) => {
  const here = Object.fromEntries(ids.map((id) => [id, (packs[id] ??= new DatabaseSync(file(id)!, { readOnly: true }))])) as typeof packs;
  setPacks({ installed: (id) => !!here[id], open: (id) => (here[id] ? Promise.resolve(db(here[id])) : Promise.reject(new Error(`${id} is not downloaded`))) });
  forgetSpellings();
};

describe('Greek in our letters', () => {
  it.each([
    ['ἀγάπη', 'agapē'],
    ['ἅγιος', 'hagios'],
    ['ἄγγελος', 'angelos'],
    ['υἱός', 'huios'],
    ['εὐαγγέλιον', 'euangelion'],
    ['ψυχή', 'psychē'],
    ['ῥῆμα', 'rhēma'],
    ['Ἠσαΐας', 'ēsaias'],
    ['πρωΰ', 'prōy'],
  ])('%s is %s', (greek, ours) => expect(romanize(greek)).toBe(ours));
  it('knows which numbers people can look up', () => expect(['G26', 'G5624', 'H8674', 'G5625', 'G90001', 'H9001'].map(numbered)).toEqual([true, true, true, false, false, false]));
});

describe.skipIf(!REAL.every(file))('the Septuagint, in the real packs', () => {
  beforeAll(() => open(...REAL));
  const put = async (v: number, surface: string) => (await greekVerse(v))!.il.words.find((w) => w.surface === surface)?.eng;

  it('writes Greek the way the dictionary does', async () => {
    const rows = packs.words!.prepare("SELECT lemma, translit FROM strongs WHERE strongs GLOB 'G*' AND lemma NOT LIKE '% %'").all() as Array<{ lemma: string; translit: string }>;
    const letters = (s: string) => s.normalize('NFD').toLowerCase().replace(/[^a-z\u0304]/g, '').normalize('NFC');
    const same = rows.filter((r) => letters(romanize(r.lemma)) === letters(r.translit)).length;
    expect(same / rows.length).toBeGreaterThan(0.98);
    // and so does the New Testament
    expect((await verseWords(40_006_016)).map((w) => w.translit)).toContain('hypokritai');
    expect((await verseWords(43_003_016)).map((w) => w.translit)).toContain('hina');
  });

  it('has a verse a word at a time, with its English and the Hebrew behind it', async () => {
    const { il, ref, hebrew } = (await greekVerse(1_001_001))!;
    expect(il.text).toBe('In the beginning God made the heaven and the earth.');
    expect(ref).toBe('');
    expect(il.words.map((w) => w.surface)).toEqual(['Ἐν', 'ἀρχῇ', 'ἐποίησεν', 'ὁ', 'Θεὸς', 'τὸν', 'οὐρανὸν', 'καὶ', 'τὴν', 'γῆν']);
    const bsb = new Map((await interlinear('BSB', 1_001_001)).words.map((w) => [w.key, w.strongs.slice(0, 5)]));
    const behind = Object.fromEntries(il.words.flatMap((w) => (hebrew.get(w.key) ?? []).map((k) => [w.surface, bsb.get(k)])));
    expect(behind).toEqual({ ἀρχῇ: 'H7225', ἐποίησεν: 'H1254', Θεὸς: 'H0430', οὐρανὸν: 'H8064', γῆν: 'H0776' });
  });

  it('knows its own numbers for a psalm and for Jeremiah', async () => {
    expect((await greekVerse(19_040_006))!.ref).toBe('39:7');
    expect((await greekVerse(24_031_031))!.ref).toBe('38:31');
    expect((await greekVerse(19_023_001))!.ref).toBe('22:1');
  });

  it('reads differently where the Hebrew does', async () => {
    expect(await put(19_040_006, 'σῶμα')).toMatch(/body/);
    expect(await put(23_007_014, 'παρθένος')).toMatch(/virgin/);
  });

  it('is in English order when asked', async () => {
    const { il } = (await greekVerse(23_053_004))!;
    const close = (x: string) => x.replace(/\s+/g, '');
    expect(close(inEnglishOrder(il).steps.map((s) => s.text).join(''))).toBe(close(il.text));
  });

  it('has nothing for a verse the Greek leaves out', async () => {
    expect(await greekVerse(9_017_055)).toBeNull(); // David before Saul, after Goliath
    expect(await greekVerse(43_003_016)).toBeNull();
  });

  // [New Testament, Old Testament]
  it.each([
    [40_001_023, 23_007_014],
    [42_004_018, 23_061_001],
    [58_010_005, 19_040_006],
    [45_004_003, 1_015_006],
    [40_004_004, 5_008_003],
    [60_002_022, 23_053_009],
    [44_002_017, 29_002_028],
    [58_008_008, 24_031_031],
  ])('%i and %i share their words, from either side', async (nt, ot) => {
    const there = (await echoes(nt, 'BSB')).find((e) => e.verseId === ot);
    const back = (await echoes(ot, 'BSB')).find((e) => e.verseId === nt);
    expect(there?.lit.length).toBeGreaterThanOrEqual(3);
    expect(back?.lit.length).toBe(there!.lit.length);
    // the words named as this verse's are its own
    const own = new Set((await interlinear('BSB', nt)).words.map((w) => w.key));
    expect([...there!.mine].every((k) => own.has(k))).toBe(true);
  });

  it('has the same word in the other language', async () => {
    const first = async (s: string) => (await acrossTestaments(s))[0]?.strongs;
    expect(await first('H2617')).toBe('G1656'); // hesed, eleos
    expect(await first('H1285')).toBe('G1242'); // berith, diathēkē
    expect(await first('H8451')).toBe('G3551'); // torah, nomos
    expect(await first('G2962')).toBe('H3068'); // kyrios, the LORD
    expect((await acrossTestaments('G0026')).map((w) => w.strongs)).toContain('H0160');
  });

  it('counts a Greek word through the whole Bible', async () => {
    const all = await wholeBible('G0026');
    const nt = await distribution('G0026');
    expect(all.total).toBe(all.septuagint + nt.total);
    expect(all.byBook.reduce((a, b) => a + b.n, 0)).toBe(all.total);
    expect(all.byBook.find((b) => b.book === 22)!.n).toBeGreaterThan(5); // the Song of Songs
    expect((await wholeBible('H2617')).septuagint).toBe(0);
  });

  it('counts a name of two words once: Beth-el is in 71 places, not 142', async () => {
    const bethel = await wholeBible('H1008');
    expect(bethel.total).toBe(71);
    expect(bethel.byBook.reduce((a, b) => a + b.n, 0)).toBe(71);
    expect(bethel.byBook.find((b) => b.book === 1)!.n).toBe(12);
    // said twice in one verse is still twice: "between Bethel and Ai", "east of Bethel" (Genesis 12:8)
    expect(bethel.total).toBeGreaterThan(bethel.verses);
    // a word that only happens to come twice in a row isn't a name: "holy, holy, holy" (Isaiah 6:3)
    const rows = packs.originals!.prepare("SELECT COUNT(*) AS n FROM words WHERE strongs >= 'H6918' AND strongs < 'H6918~' AND is_default = 1").get() as { n: number };
    expect((await wholeBible('H6918')).total).toBe(rows.n);
  });

  it('lists every place in both, a page at a time, none twice', async () => {
    const seen: number[] = [];
    for (let after: number | undefined = 0; after !== undefined; ) {
      const page = await placesAnywhere('G1242', 'BSB', { limit: 40, after });
      expect(page.places.length).toBeLessThanOrEqual(40);
      seen.push(...page.places.map((p) => p.verseId));
      after = page.next ?? undefined;
    }
    expect(seen).toEqual([...new Set(seen)].sort((a, b) => a - b));
    const { verses } = await wholeBible('G1242');
    expect(Math.abs(seen.length - verses)).toBeLessThanOrEqual(2); // a verse the BSB leaves out
    const jeremiah = (await placesAnywhere('G1242', 'BSB', { book: 24 })).places;
    expect(jeremiah.length).toBeGreaterThan(5);
    expect(jeremiah.every((p) => p.greek && Math.floor(p.verseId / 1e6) === 24)).toBe(true);
    const hebrews = (await placesAnywhere('G1242', 'BSB', { book: 58 })).places;
    expect(hebrews.every((p) => !p.greek && Math.floor(p.verseId / 1e6) === 58)).toBe(true);
  });

  it('keeps to one way Brenton puts a word', async () => {
    const { ways } = await brentonPuts('G4983');
    const body = ways.find((w) => w.word === 'body')!;
    const { places } = await placesAnywhere('G4983', 'BSB', { book: 3, way: body });
    expect(places.length).toBeGreaterThan(3);
    for (const p of places) expect(p.spans.map((s) => p.text.slice(s.start, s.end)).join(' ')).toMatch(/bod(y|ies)/i);
  });

  it.each(['BSB', 'KJV'] as const)('lists where a word means one thing, in the %s, and lights only that word', async (t) => {
    const { meanings } = await findWord('G4151', t);
    const wind = meanings!.senses.find((s) => s.short[0] === 'wind')!;
    const { places, next } = await placesAnywhere('G4151', t, { only: meanings!.spots(wind.id) });
    // "The wind blows where it wishes … So it is with everyone born of the Spirit." And "He makes His angels winds"
    expect(places.map((p) => [p.verseId, p.spans.map((s) => p.text.slice(s.start, s.end)).join(' ').toLowerCase()])).toEqual([
      [43_003_008, expect.stringMatching(/^(the )?wind$/)],
      [58_001_007, expect.stringMatching(t === 'BSB' ? /winds/ : /spirits/)],
    ]);
    expect(next).toBeNull();
  });

  it('has a dictionary entry for words only the Septuagint has', async () => {
    const id = (packs.lxx!.prepare("SELECT strongs FROM words WHERE lemma = 'Ἰωάβ'").get() as { strongs: string }).strongs;
    expect(await studyAnyWord(id)).toMatchObject({ lemma: 'Ἰωάβ', main: 'Joab' });
    const names = Object.fromEntries((packs.lxx!.prepare("SELECT lemma, main FROM words WHERE lemma IN ('Ἀχαάβ', 'Δάν', 'Χεβρών', 'Ἀβεσσαλώμ', 'Βαιθήλ')").all() as Array<{ lemma: string; main: string }>).map((w) => [w.lemma, w.main]));
    expect(names).toEqual({ Ἀχαάβ: 'Ahab', Δάν: 'Dan', Χεβρών: 'Hebron', Ἀβεσσαλώμ: 'Absalom', Βαιθήλ: 'Bethel' });
  });

  it('still counts and lists the New Testament without it', async () => {
    open('words', 'originals', 'BSB');
    try {
      expect((await wholeBible('G0026')).total).toBe((await distribution('G0026')).total);
      expect((await placesAnywhere('G0026', 'BSB')).places[0]!.verseId).toBeGreaterThan(40_000_000);
      expect(await echoes(58_010_005, 'BSB')).toEqual([]);
      expect(await acrossTestaments('H2617')).toEqual([]);
      expect((await findWord('G0026', 'BSB')).meanings).toBeNull();
    } finally {
      open(...REAL);
    }
  });
});

describe.skipIf(!REAL.every(file))('from the English side, in the real packs', () => {
  beforeAll(() => open(...REAL));
  const strongs = (ws: Array<{ strongs: string }>) => ws.map((w) => w.strongs);
  const behind = async (word: string) => (await lookUp(word, 'KJV')).behind;

  it('finds every word the KJV puts as “imagination”', async () => {
    const words = await behind('imagination');
    // yetser, sheriruth, machashabah · dialogismos, dianoia, logismos
    expect(strongs(words)).toEqual(expect.arrayContaining(['H3336', 'H8307', 'H4284', 'G1261', 'G1271', 'G3053']));
    expect(words.find((w) => w.strongs === 'H8307')!.said[0]!.word).toBe('imagination');
    expect((await lookUp('imagination', 'BSB')).counts.KJV).toBe(words.length);
  });

  it('finds the words for fear, however it’s written', async () => {
    const words = await behind('fear');
    expect(strongs(words)).toEqual(expect.arrayContaining(['H3372', 'H3374', 'H6343', 'G5399', 'G5401']));
    const set = (ws: Array<{ strongs: string }>) => new Set(strongs(ws));
    expect(set(await behind('Feared'))).toEqual(set(words));
    for (const w of words) expect(w.count).toBe(w.said.reduce((a, s) => a + s.count, 0));
  });

  it('opens a word’s verses kept to that English', async () => {
    const way = (await wayInEnglish('fear', 'G5401', 'KJV'))!;
    const { places } = await placesUsed('G5401', 'KJV', { way, limit: 100 });
    const [word] = (await behind('fear')).filter((w) => w.strongs === 'G5401');
    // one is in the KJV's Greek and not in this one (1 Peter 3:15), so it's counted and not listed
    const elsewhere = packs.words!.prepare("SELECT COUNT(*) AS n FROM elsewhere WHERE translation = 'KJV' AND strongs = 'G5401'").get() as { n: number };
    expect(places.reduce((a, p) => a + p.spans.length, 0) + elsewhere.n).toBe(word!.count);
    for (const p of places) expect(p.spans.map((s) => p.text.slice(s.start, s.end)).join(' ')).toMatch(/fear/i);
    expect(await wayInEnglish('fear', 'G0026', 'KJV')).toBeNull();
  });

  it.each([
    ['agape', 'G0026'],
    ['agapē', 'G0026'],
    ['ἀγάπη', 'G0026'],
    ['αγαπη', 'G0026'],
    ['G26', 'G0026'],
    ['g0026', 'G0026'],
    ['hesed', 'H2617'],
    ['chesed', 'H2617'],
    ['חסד', 'H2617'],
    ['חֶסֶד', 'H2617'],
    ['shalom', 'H7965'],
    ['logos', 'G3056'],
    ['ruach', 'H7307'],
    ['kyrios', 'G2962'],
  ])('%s is %s', async (typed, id) => expect(strongs(await wordsWritten(typed))).toContain(id));

  it('doesn’t take an English word for something that only sounds like it', async () => {
    expect((await lookUp('sin', 'KJV')).written).toEqual([]);
    // but knows one that's both, or that's only English inside a name (Ben-hesed)
    expect(strongs((await lookUp('amen', 'KJV')).written)).toEqual(expect.arrayContaining(['H0543', 'G0281']));
    expect(strongs((await lookUp('hesed', 'KJV')).written)).toContain('H2617');
  });

  it('tells apart two words that look the same', async () => {
    const means = async (word: string, id: string) => (await behind(word)).find((w) => w.strongs === id)?.means;
    expect([await means('fear', 'H3372'), await means('fear', 'H3373')]).toEqual(['to fear', 'fearing']);
    // one in Hebrew, one in the Aramaic of Daniel and Ezra
    expect([await means('king', 'H4428'), await means('king', 'H4430')]).toEqual(['king', 'king, in Aramaic']);
    for (const word of ['fear', 'king', 'son', 'judge', 'eye']) {
      const looks = (await behind(word)).map((w) => `${w.lemma} ${w.means}`);
      expect(new Set(looks).size).toBe(looks.length);
    }
  });

  it('has nothing for what isn’t a word', async () => {
    for (const q of ['', 'fear of', "' OR 1=1", '%', 'G0', 'zzzz']) expect(await lookUp(q, 'KJV')).toEqual({ behind: [], written: [], counts: { BSB: 0, KJV: 0, WEB: 0, ASV: 0 } });
  });
});
