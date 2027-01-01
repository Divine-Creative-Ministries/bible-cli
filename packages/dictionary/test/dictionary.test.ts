import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CREDIT, dictionary, opening, partOf, under, type Block } from '../src/index.ts';

const DATA = new URL('../data/', import.meta.url);
const file = (name: string) => JSON.parse(readFileSync(new URL(name, DATA), 'utf8'));
const reads: string[] = [];
const book = dictionary(async (name) => (reads.push(name), file(name)));
const index = file('index.json') as Array<[string, string, number, number]>;
const names = file('names.json') as Record<string, number[]>;
const texts = readdirSync(DATA).filter((f) => f.startsWith('text-')).sort().map((f) => file(f) as Block[][]);

describe('the articles', () => {
  it('are all where the index says, with something in them', () => {
    expect(index).toHaveLength(6138);
    expect(texts.flat()).toHaveLength(6138);
    expect(new Set(index.map((r) => r[0])).size).toBe(index.length);
    for (const [id, title, at, row] of index) {
      const blocks = texts[at]?.[row];
      expect(blocks?.length, id).toBeGreaterThan(0);
      expect(title.trim(), id).toBe(title);
      for (const [how, words] of blocks!) {
        expect(['p', 'l', 'q', 'r', 1, 2, 3]).toContain(how);
        expect(words.trim().length, id).toBeGreaterThan(0);
      }
    }
  });
  it('have no leftovers of the page they were on', () => {
    for (const blocks of texts.flat()) for (const [, words] of blocks) expect(words).not.toMatch(/<\/?[a-z]|&[a-z]+;|\?bref=|\?item=|\u0000/);
  });
  it('write references out, so everything here can read them', async () => {
    const all = (await book.article('Capernaum'))!.blocks.map((b) => b[1]).join('\n');
    expect(all).toContain('Matthew 4:13');
    expect(all).not.toMatch(/\bMt \d/);
  });
  it('are in files small enough to read one at a time', () => {
    for (const f of readdirSync(DATA)) expect(statSync(new URL(f, DATA)).size, f).toBeLessThan(400_000);
  });
  it('say whose they are in the words the license asks for', () => {
    expect(CREDIT).toBe('Adapted from Tyndale Open Bible Dictionary. The original work by Tyndale House Publishers is available for free at http://www.tyndaleopenresources.com.');
  });
});

describe('finding one', () => {
  const titles = async (topic: string) => (await book.find(topic)).topics.map((t) => t.title);
  it.each([
    ['Passover', 'Passover'], ['pharisee', 'Pharisees'], ['the Lord’s Supper', 'Lord’s Supper, the'], ['weights and measures', 'Weights and Measures'], ['Mt. Sinai', 'Mount Sinai'],
    ['Romans', 'Romans, Letter to the'], ['1 Corinthians', 'Corinthians, First Letter to the'], ['Book of Judges', 'Judges, Book of'], ['Gospel of John', 'John, Gospel of'], ['2 Kings', 'Kings, Books of First and Second'],
    ['hebrew calendar', 'The Hebrew Calendar'], ['Jewish calendar', 'The Hebrew Calendar'], ['leprosy', 'Leper, Leprosy'],
  ])('%s is %s', async (topic, title) => expect(await titles(topic)).toContain(title));
  it('says how many are called exactly that', async () => {
    expect(await book.find('Dan')).toMatchObject({ sure: 2, topics: expect.arrayContaining([{ id: 'DanPerson', title: 'Dan (Person)' }, { id: 'DanPlace', title: 'Dan (Place)' }]) });
    expect(await book.find('feasts')).toMatchObject({ sure: 0 });
    expect(await book.find('sabath')).toMatchObject({ sure: 0, topics: expect.arrayContaining([{ id: 'Sabbath', title: 'Sabbath' }]) });
    for (const nothing of ['xyzzy', '', '  ', '???', 'the']) expect(await book.find(nothing)).toEqual({ topics: [], sure: 0 });
  });
  it('knows an article by its id', async () => {
    expect((await book.find('dan (person)')).topics[0]).toEqual({ id: 'DanPerson', title: 'Dan (Person)' });
    expect(await book.article('nothing')).toBeNull();
  });
});

describe('what it says about somebody', () => {
  const about = async (id: string) => (await book.about(id))!;
  it('is about the right one of the name', async () => {
    // thirty in one article, and the verses say which
    expect((await about('Zechariah@Luk.1.5')).short).toMatch(/^John the Baptist’s father/);
    expect((await about('Mary@Luk.10.39')).short).toMatch(/^Mary of Bethany/);
    expect((await about('Mary@Mat.1.16')).short).toMatch(/^Mary, the mother of Jesus/);
    expect((await about('Herod@Mat.2.1')).short).toMatch(/^Herod the Great/);
    expect((await about('Herod@Act.12.1')).short).toMatch(/Agrippa/);
    expect((await about('Esther@Est.2.7')).article.id).toBe('EstherPerson');
  });
  it('doesn’t say more than anyone knows', async () => {
    expect((await about('Junia@Rom.16.7')).long).toContain('This person could have been a male or female.');
  });
  it('can be read by itself, for every one of them', async () => {
    const none: string[] = [];
    for (const id of Object.keys(names)) {
      const it = await book.about(id);
      if (!it) { none.push(id); continue; }
      expect(it.short, id).toMatch(/^[“‘(]?[\p{Lu}\d].*[.!?”’):]$/su);
      expect(it.short, id).not.toMatch(/#|\(\s*\)|just described|^See /);
      expect(it.short.length, id).toBeLessThan(420);
      expect(it.long.startsWith(it.short), id).toBe(true);
    }
    // their entries only say whom they're like: "a nephew of #1 above"
    expect(none.length).toBeLessThan(10);
  });
  it('is for people and places that are in packages/facts', () => {
    const facts = new Set(['people', 'places'].flatMap((f) => (JSON.parse(readFileSync(new URL(`../../facts/data/${f}.json`, import.meta.url), 'utf8')) as Array<{ id: string }>).map((x) => x.id)));
    expect(Object.keys(names).length).toBeGreaterThan(4000);
    for (const [id, [at, first = 0, end = 1]] of Object.entries(names) as Array<[string, [number, number?, number?]]>) {
      expect(facts.has(id), id).toBe(true);
      expect(first < end && end <= texts[index[at]![2]]![index[at]![3]]!.length, id).toBe(true);
    }
  });
  it('is nothing for the ones it has no article on', async () => expect(await book.about('Nobody@Gen.1.1')).toBeNull());
});

describe('the opening of an article', () => {
  const p = (words: string): Block => ['p', words];
  it.each([
    ['3. Son of Kareah (2 Kings 25:23). Johanan was a leader.', 'Son of Kareah. Johanan was a leader.'],
    ['Descendant of Judah and son of Zerah (1 Chronicles 2:6), perhaps the same as #1 above.', 'Descendant of Judah and son of Zerah.'],
    ['King of Syria (843?–796? BC) who took the throne. See Syria.', 'King of Syria (843?–796? BC) who took the throne.'],
    ['Town in Mt. Ephraim, cf. Shiloh. It was small', 'Town in Mt. Ephraim, cf. Shiloh. It was small.'],
    ['Son of Abiathar and grandson of #1 above.', ''],
  ])('%s', (text, said) => expect(opening([p(text)], 260)).toBe(said));
  it('stops at a heading, and after whole sentences', () => {
    expect(opening([[1, 'Antipas (20 BC–AD 39)'], p('He ruled Galilee.'), [2, 'His end'], p('He was sent away.')], 260)).toBe('He ruled Galilee.');
    expect(opening([p(`${'One sentence that goes on for quite a while and says a good deal about it. '.repeat(2)}Two.`)], 100)).toBe('One sentence that goes on for quite a while and says a good deal about it. One sentence that goes on for quite a while and says a good deal about it.');
  });
});

describe('one that sends you on', () => {
  const sent = async (id: string) => book.sentOn((await book.article(id))!);
  it('says where, and what to look under', async () => {
    expect(await sent('MountSinai')).toEqual([{ topic: { id: 'SinaSinai', title: 'Sina, Sinai' }, under: 'Mount Sinai' }]);
    const [pig] = await sent('Swine');
    expect(pig).toEqual({ topic: { id: 'Animals', title: 'Animals' }, under: 'Pig' });
    expect((await sent('Hanukkah')).map((s) => s.topic.title)).toEqual(['Feasts and Festivals of Israel', 'Judaism']);
    // a sentence of its own, and the rest in the article about all the feasts, under its name
    const [feasts] = await sent('Passover');
    expect(under((await book.article(feasts!.topic.id))!, feasts!.under)!.length).toBeGreaterThan(1);
    const [igal] = await sent('Igeal');
    expect(igal).toMatchObject({ topic: { id: 'Igal' }, under: '#3' });
    expect(under((await book.article('Igal'))!, '#3')![0]![1]).toMatch(/^3\. /);
    const about = under((await book.article('Animals'))!, 'Pig')!;
    expect(about[0]).toEqual([1, 'Pig']);
    expect(about.length).toBeGreaterThan(1);
    expect(about.slice(1).some((b) => b[0] === 1)).toBe(false);
  });
  it('isn’t one that has something to say', async () => {
    expect(await sent('Sabbath')).toEqual([]);
    expect(await sent('Junia')).toEqual([]);
  });
  it('finds nothing under a heading that isn’t there', async () => {
    const animals = (await book.article('Animals'))!;
    for (const none of ['Unicycle', '', '#4000', 'the']) expect(under(animals, none)).toBeNull();
  });
});

describe('a long one', () => {
  it('comes in parts, with nothing lost and headings kept with what they’re over', async () => {
    const long = (await book.article('Jerusalem'))!;
    const { parts, headings } = partOf(long, 1);
    expect(parts).toBeGreaterThan(1);
    const all = Array.from({ length: parts }, (_, i) => partOf(long, i + 1).blocks);
    expect(all.flat()).toEqual(long.blocks);
    for (const blocks of all) {
      expect(typeof blocks.at(-1)![0], String(blocks.at(-1))).not.toBe('number');
      expect(blocks.reduce((n, b) => n + b[1].length, 0)).toBeLessThan(20_000);
    }
    for (const h of headings) expect(partOf(long, h.part).blocks).toContainEqual([h.size, h.words]);
    expect(partOf(long, 99).part).toBe(parts);
    expect(partOf(long, -1).part).toBe(1);
  });
  it('is one part when it’s short', async () => expect(partOf((await book.article('Junia'))!, 1)).toMatchObject({ part: 1, parts: 1, headings: [] }));
});

describe('reading its files', () => {
  it('reads one once, and only what’s needed', async () => {
    const seen: string[] = [];
    const fresh = dictionary(async (name) => (seen.push(name), file(name)));
    await fresh.about('Junia@Rom.16.7');
    await fresh.about('Junia@Rom.16.7');
    expect(seen).toHaveLength(3);
  });
  it('asks again after one couldn’t be read', async () => {
    let down = true;
    const fresh = dictionary(async (name) => { if (down) throw new Error('down'); return file(name); });
    await expect(fresh.about('Junia@Rom.16.7')).rejects.toThrow('down');
    down = false;
    expect(await fresh.about('Junia@Rom.16.7')).not.toBeNull();
  });
});
