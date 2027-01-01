import * as fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { comingTogether, earlierMentions, pick, type TellingWord } from '../src/earlier.js';
import { ask, makeLittleBible, type Answer } from './fixtures/little-bible.js';

const word = (strongs: string, verses: number[], used = verses.length, name = false): TellingWord => ({ strongs, name, used, of: 23_000, verses });

/** The rest of the passage's telling words, each in a chapter of its own. */
const others = (n: number, used: number): TellingWord[] => Array.from({ length: n }, (_, i) => word(`w${i}`, [2000000 + i * 1000], used));

describe('words coming together before a passage', () => {
  it('finds the place where rare words meet, and only the verses that have them', () => {
    const [place, ...more] = comingTogether([word('nest', [4024021, 18039027]), word('rock', [4024021, 7020045], 60), word('day', [1001005, 4024019], 380), ...others(27, 60)], 10);
    expect(place).toMatchObject({ start: 4024021, end: 4024021, words: ['nest', 'rock'] });
    expect(more).toEqual([]);
  });
  it('makes nothing of common words meeting, or of names by themselves', () => {
    expect(comingTogether([word('go', [1012001], 390), word('land', [1012001], 390), ...others(28, 390)], 10)).toEqual([]);
    expect(comingTogether([word('Abraham', [1022001], 3, true), word('Isaac', [1022001], 3, true)], 10)).toEqual([]);
  });
  it('asks for more of a passage with more words, since some of those always meet', () => {
    const two = [word('a', [1010001], 60), word('b', [1010002], 60)];
    const [alone] = comingTogether(two, 10);
    const [among] = comingTogether([...two, ...others(100, 60)], 10);
    expect(alone!.score).toBeGreaterThan(3);
    expect(among?.score ?? 0).toBeLessThan(1);
  });
  it('gives each verse to one place, and never runs over a chapter', () => {
    const places = comingTogether([word('a', [1010001, 1010003, 1010032, 1011001]), word('b', [1010002, 1010004, 1011002])], 10);
    expect(places.map((p) => [p.start, p.end]).sort((a, z) => a[0]! - z[0]!)).toEqual([[1010001, 1010002], [1010003, 1010004], [1011001, 1011002]]);
  });
});

describe('what came before, put together', () => {
  const none = { together: [], wording: [], readers: [] };
  it('puts a place that was found more than one way first', () => {
    const found = earlierMentions({
      together: [{ start: 2034006, end: 2034007, verses: [2034006, 2034007], words: ['gracious'], score: 8 }],
      wording: [{ start: 2034006, end: 2034006, tier: 'allusion', words: 4, shared: 'slow to anger' }],
      readers: [{ start: 2034006, end: 2034006, votes: 78 }, { start: 11019004, end: 11019004, votes: 90 }],
    });
    expect(found[0]).toMatchObject({ start: 2034006, end: 2034007, votes: 78, words: ['gracious'], wording: { words: 4 } });
    expect(found[1]).toMatchObject({ start: 11019004, votes: 90 });
  });
  it('adds up the links readers made to one place', () => {
    expect(earlierMentions({ ...none, readers: [{ start: 1002009, end: 1002009, votes: 21 }, { start: 1002010, end: 1002010, votes: 8 }] })).toMatchObject([{ start: 1002009, end: 1002010, votes: 29 }]);
  });
  it('keeps words that chance could have brought together only where something else points too', () => {
    const together = [{ start: 1002009, end: 1002010, verses: [1002009, 1002010], words: ['tree', 'river'], score: 1 }];
    expect(earlierMentions({ ...none, together })).toEqual([]);
    expect(earlierMentions({ ...none, together, readers: [{ start: 1002009, end: 1002009, votes: 21 }] })).toMatchObject([{ words: ['tree', 'river'], votes: 21 }]);
  });
  it('hears a formula that is everywhere more quietly than words found once', () => {
    const formula = [23002001, 24002001, 26002001, 30002001].map((v) => ({ start: v, end: v, tier: 'quotation', words: 5, shared: 'in that day' }));
    const found = earlierMentions({ ...none, wording: [...formula, { start: 32001004, end: 32001004, tier: 'allusion', words: 4, shared: 'asleep in the boat' }] });
    expect(found[0]).toMatchObject({ start: 32001004 });
  });
  it('is in reading order, with room for the Old Testament', () => {
    const at = (start: number) => ({ start, end: start, words: [], verses: [start] });
    const ranked = [at(66007001), at(43001001), at(40001001), at(1002009), at(19001003)];
    expect(pick(ranked, 4).map((m) => m.start)).toEqual([1002009, 19001003, 43001001, 66007001]);
    expect(pick(ranked.slice(0, 3), 2).map((m) => m.start)).toEqual([43001001, 66007001]);
  });
});

describe('bible before', () => {
  let dir: string;
  const bible = (...args: string[]): Promise<Answer> => ask(dir, ...args);
  beforeAll(() => {
    dir = makeLittleBible();
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('goes back to what readers link, with its words', async () => {
    const { data } = await bible('before', 'Matthew 27:46');
    expect(data.earlier).toEqual([{ ref: 'Psalms 22:1', text: 'My God, my God, why have You forsaken me?', reader_votes: 83 }]);
    expect(data).toMatchObject({ total: 1, truncated: false });
  });
  it('says how much a word has been heard by now, and in which Hebrew one', async () => {
    const { data } = await bible('before', 'Hebrews 13:20');
    expect(data.words.find((w: { strongs: string }) => w.strongs === 'G1242')).toMatchObject({ before: 4, first: 'Hebrews 9:15', latest: 'Hebrews 9:18', in_the_old_testament: { strongs: 'H1285', verses: 8, first: 'Genesis 9:9' } });
    const blood = data.words.find((w: { strongs: string }) => w.strongs === 'G0129');
    expect(blood).toMatchObject({ before: 0 });
    expect(blood).not.toHaveProperty('first');
  });
  it('leaves out the passage’s own chapter, which is read whole', async () => {
    const { data } = await bible('before', 'Genesis 9:17');
    expect(data.earlier.map((e: { ref: string }) => e.ref)).toEqual(['Genesis 1:3–6']);
    expect(data.words).toMatchObject([{ strongs: 'H2142', before: 1, first: 'Genesis 8:1' }]);
  });
  it('says so when nothing came before', async () => {
    const { code, data } = await bible('before', 'Genesis 1:1');
    expect(code).toBe(0);
    expect(data).toMatchObject({ earlier: [], total: 0 });
    expect(data.note).toContain("isn't the order they were written in");
  });
  it('says when there is no such verse', async () => {
    expect((await bible('before', 'Genesis 9:29')).error).toContain('Genesis 9 has 17 verses');
  });
});
