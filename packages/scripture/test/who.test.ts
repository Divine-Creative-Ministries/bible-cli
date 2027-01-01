/** Who or where the name you're holding is, as the word sheet says it. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { dictionary } from '@bible-cli/dictionary';
import { PACKS } from '../src/packs.ts';
import { ARTICLES, whoIs, type Said } from '../src/who.ts';

const root = join(import.meta.dirname, '../../..');
const book = dictionary(async (file) => JSON.parse(readFileSync(join(root, 'packages/dictionary/data', file), 'utf8')) as unknown);
const said = (verse: number, eng: string, strongs: string, form: string, text = eng): Said => ({ verses: [verse], strongs, form, eng, text, spans: [{ start: text.indexOf(eng), end: text.indexOf(eng) + eng.length }] });

describe('what the sheet says about a name', () => {
  it('says who somebody was, and leads to their page', async () => {
    const [james, ...rest] = await whoIs(said(44001013, 'James', 'G2385G', 'N-NSM-P'), book);
    expect(rest).toEqual([]);
    expect(james).toMatchObject({ name: 'James', line: 'Apostle, brother of John', to: { at: 'named', id: 'James@Mat.4.21' } });
    expect(james!.short!.length).toBeGreaterThan(40);
  });
  it('joins the name you held to the one the page has', async () => {
    const [peter] = await whoIs(said(43001042, 'Cephas', 'G2786', 'N-NSM-P'), book);
    expect(peter).toMatchObject({ name: 'Peter', line: expect.stringMatching(/^Also called Cephas\. /) });
  });
  it('says when nobody knows where a place was', async () => {
    const [eden] = await whoIs(said(1002008, 'Eden', 'H5731', 'Npl', 'And the LORD God planted a garden in Eden, in the east'), book);
    expect(eden).toMatchObject({ name: 'Eden', line: expect.stringMatching(/\. Nobody (?:knows|is sure) where$/) });
  });
  it('puts a tribe before the man it came from', async () => {
    const both = await whoIs(said(4001026, 'Judah', 'H3063G', 'Npm'), book);
    expect(both.map((w) => [w.name, w.to.at])).toEqual([['The tribe of Judah', 'article'], ['Judah', 'named']]);
    expect(both[0]!.line).toBe('The people who came from Judah, son of Jacob. After Solomon, the southern kingdom had the name too.');
  });
  it('knows Israel the nation from Israel the man', async () => {
    expect((await whoIs(said(2004022, 'Israel', 'H3478', 'Npl'), book)).map((w) => w.to)).toEqual([{ at: 'article', id: 'IsraelPerson' }]);
    expect((await whoIs(said(1032028, 'Israel', 'H3478', 'Npm'), book)).map((w) => w.name)).toEqual(['Jacob']);
    expect((await whoIs(said(2001007, 'the Israelites', 'H1121G', 'Ncmpc'), book)).map((w) => w.name)).toEqual(['Israelites']);
  });
  it('knows a people, a group and a god', async () => {
    expect((await whoIs(said(40003007, 'the Pharisees', 'G5330', 'N-GPM-T'), book))[0]).toMatchObject({ name: 'Pharisees', line: null, to: { at: 'article', id: 'Pharisees' } });
    expect((await whoIs(said(11018021, 'Baal', 'H1168A', 'Ntmsa'), book)).map((w) => w.to.id)).toEqual(['BaalIdol']);
    expect((await whoIs(said(7003015, 'Benjamites', 'H1121G', 'Ncmpc'), book)).map((w) => w.to.id)).toEqual(['BenjaminTribeof']);
  });
  it('says nothing of a word that isn’t a name, or a god’s name that’s a town’s here', async () => {
    expect(await whoIs(said(9029004, 'adversary', 'H7854', 'Ncmsa'), book)).toEqual([]);
    expect(await whoIs(said(9029004, 'An adversary', 'H7854', 'Ncmsa'), book)).toEqual([]);
    expect(await whoIs(said(1002004, 'the LORD', 'H3068G', 'Npt'), book)).toEqual([]);
    expect((await whoIs(said(4032003, 'Nebo', 'H5015A', 'Npl'), book)).map((w) => w.to.id)).not.toContain('NeboDeity');
  });
  it('still knows people and places without the dictionary, and no peoples, who’d have no page', async () => {
    expect((await whoIs(said(4001026, 'Judah', 'H3063G', 'Npm'), null)).map((w) => [w.name, w.short, w.to.at])).toEqual([['Judah', null, 'named']]);
    expect(await whoIs(said(40003007, 'the Pharisees', 'G5330', 'N-GPM-T'), null)).toEqual([]);
  });
  it('has an article that says something for every people, group and god', async () => {
    for (const [id, , words] of ARTICLES) {
      expect((await book.article(id))?.id, id).toBe(id);
      expect(words, id).toMatch(/^[GH]\d{4}[A-Z]?(?: [GH]\d{4}[A-Z]?)*$/);
    }
    const all = ARTICLES.flatMap(([, , words]) => words.split(' '));
    expect(new Set(all).size).toBe(all.length);
  });
});

const packs = { originals: join(root, 'apps/mobile/packs', PACKS.originals.file), bsb: join(root, 'apps/mobile/assets/packs', PACKS.BSB.file) };
describe.skipIf(!existsSync(packs.originals) || !existsSync(packs.bsb))('every name in two whole books', () => {
  it.each([['Acts', 44], ['Joshua', 6]])('finds nearly all of %s, and one for each', async (_, n) => {
    const [originals, bsb] = [packs.originals, packs.bsb].map((f) => new DatabaseSync(f, { readOnly: true })) as [DatabaseSync, DatabaseSync];
    const texts = new Map((bsb.prepare('SELECT verse_id, text FROM verses WHERE verse_id BETWEEN ? AND ?').all(n * 1e6, (n + 1) * 1e6) as Array<{ verse_id: number; text: string }>).map((r) => [r.verse_id, r.text]));
    const words = originals
      .prepare(`SELECT x.verse_id v, w.strongs s, m.code c, x.eng_start a, x.eng_end z FROM bsb_words x JOIN words w ON w.verse_id = coalesce(x.word_verse_id, x.verse_id) AND w.word_num = x.word_num AND w.is_default = 1 JOIN morphs m USING (morph_id)
                WHERE x.verse_id BETWEEN ? AND ? AND x.kind = 0 AND x.eng_start IS NOT NULL AND (m.code GLOB 'Np[mfl]' OR m.code GLOB 'N-*-[PL]')`)
      .all(n * 1e6, (n + 1) * 1e6) as Array<{ v: number; s: string; c: string; a: number; z: number }>;
    const found = [];
    for (const w of words) {
      const text = texts.get(w.v)!;
      const eng = text.slice(w.a, w.z);
      if (/\p{Lu}/u.test(eng)) found.push(await whoIs({ verses: [w.v], strongs: w.s, form: w.c, eng, text, spans: [{ start: w.a, end: w.z }] }, book));
    }
    expect(found.length).toBeGreaterThan(500);
    expect(found.filter((f) => f.length).length / found.length).toBeGreaterThan(0.98);
    expect(found.filter((f) => f.length === 1 || f[0]?.name.startsWith('The tribe of ')).length / found.length).toBeGreaterThan(0.98);
  });
});
