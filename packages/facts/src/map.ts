/**
 * A map around a place, then and today, as shapes and labels anything can draw:
 * a chat, the app, a report, a widget. It comes at three sizes, close by to far
 * out. The numbers are thousandths of the map's width, in both directions.
 *
 * Labels say where they go and on which side of their dot, worked out here once,
 * so they never lie over each other. A narrow map leaves some of them out.
 *
 * `mapOf` is about one place, `mapOfAll` about every place a passage names, and
 * `mapOfWay` about a journey.
 */
import { base, everyPlace, outlines, ways, type Way } from './data.ts';
import { onItsMap, wholeWay, type Journey, type OnWay } from './journeys.ts';
import type { At, Base, Grid, Layer, Outline, Place } from './kinds.ts';
import { pinned, sureOf, type Sure } from './words.ts';

export const MAP = { wide: 1000, high: 680 } as const;

/** `here` is the place a map is about, and `named` one of several */
export type LabelKind = 'here' | 'named' | 'town' | 'region' | 'water' | 'river' | 'country' | 'city';
export interface MapLabel {
  text: string;
  kind: LabelKind;
  x: number;
  y: number;
  /** the side of its dot it's on. `c` is a name that lies on what it names, without a dot */
  side: 'l' | 'r' | 't' | 'b' | 'c';
  /** there's room for it on a narrow map as well */
  narrow: boolean;
  /** which of the places it is, from 1, on a map of several */
  n?: number;
}
export interface MapPin {
  x: number;
  y: number;
  /** its number in the list of suggestions, or of the places on a map of several, from 1 */
  n: number;
  sure: Sure;
  /** it was somewhere within this far of here, in the map's units */
  around: number | null;
}
/** A journey, drawn from stop to stop. */
export interface MapRoute {
  /** nobody can say this was the way, so the line is broken */
  loose: boolean;
  /** the legs the map is about, by the stop each leads to, from 1. A leg off this map isn't among them */
  legs: Array<{ to: number; path: string }>;
  /** the rest of the journey, as one path */
  rest: string;
  /** which way they went: where an arrow goes, and how far it's turned from pointing right, in degrees */
  arrows: Array<{ to: number; x: number; y: number; turn: number }>;
  /** where each stop is, also when it's off this map */
  stops: Array<[x: number, y: number]>;
}
export interface MapLevel {
  /** what's over the water, as one SVG path with the even-odd rule */
  land: string;
  lakes: string;
  rivers: string;
  /** the river the map is about, or the ones a passage names */
  river: string;
  /** today's borders, and the ones that are argued over */
  borders: string;
  argued: string;
  /** the place itself, when it's a region: its edges from the widest to the surest */
  shape: { how: 'soft' | 'ring' | 'line'; paths: string[] } | null;
  routes?: MapRoute[];
  pins: MapPin[];
  then: MapLabel[];
  today: MapLabel[];
  /** a line this long is so many miles */
  scale: { wide: number; miles: number; km: number };
}
export interface PlaceMap {
  /** what it's a map of. Empty for a passage's, which whoever asked has a name for */
  name: string;
  levels: MapLevel[];
  /** the one it opens with */
  start: number;
}

// ---------------------------------------------------------------- from the globe to the page

const RAD = Math.PI / 180;
/** Mercator, in degrees, so a town's shape is right and north is up. */
const up = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;
const down = (y: number) => (2 * Math.atan(Math.exp(y * RAD)) - Math.PI / 2) / RAD;

interface Window {
  west: number;
  east: number;
  south: number;
  north: number;
  span: number;
  x: (lon: number) => number;
  y: (lat: number) => number;
}
const WORLD = { west: -10, east: 77.5, south: 8.5, north: 51.5 };

function windowAt([lon, lat]: At, wanted: number): Window {
  const tall = MAP.high / MAP.wide;
  const span = Math.min(wanted, WORLD.east - WORLD.west, (up(WORLD.north) - up(WORLD.south)) / tall);
  const clamp = (v: number, low: number, high: number) => Math.min(Math.max(v, low), high);
  const west = clamp(lon - span / 2, WORLD.west, WORLD.east - span);
  const top = clamp(up(lat) + (span * tall) / 2, up(WORLD.south) + span * tall, up(WORLD.north));
  return {
    west, east: west + span, north: down(top), south: down(top - span * tall), span,
    x: (v) => ((v - west) / span) * MAP.wide, y: (v) => ((top - up(v)) / span) * MAP.wide,
  };
}

type Point = [number, number];
/** past the edges, where a line can end without being seen to */
const PAD = 30;
const EDGES = [
  { in: (p: Point) => p[0] >= -PAD, at: 0, to: -PAD },
  { in: (p: Point) => p[0] <= MAP.wide + PAD, at: 0, to: MAP.wide + PAD },
  { in: (p: Point) => p[1] >= -PAD, at: 1, to: -PAD },
  { in: (p: Point) => p[1] <= MAP.high + PAD, at: 1, to: MAP.high + PAD },
] as const;

/** The part of a ring that's on the map. */
function cutRing(ring: Point[]): Point[] {
  let pts = ring;
  for (const edge of EDGES) {
    const out: Point[] = [];
    pts.forEach((c, i) => {
      const p = pts.at(i - 1)!;
      if (edge.in(c) !== edge.in(p)) {
        const t = (edge.to - p[edge.at]) / (c[edge.at] - p[edge.at]);
        out.push([p[0] + (c[0] - p[0]) * t, p[1] + (c[1] - p[1]) * t]);
      }
      if (edge.in(c)) out.push(c);
    });
    pts = out;
    if (!pts.length) break;
  }
  return pts;
}
const onMap = (p: Point) => EDGES.every((edge) => edge.in(p));
/** The parts of a line that are on the map, each with the point before and after it. */
function cutLine(line: Point[]): Point[][] {
  const on = line.map(onMap);
  const runs: Point[][] = [];
  let run: Point[] = [];
  line.forEach((p, i) => {
    if (on[i] || on[i - 1] || on[i + 1]) run.push(p);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  });
  if (run.length) runs.push(run);
  return runs.filter((r) => r.length > 1);
}

/** Whole numbers, and steps instead of places: a third of the letters. Points nearer to the last one than `apart` are left out. */
function path(points: Point[], close: boolean, apart = 1): string {
  let x = Math.round(points[0]![0]);
  let y = Math.round(points[0]![1]);
  let d = `M${x} ${y}l`;
  let some = 0;
  const last = points.length - 1;
  for (let i = 1; i <= last; i++) {
    const dx = Math.round(points[i]![0]) - x;
    const dy = Math.round(points[i]![1]) - y;
    if ((!dx && !dy) || (i < last && Math.abs(dx) + Math.abs(dy) < apart)) continue;
    d += `${some && dx >= 0 ? ' ' : ''}${dx}${dy >= 0 ? ' ' : ''}${dy}`;
    x += dx;
    y += dy;
    some++;
  }
  return some > (close ? 1 : 0) ? d + (close ? 'z' : '') : '';
}

function points(steps: readonly number[], unit: number, w: Window): Point[] | null {
  const lon: number[] = [];
  const lat: number[] = [];
  let x = 0;
  let y = 0;
  let [west, east, south, north] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < steps.length; i += 2) {
    x += steps[i]!;
    y += steps[i + 1]!;
    lon.push(x / unit);
    lat.push(y / unit);
    west = Math.min(west, x / unit);
    east = Math.max(east, x / unit);
    south = Math.min(south, y / unit);
    north = Math.max(north, y / unit);
  }
  if (east < w.west - w.span * 0.05 || west > w.east + w.span * 0.05 || north < w.south - w.span * 0.05 || south > w.north + w.span * 0.05) return null;
  return lon.map((v, i) => [w.x(v), w.y(lat[i]!)]);
}
const size = (pts: Point[]) => Math.max(Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1])));

/** From far out a coast needs fewer points, and the smallest islands and lakes are only dust. */
const detail = (w: Window) => (w.span > 12 ? { apart: 4, small: 7 } : w.span > 5 ? { apart: 3, small: 4 } : { apart: 1, small: 3 });

const rings = (all: readonly number[][], unit: number, w: Window) =>
  all.map((steps) => {
    const pts = points(steps, unit, w);
    const cut = pts && size(pts) >= detail(w).small ? cutRing(pts) : [];
    return cut.length > 2 ? path(cut, true, detail(w).apart) : '';
  }).join('');
const lines = (all: ReadonlyArray<readonly number[]>, unit: number, w: Window) =>
  all.map((steps) => cutLine(points(steps, unit, w) ?? []).map((run) => path(run, false, detail(w).apart)).join('')).join('');
const placed = (at: readonly At[], w: Window): Point[] => at.map(([lon, lat]) => [w.x(lon), w.y(lat)]);

// ---------------------------------------------------------------- names

/** Seas by what they're called today, and what the Bible calls them. */
const SEAS: Record<string, string> = { 'Mediterranean Sea': 'Great Sea', 'Aegean Sea': '', 'Black Sea': '', 'Caspian Sea': '', 'Persian Gulf': '' };
const isSea = (name: string) => / (Sea|Gulf)$/.test(name);
const LAKES: Array<{ at: At; wide: number; then: (gospel: boolean) => string; today: string }> = [
  { at: [35.59, 32.82], wide: 0.13, then: (gospel) => (gospel ? 'Sea of Galilee' : 'Sea of Chinnereth'), today: 'Sea of Galilee' },
  { at: [35.5, 31.5], wide: 0.16, then: () => 'Salt Sea', today: 'Dead Sea' },
];

interface Wish {
  text: string;
  kind: LabelKind;
  x: number;
  y: number;
  /** the sides that would do, the best first */
  sides: ReadonlyArray<MapLabel['side']>;
  /** how far it may move, across and down, when there's no room where it is */
  or?: ReadonlyArray<readonly [number, number]>;
  /** it can slip along the side it's on: names stand close together along a journey */
  slips?: true;
  n?: number;
}
const SLIPS = [[0, 24], [0, -24], [48, 0], [-48, 0], [0, 44], [0, -44]] as const;
/** The two widths a map is drawn at, in pixels. Something in between has the names of the narrow one. */
const SIZES = { narrow: 300, wide: 560 } as const;
const LETTER: Record<LabelKind, { wide: number; high: number }> = {
  here: { wide: 8.2, high: 20 }, named: { wide: 7.8, high: 18 }, town: { wide: 7.3, high: 16 }, city: { wide: 7.1, high: 16 }, region: { wide: 9.2, high: 15 }, country: { wide: 8.8, high: 15 }, water: { wide: 6.6, high: 16 }, river: { wide: 6.4, high: 15 },
};
interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}
/** names that touch read as one */
const GAP = 4;
const apart = (a: Box, b: Box) => a.r + GAP <= b.l || b.r + GAP <= a.l || a.b <= b.t || b.b <= a.t;

function boxOf(wish: Wish, side: MapLabel['side'], px: number): Box {
  const x = (wish.x / MAP.wide) * px;
  const y = (wish.y / MAP.wide) * px;
  const letter = LETTER[wish.kind];
  // names that lie on what they name go over two lines when they're long
  const lineCount = side === 'c' && wish.text.length > 12 && wish.text.includes(' ') ? 2 : 1;
  const w = (wish.text.length * letter.wide) / (lineCount > 1 ? 1.6 : 1);
  const h = letter.high * lineCount;
  const off = wish.kind === 'here' ? 16 : wish.kind === 'named' ? 13 : 6;
  if (side === 'c') return { l: x - w / 2, r: x + w / 2, t: y - h / 2, b: y + h / 2 };
  if (side === 'r') return { l: x + off, r: x + off + w, t: y - h / 2, b: y + h / 2 };
  if (side === 'l') return { l: x - off - w, r: x - off, t: y - h / 2, b: y + h / 2 };
  if (side === 't') return { l: x - w / 2, r: x + w / 2, t: y - off - h, b: y - off };
  return { l: x - w / 2, r: x + w / 2, t: y + off, b: y + off + h };
}

/** Names in the order they matter, each where there's still room for it. None goes over the river the map is about, or a pin, which has this much `room` around it, and one goes over a `route` only when it can't be anywhere else. */
function lay(wishes: readonly Wish[], pins: readonly MapPin[], river: readonly Point[], most: { narrow: number; wide: number }, room = 11, route: readonly Point[] = []): MapLabel[] {
  const over = (wish: Wish, side: MapLabel['side']) => {
    const b = boxOf(wish, side, SIZES.narrow);
    return route.some(([x, y]) => {
      const [px, py] = [(x / MAP.wide) * SIZES.narrow, (y / MAP.wide) * SIZES.narrow];
      return px > b.l - 2 && px < b.r + 2 && py > b.t && py < b.b;
    });
  };
  const taken = { narrow: [] as Box[], wide: [] as Box[] };
  const dot = (x: number, y: number, px: number, r: number): Box => ({ l: (x / MAP.wide) * px - r, r: (x / MAP.wide) * px + r, t: (y / MAP.wide) * px - r, b: (y / MAP.wide) * px + r });
  for (const at of ['narrow', 'wide'] as const) {
    taken[at].push(...pins.map((p) => dot(p.x, p.y, SIZES[at], room)), ...river.map(([x, y]) => dot(x, y, SIZES[at], 1)));
    // the buttons over the map: then and today, and closer and farther
    taken[at].push({ l: 0, t: 0, r: 150, b: 50 }, { l: SIZES[at] - 54, t: (SIZES[at] * MAP.high) / MAP.wide - 98, r: SIZES[at], b: (SIZES[at] * MAP.high) / MAP.wide }, { l: 0, t: (SIZES[at] * MAP.high) / MAP.wide - 30, r: 110, b: (SIZES[at] * MAP.high) / MAP.wide });
  }
  const count = { narrow: 0, wide: 0 };
  const fits = (wish: Wish, side: MapLabel['side'], at: 'narrow' | 'wide') => {
    const box = boxOf(wish, side, SIZES[at]);
    const high = (SIZES[at] * MAP.high) / MAP.wide;
    // its dot can't lie under a name that's there already. A pin has its own room
    if (side !== 'c' && wish.kind !== 'here' && wish.kind !== 'named' && !taken[at].every((b) => apart(b, dot(wish.x, wish.y, SIZES[at], 3)))) return null;
    return box.l >= 4 && box.t >= 4 && box.r <= SIZES[at] - 4 && box.b <= high - 4 && taken[at].every((b) => apart(b, box)) ? box : null;
  };
  const take = (wish: Wish, box: Box, at: 'narrow' | 'wide') => {
    taken[at].push(box);
    if (wish.sides[0] !== 'c') taken[at].push(dot(wish.x, wish.y, SIZES[at], 4));
    count[at]++;
  };
  const out: MapLabel[] = [];
  for (const wish of wishes) {
    const must = wish.kind === 'here';
    if (!must && count.wide >= most.wide) continue;
    // on a side that works at both widths, when there is one
    const sides = [[0, 0] as const, ...(wish.or ?? []), ...(wish.slips ? SLIPS : [])].flatMap(([dx, dy]) => wish.sides.flatMap((side) => {
      if (wish.slips && (side === 'r' || side === 'l' ? dx : dy)) return [];
      const there = { ...wish, x: wish.x + dx, y: wish.y + dy };
      const wide = fits(there, side, 'wide');
      return wide ? [{ side, there, wide, narrow: count.narrow < most.narrow ? fits(there, side, 'narrow') : null, over: over(there, side) }] : [];
    }));
    const pick = sides.find((s) => s.narrow && !s.over) ?? sides.find((s) => s.narrow) ?? sides.find((s) => !s.over) ?? sides[0];
    if (!pick && !must) continue;
    // what's only there to find your way by isn't worth a line through its name
    if (pick?.over && wish.kind !== 'named' && !must) continue;
    const side = pick?.side ?? wish.sides[0]!;
    const narrow = pick?.narrow ?? (must ? boxOf(wish, side, SIZES.narrow) : null);
    take(wish, pick?.wide ?? boxOf(wish, side, SIZES.wide), 'wide');
    if (narrow) take(wish, narrow, 'narrow');
    out.push({ text: wish.text, kind: wish.kind, x: Math.round(pick?.there.x ?? wish.x), y: Math.round(pick?.there.y ?? wish.y), side, narrow: !!narrow, ...(wish.n ? { n: wish.n } : {}) });
  }
  return out;
}

/** The middle of the part of a country or a sea that's on the map: the square farthest from its edges. */
function middles(grid: Grid, w: Window): Array<{ name: string; x: number; y: number; room: number }> {
  const cells = new Uint8Array(grid.across * grid.up);
  let at = 0;
  for (let i = 0; i < grid.runs.length; i += 2) {
    cells.fill(grid.runs[i + 1]!, at, at + grid.runs[i]!);
    at += grid.runs[i]!;
  }
  const col = (lon: number) => Math.floor((lon - grid.box[0]) / grid.step);
  const row = (lat: number) => Math.floor((lat - grid.box[1]) / grid.step);
  const [c0, c1] = [Math.max(0, col(w.west)), Math.min(grid.across - 1, col(w.east))];
  const [r0, r1] = [Math.max(0, row(w.south)), Math.min(grid.up - 1, row(w.north))];
  const best = new Map<number, { room: number; c: number; r: number }>();
  const wide = (c: number, r: number, name: number) => {
    let n = 1;
    // a name is wide and low, so it needs twice the room to the sides
    for (; n < 40; n++) {
      for (const [x, y] of [[c - n * 2, r], [c + n * 2, r], [c - n * 2 + 1, r], [c + n * 2 - 1, r], [c, r - n], [c, r + n], [c - n, r - n], [c + n, r + n], [c - n, r + n], [c + n, r - n]] as const) {
        if (x < c0 || x > c1 || y < r0 || y > r1 || cells[y * grid.across + x] !== name) return n - 1;
      }
    }
    return n;
  };
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const name = cells[r * grid.across + c]!;
      if (!name) continue;
      const room = wide(c, r, name);
      const was = best.get(name);
      if (!was || room > was.room) best.set(name, { room, c, r });
    }
  }
  return [...best].map(([name, { room, c, r }]) => ({ name: grid.names[name]!, x: w.x(grid.box[0] + (c + 0.5) * grid.step), y: w.y(grid.box[1] + (r + 0.5) * grid.step), room }));
}

// ---------------------------------------------------------------- the map

const inside = (box: Layer['box'], w: Window) => w.west >= box[0] && w.east <= box[2] && w.south >= box[1] && w.north <= box[3];
const SPANS = [1.1, 2.6, 6, 15, 40, 87];
const NICE = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const NT = 40_000_000;
/** Whether the names around it should be the ones of Jesus' day. */
const inGospels = (p: Place, at?: number | null) => (at ? at >= NT : p.verses.filter((v) => v >= NT).length * 2 > p.verses.length);
const named = (p: Place, gospel: boolean) => p.verses.reduce((n, v) => n + (v >= NT === gospel ? 1 : 0), 0);

const RIVERS: Record<string, string> = { Jordan: 'Jordan', 'Jordan River': 'Jordan', Nile: 'Nile', Euphrates: 'Euphrates', Tigris: 'Tigris' };
const seen = ([x, y]: Point) => x > 0 && x < MAP.wide && y > 0 && y < MAP.high;
/** "The king of the South" is about a land, but it's no name to find on a map. */
const COMPASS = new Set(['South', 'North', 'East', 'West']);
const SIDES = ['r', 'l', 't', 'b'] as const;

/** Points along a line, close enough to each other that a name can't slip between two. */
const stepped = (runs: readonly Point[][]): Point[] =>
  runs.flatMap((run) => run.flatMap(([x, y], i) => {
    const [px, py] = run[i - 1] ?? [x, y];
    const n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / 12));
    return Array.from({ length: n }, (_, k): Point => [px + ((x - px) * (k + 1)) / n, py + ((y - py) * (k + 1)) / n]);
  }));

function boundsOf(o: Outline | null): { at: At; span: number } | null {
  const all = o ? ('soft' in o ? o.soft.flat() : 'ring' in o ? o.ring.flat() : o.line.flat()) : [];
  if (!all.length) return null;
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => up(p[1]));
  const [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { at: [(w + e) / 2, down((s + n) / 2)], span: Math.max(e - w, ((n - s) * MAP.wide) / MAP.high) };
}

const visible = (p: { x: number; y: number }) => p.x > 8 && p.x < MAP.wide - 8 && p.y > 8 && p.y < MAP.high - 8;
const kmOf = (w: Window) => w.span * 111.32 * Math.cos(((w.north + w.south) / 2) * RAD);

/** The layer to draw from: plain from far away, where only the rivers people know are left. */
function layerOf(land: Base, w: Window): { fine: boolean; layer: Layer } {
  const fine = inside(land.fine.box, w);
  const whole = fine ? land.fine : land.wide;
  return { fine, layer: w.span > 30 ? { ...whole, rivers: whole.rivers.filter(([name]) => name) } : whole };
}
/** Land and water, and the borders of today. `mine` are the rivers it's about, which stand out from the rest. */
function ground(layer: Layer, w: Window, mine: ReadonlySet<string>): Pick<MapLevel, 'land' | 'lakes' | 'rivers' | 'river' | 'borders' | 'argued'> {
  const { unit } = layer;
  const steps = (all: ReadonlyArray<readonly [unknown, number[]]>) => lines(all.map(([, s]) => s), unit, w);
  return {
    land: rings(layer.land, unit, w), lakes: rings(layer.lakes, unit, w),
    rivers: steps(layer.rivers.filter(([n]) => !mine.has(n))), river: steps(layer.rivers.filter(([n]) => mine.has(n))),
    borders: steps(layer.borders.filter(([sure]) => sure)), argued: steps(layer.borders.filter(([sure]) => !sure)),
  };
}
/** The stretches of a river that are on the map, the longest first. */
const courseOf = (layer: Layer, river: string, w: Window): Point[][] =>
  layer.rivers.filter(([n]) => n === river).flatMap(([, steps]) => cutLine(points(steps, layer.unit, w) ?? []).map((run) => run.filter(seen))).sort((a, b) => b.length - a.length);
function scaleOf(w: Window): MapLevel['scale'] {
  const miles = kmOf(w) / 1.609;
  const nice = NICE.filter((n) => n < miles * 0.24).at(-1) ?? 1;
  return { wide: Math.round((nice / miles) * MAP.wide), miles: nice, km: Math.round(nice * 1.609) };
}
/** The towns people know that a map has room for, the best known first, and one for each spot. */
function townsOn(all: readonly Place[], w: Window, gospel: boolean, pins: readonly MapPin[], not: (p: Place) => boolean): Array<{ p: Place; x: number; y: number }> {
  const towns = all
    .filter((p) => !not(p) && !p.says && p.spots[0] && sureOf(p.spots[0]) >= 2 && !p.shape && !p.spots[0].rough && !p.spots[0].how && p.kind !== 'Sea or lake' && p.kind !== 'River')
    .map((p) => ({ p, many: named(p, gospel), x: w.x(p.spots[0]!.at[0]), y: w.y(p.spots[0]!.at[1]) }))
    .filter((t) => t.many && visible(t) && !pins.some((pin) => Math.hypot(pin.x - t.x, pin.y - t.y) < 4))
    .sort((a, b) => b.many - a.many);
  const spotsTaken = new Set<string>();
  return towns.filter(({ p }) => {
    // Zion, the City of David and Jerusalem are one dot on a map this size
    const key = p.spots[0]!.at.map((v) => Math.round(v / (w.span * 0.012))).join();
    return !spotsTaken.has(key) && spotsTaken.add(key);
  });
}
/** The rivers with a name that run through enough of the map to have it written beside them. */
function riverNames(layer: Layer, w: Window, not: ReadonlySet<string>): Wish[] {
  const longest = new Map<string, Point[]>();
  for (const [name, steps] of layer.rivers) {
    for (const cut of name ? cutLine(points(steps, layer.unit, w) ?? []) : []) {
      const run = cut.filter(seen);
      if (run.length > (longest.get(name)?.length ?? 2)) longest.set(name, run);
    }
  }
  return [...longest].filter(([name, run]) => !not.has(name) && size(run) > 120).map(([text, run]) => {
    const [x, y] = run[Math.floor(run.length / 2)]!;
    return { text, kind: 'river', x, y, sides: SIDES };
  });
}
interface Area {
  p: Place;
  at: At;
  span: number;
}
const lakesOn = (w: Window) => LAKES.map((l) => ({ ...l, x: w.x(l.at[0]), y: w.y(l.at[1]) })).filter((l) => visible(l) && (l.wide / w.span) * SIZES.wide > 18);
const regionsOn = (areas: readonly Area[], w: Window, gospel: boolean, not: (p: Place) => boolean) =>
  areas
    .filter(({ p, span }) => !not(p) && !COMPASS.has(p.name) && span > w.span * 0.12 && span < w.span * 1.4)
    .map(({ p, at }) => ({ p, many: named(p, gospel), x: w.x(at[0]), y: w.y(at[1]) }))
    .filter((t) => t.many > 1 && visible(t))
    .sort((a, b) => b.many - a.many);
const countries = (spaces: ReturnType<typeof middles>): Wish[] =>
  spaces.filter((s) => !isSea(s.name) && s.room > 0).sort((a, b) => b.room - a.room).slice(0, 12).map((s): Wish => ({ text: s.name, kind: 'country', x: s.x, y: s.y, sides: ['c'] }));
const citiesOn = (land: Base, w: Window, not: string): Wish[] =>
  land.cities.map(([text, lon, lat]) => ({ text, x: w.x(lon), y: w.y(lat) })).filter((c) => visible(c) && c.text !== not).slice(0, 40).map((c): Wish => ({ ...c, kind: 'city', sides: SIDES }));

function level(place: Place, spots: Place['spots'], shape: Outline | null, w: Window, land: Base, all: readonly Place[], areas: readonly Area[], gospel: boolean): MapLevel {
  const { fine, layer } = layerOf(land, w);
  const water = place.kind === 'Sea or lake';
  const isRiver = RIVERS[place.name];
  const km = kmOf(w);
  // what's smaller than its own name can't have the name on top of it. An island gets a pin instead, and a region its name beside it
  const small = !!shape && !isRiver && boundsOf(shape)!.span < w.span * 0.16;

  const pins: MapPin[] = spots
    .map((s, i) => ({ x: Math.round(w.x(s.at[0])), y: Math.round(w.y(s.at[1])), n: i + 1, sure: sureOf(s), around: s.how === 'near' && s.km ? Math.max(12, Math.round((s.km / km) * MAP.wide)) : null }))
    // what covers ground has its name on it and not a pin in it, unless nobody is sure which one it was
    .filter((p) => visible(p) && !(((shape && !(small && place.kind === 'Island')) || water || isRiver) && p.n === 1 && p.sure > 1));
  const middle = shape ? boundsOf('soft' in shape ? { soft: [shape.soft.at(-1)!] } : shape)! : null;
  const first = spots[0];
  const spaces = middles(fine ? land.near : land.far, w);
  const seas = spaces.filter((s) => isSea(s.name) && s.room > 0);
  // a sea's name goes where there's the most water
  const open = water ? seas.find((s) => (SEAS[s.name] || s.name) === place.name) : undefined;
  const mine = middle && !(first && sureOf(first) < 2) ? middle.at : (first?.at ?? middle?.at ?? null);
  const hasPin = pins.some((p) => p.n === 1);
  const runs = isRiver ? courseOf(layer, isRiver, w) : [];
  const [flow] = runs;
  const bend = flow?.[Math.floor(flow.length / 2)];
  // a question mark says on the map itself that nobody is sure
  const asked = first && sureOf(first) < 2 ? '?' : '';
  const here = (text: string): Wish[] => {
    if (bend) return [{ text, kind: 'here', x: bend[0], y: bend[1], sides: ['r', 'l'] }];
    if (open && !hasPin) return [{ text, kind: 'here', x: open.x, y: open.y, sides: ['c'] }];
    if (!mine || !text) return [];
    const wish = { text: text + asked, kind: 'here' as const, x: w.x(mine[0]), y: w.y(mine[1]) };
    if (hasPin) return [{ ...wish, sides: SIDES }];
    // a region's name makes way for its best-known town: Judea's, for Jerusalem
    const town = oneEach[0];
    const over = (y: number) => town && !apart(boxOf({ ...wish, y, sides: ['c'] }, 'c', SIZES.narrow), boxOf({ text: town.p.name, kind: 'town', x: town.x, y: town.y, sides: ['r'] }, 'r', SIZES.narrow));
    return [{ ...wish, y: wish.y + ((small ? [70, -70, 120, -120] : [0, -70, 70, -120, 120]).find((by) => !over(wish.y + by)) ?? 0), sides: ['c'] }];
  };

  const oneEach = townsOn(all, w, gospel, pins, (p) => p === place);
  const regions = regionsOn(areas, w, gospel, (p) => p === place || p.name === place.name);
  const names = new Set<string>();
  const once = <T extends { p: Place }>(t: T) => !names.has(t.p.name) && names.add(t.p.name);

  const lakes = lakesOn(w);
  const mineToo = new Set(isRiver ? [isRiver] : []);
  const sides = ['c'] as const;

  const then = lay([
    ...here(place.name),
    ...oneEach.slice(0, 3).filter(once).map(({ p, x, y }): Wish => ({ text: p.name, kind: 'town', x, y, sides: SIDES })),
    ...lakes.map((l): Wish => ({ text: l.then(gospel), kind: 'water', x: l.x, y: l.y, sides: ['r', 'l'] })).filter((l) => l.text !== place.name),
    ...seas.map((s): Wish => ({ text: SEAS[s.name] ?? s.name, kind: 'water', x: s.x, y: s.y, sides })).filter((s) => s.text && s.text !== place.name),
    ...regions.slice(0, 7).filter(once).map(({ p, x, y }): Wish => ({ text: p.name, kind: 'region', x, y, sides })),
    ...riverNames(layer, w, mineToo),
    ...oneEach.slice(3, 60).filter(once).map(({ p, x, y }): Wish => ({ text: p.name, kind: 'town', x, y, sides: SIDES })),
  ], pins, stepped(runs), { narrow: 10, wide: 18 });

  const now = first && sureOf(first) > 1 && !first.how && !shape && !water && !isRiver ? first.name : '';
  const today = lay([
    ...here(now || place.name),
    ...countries(spaces),
    ...seas.map((s): Wish => ({ text: s.name, kind: 'water', x: s.x, y: s.y, sides })),
    ...lakes.map((l): Wish => ({ text: l.today, kind: 'water', x: l.x, y: l.y, sides: ['r', 'l'] })),
    ...citiesOn(land, w, now || place.name),
  ], pins, stepped(runs), { narrow: 8, wide: 14 });

  const drawn = (rs: readonly At[][], close: boolean) => rs.map((r) => (close ? ringPath(cutRing(placed(r, w)), true) : cutLine(placed(r, w)).map((run) => path(run, false)).join(''))).filter(Boolean);
  const paths = shape && !water ? ('soft' in shape ? drawn(shape.soft, true) : 'ring' in shape ? drawn(shape.ring, true) : drawn(shape.line, false)) : [];
  return {
    ...ground(layer, w, mineToo),
    shape: paths.length ? { how: 'soft' in shape! ? 'soft' : 'ring' in shape! ? 'ring' : 'line', paths } : null,
    pins, then, today, scale: scaleOf(w),
  };
}
const ringPath = (pts: Point[], close: boolean) => (pts.length > 2 ? path(pts, close) : '');

/** The regions whose edges are known well enough to have their name on a map of somewhere else. */
const areasIn = (all: readonly Place[], shapes: Record<string, Outline>): Area[] =>
  all.flatMap((p) => {
    const b = p.shape && p.kind === 'Region' && sureOf(p.spots[0]) >= 2 ? boundsOf(shapes[p.shape] ?? null) : null;
    const o = b && shapes[p.shape!]!;
    return b && o ? [{ p, span: b.span, at: 'soft' in o ? boundsOf({ soft: [o.soft.at(-1)!] })!.at : b.at }] : [];
  });

/** The map of a place. `at` is the verse it was looked up from, which says whose names to put around it. Null when there's nowhere to point to. */
export async function mapOf(place: Place, at?: number | null): Promise<PlaceMap | null> {
  const [land, all, shapes] = await Promise.all([base(), everyPlace(), outlines()]);
  const shape = place.shape ? (shapes[place.shape] ?? null) : null;
  const spots = pinned(place);
  // a pin on Rome that says Babylon would make a reading look like a find
  if (place.says || (!spots.length && !shape)) return null;
  const gospel = inGospels(place, at);
  const areas = areasIn(all, shapes);
  // everywhere it could have been has to be on it
  const every = boundsOf({ ring: [spots.map((s) => s.at)] });
  const edge = boundsOf(shape);
  const at0 = edge && sureOf(place.spots[0]) >= 2 ? edge.at : (every?.at ?? edge!.at);
  const need = Math.max(edge ? edge.span * 1.5 : 0, every ? every.span * 1.45 : 0);
  const make = (span: number) => level(place, spots, shape, windowAt(at0, span), land, all, areas, gospel);

  const enough = (l: MapLevel) => l.then.filter((x) => x.kind === 'town').length >= 2;
  // away from the land of Israel the coasts are plainer, and too rough to look at from close by
  const least = inside(land.fine.box, windowAt(at0, SPANS[0]!)) ? 0 : 1;
  let first = Math.max(SPANS.findIndex((s) => s >= need), least);
  while (!edge && first < 3 && !enough(make(SPANS[first]!))) first++;
  const tight = need > SPANS[least]!;
  const spans = tight ? [need, ...SPANS.filter((s) => s > need * 1.8)].slice(0, 3) : SPANS.slice(first, first + 3);
  return { name: place.name, levels: spans.map(make), start: tight ? 0 : 1 };
}

// ---------------------------------------------------------------- the map of a passage

/** Somewhere a passage names, and how it's shown: a pin, a name lying on a region or a sea, or a name by a river. */
interface Stop {
  p: Place;
  /** its number in the list it came in, from 1 */
  n: number;
  how: 'pin' | 'area' | 'sea' | 'river';
  at: At;
  /** how much ground it covers, for a region */
  span: number;
}
/** What can be pointed to. A map of a passage has no guesses on it: where nobody is sure, the place's own map has every suggestion. */
function stopOf(p: Place, n: number, shapes: Record<string, Outline>): Stop | null {
  const [s] = p.spots;
  if (p.says || COMPASS.has(p.name) || !s || sureOf(s) < 2) return null;
  const shape = p.shape ? (shapes[p.shape] ?? null) : null;
  const how = RIVERS[p.name] ? 'river' : p.kind === 'Sea or lake' ? 'sea' : p.kind === 'Island' ? 'pin' : shape || s.rough ? 'area' : 'pin';
  const b = shape && boundsOf('soft' in shape ? { soft: [shape.soft.at(-1)!] } : shape);
  return { p, n, how, at: b && how !== 'river' ? b.at : s.at, span: b && how === 'area' ? b.span : 0 };
}

/** pins closer than this, in the map's units, would hide each other */
const NEXT_TO = 22;
/** Where else the name of a region can lie when it's in the way of another, and still be on the region. */
const elsewhere = (s: Stop, w: Window) => {
  const most = (s.span / w.span) * MAP.wide * 0.35;
  return NEARBY.filter(([x, y]) => Math.hypot(x, y) < most);
};
/** Up or down from its middle, and to the sides, the nearest first. */
const NEARBY = [0, -50, 50, -100, 100].flatMap((x) => [0, -46, 46, -84, 84].map((y) => [x, y] as const)).filter(([x, y]) => x || y).sort(([a, b], [c, d]) => Math.hypot(a, b) - Math.hypot(c, d));
/** The places along a river where its name could be, the middle first. */
const ALONG = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9];

/** A journey with its lines, and which of its legs the map is about. */
interface Drawn {
  on: OnWay;
  way: Way;
}
/** From this long a leg has an arrow, and from this long two. */
const [ARROW, ARROWS] = [70, 420];
const alongOf = (runs: readonly Point[][]) => runs.map((run) => {
  const far = [0];
  run.slice(1).forEach(([x, y], i) => far.push(far[i]! + Math.hypot(x - run[i]![0], y - run[i]![1])));
  return { run, far, long: far.at(-1)! };
});
function routeOf({ on, way }: Drawn, w: Window, pins: readonly MapPin[], taken: Array<{ x: number; y: number }>): MapRoute & { points: Point[] } {
  const runsOf = (leg: number) => cutLine(placed(way.legs[leg - 1] ?? [], w));
  const mine = new Set(on.legs);
  const write = (runs: readonly Point[][]) => runs.map((run) => path(run, false, detail(w).apart)).join('');
  const arrows: MapRoute['arrows'] = [];
  const legs = on.legs.map((leg) => ({ leg, runs: runsOf(leg) }));
  for (const { leg, runs } of legs) {
    const [best] = alongOf(runs.map((r) => r.filter(seen)).filter((r) => r.length > 1)).sort((a, b) => b.long - a.long);
    if (!best || best.long < ARROW) continue;
    const at = (by: number): Point => {
      const i = Math.max(1, best.far.findIndex((f) => f >= by));
      const t = (by - best.far[i - 1]!) / (best.far[i]! - best.far[i - 1]! || 1);
      const [a, b] = [best.run[i - 1]!, best.run[i]!];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    };
    for (const part of best.long > ARROWS ? [0.33, 0.7] : [0.52]) {
      const by = best.long * part;
      const [x, y] = at(by);
      // a way there and back has its arrow once, and none hides under a pin
      if (taken.some((t) => Math.hypot(t.x - x, t.y - y) < 40) || pins.some((p) => Math.hypot(p.x - x, p.y - y) < 32)) continue;
      const [[ax, ay], [bx, by2]] = [at(Math.max(by - 12, 0)), at(Math.min(by + 12, best.long))];
      const arrow = { to: leg + 1, x: Math.round(x), y: Math.round(y), turn: Math.round((Math.atan2(by2 - ay, bx - ax) * 180) / Math.PI) };
      arrows.push(arrow);
      taken.push(arrow);
    }
  }
  return {
    loose: !!on.journey.loose, legs: legs.map(({ leg, runs }) => ({ to: leg + 1, path: write(runs) })).filter((l) => l.path), rest: way.legs.map((_, i) => (mine.has(i + 1) ? '' : write(runsOf(i + 1)))).join(''), arrows,
    stops: placed(way.at, w).map(([x, y]) => [Math.round(x), Math.round(y)]), points: stepped(legs.flatMap((l) => l.runs)),
  };
}

function levelOfAll(stops: readonly Stop[], w: Window, land: Base, all: readonly Place[], areas: readonly Area[], gospel: boolean, drawn: readonly Drawn[] = []): MapLevel {
  const { fine, layer } = layerOf(land, w);
  const on = stops.map((s) => ({ ...s, x: Math.round(w.x(s.at[0])), y: Math.round(w.y(s.at[1])) }));
  const pins: MapPin[] = [];
  const hidden = new Set<number>();
  for (const s of on) {
    if (s.how !== 'pin' || !visible(s)) continue;
    // the one named most has the pin, and its name
    if (pins.some((p) => Math.hypot(p.x - s.x, p.y - s.y) < NEXT_TO)) hidden.add(s.n);
    else pins.push({ x: s.x, y: s.y, n: s.n, sure: sureOf(s.p.spots[0]), around: null });
  }
  const arrows: Array<{ x: number; y: number }> = [];
  const routes = drawn.map((d) => routeOf(d, w, pins, arrows));
  const line = routes.flatMap((r) => r.points);
  const spaces = middles(fine ? land.near : land.far, w);
  const seas = spaces.filter((s) => isSea(s.name) && s.room > 0);
  const lakes = lakesOn(w);
  const names = new Set(stops.flatMap((s) => [s.p.name, ...s.p.also]));
  const mine = new Set(stops.filter((s) => s.how === 'river').map((s) => RIVERS[s.p.name]!));
  const runs = [...mine].map((river) => ({ river, run: courseOf(layer, river, w) }));
  // a pin needs its name more than a region does, which the list has as well
  const own = [...on.filter((s) => s.how === 'pin'), ...on.filter((s) => s.how !== 'pin')].flatMap((s): Wish[] => {
    const wish = { text: s.p.name, kind: 'named' as const, n: s.n };
    if (s.how === 'pin') return visible(s) && !hidden.has(s.n) ? [{ ...wish, x: s.x, y: s.y, sides: SIDES, ...(drawn.length ? { slips: true } : {}) }] : [];
    if (s.how === 'area') return visible(s) ? [{ ...wish, x: s.x, y: s.y, sides: ['c'], or: elsewhere(s, w) }] : [];
    if (s.how === 'river') {
      const flow = runs.find((r) => r.river === RIVERS[s.p.name])?.run[0];
      const [bend, ...bends] = flow ? ALONG.map((by) => flow[Math.floor(flow.length * by)]!) : [];
      return bend ? [{ ...wish, x: bend[0], y: bend[1], sides: ['r', 'l', 'b', 't'], or: bends.map(([x, y]) => [x - bend[0], y - bend[1]] as const) }] : [];
    }
    const sea = seas.find((x) => (SEAS[x.name] || x.name) === s.p.name);
    if (sea) return [{ ...wish, x: sea.x, y: sea.y, sides: ['c'] }];
    return visible(s) ? [{ ...wish, x: s.x, y: s.y, sides: ['r', 'l'] }] : [];
  });
  const water = runs.flatMap((r) => stepped(r.run));
  const known = (p: Place) => names.has(p.name);
  // whatever else is on it is there to find your way by
  const then = lay([
    ...own,
    ...lakes.map((l): Wish => ({ text: l.then(gospel), kind: 'water', x: l.x, y: l.y, sides: ['r', 'l'] })).filter((l) => !names.has(l.text)),
    ...seas.map((s): Wish => ({ text: SEAS[s.name] ?? s.name, kind: 'water', x: s.x, y: s.y, sides: ['c'] })).filter((s) => s.text && !names.has(s.text)),
    ...townsOn(all, w, gospel, pins, known).slice(0, 3).map(({ p, x, y }): Wish => ({ text: p.name, kind: 'town', x, y, sides: SIDES })),
    ...regionsOn(areas, w, gospel, known).slice(0, 4).map(({ p, x, y }): Wish => ({ text: p.name, kind: 'region', x, y, sides: ['c'] })),
    ...riverNames(layer, w, mine),
  ], pins, water, { narrow: 60, wide: 90 }, 8, line);
  const today = lay([
    ...own,
    ...countries(spaces).filter((c) => !names.has(c.text)),
    ...seas.filter((s) => !names.has(s.name)).map((s): Wish => ({ text: s.name, kind: 'water', x: s.x, y: s.y, sides: ['c'] })),
    ...lakes.filter((l) => !names.has(l.then(gospel))).map((l): Wish => ({ text: l.today, kind: 'water', x: l.x, y: l.y, sides: ['r', 'l'] })),
    ...citiesOn(land, w, '').slice(0, 14),
  ], pins, water, { narrow: 60, wide: 90 }, 8, line);
  return { ...ground(layer, w, mine), shape: null, ...(routes.length ? { routes: routes.map(({ points: _, ...r }) => r) } : {}), pins, then, today, scale: scaleOf(w) };
}

/** Where on the map the places go: clear of the buttons and with room at the sides for a name. In parts of its width and height. */
const ROOM = { left: 0.13, right: 0.87, top: 0.26, bottom: 0.86 } as const;
/** The smallest window that has them all in that room. */
function fitting(edges: readonly At[], least: number, bottom: number = ROOM.bottom): { at: At; span: number } {
  const tall = MAP.high / MAP.wide;
  const xs = edges.map((e) => e[0]);
  const ys = edges.map((e) => up(e[1]));
  const [west, east, low, high] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max((east - west) / (ROOM.right - ROOM.left), (high - low) / tall / (bottom - ROOM.top), least);
  return { at: [(west + east) / 2, down((low + high) / 2 + span * tall * ((ROOM.top + bottom) / 2 - 0.5))], span };
}
/** Seen from a little farther out, if a pin would lie under the buttons for that, which are in the corner. */
function clearOf(view: { at: At; span: number }, pins: readonly Stop[], tries = 4): { at: At; span: number } {
  const w = windowAt(view.at, view.span);
  const hidden = pins.some(({ at: [lon, lat] }) => {
    const [x, y] = [w.x(lon), w.y(lat)];
    return x > 835 && x < MAP.wide && y > 395 && y < MAP.high;
  });
  return hidden && tries ? clearOf({ at: view.at, span: view.span * 1.1 }, pins, tries - 1) : view;
}
/** A region needs some of itself on the map, and a big one not all of it. */
const edgesOf = ({ at: [lon, lat], span }: Stop): At[] => {
  const by = Math.min(span * 0.3, 3);
  return [[lon - by, lat - by * 0.6], [lon + by, lat + by * 0.6]];
};

/** Somewhere a journey stops. It's on the line, wherever the line has it, and only an outline where nobody is sure. */
const stopOn = (p: Place, n: number, at: At): Stop => ({ p, n, how: 'pin', at, span: 0 });
const drawnOf = async (on: readonly OnWay[]): Promise<Drawn[]> => {
  if (!on.length) return [];
  const all = await ways();
  return on.map((o) => ({ on: o, way: all[o.journey.id]! }));
};
/** The parts of a journey a map has to have on it. */
const pointsOf = ({ on, way }: Drawn, legs = on.legs, stops = on.stops): At[] => [...stops.map((i) => way.at[i]!), ...legs.flatMap((i) => way.legs[i - 1]!)];
const box = (at: readonly At[]): At[] => {
  const [xs, ys] = [at.map((p) => p[0]), at.map((p) => p[1])];
  return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
};

/**
 * One map of all the places a passage names, in the order they're given: the
 * ones it's most about first, because they get their name on it first. A pin or
 * a name has the place's number in that list. Null when none of them can be
 * pointed to. What's left out has a map of its own, with how sure anybody is.
 *
 * `on` are the journeys the passage is on. Its own legs are what the map opens
 * on, and from farther out there's the rest of the way.
 */
export async function mapOfAll(places: readonly Place[], at?: number | null, on: readonly OnWay[] = []): Promise<PlaceMap | null> {
  const [land, all, shapes, drawn] = await Promise.all([base(), everyPlace(), outlines(), drawnOf(on.filter((o) => o.legs.length))]);
  const onLine = new Map(drawn.flatMap(({ on: o, on: { journey }, way }) => onItsMap(o).filter((i) => !journey.stops[i]!.on).map((i) => [journey.stops[i]!.place, way.at[i]!] as const)));
  const stops = places.flatMap((p, i) => {
    const there = onLine.get(p.slug);
    return there ? stopOn(p, i + 1, there) : (stopOf(p, i + 1, shapes) ?? []);
  }).sort((a, b) => Number(onLine.has(b.p.slug)) - Number(onLine.has(a.p.slug)));
  // a sea or a long river is named where the map shows it, and only stretches the map when there's little else
  const fixed = stops.filter((s) => s.how === 'pin' || s.how === 'area');
  const fit = fixed.length > 1 ? fixed : stops;
  if (!fit.length) return null;
  const gospel = at ? at >= NT : fit.filter((s) => inGospels(s.p)).length * 2 > fit.length;
  // one or two still have the land around them, and a region some of its neighbors
  const spots = stops.filter((s) => s.how === 'pin');
  const least = fit.length > 2 ? SPANS[0]! : fit.every((s) => s.how === 'pin') ? SPANS[1]! : SPANS[1]! * 1.5;
  const areas = areasIn(all, shapes);
  const make = (center: At, span: number) => levelOfAll(stops, windowAt(center, span), land, all, areas, gospel, drawn);
  // closer in, where the most of them are together, when the others are far from there
  const closer = (whole: number) => {
    const near = whole / 3;
    const holds = (c: Stop) => spots.filter((s) => Math.abs(s.at[0] - c.at[0]) < near * 0.37 && Math.abs(up(s.at[1]) - up(c.at[1])) < near * 0.2);
    const crowd = near > SPANS[0]! * 0.8 ? fit.filter((s) => s.how === 'pin').map(holds).reduce<Stop[]>((a, b) => (b.length > a.length ? b : a), []) : [];
    return crowd.length > 1 ? clearOf(fitting(crowd.flatMap(edgesOf), near), crowd) : null;
  };
  if (drawn.length) {
    const here = clearOf(fitting(box(drawn.flatMap((d) => pointsOf(d))), SPANS[0]!), spots.filter((s) => onLine.has(s.p.slug)));
    const whole = fitting([...box(drawn.flatMap(({ way }) => way.legs.flat())), ...fit.flatMap(edgesOf)], here.span * 1.5);
    const close = closer(here.span);
    return { name: '', levels: [...(close ? [make(close.at, close.span)] : []), make(here.at, here.span), ...(whole.span > here.span * 1.2 ? [make(whole.at, whole.span)] : [])], start: close ? 1 : 0 };
  }
  const whole = clearOf(fitting(fit.flatMap(edgesOf), least), spots);
  const close = closer(whole.span);
  const far = SPANS.find((s) => s > whole.span * 1.8);
  return { name: '', levels: [...(close ? [make(close.at, close.span)] : []), make(whole.at, whole.span), ...(far ? [make(whole.at, far)] : [])], start: close ? 1 : 0 };
}

/** A stop's place, and where it's drawn: the town, where the text only names the land. `name` tells it from another of the same name on the way, as both Antiochs are on Paul's first. */
export const stopPlace = (journey: Journey, i: number, places: readonly Place[]): { it: Place; stands: Place; name: string } => {
  const { place, on } = journey.stops[i]!;
  const find = (slug: string) => places.find((p) => p.slug === slug)!;
  const it = find(place);
  const twin = journey.stops.some((s) => s.place !== place && find(s.place).name === it.name);
  return { it, stands: find(on ?? place), name: twin && it.which ? `${it.name} ${it.which}` : it.name };
};
/** What a journey's maps are drawn from. */
async function wayOf(journey: Journey) {
  const [land, all, shapes, [drawn]] = await Promise.all([base(), everyPlace(), outlines(), drawnOf([wholeWay(journey)])]);
  const way = drawn!.way;
  const met = new Set<Place>();
  const stops = journey.stops.flatMap((_, i) => {
    const { stands } = stopPlace(journey, i, all);
    return met.has(stands) ? [] : (met.add(stands), stopOn(stands, i + 1, way.at[i]!));
  // there isn't room for every name, so the places the Bible speaks of most come first
  }).sort((a, b) => b.p.verses.length - a.p.verses.length);
  const areas = areasIn(all, shapes);
  // with room for a name under the lowest of them
  const whole = clearOf(fitting(box(way.legs.flat()), SPANS[0]!, 0.81), stops);
  return { way, stops, whole, draw: ({ at, span }: { at: At; span: number }) => levelOfAll(stops, windowAt(at, span), land, all, areas, journey.start >= NT, [drawn!]) };
}
/** From close by: these stops, counted from 0, and the way to each. */
export async function mapNear(journey: Journey, near: readonly number[]): Promise<MapLevel> {
  const { way, stops, whole, draw } = await wayOf(journey);
  // from where it starts there's only the way out
  const legs = near.length === 1 && !near[0] ? [1] : near.filter((i) => i && (near.length === 1 || near.includes(i - 1)));
  const view = clearOf(fitting(box([...near.map((i) => way.at[i]!), ...legs.flatMap((i) => way.legs[i - 1]!)]), SPANS[0]!), stops);
  return draw({ at: view.at, span: Math.min(view.span, whole.span * 0.7) });
}
/** All of a journey, and some of its stops from close by. A pin has the number of the first stop there, from 1. */
export async function mapOfWay(journey: Journey, near: readonly number[]): Promise<PlaceMap> {
  const [close, { draw, whole }] = await Promise.all([mapNear(journey, near), wayOf(journey)]);
  return { name: journey.name, levels: [close, draw(whole)], start: 1 };
}
