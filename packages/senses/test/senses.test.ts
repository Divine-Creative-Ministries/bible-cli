import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { credit, fileOf, inShort, meanings, type Sense } from '../src/index.ts';

const data = join(import.meta.dirname, '../data');
const read = async (file: string): Promise<unknown> => JSON.parse(readFileSync(join(data, file), 'utf8'));
const words = meanings(read);
const files = readdirSync(data);
/** what a word means in a verse, in a few words each */
const here = async (strongs: string, verse: number, word?: number) => (await words.of(strongs))!.at(verse, word).map((s) => inShort(s));

describe('the data', () => {
  it('has every word in the file its number is looked for in', async () => {
    for (const file of files) for (const id of Object.keys((await read(file)) as object)) expect(fileOf(id), id).toBe(file);
  });
  it('says something for every meaning, with nothing left of the markup it was made from', async () => {
    for (const file of files) {
      for (const [id, senses] of Object.entries((await read(file)) as Record<string, Sense[]>)) {
        for (const s of senses) {
          expect(s.short.length + s.says.length, id).toBeGreaterThan(0);
          expect([...s.short, s.says, s.literally].filter(Boolean).join(' / '), id).not.toMatch(/[{}<>\\|►◄≈]|\s{2}|\[[a-z]\]/);
          expect(s.times, id).toBeGreaterThan(0);
        }
      }
    }
  });
  it('has verses of the Bible only, in order, and as many of them as it counts', async () => {
    for (const file of files) {
      for (const id of Object.keys((await read(file)) as object)) {
        const { senses, spots } = (await words.of(id))!;
        const [from, to] = id.startsWith('G') ? [40, 66] : [1, 39];
        for (const s of senses) {
          const at = spots(s.id);
          expect(at.length, `${id} ${s.id}`).toBe(senses.length > 1 ? s.times : 0);
          let last = 0;
          for (const { verse, word } of at) {
            const n = verse * 1000 + word;
            if (n <= last || verse < from! * 1e6 || verse >= (to! + 1) * 1e6 || !(word >= 0)) throw new Error(`${id} ${s.id}: ${verse}.${word}`);
            last = n;
          }
        }
      }
    }
  });
});

describe('what a word means in a verse', () => {
  it('tells apart two things one word means in the same verse', async () => {
    // "The wind blows where it wishes … So it is with everyone born of the Spirit"
    const pneuma = (await words.of('G4151'))!;
    const [wind, spirit] = [pneuma.at(43003008)[0]!, pneuma.at(43003008)[1]!].sort((a, b) => a.times - b.times);
    expect(wind!.short[0]).toBe('wind');
    expect(spirit!.short[0]).toBe('Spirit');
    const spot = pneuma.spots(wind!.id).find((s) => s.verse === 43003008)!;
    expect(pneuma.at(43003008, spot.word)).toEqual([wind]);
  });
  it('gives both where either could be meant', async () => {
    expect(await here('G2638', 43001005)).toEqual(['to understand, realize, grasp', 'to overcome, gain control of']);
  });
  it('numbers a psalm’s verses as an English Bible does', async () => {
    // verse 8 in a Hebrew Bible
    expect((await here('H2617', 19005007))[0]).toMatch(/^loyalty/);
  });
  it('finds a word whichever way its number is written', async () => {
    const { senses } = (await words.of('H430'))!;
    expect(senses.length).toBeGreaterThan(1);
    for (const s of ['H0430', 'H0430G']) expect((await words.of(s))!.senses).toEqual(senses);
  });
});

describe('what it leaves alone', () => {
  it('has nothing for a name, a prefix or a number there isn’t', async () => {
    for (const s of ['G4074', 'H1732', 'H9003', 'G9999', 'H8999', 'x', '']) expect(await words.of(s), s).toBeNull();
  });
  it('says nothing about a verse the word isn’t in', async () => {
    expect(await here('G2638', 1001001)).toEqual([]);
  });
});

describe('its words', () => {
  it('says "to" once for several', () => {
    expect(inShort({ short: ['to overcome', 'to gain control of'], says: '' })).toBe('to overcome, gain control of');
    expect(inShort({ short: ['wind', 'blowing', 'to blow'], says: '' })).toBe('wind, blowing, to blow');
    expect(inShort({ short: ['a', 'b', 'c', 'd'], says: '' }, 2)).toBe('a, b');
    expect(inShort({ short: [], says: 'a marker of emphasis' })).toBe('a marker of emphasis');
  });
  it('credits the dictionary it’s from, its terms, and that it was changed', () => {
    for (const [s, name] of [['G1', 'Greek New Testament'], ['H1', 'Biblical Hebrew']] as const) {
      expect(credit(s)).toContain(name);
      expect(credit(s)).toMatch(/adapted from .*United Bible Societies.*CC BY-SA 4\.0/);
    }
  });
});
