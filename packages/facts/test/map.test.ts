import { describe, expect, it } from 'vitest';
import { called, everyPlace, MAP, mapOf, mapOfAll, sureOf, type MapLabel, type MapLevel, type Place, type PlaceMap } from '../src/index.ts';
import { boxOf, pointsOf } from './measure.ts';

const place = async (name: string, v?: number) => (await called(name, v ? { start: v, end: v } : null)).find((n): n is Place => n.what === 'place')!;
const map = async (name: string, v?: number) => (await mapOf(await place(name, v), v))!;
const words = (labels: MapLabel[]) => labels.map((l) => l.text);
const here = (l: MapLevel) => l.then.find((t) => t.kind === 'here')!;

describe('a map', () => {
  it('has the names of its day around it, and then today’s', async () => {
    const bethlehem = await map('Bethlehem');
    const wide = bethlehem.levels[bethlehem.start]!;
    expect(here(wide).text).toBe('Bethlehem');
    expect(words(wide.then)).toEqual(expect.arrayContaining(['Salt Sea', 'Moab']));
    expect(words(wide.today)).toEqual(expect.arrayContaining(['Dead Sea', 'West Bank', 'Jordan']));
    expect(words(bethlehem.levels[0]!.then)).toContain('Jerusalem');
    // the lake is called what the passage's own time called it
    expect(words((await map('Capernaum')).levels[0]!.then)).not.toContain('Sea of Chinnereth');
  });
  it('puts one solid pin where it’s known, and every likely spot where it isn’t', async () => {
    expect((await map('Jericho')).levels[0]!.pins).toMatchObject([{ n: 1, sure: 3 }]);
    const sinai = (await map('Mount Sinai')).levels[0]!;
    expect(sinai.pins.length).toBeGreaterThan(2);
    expect(sinai.pins.every((p) => p.sure < 2)).toBe(true);
    // the question mark is on the map itself, for when nobody reads the words under it
    expect(here(sinai).text).toBe('Mount Sinai?');
    expect(here((await map('Jericho')).levels[0]!).text).toBe('Jericho');
  });
  it('draws a region soft, with no pin in it', async () => {
    const galilee = (await map('Galilee')).levels[0]!;
    expect(galilee.shape?.how).toBe('soft');
    expect(galilee.shape!.paths.length).toBe(3);
    expect(galilee.pins).toEqual([]);
  });
  it('follows a river, and names it beside its water', async () => {
    const jordan = (await map('Jordan')).levels[0]!;
    expect(jordan.river).not.toBe('');
    expect(jordan.pins).toEqual([]);
    expect(here(jordan).side).toMatch(/[lr]/);
  });
  it('writes no town’s name over the river it’s about', async () => {
    for (const name of ['Jordan', 'Euphrates', 'Tigris', 'Nile']) {
      for (const [i, l] of (await map(name)).levels.entries()) {
        const water = pointsOf(l.river);
        expect(water.length, name).toBeGreaterThan(10);
        for (const px of [300, 560]) {
          for (const t of [...l.then, ...l.today].filter((t) => (t.kind === 'town' || t.kind === 'city') && (px > 300 || t.narrow))) {
            const b = boxOf(t, px);
            expect(water.filter(([x, y]) => (x * px) / MAP.wide > b.left && (x * px) / MAP.wide < b.right && (y * px) / MAP.wide > b.top && (y * px) / MAP.wide < b.bottom).length, `${t.text} over the ${name}, ${i} at ${px}`).toBe(0);
          }
        }
      }
    }
  });
  it('goes farther out from size to size', async () => {
    for (const name of ['Bethlehem', 'Ephesus', 'Mount Sinai', 'Egypt', 'Patmos']) {
      const m = await map(name);
      const miles = m.levels.map((l) => l.scale.miles / l.scale.wide);
      expect(miles, name).toEqual([...miles].sort((a, b) => a - b));
      expect(m.levels.length, name).toBeGreaterThan(1);
      expect(m.start).toBeLessThan(m.levels.length);
    }
  });

  it('can be drawn for every place that has a spot, with no name over another', async () => {
    const bad: string[] = [];
    const check = (p: Place, m: PlaceMap) => m.levels.forEach((l, i) => {
      const say = (what: string) => bad.push(`${p.slug} ${i}: ${what}`);
      for (const [name, d] of Object.entries({ land: l.land, lakes: l.lakes, rivers: l.rivers, river: l.river, borders: l.borders, argued: l.argued, shape: l.shape?.paths.join('') ?? '' })) if (!/^[Mlz\d\s-]*$/.test(d)) say(name);
      if (!l.pins.length && !l.shape && !l.river && p.kind !== 'Sea or lake' && p.kind !== 'River') say('nothing on it');
      if (l.then.filter((t) => t.kind === 'here').length !== 1) say('its own name');
      if (sureOf(p.spots[0]) < 2 && p.spots.length && !here(l)?.text.endsWith('?')) say('too sure of itself');
      for (const labels of [l.then, l.today]) {
        for (const px of [300, 560]) {
          const boxes = labels.filter((t) => px > 300 || t.narrow).map((t) => ({ t, b: boxOf(t, px) }));
          for (const { t, b } of boxes) if (t.kind !== 'here' && (b.left < 0 || b.top < 0 || b.right > px || b.bottom > (px * MAP.high) / MAP.wide)) say(`${t.text} runs off`);
          boxes.forEach(({ t, b }, n) => {
            for (const { t: u, b: c } of boxes.slice(n + 1)) if (b.left < c.right && c.left < b.right && b.top < c.bottom && c.top < b.bottom) say(`${t.text} on ${u.text} at ${px}`);
          });
        }
      }
    });
    let none = 0;
    for (const p of await everyPlace()) {
      const m = await mapOf(p);
      if (m) check(p, m);
      else none++;
    }
    expect(bad).toEqual([]);
    expect(none).toBeLessThan(80);
  }, 120_000);
});

describe('a map of a passage', () => {
  const chapter = async (ch: number) => (await everyPlace())
    .map((p) => ({ p, here: p.verses.filter((v) => Math.floor(v / 1000) === ch) }))
    .filter((h) => h.here.length)
    .sort((a, b) => b.here.length - a.here.length || a.here[0]! - b.here[0]!)
    .map((h) => h.p);
  const mapOfChapter = async (ch: number) => {
    const places = await chapter(ch);
    return { places, map: (await mapOfAll(places, ch * 1000 + 1))! };
  };
  const own = (l: MapLevel) => l.then.filter((t) => t.kind === 'named');

  it('has every place it names that somebody can point to, by its number', async () => {
    const { places, map } = await mapOfChapter(43004);
    const l = map.levels[map.start]!;
    expect(words(own(l))).toEqual(expect.arrayContaining(['Cana', 'Capernaum', 'Sychar', 'Jerusalem']));
    for (const t of own(l)) expect(places[t.n! - 1]!.name).toBe(t.text);
    for (const p of l.pins) expect(sureOf(places[p.n - 1]!.spots[0])).toBeGreaterThan(1);
  });
  it('has no guesses on it', async () => {
    // Eden is in Genesis 2, and nobody knows where it was. The Tigris is where it always was
    const { map } = await mapOfChapter(1002);
    const all = map.levels.flatMap((l) => words([...l.then, ...l.today]));
    expect(all).toEqual(expect.arrayContaining(['Tigris', 'Euphrates']));
    expect(all).not.toContain('Eden');
    expect(all).not.toContain('Gihon');
  });
  it('is null when there’s nowhere to point to', async () => {
    expect(await mapOfAll([])).toBeNull();
    expect(await mapOfAll(await chapter(19023))).toBeNull();
  });
  it('comes closer to where most of it happens, when the rest is far away', async () => {
    const { map } = await mapOfChapter(44013);
    expect(map.start).toBe(1);
    expect(words(own(map.levels[0]!))).toContain('Paphos');
    expect(words(own(map.levels[1]!))).toEqual(expect.arrayContaining(['Paphos', 'Jerusalem', 'Cyrene']));
  });

  it('can be drawn for every chapter, with no name over another or over a pin', async () => {
    const bad: string[] = [];
    const seen = new Map<number, Place[]>();
    for (const p of await everyPlace()) for (const ch of new Set(p.verses.map((v) => Math.floor(v / 1000)))) seen.set(ch, [...(seen.get(ch) ?? []), p]);
    let drawn = 0;
    for (const [ch, places] of seen) {
      const map = await mapOfAll(places, ch * 1000 + 1);
      if (!map) continue;
      drawn++;
      const miles = map.levels.map((l) => l.scale.miles / l.scale.wide);
      if (String([...miles].sort((a, b) => a - b)) !== String(miles)) bad.push(`${ch}: ${miles}`);
      map.levels.forEach((l, i) => {
        const say = (what: string) => bad.push(`${ch} ${i}: ${what}`);
        if (i === map.start && !l.pins.length && !own(l).length) say('nothing on it');
        for (const p of l.pins) if (!places[p.n - 1] || p.x < 0 || p.y < 0 || p.x > MAP.wide || p.y > MAP.high) say(`pin ${p.n}`);
        for (const labels of [l.then, l.today]) {
          for (const px of [300, 560]) {
            const boxes = labels.filter((t) => px > 300 || t.narrow).map((t) => ({ t, b: boxOf(t, px) }));
            for (const { t, b } of boxes) {
              if (b.left < 0 || b.top < 0 || b.right > px || b.bottom > (px * MAP.high) / MAP.wide) say(`${t.text} runs off`);
              for (const p of l.pins) {
                const [x, y] = [(p.x / MAP.wide) * px, (p.y / MAP.wide) * px];
                if (p.n !== t.n && x + 5 > b.left && x - 5 < b.right && y + 5 > b.top && y - 5 < b.bottom) say(`${t.text} on pin ${places[p.n - 1]!.name} at ${px}`);
              }
            }
            boxes.forEach(({ t, b }, n) => {
              for (const { t: u, b: c } of boxes.slice(n + 1)) if (b.left < c.right && c.left < b.right && b.top < c.bottom && c.top < b.bottom) say(`${t.text} on ${u.text} at ${px}`);
            });
          }
        }
      });
    }
    expect(bad).toEqual([]);
    expect(drawn).toBeGreaterThan(800);
  }, 120_000);
});
