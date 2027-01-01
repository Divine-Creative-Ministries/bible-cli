import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { forgetIndex } from '../src/find.ts';
import { PACKS, setPacks, type PackDb, type PackId } from '../src/packs.ts';
import { findPage, namedOn, pageWords } from '../src/page.ts';

const named = (...lines: string[]) => namedOn(lines).map((s) => [s.start, s.end]);

describe('what a page names', () => {
  it('finds references wherever they are', () => {
    expect(named('Sunday, December 20', 'The Gift of Peace', 'Isaiah 9:6-7')).toEqual([[23009006, 23009007]]);
    expect(named('God works for good. Read Rom. 8:28 and 1 Cor 13:4–7 this week')).toEqual([
      [45008028, 45008028],
      [46013004, 46013007],
    ]);
    expect(named('JOSHUA 24:15')).toEqual([[6024015, 6024015]]);
    expect(named('II Timothy 3 : 16')).toEqual([[55003016, 55003016]]);
    expect(named('Luke 1:78-2:14')).toEqual([[42001078, 42002014]]);
  });

  it('takes a chapter only from a line of its own', () => {
    expect(named('PSALM 23')).toEqual([[19023000, 19023999]]);
    expect(named('Mark 3 things on your calendar', 'Job 1 done', 'Acts 2 people')).toEqual([]);
    expect(named('Jude')).toEqual([]);
  });

  it('passes over what isn’t there', () => {
    expect(named('John 40:2', 'Meet at 10:30', 'Version 2:1')).toEqual([]);
  });
});

it('reads through line ends and verse numbers', () => {
  expect(pageWords(['16For God so loved the world, that he gave his only be-', 'gotten Son, 17 that whoso-ever'])).toEqual('for god so loved the world that he gave his only begotten son that whoso ever'.split(' '));
});

const file = (id: PackId) => ['assets/packs', 'packs'].map((d) => join(import.meta.dirname, '../../../apps/mobile', d, PACKS[id].file)).find((p) => existsSync(p));
describe.skipIf(!file('search') || !file('BSB'))('the real packs', () => {
  beforeAll(() => {
    forgetIndex();
    const open = new Map<PackId, DatabaseSync>();
    const db = (id: PackId): PackDb => {
      if (!open.has(id)) open.set(id, new DatabaseSync(file(id)!, { readOnly: true }));
      const d = open.get(id)!;
      return { getAllAsync: async <T>(sql: string, ...args: Array<string | number>) => d.prepare(sql).all(...args) as T[], getFirstAsync: async <T>(sql: string, ...args: Array<string | number>) => (d.prepare(sql).get(...args) as T | undefined) ?? null };
    };
    setPacks({ installed: (id) => !!file(id), open: async (id) => db(id) });
  });
  afterAll(forgetIndex);

  it('knows a page of the King James, across a chapter, with letters misread', async () => {
    const page = [
      'ROMANS 8',
      '24 O wretched man that I am! who shall de-',
      'liver me from the body of this death?',
      '25 I thank God through Jesns Christ our Lord. So',
      'then with the mind I myself serve the 1aw of God;',
      'but with the flesh the law of sin.',
      'CHAPTER 8',
      'THERE is therefore now no condemnation to',
      'them which are in Christ Jesus, who walk not af-',
      'ter the flesh, but after the Spirit.',
      '2 For the law of the Spirit of life in Christ Jesus',
      'hath made me free from the law of sin and death.',
    ];
    expect(await findPage(page)).toEqual({ sure: true, spots: [{ start: 45007024, end: 45008002, by: 'words' }] });
  });

  it('goes by the verse numbers and the name of the book when the same words are in two places', async () => {
    const words = 'The LORD is my rock, and my fortress, and my deliverer;';
    expect((await findPage(['PSALM 18', `2 ${words}`, 'my God, my strength, in whom I will trust;'])).spots[0]).toMatchObject({ start: 19018002 });
    expect((await findPage(['2 SAMUEL 22', `2 And he said, ${words}`, '3 The God of my rock; in him will I trust:'])).spots[0]).toMatchObject({ start: 10022002 });
  });

  it('takes a verse on a card, with or without its reference', async () => {
    expect((await findPage(['AS FOR ME AND MY HOUSE', 'WE WILL SERVE THE LORD', 'JOSHUA 24:15'])).spots).toEqual([expect.objectContaining({ start: 6024015 })]);
    const guess = await findPage(['As for me and my house', 'we will serve the LORD']);
    expect(guess.sure).toBe(false);
    expect(guess.spots[0]).toMatchObject({ start: 6024015 });
  });

  it('asks which one when a page names a few', async () => {
    expect(await findPage(['The Gift of Peace', 'Isaiah 9:6-7', 'Luke 2:14'])).toMatchObject({ sure: false, spots: [{ start: 23009006 }, { start: 42002014 }] });
  });

  it('finds nothing in what isn’t Scripture', async () => {
    expect(await findPage(['WHOLE MILK 4.99', 'EGGS 18CT 6.49', 'TOTAL 11.48', 'VISA ENDING 1234'])).toEqual({ sure: false, spots: [] });
    expect((await findPage(['The engine warranty covers parts and labor for the', 'first thirty-six months or sixty thousand miles, provided', 'that the oil and filters are changed on schedule.'])).spots).toEqual([]);
    expect(await findPage([])).toEqual({ sure: false, spots: [] });
  });
});
