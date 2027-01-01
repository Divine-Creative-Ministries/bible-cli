/**
 * Makes data/routes.json, the lines between the stops in src/journeys.ts.
 *
 *   node packages/facts/tools/routes.ts <the GeoJsonRoutes folder>
 *
 * The lines come from Leen Ritmeyer's "Bible Routes" for the United Bible
 * Societies, which are drawings: a few lines for each journey, without a word on
 * which is which. So the lines of a journey are joined into a net where they
 * meet, and each leg is the shortest way through it from one stop to the next.
 * Nothing is drawn that isn't on one of those lines, but for the last few miles
 * to a town they pass by.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { JOURNEYS, type Journey } from '../src/journeys.ts';
import type { At } from '../src/kinds.ts';

/** The files each journey is drawn in, by the number they start with. */
const FILES: Record<string, readonly string[]> = {
  // 046, the 38 years in the wilderness, is a loop to stand for them and no way anybody went
  exodus: ['042', '043', '047', '054'],
  'paul-1': ['202'], 'paul-2': ['203'], 'paul-3': ['204'], 'paul-rome': ['205'],
};
/** From this score of OpenBible.info's a place was likely there, as words.ts has it. */
const LIKELY = 600;
/** What a degree is cut into, as in base.json */
const UNIT = 1000;

const RAD = Math.PI / 180;
const km = (a: At, b: At) => Math.hypot((a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * RAD), a[1] - b[1]) * 111.32;
const between = (a: At, b: At, t: number): At => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

const [folder] = process.argv.slice(2);
if (!folder) throw new Error('Say where the GeoJsonRoutes folder is.');
const files = readdirSync(folder);
type Shape = { geometry: { type: string; coordinates: unknown } };
function linesOf(journey: Journey): At[][] {
  return FILES[journey.id]!.flatMap((start) => {
    const file = files.find((f) => f.startsWith(`${start}.`) && f.endsWith('.geojson'));
    if (!file) throw new Error(`There's no file ${start} in ${folder}.`);
    const made = JSON.parse(readFileSync(join(folder!, file), 'utf8')) as Shape & { features?: Shape[] };
    return (made.features ?? [made]).flatMap(({ geometry: g }) => (g.type === 'LineString' ? [g.coordinates as At[]] : g.type === 'MultiLineString' ? (g.coordinates as At[][]) : []));
  }).map((line) => line.map(([lon, lat]): At => [lon, lat])).filter((line) => line.length > 1);
}

const places = JSON.parse(readFileSync(new URL('../data/places.json', import.meta.url), 'utf8')) as Array<{ slug: string; at?: Array<{ at: At; sure?: number }> }>;
const spotsOf = (slug: string) => {
  const found = places.find((p) => p.slug === slug)?.at;
  if (!found?.length) throw new Error(`Nothing says where ${slug} was.`);
  return found;
};

interface Net {
  at: At[];
  /** which line a point is on */
  line: number[];
  to: Array<Array<[point: number, cost: number]>>;
}
function netOf(lines: readonly At[][]): Net {
  const net: Net = { at: [], line: [], to: [] };
  const join2 = (a: number, b: number, cost: number) => {
    net.to[a]!.push([b, cost]);
    net.to[b]!.push([a, cost]);
  };
  const ends: number[] = [];
  lines.forEach((line, n) => {
    let last = -1;
    const add = (p: At) => {
      net.at.push(p);
      net.line.push(n);
      net.to.push([]);
      const i = net.at.length - 1;
      if (last >= 0) join2(last, i, km(net.at[last]!, p));
      else ends.push(i);
      last = i;
    };
    line.forEach((p, i) => {
      const from = line[i - 1];
      const parts = from ? Math.max(1, Math.ceil(km(from, p) / 1.5)) : 1;
      for (let k = 1; k <= parts; k++) add(from ? between(from, p, k / parts) : p);
    });
    ends.push(last);
  });
  // the lines were drawn by hand, so an end can stop a little short of the line it belongs to
  for (const end of ends) {
    const best = new Map<number, [point: number, far: number]>();
    net.at.forEach((p, i) => {
      if (net.line[i] === net.line[end]) return;
      const far = km(net.at[end]!, p);
      if (far < 25 && far < (best.get(net.line[i]!)?.[1] ?? Infinity)) best.set(net.line[i]!, [i, far]);
    });
    for (const [i, far] of best.values()) join2(end, i, far * 2);
  }
  // and two that cross have no point in common
  net.at.forEach((p, i) => {
    for (let j = i + 1; j < net.at.length; j++) if (net.line[j] !== net.line[i] && Math.abs(p[1] - net.at[j]![1]) < 0.02 && km(p, net.at[j]!) < 1.2) join2(i, j, km(p, net.at[j]!));
  });
  return net;
}

/** The point of each line that's nearest to a place, for the lines that come by it. */
function doors(net: Net, at: At, within: number): Array<[point: number, far: number]> {
  const best = new Map<number, [number, number]>();
  net.at.forEach((p, i) => {
    const far = km(at, p);
    if (far < within && far < (best.get(net.line[i]!)?.[1] ?? Infinity)) best.set(net.line[i]!, [i, far]);
  });
  return [...best.values()];
}

function way(net: Net, from: At, to: At, name: string): At[] {
  if (from === to) return [];
  // the last bit to a town costs more than the line does, so it's as short as it can be
  const start = doors(net, from, 45);
  const end = new Map(doors(net, to, 45).map(([i, far]) => [i, far * 4]));
  const cost = new Map<number, number>(start.map(([i, far]) => [i, far * 4]));
  const back = new Map<number, number>();
  const done = new Set<number>();
  let best: [point: number, cost: number] | null = null;
  for (;;) {
    let at = -1;
    let least = best?.[1] ?? Infinity;
    for (const [i, c] of cost) if (!done.has(i) && c < least) [at, least] = [i, c];
    if (at < 0) break;
    done.add(at);
    const last = end.get(at);
    if (last !== undefined && least + last < (best?.[1] ?? Infinity)) best = [at, least + last];
    for (const [next, c] of net.to[at]!) {
      if (least + c < (cost.get(next) ?? Infinity)) {
        cost.set(next, least + c);
        back.set(next, at);
      }
    }
  }
  if (!best) throw new Error(`No line goes there: ${name}.`);
  const points: At[] = [];
  for (let i: number | undefined = best[0]; i !== undefined; i = back.get(i)) points.unshift(net.at[i]!);
  return points;
}

/** Without the points next to a stop, where a line that passes by it would turn back on itself. */
function trimmed(points: readonly At[], from: At, to: At): At[] {
  const near = (at: At, end: At) => Math.max(km(at, end) * 1.6, 1.5);
  let [a, b] = [0, points.length];
  const [first, last] = [near(from, points[0]!), near(to, points.at(-1)!)];
  while (a < b && km(points[a]!, from) < first) a++;
  while (b > a && km(points[b - 1]!, to) < last) b--;
  return [from, ...points.slice(a, b), to];
}
/** The points a line needs to stay within this many degrees of itself. */
function plain(points: readonly At[], off: number): At[] {
  if (points.length < 3) return [...points];
  const [a, b] = [points[0]!, points.at(-1)!];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
  let [far, at] = [0, 0];
  points.forEach((p, i) => {
    const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / long;
    if (d > far) [far, at] = [d, i];
  });
  return far <= off ? [a, b] : [...plain(points.slice(0, at + 1), off).slice(0, -1), ...plain(points.slice(at), off)];
}
const steps = (points: readonly At[]): number[] => {
  let [x, y] = [0, 0];
  return points.flatMap(([lon, lat]) => {
    const step = [Math.round(lon * UNIT) - x, Math.round(lat * UNIT) - y];
    x += step[0]!;
    y += step[1]!;
    return step;
  });
};

const ways = Object.fromEntries(JOURNEYS.map((j) => {
  const net = netOf(linesOf(j));
  const at = j.stops.map((s, i): At => {
    if (i && s.place === j.stops[i - 1]!.place) return [0, 0];
    if (s.spot) return s.spot;
    const spots = spotsOf(s.on ?? s.place);
    if (!j.loose || (spots[0]!.sure ?? 0) >= LIKELY) return spots[0]!.at;
    // nobody knows where it was, so it goes by the likeliest suggestion that's on this line
    const [near] = spots.flatMap(({ at: spot }) => doors(net, spot, 12).sort((a, b) => a[1] - b[1]).slice(0, 1));
    if (!near) throw new Error(`The line doesn't come near ${s.place}.`);
    console.log(`  ${s.place}: ${near[1].toFixed(0)} km from the line`);
    return net.at[near[0]]!;
  });
  at.forEach((_, i) => {
    if (i && j.stops[i]!.place === j.stops[i - 1]!.place) at[i] = at[i - 1]!;
  });
  const legs = at.slice(1).map((to, i) => {
    const from = at[i]!;
    if (from === to) return [];
    const points = way(net, from, to, `${j.stops[i]!.place} to ${j.stops[i + 1]!.place}`);
    const leg = plain(trimmed(points, from, to), 0.004);
    const long = leg.slice(1).reduce((n, p, k) => n + km(leg[k]!, p), 0);
    const off = [points[0]!, points.at(-1)!].map((p, k) => km(p, k ? to : from).toFixed(0)).join('/');
    console.log(`  ${j.stops[i]!.place} > ${j.stops[i + 1]!.place}: ${leg.length} points, ${long.toFixed(0)} km, straight ${km(from, to).toFixed(0)}, off by ${off}`);
    return steps(leg);
  });
  console.log(j.name);
  return [j.id, { at: at.map(([lon, lat]) => [Number(lon.toFixed(3)), Number(lat.toFixed(3))]), legs }];
}));

writeFileSync(new URL('../data/routes.json', import.meta.url), `${JSON.stringify({
  from: 'Bible Routes by Leen Ritmeyer, © United Bible Societies 2023, https://github.com/ubsicap/ubs-open-license. The lines were cut at our stops, joined and made simpler.',
  license: 'CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/. This file has it too.',
  unit: UNIT, ways,
})}\n`);
