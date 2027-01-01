import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { everyone, everyPlace } from '@bible-cli/facts';
import { FIND_TIMES, findById, findsAt, findsIn, findsNamed, findsOf, FINDS, inTime, licenseAt, metIn, LICENSES, photoLine, type Find } from '../src/index.ts';

const here = (path: string) => new URL(`../${path}`, import.meta.url);
const ids = (all: readonly Find[]) => all.map((f) => f.id);
/** how wide and how high a WebP photo says it is */
function sizeOf(file: URL): [number, number] {
  const b = readFileSync(file);
  expect(b.toString('latin1', 8, 16)).toBe('WEBPVP8 ');
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

describe('the list', () => {
  it('has each find once', () => {
    expect(new Set(ids(FINDS)).size).toBe(FINDS.length);
    expect(new Set(FINDS.map((f) => f.name)).size).toBe(FINDS.length);
    expect(FINDS.length).toBeGreaterThan(40);
  });
  it('has each one under the time it’s from, the oldest first', () => {
    expect(FIND_TIMES.flatMap((t) => ids(t.finds))).toEqual(ids(inTime(FINDS)));
    const under = (id: string) => FIND_TIMES.find((t) => ids(t.finds).includes(id))!.name;
    expect(['merneptah', 'tel-dan', 'sennacherib-prism', 'babylonian-chronicle', 'cyrus-cylinder', 'isaiah-scroll', 'pilate-stone'].map(under)).toEqual(['Before the kings', 'In the days of the kings', 'In the days of the kings', 'Babylon and the exile', 'Babylon and the exile', 'Jesus and the apostles', 'Jesus and the apostles']);
  });
  it('points only to verses that are there', () => {
    const db = new DatabaseSync(new URL('../../../apps/mobile/assets/packs/bible-mobile-BSB.db', import.meta.url), { readOnly: true });
    const verse = db.prepare('SELECT 1 FROM verses WHERE verse_id = ?');
    for (const f of FINDS) {
      expect(f.verses.length, f.id).toBeGreaterThan(0);
      for (const [a, z] of f.verses) {
        expect(verse.get(a), `${f.id} ${a}`).toBeTruthy();
        expect(verse.get(z), `${f.id} ${z}`).toBeTruthy();
        // one passage, short enough to read on the page
        expect(z >= a && z - a < 6, `${f.id} ${a}–${z}`).toBe(true);
      }
    }
  });
  it('names people who are in those verses, and places there are', async () => {
    const people = new Map((await everyone()).map((p) => [p.id, p])), places = new Set((await everyPlace()).map((p) => p.slug));
    const unnamed: string[] = [];
    for (const f of FINDS) {
      for (const id of f.people) {
        const p = people.get(id);
        expect(p, `${f.id} ${id}`).toBeTruthy();
        if (!f.verses.some(([a, z]) => p!.verses.some((v) => v >= a && v <= z))) unnamed.push(`${f.id}: ${p!.name}`);
      }
      for (const slug of f.places) expect(places.has(slug), `${f.id} ${slug}`).toBe(true);
    }
    // these three are named on the stone itself
    expect(unnamed).toEqual(['mesha: Omri', 'tel-dan: David', 'gallio: Claudius']);
  });
  it('says where to read more, in articles there are', () => {
    const articles = new Set((JSON.parse(readFileSync(new URL('../../dictionary/data/index.json', import.meta.url), 'utf8')) as [string][]).map((a) => a[0]));
    for (const f of FINDS) {
      expect(f.read.wiki ?? f.read.article, f.id).toBeTruthy();
      if (f.read.wiki) expect(f.read.wiki).toMatch(/^https:\/\/en\.wikipedia\.org\/wiki\/\S+$/);
      if (f.read.article) expect(articles.has(f.read.article), `${f.id} ${f.read.article}`).toBe(true);
    }
  });
  it('is short, and says everything a page needs', () => {
    for (const f of FINDS) {
      for (const words of [f.name, f.what, f.when, f.about, f.means, f.found, f.now, f.photo.shows]) expect(words.trim(), f.id).toBeTruthy();
      expect(f.name.length, f.name).toBeLessThanOrEqual(40);
      expect(f.what.length, f.what).toBeLessThanOrEqual(56);
      for (const words of [f.about, f.means, f.doubt ?? '']) expect(words.length, words).toBeLessThanOrEqual(330);
      expect(JSON.stringify(f), f.id).not.toMatch(/—|prove[sdn]?\b/);
    }
  });
});

describe('the photos', () => {
  it('are there for every find, in the size it says, and none is left over', () => {
    const files = FINDS.map((f) => `${f.id}.webp`).sort();
    expect(readdirSync(here('photos')).sort()).toEqual(files);
    expect(readdirSync(here('small')).sort()).toEqual(files);
    for (const f of FINDS) {
      expect(sizeOf(here(`photos/${f.id}.webp`)), f.id).toEqual(f.photo.size);
      expect(sizeOf(here(`small/${f.id}.webp`)), f.id).toEqual([168, 168]);
    }
  });
  it('say who took them and under what terms', () => {
    for (const f of FINDS) {
      expect(f.photo.by, f.id).toBeTruthy();
      expect(f.photo.license in LICENSES, f.id).toBe(true);
      expect(f.photo.page, f.id).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+$/);
    }
    expect(new Set(FINDS.map((f) => f.photo.page)).size).toBe(FINDS.length);
    expect(photoLine(findById('pilate-stone')!)).toBe('Photo: Carole Raddato, CC BY-SA 2.0');
    expect(licenseAt(findById('pilate-stone')!)).toBe('https://creativecommons.org/licenses/by-sa/2.0/');
    expect(photoLine(findById('ketef-hinnom')!)).toBe('Photo: Bachrach44, CC BY-SA 3.0');
    expect(photoLine({ photo: { ...findById('denarius')!.photo, by: 'Unknown', license: 'Public domain' } })).toBe('Photo: photographer unknown, public domain');
  });
});

describe('looking for one', () => {
  it('knows which a passage has to do with, in the order of its verses', () => {
    expect(ids(findsIn(43018001, 43018999))).toEqual(['caiaphas-ossuary', 'pilate-stone', 'p52']);
    expect(ids(findsIn(43018029, 43018029))).toEqual(['pilate-stone']);
    expect(findsIn(19023001, 19023006)).toEqual([]);
    expect(metIn(findById('pilate-stone')!, 43018001, 43018999)).toBe(43018028);
    expect(metIn(findById('pilate-stone')!, 43018029, 43018029)).toBe(43018029);
  });
  it('knows whose they are, and where they are from, from the oldest on', () => {
    expect(ids(findsOf('Hezekiah@2Ki.16.20'))).toEqual(['horned-altar', 'siloam-tunnel', 'siloam-inscription', 'sennacherib-prism']);
    expect(ids(findsAt('lachish'))).toEqual(['lachish-reliefs', 'lachish-letters']);
    const all = inTime(FINDS);
    expect(all.every((f, i) => !i || all[i - 1]!.year <= f.year)).toBe(true);
  });
  it('finds one by the words somebody would use', () => {
    const first = (said: string) => findsNamed(said)[0]?.id;
    expect(first('the Pilate Stone')).toBe('pilate-stone');
    expect(first('cyrus cylinder')).toBe('cyrus-cylinder');
    expect(first('Dead Sea Scrolls')).toBe('isaiah-scroll');
    expect(first('Moabite Stone')).toBe('mesha');
    expect(first('house of David')).toBe('tel-dan');
    expect(first('Hezekiah’s tunnel')).toBe('siloam-tunnel');
    expect(first('crucifixion nail')).toBe('crucified-man');
    expect(first('Caiaphas')).toBe('caiaphas-ossuary');
    expect(findsNamed('the')).toEqual([]);
    expect(findsNamed('dinosaur')).toEqual([]);
  });
});
