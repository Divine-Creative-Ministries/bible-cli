/** The journeys: every stop where a verse has it, every leg with a line, and maps of them that can be read. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ways } from '../src/data.ts';
import { byId, everyPlace, journeyById, JOURNEYS, journeysIn, journeysOf, MAP, mapNear, mapOfAll, mapOfWay, onItsMap, stopPlace, stopsAt, stopsLine, sureOf, wholeWay, type At, type JourneyStop, type MapLevel } from '../src/index.ts';
import { wayWords, whenOf } from '../src/time.ts';
import { muddle, pointsOf } from './measure.ts';

const chapterOf = (v: number) => Math.floor(v / 1000);
const chapter = (ch: number) => journeysIn(ch * 1000 + 1, ch * 1000 + 999);
/** the last chapter that tells the way to a stop */
const tells = (s: JourneyStop) => Math.max(...(s.told ?? [chapterOf(s.verse)]));
const km = (a: At, b: At) => Math.hypot((a[0] - b[0]) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180), a[1] - b[1]) * 111.32;
const each = JOURNEYS.map((j) => [j.name, j] as const);

describe('a journey', () => {
  it.each(each)('%s stops where a verse says so, in order', async (_, j) => {
    const places = await everyPlace();
    expect(new Set(JOURNEYS.map((x) => x.id)).size).toBe(JOURNEYS.length);
    j.stops.forEach((s, i) => {
      const { it: at, stands } = stopPlace(j, i, places);
      expect(at, s.place).toBeDefined();
      expect(at.verses, `${s.place} in ${s.named ?? s.verse}`).toContain(s.named ?? s.verse);
      expect(stands.spots.length, s.place).toBeGreaterThan(0);
      if (i) expect(tells(s), s.place).toBeGreaterThanOrEqual(tells(j.stops[i - 1]!));
      // the list in Numbers 33 fills in what the story leaves out, inside the same journey
      if (i) expect(s.verse >= j.start && s.verse <= j.end, s.place).toBe(true);
    });
    for (const id of j.who) expect(await byId(id), id).toMatchObject({ what: 'person' });
    // Numbers 33 calls Sinai a wilderness and not a mountain, goes over the Zered without a word, and means the shore they camped on later by the Red Sea
    for (const [ch, from, to] of j.retold ?? []) expect(j.stops.slice(from, to + 1).map((s) => s.place).filter((slug) => !places.find((p) => p.slug === slug)!.verses.some((v) => chapterOf(v) === ch))).toEqual(['red-sea-1', 'mount-sinai', 'valley-of-zered']);
  });
  it.each(each)('%s was when the chapters that tell it were', (_, j) => {
    if (!j.years) return expect(wayWords(j)).toBe('Either 1446–1406 BC or 1270–1230 BC');
    for (const s of j.stops.slice(1)) {
      const w = whenOf(Math.floor(s.verse / 1e6), chapterOf(s.verse) % 1000)!;
      expect(w.from <= j.years[1] && w.to >= j.years[0], `${s.place}: ${w.from}–${w.to}`).toBe(true);
    }
  });
  it.each(each)('%s has a line for every leg, from one stop to the next', async (_, j) => {
    const { at, legs } = (await ways())[j.id]!;
    const places = await everyPlace();
    expect(at.length).toBe(j.stops.length);
    expect(legs.length).toBe(j.stops.length - 1);
    legs.forEach((leg, i) => {
      const [from, to] = [at[i]!, at[i + 1]!];
      if (j.stops[i]!.place === j.stops[i + 1]!.place) return expect(leg).toEqual([]);
      expect(km(leg[0]!, from), `${i}`).toBeLessThan(0.2);
      expect(km(leg.at(-1)!, to), `${i}`).toBeLessThan(0.2);
      const long = leg.slice(1).reduce((n, p, k) => n + km(leg[k]!, p), 0);
      // through Macedonia to Greece, Acts 20:1-2 says, which is the long way from Ephesus
      expect(long / km(from, to), `${j.stops[i]!.place} to ${j.stops[i + 1]!.place}`).toBeLessThan(j.stops[i + 1]!.place === 'greece' ? 4 : 2.6);
    });
    // a stop somebody can point to is there, and only a journey that says it's a guess has any other
    j.stops.forEach((s, i) => {
      const [spot] = stopPlace(j, i, places).stands.spots;
      if (sureOf(spot) >= 2 && !s.spot) expect(km(spot!.at, at[i]!), s.place).toBeLessThan(0.2);
      else expect(j.loose, s.place).toBe(true);
    });
  });
  it('says whose lines they are, and what they may be used for', () => {
    const file = JSON.parse(readFileSync(new URL('../data/routes.json', import.meta.url), 'utf8')) as { from: string; license: string };
    expect(file.from).toContain('Leen Ritmeyer');
    expect(file.license).toContain('CC BY-SA 4.0');
  });
});

describe('the journeys a passage is on', () => {
  const said = (all: ReturnType<typeof journeysIn>) => all.map((o) => [o.journey.id, stopsLine(o)]);
  it('are the ones it tells of, with its own stops', () => {
    expect(said(chapter(44016))).toEqual([['paul-2', 'Stops 2 to 7 of 18']]);
    expect(said(chapter(44018))).toEqual([['paul-2', 'Stops 13 to 18 of 18'], ['paul-3', 'Stops 1 and 2 of 17']]);
    expect(said(chapter(4033))).toEqual([['exodus', 'Stops 1 to 22 of 23']]);
    expect(said(chapter(43003))).toEqual([]);
    // the shipwreck is where the voyage stops in chapter 27, and Malta has its name in 28
    expect(said(chapter(44027))).toEqual([['paul-rome', 'Stops 1 to 8 of 14']]);
    expect(said(chapter(44028))).toEqual([['paul-rome', 'Stops 8 to 14 of 14']]);
  });
  it('tell each leg in a chapter of its own', () => {
    for (const j of JOURNEYS) {
      const chapters = j.stops.flatMap((s) => s.told ?? [chapterOf(s.verse)]);
      const told = new Set(chapters.flatMap((ch) => chapter(ch).filter((o) => o.journey === j).flatMap((o) => o.legs)));
      expect([...told].sort((a, b) => a - b), j.name).toEqual(wholeWay(j).legs);
    }
  });
  it('are told by a few verses as well', () => {
    const [on] = journeysIn(44016011, 44016012);
    expect(on).toMatchObject({ stops: [4, 5, 6], legs: [4, 5, 6] });
    expect(onItsMap(on!)).toEqual([3, 4, 5, 6]);
    expect(journeysIn(44016013, 44016015)).toEqual([]);
  });
  it('are found from who went and from where they stopped', () => {
    expect(journeysOf('Paul@Act.7.58').map((j) => j.id)).toEqual(['paul-1', 'paul-2', 'paul-3', 'paul-rome']);
    expect(stopsAt('corinth').map((s) => [s.journey.id, s.stop])).toEqual([['paul-2', 12], ['paul-3', 2]]);
    expect(stopsAt('bethlehem-1')).toEqual([]);
  });
});

describe('a journey’s map', () => {
  const ends = (l: MapLevel, to: number) => pointsOf(l.routes![0]!.legs.find((g) => g.to === to)!.path);
  const fine = (l: MapLevel, what: string) => {
    expect(muddle(l), what).toEqual([]);
    for (const r of l.routes!) for (const d of [r.rest, ...r.legs.map((g) => g.path)]) expect(d).toMatch(/^[Ml\d\s-]*$/);
  };
  it.each(each)('%s can be read, all of it and from close by', async (_, j) => {
    const { levels: [, whole], start } = await mapOfWay(j, [0]);
    expect(start).toBe(1);
    fine(whole!, 'whole');
    // everywhere they stopped is on it, clear of the buttons
    for (const [x, y] of whole!.routes![0]!.stops) expect(x > 20 && x < MAP.wide - 20 && y > 90 && y < MAP.high - 20 && !(x > 835 && y > 395), `${x} ${y}`).toBe(true);
    expect(whole!.routes![0]!.arrows.length).toBeGreaterThan(2);
    for (let i = 0; i < j.stops.length; i++) {
      const near = await mapNear(j, [i]);
      fine(near, `near ${i}`);
      const [x, y] = near.routes![0]!.stops[i]!;
      expect(x > 0 && x < MAP.wide && y > 0 && y < MAP.high, `${i}`).toBe(true);
      expect(near.scale.wide / near.scale.miles).toBeGreaterThan(whole!.scale.wide / whole!.scale.miles);
    }
  });
  it('leads from pin to pin', async () => {
    const { levels: [, l] } = await mapOfWay(journeyById('paul-2')!, [6]);
    const pin = (n: number) => l!.pins.find((p) => p.n === n)!;
    const [first, last] = [ends(l!, 16)[0]!, ends(l!, 16).at(-1)!];
    expect(Math.hypot(first[0] - pin(15).x, first[1] - pin(15).y)).toBeLessThan(3);
    expect(Math.hypot(last[0] - pin(16).x, last[1] - pin(16).y)).toBeLessThan(6);
  });
  it('says it isn’t sure, on the way out of Egypt', async () => {
    const { levels: [, l] } = await mapOfWay(journeyById('exodus')!, [9]);
    expect(l!.routes![0]!.loose).toBe(true);
    const sinai = l!.then.find((t) => t.text === 'Mount Sinai')!;
    expect(l!.pins.find((p) => p.n === sinai.n)!.sure).toBeLessThan(2);
  });

  const mapped = async (ch: number) => {
    const all = await everyPlace();
    const on = chapter(ch);
    const named = all.filter((p) => p.verses.some((v) => chapterOf(v) === ch));
    const also = on.flatMap((o) => onItsMap(o).map((i) => all.find((p) => p.slug === o.journey.stops[i]!.place)!));
    return mapOfAll([...new Set([...named, ...also])], ch * 1000 + 1, on);
  };
  it('has a chapter’s own part of the way, with the rest behind it', async () => {
    const map = (await mapped(44016))!;
    const l = map.levels[map.start]!;
    expect(l.routes).toHaveLength(1);
    expect(l.routes![0]!.legs.map((g) => g.to)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(l.routes![0]!.rest).not.toBe('');
    // Exodus 14 has places nobody can point to, and they stand on the line as only an outline
    const sea = (await mapped(2014))!;
    expect(sea.levels[sea.start]!.pins.every((p) => p.sure < 2)).toBe(true);
    expect(sea.levels[sea.start]!.then.map((t) => t.text)).toEqual(expect.arrayContaining(['Pi-hahiroth', 'Red Sea']));
  });
  it('can be read for every chapter that tells of one', async () => {
    const chapters = new Set(JOURNEYS.flatMap((j) => [...j.stops.flatMap((s) => s.told ?? [chapterOf(s.verse)]), ...(j.retold ?? []).map(([ch]) => ch)]));
    for (const ch of chapters) for (const [i, l] of (await mapped(ch))!.levels.entries()) expect(muddle(l), `${ch} ${i}`).toEqual([]);
  });
});
