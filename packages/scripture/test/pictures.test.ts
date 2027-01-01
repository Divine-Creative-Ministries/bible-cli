/** What "Around this passage" draws: which picture a chapter opens on, and where its words are heard again. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import { everyone, mapOfAll, type Person } from '@bible-cli/facts';
import { nameWide } from '@bible-cli/facts/letters';
import type { Echo } from '@bible-cli/study-notes';
import { arcAt, arcsOf, namesUnder } from '../src/arcs.ts';
import { aroundIt } from '../src/around.ts';
import { clearest, echoesOf, heardIn, stem } from '../src/echoes.ts';
import { PACKS, setPacks } from '../src/packs.ts';
import { picturesOf } from '../src/pictures.ts';

const packages = join(import.meta.dirname, '../..');
const echoes = JSON.parse(readFileSync(join(packages, 'study-notes/data/echoes.json'), 'utf8')) as Record<string, Array<[number, number, number, number]>>;
const bsb = join(packages, '../apps/mobile/assets/packs', PACKS.BSB.file);
let all: Person[] = [];
beforeAll(async () => {
  all = await everyone();
  const db = existsSync(bsb) ? new DatabaseSync(bsb, { readOnly: true }) : null;
  setPacks({
    installed: (id) => id === 'helps' || id === 'BSB',
    open: async (id) => ({
      getAllAsync: async <T>(sql: string, ...args: Array<string | number>) => (id === 'BSB' ? db!.prepare(sql).all(...args) : []) as T[],
      getFirstAsync: async <T>(_: string, ...[name]: Array<string | number>) => ({ json: readFileSync(join(packages, String(name).replace('/', '/data/')), 'utf8') }) as T,
    }),
  });
});

const opens = async (book: number, chapter: number) => {
  const start = (book * 1000 + chapter) * 1000;
  const a = await aroundIt({ start: start + 1, end: start + 999 }, 'BSB');
  return picturesOf({ book, chapter, ...a, map: await mapOfAll(a.mapped.map((h) => h.it), start + 1, a.journeys), echoes: echoes[book * 1000 + chapter]?.length ?? 0, all });
};

describe('the picture a chapter opens on', () => {
  it.each([
    ['John 4 on the map', 43, 4, 'map'],
    ['Isaiah 7 on its time', 23, 7, 'time'],
    ['1 Kings 15 on its time', 11, 15, 'time'],
    ['Genesis 5 on who lived when', 1, 5, 'time'],
    ['Genesis 29 on Jacob’s family', 1, 29, 'family'],
    ['Matthew 1 on the family of Jesus', 40, 1, 'family'],
    ['John 15 on its echoes', 43, 15, 'echoes'],
    ['Psalm 23 on its echoes', 19, 23, 'echoes'],
    ['Isaiah 40 on its echoes, though it names Zion', 23, 40, 'echoes'],
    ['Jonah 1 on the map', 32, 1, 'map'],
    ['Acts 13 on the way they went, though it names a crowd', 44, 13, 'map'],
    ['Numbers 33 on the way through the wilderness', 4, 33, 'map'],
  ] as const)('is %s', async (_, book, chapter, first) => {
    const p = await opens(book, chapter);
    expect(p.first).toBe(first);
    expect(p.has).toContain(first);
  });
  it('has only the ones there are, in one order', async () => {
    expect((await opens(23, 7)).has).toEqual(['map', 'time', 'family', 'echoes']);
    expect((await opens(43, 15)).has).toEqual(['time', 'echoes']);
    expect(await opens(19, 150)).toEqual({ has: [], first: null, when: null, family: null });
  });
  it('stands a family on the one it’s about', async () => {
    expect((await opens(40, 1)).family?.name).toBe('Jesus');
    expect((await opens(1, 29)).family?.name).toBe('Jacob');
    expect((await opens(9, 1)).family?.name).toMatch(/Elkanah|Hannah/);
  });
  it('doesn’t take the tribes for one man’s children', async () => {
    // Joshua divides the land among them
    expect((await opens(6, 19)).family).toBeNull();
    expect((await opens(66, 7)).family).toBeNull();
  });
});

describe('the words two verses share', () => {
  it('are picked out, whatever their endings', () => {
    expect(heardIn('They hated Me without reason.', 'Those who hate me without cause are many.')).toEqual([{ s: 'Those who ' }, { s: 'hate', both: true }, { s: ' me without cause are many.' }]);
    for (const [a, b] of [['branches', 'branch'], ['hated', 'hate'], ['loved', 'loves'], ['bodies', 'body'], ['glory', 'glory’s'], ['vine', 'vines'], ['stopped', 'stop']]) expect(stem(a!), a).toBe(stem(b!));
    for (const [a, b] of [['house', 'horse'], ['king', 'kin'], ['light', 'life'], ['bless', 'bled']]) expect(stem(a!), a).not.toBe(stem(b!));
  });
  it('are a whole saying when there is one', () => {
    const both = (here: string, there: string) => heardIn(here, there).filter((s) => s.both).map((s) => s.s);
    expect(both('My God, my God, why have You forsaken me? Why are You so far from saving me?', 'Jesus cried out in a loud voice, which means, “My God, My God, why have You forsaken Me?”')).toEqual(['My God, My God, why have You forsaken Me']);
    // common words in a row are nobody's saying
    expect(both('And he went out of the city to the sea.', 'And he went out of the house and wept.')).toEqual([]);
    expect(both('The LORD is my shepherd', 'I am the good shepherd. The good shepherd lays down His life.')).toEqual(['shepherd', 'shepherd']);
  });
  it('aren’t the ones every verse has', () => {
    expect(heardIn('In the beginning God created the heavens.', 'And God said to them, Go in the way.').some((s) => s.both)).toBe(false);
  });
  it('are what a long verse is cut to', () => {
    const long = `${'Early in the morning they went out and came to the city, and the people were there. '.repeat(3)}I am the vine and you are the branches. ${'And it was so on that day also. '.repeat(4)}`.trim();
    const said = heardIn('Every branch of the vine', long);
    // it starts after what ends the words before it, their closing quote too
    expect(heardIn('They divide my garments among them and cast lots.', `So they said to one another, “Let us not tear it. Instead, let us decide by this who will get it.” This was to fulfill the Scripture: “They divided My garments among them, and cast lots for My clothing.” So that is what the soldiers did.`)[0]!.s).toBe('… This was to fulfill the Scripture: “');
    expect(said.filter((s) => s.both).map((s) => s.s)).toEqual(['vine', 'branches']);
    expect(said.map((s) => s.s).join('').length).toBeLessThan(200);
    expect(said[0]!.s).toMatch(/^… /);
    expect(said.at(-1)!.s).toMatch(/…$/);
  });
  it.skipIf(!existsSync(bsb))('never change what the Bible says', () => {
    const db = new DatabaseSync(bsb, { readOnly: true });
    const words = new Map((db.prepare('SELECT verse_id, text FROM verses').all() as Array<{ verse_id: number; text: string }>).map((r) => [r.verse_id, r.text]));
    for (const [here, there] of Object.values(echoes).flat()) {
      const text = words.get(there)!;
      const heard = heardIn(words.get(here)!, text);
      const said = heard.map((s) => s.s).join('');
      expect(text, String(there)).toContain(said.replace(/^… /, '').replace(/ ?…$/, ''));
      // one with nothing picked out is shown whole, but for a handful of the longest
      expect(said.length, String(there)).toBeLessThan(heard.some((s) => s.both) ? 200 : 420);
    }
  });
  it.skipIf(!existsSync(bsb))('leave a verse whole that has none of them', async () => {
    // "believe in the LORD your God, and you will be upheld" is at its end
    const [stand] = await echoesOf('BSB', 23007, new Set([23007009]));
    const said = stand!.heard.find((h) => h.there === 14020020)!.words;
    expect(said).toHaveLength(1);
    expect(said[0]!.s).toMatch(/^Early in the morning.*you will succeed\.”$/);
  });
  it.skipIf(!existsSync(bsb))('say which echo is the clearest', async () => {
    // "the virgin will be with child", over "if you do not stand firm in your faith"
    const all = (await echoesOf('BSB', 23007)).flatMap((e) => e.heard);
    expect(all[clearest(all)]!.there).toBe(40001023);
    // "the righteous will live by faith", over "it is the power of God" in the next letter
    const romans = (await echoesOf('BSB', 45001)).flatMap((e) => e.heard);
    expect(romans[clearest(romans)]).toMatchObject({ here: 45001017, there: 35002004 });
    expect(clearest([])).toBe(0);
  });
  it.skipIf(!existsSync(bsb))('come with the verse that’s heard, in the order of the chapter', async () => {
    const john = await echoesOf('BSB', 43015);
    expect(john.map((e) => e.verse)).toEqual([43015001, 43015005, 43015025]);
    expect(john[0]!.words).toBe('I am the true vine, and My Father is the keeper of the vineyard.');
    expect(john[0]!.heard.find((h) => h.there === 19080008)!.words).toEqual([{ s: 'You uprooted a ' }, { s: 'vine', both: true }, { s: ' from Egypt; You drove out the nations and transplanted it.' }]);
    // and only some of them for some of its verses
    expect((await echoesOf('BSB', 43015, new Set([43015005]))).map((e) => e.verse)).toEqual([43015005]);
    expect(await echoesOf('BSB', 19150)).toEqual([]);
  });
});

describe('the arcs', () => {
  const rows = Object.entries(echoes).map(([chapter, r]) => [Number(chapter), r.map(([here, there, start, end]): Echo => ({ here, there, start, end }))] as const);
  it.each([260, 341, 584])('stay on the picture, and each can be touched, %i points wide', (wide) => {
    for (const [chapter, es] of rows) {
      const p = arcsOf(es, Math.floor(chapter / 1000), wide);
      expect(p.arcs).toHaveLength(es.length);
      for (const a of p.arcs) {
        expect(a.x >= 0 && a.x <= wide && a.rise > 6 && a.rise <= p.base, `${chapter} ${a.n}`).toBe(true);
        expect(a.long).toBeGreaterThan(a.rise * 2 - 1);
        // at its foot, it or the one beside it in the same book
        const got = arcAt(p, a.x, p.base, 22);
        expect(Math.floor(es[got!]!.there / 1e6), `${chapter} ${a.n}`).toBe(Math.floor(es[a.n]!.there / 1e6));
      }
      // no two are the same line
      expect(new Set(p.arcs.map((a) => a.d)).size, String(chapter)).toBe(es.length);
    }
  });
  it('are nobody’s far from all of them', () => {
    const p = arcsOf([{ here: 43015001, there: 23005001, start: 23005001, end: 23005001 }], 43, 341);
    expect(arcAt(p, 330, 10, 22)).toBeNull();
  });
  it('keep two names apart', () => {
    for (const wide of [260, 341]) {
      const names = [{ text: '1 Thessalonians 5', x: 218 }, { text: '2 Thessalonians 3', x: 222 }];
      const [a, b] = namesUnder(names, 14, wide) as [number, number];
      const half = names.map((n) => nameWide(n.text, 14) / 2) as [number, number];
      expect(b - half[1] - (a + half[0])).toBeGreaterThan(8);
      expect(a - half[0]).toBeGreaterThanOrEqual(-0.01);
      expect(b + half[1]).toBeLessThanOrEqual(wide + 0.01);
    }
  });
});
