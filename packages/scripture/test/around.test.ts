/** The study notes and the dictionary as a phone has them: a row for each file. The rows here are the files themselves, so this runs without the pack. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { aroundIt } from '../src/around.ts';
import { helpsInstalled, theDictionary, theNotes } from '../src/helps.ts';
import { PACKS, setPacks } from '../src/packs.ts';

const packages = join(import.meta.dirname, '../..');
let read: string[] = [];
const lend = (installed: boolean) =>
  setPacks({
    installed: (id) => installed && id === 'helps',
    open: async (id) => {
      if (!installed || id !== 'helps') throw new Error(`${id} is not downloaded`);
      return {
        getAllAsync: async () => [],
        getFirstAsync: async <T>(_: string, ...[name]: Array<string | number>) => {
          read.push(String(name));
          const [work, file] = String(name).split('/');
          const path = join(packages, work!, 'data', file!);
          return existsSync(path) ? ({ json: readFileSync(path, 'utf8') } as T) : null;
        },
      };
    },
  });
beforeEach(() => {
  read = [];
  lend(true);
});
const names = (all: Array<{ it: { name: string } }>) => all.map((h) => h.it.name);

describe('what’s around a passage', () => {
  it('has who and where a chapter names, whoever it’s most about first', async () => {
    const { people, places } = await aroundIt({ start: 43004001, end: 43004054 }, 'BSB');
    expect(names(people)).toEqual(expect.arrayContaining(['Jesus', 'Jacob', 'Joseph']));
    expect(names(people)[0]).toBe('Jesus');
    expect(names(places)).toEqual(expect.arrayContaining(['Sychar', 'Samaria', 'Galilee', 'Cana', 'Capernaum']));
    for (const h of [...people, ...places]) {
      expect(h.verses.length).toBeGreaterThan(0);
      for (const v of h.verses) expect(Math.floor(v / 1000)).toBe(43004);
    }
  });
  it('has the notes in the order of the chapter, and closest first for a verse', async () => {
    const all = await aroundIt({ start: 43004001, end: 43004054 }, 'BSB');
    expect(all.notes.length).toBeGreaterThan(20);
    expect(all.themes.map((t) => t.title)).toContain('Living Water');
    expect(all.profiles.map((t) => t.title)).toContain('Samaritans');
    const one = await aroundIt([43004010], 'BSB');
    expect(one.notes.length).toBeGreaterThan(0);
    const reach = one.notes.map((n) => n.end - n.start);
    expect(reach).toEqual([...reach].sort((a, b) => a - b));
    for (const n of one.notes) expect(n.start <= 43004010 && n.end >= 43004010).toBe(true);
  });
  it('leaves out what’s between verses that were picked one by one', async () => {
    const { places, notes } = await aroundIt([43004001, 43004046], 'BSB');
    // Sychar is in verse 5
    expect(names(places)).not.toContain('Sychar');
    expect(names(places)).toContain('Cana');
    for (const n of notes) expect([43004001, 43004046].some((v) => v >= n.start && v <= n.end)).toBe(true);
  });
  it('has the notes of whoever translated the version that’s open', async () => {
    const [bsb, kjv] = [await aroundIt([1001006], 'BSB'), await aroundIt([1001006], 'KJV')];
    expect(bsb.footnotes.map((n) => [n.version, n.verse])).toEqual([['BSB', 1001006]]);
    expect(kjv.footnotes.map((n) => [n.on, n.words])).toEqual([['firmament', 'Heb. expansion']]);
    // of verses picked one by one, not what's between them
    const two = await aroundIt([43001005, 43001018], 'BSB');
    expect(new Set(two.footnotes.map((n) => n.verse))).toEqual(new Set([43001005, 43001018]));
  });
  it('says in every version that some early manuscripts don’t have a passage', async () => {
    for (const version of ['BSB', 'KJV', 'WEB', 'ASV'] as const)
      for (const verse of [41016009, 43007053, 43008001]) {
        const { footnotes } = await aroundIt([verse], version);
        expect(footnotes[0], `${version} ${verse}`).toMatchObject({ version: 'BSB', words: expect.stringMatching(/^Some early manuscripts/) });
      }
  });
  it('still says who and where on a device without the notes', async () => {
    lend(false);
    expect(helpsInstalled()).toBe(false);
    const { people, places, notes, footnotes, themes } = await aroundIt({ start: 8001001, end: 8001022 }, 'BSB');
    expect(names(people)).toContain('Ruth');
    expect(names(places)).toContain('Bethlehem');
    expect([notes, footnotes, themes]).toEqual([[], [], []]);
  });
});

describe('the pack', () => {
  it('opens a book’s introduction, an essay, and the article about somebody', async () => {
    expect((await theNotes().intro(43)).title).toBe('The Gospel of John');
    expect((await theNotes().essay('LivingWater'))!.title).toBe('Living Water');
    const about = (await theDictionary().about('Barnabas@Act.4.36'))!;
    expect(about.short).toMatch(/Barnabas|Joseph/);
    expect((await theDictionary().article(about.article.id))!.blocks.length).toBeGreaterThan(1);
  });
  it('reads a file once while it’s in use', async () => {
    await theNotes().intro(8);
    const before = read.length;
    await theNotes().around({ start: 8001001, end: 8001005 });
    expect(read.length).toBe(before);
  });
  it('says which file is missing', async () => {
    await expect(theNotes().intro(67)).rejects.toThrow('study-notes/book-67.json');
  });
});

const built = join(packages, '../apps/mobile/assets/packs', PACKS.helps.file);
describe.skipIf(!existsSync(built))('the pack that was built', () => {
  it('has the same words as the data it’s made from', () => {
    const db = new DatabaseSync(built, { readOnly: true });
    const rows = new Map((db.prepare('SELECT name, json FROM files').all() as Array<{ name: string; json: string }>).map((r) => [r.name, r.json]));
    const folders = { 'study-notes': 'study-notes/data', footnotes: 'footnotes/data', dictionary: 'dictionary/data', senses: 'senses/data', lines: 'scripture/lines' };
    const files = Object.entries(folders).flatMap(([work, folder]) => readdirSync(join(packages, folder)).filter((f) => f.endsWith('.json')).map((f) => [`${work}/${f}`, join(packages, folder, f)] as const));
    expect([...rows.keys()].sort()).toEqual(files.map(([name]) => name).sort());
    for (const [name, path] of files) expect(rows.get(name) === readFileSync(path, 'utf8').trim(), name).toBe(true);
    const sources = db.prepare('SELECT title, license, attribution FROM sources').all() as Array<{ title: string; license: string; attribution: string }>;
    expect(sources.map((s) => s.title).sort()).toEqual(['OpenBible.info cross-references', 'Translators’ notes', 'Tyndale Open Bible Dictionary', 'Tyndale Open Study Notes', 'UBS Dictionary of Biblical Hebrew', 'UBS Dictionary of the Greek New Testament']);
    for (const s of sources) expect(`${s.license} ${s.attribution}`).toMatch(s.title.startsWith('UBS') ? /BY-SA 4\.0.*United Bible Societies/ : s.title.startsWith('Tyndale') ? /BY-SA 4\.0.*http:\/\/www\.tyndaleopenresources\.com/ : s.title.startsWith('Trans') ? /Public domain.*Berean.*King James.*World English.*American Standard/ : /CC BY.*OpenBible\.info/);
  });
});
