import { beforeAll, describe, expect, it, vi } from 'vitest';
import { firstStop } from '@/components/around/opens';
import { whoAt, whoCredit } from '@/data/who';
import { expoDatabase } from './native';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/data/packs', () => ({ isInstalled: (id: string) => id === 'BSB', openPack: async () => db.current }));

const SYCHAR = 43_004_005;
const TEXT = 'So He came to a town of Samaria called Sychar, near the plot of ground that Jacob had given to his son Joseph.';
beforeAll(() => {
  const pack = new DatabaseSync(':memory:');
  pack.exec('CREATE TABLE verses (verse_id INTEGER PRIMARY KEY, text TEXT NOT NULL, bridge_end INTEGER)');
  pack.prepare('INSERT INTO verses VALUES (?,?,NULL)').run(SYCHAR, TEXT);
  db.current = expoDatabase(pack);
});

const held = (word: string) => whoAt('BSB', SYCHAR, TEXT.indexOf(word) + 2);

describe('holding a name without the Greek and Hebrew', () => {
  it('says who or where it is, going by the English', async () => {
    expect((await held('Sychar')).map((w) => w.name)).toEqual(['Sychar']);
    expect((await held('Jacob')).map((w) => w.to)).toEqual([{ at: 'named', id: 'Israel@Gen.25.26' }]);
  });
  it('is nobody for a word that isn’t a name, or a verse this Bible doesn’t have', async () => {
    for (const word of ['town', 'plot', 'given']) expect(await held(word), word).toEqual([]);
    // "He" is written like one, and "So" starts the verse
    expect(await held('He')).toEqual([]);
    expect(await whoAt('BSB', SYCHAR, 0)).toEqual([]);
    expect(await whoAt('BSB', 43_004_099, 3)).toEqual([]);
  });
  it('names where it comes from: one source for people, another for places', async () => {
    const [jacob, sychar] = [await held('Jacob'), await held('Sychar')];
    expect(whoCredit(jacob)).toContain('Tyndale House');
    expect(whoCredit(jacob)).not.toContain('OpenBible');
    expect(whoCredit(sychar)).toContain('OpenBible');
    expect(whoCredit([])).toBe('');
  });
});

describe('what a name in the text opens', () => {
  it('is its own page, and keeps the verse it was held in', () => {
    expect(firstStop({ v: '43004005', who: 'Sychar' })).toEqual({ at: 'named', id: 'Sychar', from: 43_004_005 });
    expect(firstStop({ v: '43004005', article: 'Samaritans' })).toEqual({ at: 'article', id: 'Samaritans' });
    expect(firstStop({ who: 'Sychar' })).toEqual({ at: 'named', id: 'Sychar', from: undefined });
  });
  it('is the passage when there’s no name', () => {
    // a link counts a journey's stops from 1, and can say anything
    expect(firstStop({ journey: 'paul-2' })).toEqual({ at: 'journey', id: 'paul-2', stop: 0 });
    expect(firstStop({ journey: 'paul-2', stop: '7' })).toEqual({ at: 'journey', id: 'paul-2', stop: 6 });
    expect(firstStop({ find: 'pilate-stone', v: '43018029' })).toEqual({ at: 'find', id: 'pilate-stone', from: 43_018_029 });
    expect(firstStop({ find: 'the-ark' })).toBeNull();
    for (const [stop, at] of [['99', 17], ['-3', 0], ['two', 0], ['2.4', 1], ['Infinity', 17]] as const) expect(firstStop({ journey: 'paul-2', stop }), stop).toMatchObject({ stop: at });
    expect(firstStop({ journey: 'paul-9' })).toBeNull();
    expect(firstStop({ v: '43004000' })).toEqual({ at: 'chapter', book: 43, chapter: 4 });
    expect(firstStop({})).toBeNull();
  });
  it('can be everything there is to look around in, or everybody of a name', () => {
    expect(firstStop({ browse: 'all' })).toEqual({ at: 'browse' });
    expect(firstStop({ browse: 'time' })).toEqual({ at: 'time' });
    expect(firstStop({ browse: 'places' })).toEqual({ at: 'every', of: 'places' });
    // a link can ask for a page there isn't, and the ways in lead to the ones there are
    for (const browse of ['planets', 'constructor']) expect(firstStop({ browse }), browse).toEqual({ at: 'browse' });
    expect(firstStop({ called: 'Mary' })).toEqual({ at: 'called', name: 'Mary' });
  });
});
