import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CREDIT, ECHO_CREDIT, pieces, plain, studyNotes, type Block, type Piece } from '../src/index.ts';

const DATA = new URL('../data/', import.meta.url);
const file = (name: string) => JSON.parse(readFileSync(new URL(name, DATA), 'utf8'));
const reads: string[] = [];
const book = studyNotes(async (name) => (reads.push(name), file(name)));
const files = readdirSync(DATA).filter((f) => f.startsWith('book-')).sort().map((f) => file(f));
const index = file('index.json') as { essays: Array<[string, string, string, number]>; about: Record<string, string> };
const facts = (name: string) => new Set((JSON.parse(readFileSync(new URL(`../../facts/data/${name}.json`, import.meta.url), 'utf8')) as Array<{ id: string }>).map((r) => r.id));

/** every string of words in all of it, with where it is */
const everything: Array<[where: string, words: string]> = files.flatMap((f, i) => [
  ...f.notes.flatMap((n: [number, number, string, string[]]) => n[3].map((p) => [`${i + 1} ${n[2]}`, p])),
  ...[...f.themes, ...f.people].flatMap((e) => e[4].map((b: Block) => [e[2], b[1]])),
  ...f.intro[5].map((b: Block) => [f.intro[0], b[1]]),
  ...f.intro.slice(0, 5).map((s: string) => [f.intro[0], s]),
]);

describe('the notes', () => {
  it('are all here', () => {
    expect(files).toHaveLength(66);
    expect(files.reduce((n, f) => n + f.notes.length, 0)).toBe(16_923);
    expect(index.essays).toHaveLength(423);
    expect(new Set(index.essays.map((e) => e[0])).size).toBe(423);
  });
  it('are on verses of their own book, in order', () => {
    files.forEach((f, i) => {
      let last = 0;
      for (const [start, end, on, points] of f.notes) {
        expect(Math.floor(start / 1e6), on).toBe(i + 1);
        expect(Math.floor(end / 1e6), on).toBe(i + 1);
        expect(end, on).toBeGreaterThanOrEqual(start);
        expect(on).toMatch(/^\d+:\d+(?:-\d+|–\d+:\d+)?$/);
        expect(points.length, on).toBeGreaterThan(0);
        expect(start).toBeGreaterThanOrEqual(last);
        last = start;
      }
    });
  });
  it('have no leftovers of the page they were on, and no mark that isn’t one', () => {
    for (const [where, words] of everything) {
      expect(words.trim().length, where).toBeGreaterThan(0);
      expect(words, where).not.toMatch(/<\/?[a-z]|&[a-z]+;|bref=|item=|•/);
      expect(plain(words), where).not.toMatch(/[{}|*_]/);
    }
  });
  it('write references out', () => {
    const all = everything.map(([, w]) => plain(w)).join('\n');
    expect(all).toContain('Matthew 14:1-12');
    expect(all).not.toMatch(/\b(?:Gen|Exod|Lev|Num|Deut|Pss?|Prov|Isa|Jer|Matt|Rom|Cor|Rev|Kgs|Chr) \d/);
    expect(all).not.toMatch(/\bcp\. |\bchs? \d/);
  });
  it('only lead to what’s there', () => {
    const essays = new Set(index.essays.map((e) => e[0]));
    const verse = (v: number) => Math.floor(v / 1e6) >= 1 && Math.floor(v / 1e6) <= 66 && Math.floor(v / 1000) % 1000 <= 150;
    for (const [where, words] of everything) {
      for (const p of pieces(words)) {
        if (p.t === 'essay') expect(essays, `${where}: ${p.s}`).toContain(p.id);
        if (p.t === 'book') expect(p.book >= 1 && p.book <= 66, where).toBe(true);
        if (p.t === 'verse' || p.t === 'note') expect(verse(p.start) && verse(p.end) && p.end >= p.start, `${where}: ${p.s}`).toBe(true);
      }
    }
  });
  it('go where their words say', () => {
    let told = 0;
    for (const [where, words] of everything) {
      for (const p of pieces(words)) {
        // "4:7", "4:7-9", "4:7–5:2"
        const m = p.t === 'verse' && /(?<![\d:–-])(\d+):(\d+)(?:[–-](?:(\d+):)?(\d+))?$/.exec(p.s);
        if (!m) continue;
        told++;
        const { start, end } = p as { start: number; end: number };
        expect([start % 1e6, end % 1e6], `${where}: ${p.s}`).toEqual([Number(m[1]) * 1000 + Number(m[2]), Number(m[3] ?? m[1]) * 1000 + Number(m[4] ?? m[2])]);
      }
    }
    expect(told).toBeGreaterThan(40_000);
  });
  it('are in files small enough to read one at a time', () => {
    for (const f of readdirSync(DATA)) expect(statSync(new URL(f, DATA)).size, f).toBeLessThan(450_000);
  });
  it('say whose they are in the words the license asks for', () => {
    expect(CREDIT).toBe('Adapted from Tyndale Open Study Notes. The original work by Tyndale House Publishers is available for free at http://www.tyndaleopenresources.com.');
  });
});

describe('what’s around a passage', () => {
  it('is what stands on it, and only its own book is read', async () => {
    reads.length = 0;
    const at = await book.around({ start: 43_004_001, end: 43_004_999 });
    expect(reads).toEqual(['book-43.json']);
    expect(at.notes[0]!.on).toBe('4:1-42');
    expect(at.notes.map((n) => n.start)).toEqual([...at.notes.map((n) => n.start)].sort((a, b) => a - b));
    expect(at.themes.map((t) => t.title)).toEqual(['Living Water']);
    expect(at.people.map((t) => t.title)).toEqual(['Samaritans']);
  });
  it('puts the note on the verse itself first when it’s asked to', async () => {
    const { notes } = await book.around({ start: 43_004_007, end: 43_004_007 }, true);
    expect(notes.map((n) => n.on)).toEqual(['4:7', '4:1-42']);
    expect(plain(notes[0]!.points[0]!)).toMatch(/^Due to the heat, it was customary for the women to draw water in early morning or evening/);
  });
  it('says what a note is about where that’s more than where it stands', async () => {
    const { notes } = await book.around({ start: 1_011_027, end: 1_011_027 });
    expect(notes.map((n) => n.on)).toContain('11:27–25:11');
    // and doesn't say it again on every page of the story
    expect((await book.around({ start: 1_015_001, end: 1_015_999 })).notes.map((n) => n.on)).not.toContain('11:27–25:11');
  });
  it('is there for every chapter but one', () => {
    const chapters = new Set(files.flatMap((f) => f.notes.flatMap(([start, end]: [number, number]) => Array.from({ length: Math.floor(end / 1000) - Math.floor(start / 1000) + 1 }, (_, i) => Math.floor(start / 1000) + i))));
    expect(chapters.size).toBeGreaterThanOrEqual(1188);
  });
});

describe('where else a chapter is heard', () => {
  const all = file('echoes.json') as Record<string, Array<[number, number, number, number]>>;
  it('is a passage of another book, for a verse of this chapter', () => {
    for (const [chapter, rows] of Object.entries(all)) {
      expect(rows.length, chapter).toBeGreaterThan(0);
      expect(rows.length, chapter).toBeLessThanOrEqual(8);
      for (const [here, there, start, end] of rows) {
        expect(Math.floor(here / 1000), chapter).toBe(Number(chapter));
        expect(Math.floor(there / 1e6), chapter).not.toBe(Math.floor(here / 1e6));
        expect(there >= start && there <= end, `${chapter}: ${there}`).toBe(true);
      }
      for (const [here] of rows) expect(rows.filter((r) => r[0] === here).length, chapter).toBeLessThanOrEqual(5);
    }
  });
  it('is in a note, here or there, that points to the other', () => {
    // every reference a note makes, with where the note stands
    const said = files.flatMap((f) => f.notes.flatMap(([start, end, , points]: [number, number, string, string[]]) => points.flatMap((p) => pieces(p).flatMap((x) => ('start' in x ? [[start, end, x.start, x.end] as const] : [])))));
    const by = new Map<number, Array<readonly [number, number, number, number]>>();
    for (const s of said) for (const k of new Set([Math.floor(s[0] / 1e6), Math.floor(s[2] / 1e6)])) by.set(k, [...(by.get(k) ?? []), s]);
    for (const rows of Object.values(all))
      for (const [here, there] of rows)
        expect(by.get(Math.floor(here / 1e6))!.some(([a, b, c, d]) => (here >= a && here <= b && there >= c && there <= d) || (there >= a && there <= b && here >= c && here <= d)), `${here} and ${there}`).toBe(true);
  });
  it('has the vine in the prophets for John 15, and none where there are none', async () => {
    const john = await book.echoes(43_015);
    expect(john.filter((e) => e.here === 43_015_001).map((e) => Math.floor(e.there / 1000))).toEqual(expect.arrayContaining([23_005, 24_002, 19_080, 28_010]));
    expect(await book.echoes(19_150)).toEqual([]);
    expect(ECHO_CREDIT).toContain('OpenBible.info (CC BY)');
  });
});

describe('introductions and essays', () => {
  it('has one for each book', async () => {
    for (let b = 1; b <= 66; b++) {
      const intro = await book.intro(b);
      for (const said of [intro.title, intro.purpose, intro.author, intro.date, intro.setting]) expect(said.length, intro.title).toBeGreaterThan(3);
      expect(intro.blocks.length, intro.title).toBeGreaterThan(5);
      for (const [how] of intro.blocks) expect(['p', 'l', 'q', 1, 2]).toContain(how);
    }
    expect((await book.intro(43)).title).toBe('The Gospel of John');
  });
  it('finds an essay by its id, by its title, and by whom it’s about', async () => {
    expect((await book.essay('LivingWater'))!.blocks.length).toBeGreaterThan(2);
    expect(await book.essay('nothing')).toBeNull();
    expect((await book.find('living water'))[0]).toEqual({ id: 'LivingWater', title: 'Living Water', kind: 'theme', book: 43 });
    expect(await book.find('the')).toEqual([]);
    expect((await book.about('Hagar@Gen.16.1'))!.title).toBe('Hagar');
    expect((await book.about('a5feb15'))!.title).toBe('Ephesus');
    expect(await book.about('nobody')).toBeNull();
  });
  it('ties an essay to people and places there are, and to the right one of a name', () => {
    const known = new Set([...facts('people'), ...facts('places')]);
    const essays = new Set(index.essays.map((e) => e[0]));
    for (const [id, essay] of Object.entries(index.about)) {
      expect(known, id).toContain(id);
      expect(essays, essay).toContain(essay);
    }
    expect(index.about).toMatchObject({ 'Philip@Act.6.5': 'Philip', 'John@Mat.3.1': 'JohnTheBaptist', 'John@Mat.4.21': 'John-SonOfZebedee', 'James@Mat.13.55': 'JamesBrotherofJesus', 'Jeroboam@2Ki.13.13': 'JeroboamIi' });
    expect(index.about).not.toHaveProperty('Philip@Mat.10.3');
  });
});

describe('the marks in the words', () => {
  it('come apart', () => {
    const all = pieces('*Sychar* was near {43004005|4:5}; see {note 5008002-5008003|8:2-3}, {theme LivingWater|“Living Water”}, {book 43|John} (Hebrew _be’er_).');
    expect(all).toEqual<Piece[]>([
      { t: 'said', s: 'Sychar' }, { t: 'text', s: ' was near ' }, { t: 'verse', s: '4:5', start: 43_004_005, end: 43_004_005 }, { t: 'text', s: '; see ' }, { t: 'note', s: '8:2-3', start: 5_008_002, end: 5_008_003 },
      { t: 'text', s: ', ' }, { t: 'essay', s: '“Living Water”', id: 'LivingWater' }, { t: 'text', s: ', ' }, { t: 'book', s: 'John', book: 43 }, { t: 'text', s: ' (Hebrew ' }, { t: 'italic', s: 'be’er' }, { t: 'text', s: ').' },
    ]);
    expect(plain('no marks')).toBe('no marks');
  });
});
