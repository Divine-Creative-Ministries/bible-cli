/**
 * Time as a picture that goes down the page: who ruled, who spoke and who lived
 * side by side, so a line straight across it finds everybody of one year. This
 * says where each thing stands for a width in points, and whoever draws it gives
 * it its look. The dates are in reigns.ts and when.ts.
 */
import type { Journey } from './journeys.ts';
import { nameWide, plotWide } from './letters.ts';
import { FATHERS, FIRST, FLOOD, LETTERS, REIGNS, STRETCHES, TURNS, type Lane, type Life, type Span } from './reigns.ts';
import { MINISTRY, type Chart, type When, type Years } from './when.ts';

export { DATED, whenOf, whenWas, type Chart, type Seen, type When, type Years } from './when.ts';

// ---------------------------------------------------------------- years in words

/** "734 BC", "AD 30" */
export const yearWords = (year: number): string => (year < 0 ? `${-year} BC` : `AD ${year}`);
/** "874–853 BC", "4 BC–AD 6" */
export function yearsWords(from: number, to: number): string {
  if (from === to) return yearWords(from);
  return from < 0 && to < 0 ? `${-from}–${-to} BC` : from > 0 ? `AD ${from}–${to}` : `${yearWords(from)}–${yearWords(to)}`;
}
/** When a journey was: "About AD 49–52". The Exodus has two dates. */
export function wayWords(journey: Journey): string {
  if (journey.years) return `About ${yearsWords(...journey.years)}`;
  const { early, late } = STRETCHES.find((s) => s.name === 'The wilderness')!;
  return `Either ${yearsWords(...early)} or ${yearsWords(...late)}`;
}
const HALF = (chart: Chart) => chart === 'first' || chart === 'fathers';
/** "About 734 BC", "Written about AD 57". Null for the ones counted from somebody's birth, where the line's own words say it. */
export function whenWords(w: Years): string | null {
  if (w.era || HALF(w.chart) || w.chart === 'exodus') return null;
  const years = w.or ? `AD ${w.from} or ${w.or}` : yearsWords(w.from, w.to);
  if (w.loose) return `Some time in ${years}`;
  return w.written ? `Written about ${years}` : w.or ? years : `About ${years}`;
}

/** Which stretch of the story a chapter from Exodus to Judges is in, with both its dates. */
export function stageOf(w: Years): { name: string; early: string; late: string } | null {
  const s = w.stage === undefined ? undefined : STRETCHES[w.stage];
  return s ? { name: s.name, early: yearsWords(...s.early), late: yearsWords(...s.late) } : null;
}

// ---------------------------------------------------------------- who was there

/** Somebody the line crosses. */
export interface There {
  /** in people.json, or null when no verse names them */
  id: string | null;
  name: string;
  /** nobody can say these were all their years */
  maybe?: true;
  /** he followed the one before him in this same year, or ruled along with him */
  after?: 'then' | 'with';
  age?: number;
  /** a letter, by its book */
  book?: number;
}
export interface Group {
  title: string;
  all: There[];
}

const TITLES: Partial<Record<Lane, string>> = { one: 'Israel', judah: 'Judah', israel: 'Israel', prophets: 'Prophets', church: 'Paul', rome: 'Rome', judea: 'Judea', galilee: 'The north', priest: 'High priest' };
const ORDER: Record<'kings' | 'church', readonly Lane[]> = { kings: ['one', 'judah', 'israel', 'empire', 'prophets'], church: ['church', 'rome', 'judea', 'galilee', 'priest', 'abroad'] };
const titleOf = (s: Span) => s.of ?? TITLES[s.lane]!;
/** Whether the line crosses somebody. A letter or a journey can be from the middle of a year. */
export const isIn = (s: { from: number; to: number }, year: number): boolean => Math.floor(s.from) <= year && Math.floor(s.to) >= year;

/** His life is the picture itself, and he isn't one more name in a list of rulers. */
const JESUS = 'Jesus@Isa.7.14';

/** Everybody of a year, as the card under the picture has them. */
export function whoIn(chart: Chart, year: number): Group[] {
  if (chart === 'fathers' || chart === 'first') {
    const alive = (chart === 'fathers' ? FATHERS : FIRST).filter((p) => p.born <= year && p.born + p.lived >= year);
    return alive.length ? [{ title: 'Alive', all: alive.map((p) => ({ id: p.id, name: p.name, age: year - p.born })) }] : [];
  }
  if (chart === 'exodus') return [];
  const out: Group[] = [];
  const add = (title: string, one: There) => {
    const had = out.find((g) => g.title === title);
    if (had) had.all.push(one);
    else out.push({ title, all: [one] });
  };
  for (const lane of ORDER[chart]) {
    for (const s of REIGNS.filter((one) => one.lane === lane && one.id !== JESUS && isIn(one, year))) {
      const title = titleOf(s);
      // one king follows another; prophets only happen to share a year
      const after = lane !== 'prophets' && lane !== 'church' && REIGNS.some((o) => o !== s && isIn(o, year) && titleOf(o) === title && o.to === (s.alone ?? s.from) && o.from < s.from);
      add(title, { id: s.id, name: s.name, ...(s.loose && { maybe: true as const }), ...(after && { after: year < (s.alone ?? s.from) ? ('with' as const) : ('then' as const) }) });
    }
  }
  if (chart === 'church') for (const l of LETTERS) if (Math.floor(l.year) === year) for (const b of l.books) add('Written', { id: null, name: '', book: b });
  return out;
}

/** Everybody who was there at some time in these years, and their own years, to be told in words. */
export function everyIn(chart: Chart, from: number, to: number): Array<{ title: string; all: string[] }> {
  if (chart === 'exodus') return [];
  if (HALF(chart)) {
    const alive = (chart === 'fathers' ? FATHERS : FIRST).filter((p) => p.born <= to && p.born + p.lived >= from);
    return alive.length ? [{ title: 'Alive', all: alive.map((p) => `${p.name} (lived ${p.lived} years)`) }] : [];
  }
  const out = new Map<string, string[]>();
  const add = (title: string, words: string) => {
    const had = out.get(title) ?? [];
    if (!had.includes(words)) out.set(title, [...had, words]);
  };
  for (const lane of ORDER[chart as 'kings' | 'church']) {
    for (const s of REIGNS) {
      if (s.lane !== lane || s.id === JESUS || Math.floor(s.from) > to || Math.floor(s.to) < from) continue;
      add(titleOf(s), `${s.loose ? 'perhaps ' : ''}${s.name} (${s.loose ? 'some time in ' : ''}${yearsWords(Math.floor(s.from), Math.floor(s.to))})`);
    }
  }
  if (chart === 'church') for (const l of LETTERS) if (Math.floor(l.year) >= from && Math.floor(l.year) <= to) add('Written', `${l.name} (about AD ${Math.floor(l.year)})`);
  return [...out].map(([title, all]) => ({ title, all }));
}

/** Who's there in a year, as one string, so two years with the same people are the same. */
export const whoKey = (chart: Chart, year: number): string => whoIn(chart, year).flatMap((g) => g.all.map((o) => o.id ?? `${o.name}${o.book ?? ''}`)).join(' ');
/** The next year, later (1) or earlier (-1), with somebody new in it or somebody gone. The same year when there's none. */
export function nextChange(chart: Chart, year: number, by: -1 | 1): number {
  if (chart === 'exodus') return year;
  const { first, last } = SCALE[chart];
  const now = whoKey(chart, year);
  for (let at = place(year, chart) + by; at >= first && at <= place(last, chart); at += by) {
    const next = unplace(at, chart);
    if (whoKey(chart, next) !== now) return next;
  }
  return year;
}

// ---------------------------------------------------------------- the picture

export interface Bar {
  key: string;
  id: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  /** a king of ours, a king over them, one who spoke, one who may have spoken then, a life, or what it was */
  look: 'king' | 'empire' | 'prophet' | 'loose' | 'life' | 'thing' | 'stage';
  from: number;
  to: number;
  /** null when it's too thin for one */
  name: Words | null;
  /** its years, or whose king he was */
  under: Words | null;
  /** the years he shared with his father, a narrow strip on up beside him, and the corner that ties it to his own */
  tail: Array<{ x: number; y: number; w: number; h: number }> | null;
  /** it goes on past the top or the bottom */
  goesOn: { up: boolean; down: boolean };
  /** the one this picture is about */
  here?: true;
}
/** Words and their middle. Turned ones read from the bottom up. */
export interface Words {
  text: string;
  x: number;
  y: number;
  size: number;
  turned?: true;
}
/** Somebody known from one year. The words start beside the dot, or go down from it when they're turned. */
export interface Dot {
  key: string;
  x: number;
  y: number;
  year: number;
  words: { text: string; size: number; turned?: true };
}
/** What changed everything: a sign over the line between two times. */
export interface Turn {
  key: string;
  x: number;
  y: number;
  lines: string[];
  size: number;
}
export interface Picture {
  wide: number;
  high: number;
  /** where the columns begin, right of the years */
  left: number;
  columns: Array<{ title: string; x: number; w: number }>;
  ticks: Array<{ y: number; text: string }>;
  bars: Bar[];
  dots: Dot[];
  turns: Turn[];
  /** the first and the last year on it */
  from: number;
  to: number;
  /** nothing earlier, or later, to go to */
  ends: { up: boolean; down: boolean };
}

/** `far` is how many points a year is, `shown` how many years are on the picture at once, and a mark stands every `each`. */
const SCALE: Record<Exclude<Chart, 'exodus'>, { far: number; shown: number; first: number; last: number; each: number; step: number }> = {
  kings: { far: 3.55, shown: 120, first: -1060, last: -400, each: 20, step: 60 },
  church: { far: 12, shown: 36, first: -8, last: 100, each: 5, step: 18 },
  fathers: { far: 1.2, shown: 361, first: 0, last: 361, each: 50, step: 0 },
  first: { far: 0.22, shown: 2010, first: 0, last: 2010, each: 200, step: 0 },
};
/** There was no year 0, so the years on either side of it are next to each other. */
const place = (year: number, chart: Chart) => (HALF(chart) || year < 0 ? year : year - 1);
const unplace = (at: number, chart: Chart) => (HALF(chart) || at < 0 ? at : at + 1);
const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), high);

/** The year a picture has its line at when it opens. */
export function restOf(w: Years): number {
  if (w.at !== undefined) return w.at;
  if (w.or || w.chart === 'exodus') return w.from;
  // Herod the Great began before the picture does
  const { first, last } = SCALE[w.chart];
  const [a, b] = [w.from, w.to].map((year) => clamp(place(year, w.chart), first, place(last, w.chart))) as [number, number];
  return unplace(Math.round((a + b) / 2), w.chart);
}
/** The picture a year is on, for somebody who asks for one. Null for the years between them, and before the kings, where scholars give two dates for everything. */
export function chartIn(year: number): 'kings' | 'church' | null {
  return (['kings', 'church'] as const).find((c) => year !== 0 && place(year, c) >= SCALE[c].first && year <= SCALE[c].last) ?? null;
}
/** All of time, one picture after the other. */
export const ERAS: ReadonlyArray<{ chart: Chart; name: string }> = [
  { chart: 'first', name: 'Adam to Noah' },
  { chart: 'fathers', name: 'Abraham to Joseph' },
  { chart: 'exodus', name: 'Egypt to the judges' },
  { chart: 'kings', name: 'Kings and prophets' },
  { chart: 'church', name: 'Jesus and the churches' },
];
/** Where the line stands when you come to one from the time before it, and from the time after. */
const COMES: Record<Exclude<Chart, 'exodus'>, readonly [before: number, after: number]> = { first: [930, FLOOD], fathers: [75, 290], kings: [-1011, -445], church: [-4, 95] };
/** A picture by itself, for looking through all of time and not at one chapter's. */
export function eraWhen(chart: Chart, from: 'before' | 'after' = 'before'): When {
  const at = chart === 'exodus' ? 0 : COMES[chart][from === 'before' ? 0 : 1];
  return { chart, from: at, to: at, seen: [], era: true, ...(chart === 'church' && MINISTRY) };
}
/** The first year a picture shows, so that this one stands a little above its middle. */
export function startFor(chart: Chart, year: number): number {
  if (chart === 'exodus') return 0;
  const { shown, first, last, each } = SCALE[chart];
  const round = each / 2;
  return clamp(Math.round((place(year, chart) - shown * 0.45) / round) * round, first, place(last, chart) - shown);
}
/** Whether somebody stands on the picture a chapter opens on. */
export function standsOn(w: Years, id: string): boolean {
  if (w.chart === 'exodus') return false;
  if (HALF(w.chart)) return (w.chart === 'fathers' ? FATHERS : FIRST).some((p) => p.id === id);
  const start = startFor(w.chart, restOf(w));
  const [from, to] = [start, start + SCALE[w.chart].shown].map((at) => unplace(at, w.chart));
  return REIGNS.some((s) => s.id === id && s.to >= from! && s.from <= to!);
}
/** Earlier (-1) or later (1), from where it is now. */
export function stepFrom(chart: Chart, start: number, by: -1 | 1): number {
  if (chart === 'exodus') return 0;
  const { shown, first, last, step } = SCALE[chart];
  return clamp(start + by * step, first, place(last, chart) - shown);
}
/** Where a year begins on a picture that starts at `start`. */
export const yOf = (chart: Exclude<Chart, 'exodus'>, start: number, year: number) => (place(year, chart) - start) * SCALE[chart].far;
/** Where the line stands for a year. A year of the New Testament is wide enough to stand in the middle of. */
export const lineAt = (chart: Exclude<Chart, 'exodus'>, start: number, year: number) => yOf(chart, start, year) + (chart === 'church' ? SCALE.church.far / 2 : 0);
/** The year the line is in at a height, the other way about. */
export function yearAt(chart: Exclude<Chart, 'exodus'>, start: number, y: number): number {
  const { far, shown, first, last } = SCALE[chart];
  const at = start + y / far;
  return unplace(clamp(chart === 'church' ? Math.floor(at) : Math.round(at), Math.max(start, first), Math.min(start + shown - (chart === 'church' ? 1 : 0), place(last, chart))), chart);
}

const NAME = 13.5;
const YEARS = 10.5;
/** as much of a corner as a name can go into */
const EDGE = 8;

/** How to write a name in a box: across it, up it, smaller, or not at all. */
function fit(names: readonly string[], w: number, h: number, turnFirst = false): { text: string; size: number; turned?: true } | null {
  for (const text of names) {
    const wide = nameWide(text, 1);
    const across = Math.min(NAME, (w - EDGE) / wide, h - 1);
    const up = Math.min(turnFirst ? 14 : NAME, (h - 10) / wide, w * 0.62);
    if (!turnFirst && across >= 12) return { text, size: across };
    if (up >= (turnFirst ? 11.5 : 12.5)) return { text, size: up, turned: true };
    if (!turnFirst && across >= 10.3) return { text, size: across };
  }
  return null;
}

interface Slot {
  x: number;
  w: number;
}
const bounds = (s: Span) => (s.counted ?? [s.alone ?? s.from, s.to]) as readonly [number, number];
const yearsUnder = (s: Span) => {
  const [a, b] = s.counted ?? [s.from, s.to];
  // years on both sides of the first can't be told apart by themselves
  if (a < 0 && s.lane !== 'one' && b > -100) return `to ${yearWords(b)}`;
  return `${Math.floor(Math.abs(a))}–${Math.floor(Math.abs(b))}`;
};

/** Which of a few columns each stands in, so that no two who lived at once are in the same one. */
function share(all: readonly Span[], gap: number): Map<Span, number> {
  const ends: number[] = [];
  const at = new Map<Span, number>();
  for (const s of [...all].sort((a, b) => a.from - b.from || b.to - a.to)) {
    let i = ends.findIndex((end) => end + gap <= s.from);
    if (i < 0) i = ends.push(0) - 1;
    ends[i] = s.to;
    at.set(s, i);
  }
  return at;
}

/** The kings, or the days of the New Testament, for a width in points. `about` is the one it's about, on a page of theirs. */
function reigns(chart: 'kings' | 'church', wide: number, start: number, about: string | null): Picture {
  const { far, shown, each, first, last } = SCALE[chart];
  const high = shown * far;
  const y = (year: number) => yOf(chart, start, year);
  const small = wide < 300;
  const left = chart === 'kings' ? 34 : 40;
  const gap = 6;
  const room = wide - left;

  // the columns
  const slots = new Map<Lane, Slot>();
  const lean = chart === 'kings' ? clamp(room * 0.094, 21, 42) : 0;
  const talk = lean * 4 + 15;
  const side = chart === 'kings' ? (room - talk - gap * 2) / 2 : small ? 56 : clamp(room * 0.24, 70, 130);
  slots.set(chart === 'kings' ? 'judah' : 'judea', { x: left, w: side });
  slots.set(chart === 'kings' ? 'israel' : 'rome', { x: left + side + gap, w: side });
  slots.set('empire', { x: left + side + gap, w: side });
  slots.set('one', { x: left, w: side * 2 + gap });
  const third = { x: left + side * 2 + gap * 2, w: room - side * 2 - gap * 2 };
  slots.set('prophets', third);
  // Paul's journeys on the left of it, and his letters beside them, with room for the longest
  const trips = clamp(Math.min(third.w * 0.41, third.w - 86), 42, 120);
  slots.set('church', third);

  // one with only a sliver on the picture isn't on it
  const seen = (s: { from: number; to: number }) => y(s.to) > 2.5 && y(s.from) < high - 2.5;
  const mine = REIGNS.filter((s) => slots.has(s.lane) && !(s.lane === 'empire' && s.from < -722));
  const turns: Turn[] = TURNS.filter((t) => t.lanes.some((l) => slots.has(l)) && y(t.year) > 14 && y(t.year) < high - 14).map((t) => {
    const at = t.lanes.map((l) => slots.get(l)!);
    const x0 = Math.min(...at.map((s) => s.x));
    const w = Math.max(...at.map((s) => s.x + s.w)) - x0;
    const size = 11.5;
    const words = t.name.split(' ');
    const lines = nameWide(t.name, size) + 14 <= w + gap ? [t.name] : [words.slice(0, -1).join(' '), words.at(-1)!];
    return { key: t.name + t.year, x: x0 + w / 2, y: y(t.year), lines, size };
  });
  const signs = TURNS.flatMap((t) => turns.filter((s) => s.key === t.name + t.year).map((s) => ({ ...t, half: s.lines.length * 8 + 3 })));

  const lines = share(mine.filter((s) => s.lane === 'prophets' && s.to > s.from), 1);
  const lane = (i: number): Slot => ({ x: third.x + i * (lean + 5), w: lean });
  const bars: Bar[] = [];
  const loose: Array<{ s: Span; i: number }> = [];
  for (const s of mine) {
    const [a, b] = bounds(s);
    if (!seen({ from: a, to: b }) || (s.lane === 'prophets' && s.to === s.from)) continue;
    const i = lines.get(s);
    let { x, w } = i === undefined ? slots.get(s.lane)! : lane(i);
    if (s.lane === 'church' && s.thing) w = trips;
    // somebody's son has a strip beside him for the years they shared
    if (REIGNS.some((o) => o.lane === s.lane && o !== s && o.alone !== undefined && o.alone <= s.to && o.from < s.to && o.alone > a)) w -= 11;
    const [top, bottom] = [Math.max(y(a), 0), Math.min(y(b), high)];
    const up = y(a) < -0.5;
    const down = y(b) > high + 0.5;
    const box = { x, y: top + (up ? 0 : 1), w, h: Math.max(bottom - top - (up ? 0 : 1) - (down ? 0 : 1), 3) };
    const turned = s.lane === 'prophets';
    // a sign on its edge takes some of its room
    const over = signs.find((t) => t.year === a && t.lanes.includes(s.lane))?.half ?? 0;
    const below = signs.find((t) => t.year === b && t.lanes.includes(s.lane))?.half ?? (s.lane === 'one' && b === -931 ? (signs.find((t) => t.year === -931)?.half ?? 0) : 0);
    const inside = { y: box.y + over, h: box.h - over - below };
    const name = fit([s.name, ...(s.short ? [s.short] : [])], w, inside.h, turned);
    const said = s.of ?? yearsUnder(s);
    const wideUnder = s.of ? nameWide(said, YEARS + 0.5) : plotWide(said, YEARS);
    const two = !!name && !name.turned && inside.h >= 36 && wideUnder <= w - EDGE && s.lane !== 'church';
    const [cx, cy] = [box.x + w / 2, inside.y + inside.h / 2];
    const edge = x + slots.get(s.lane)!.w;
    const shared = Math.max(y(s.from) + 1, 0);
    const corner = Math.min(10, box.h);
    const tail = s.alone !== undefined && s.from < s.alone && y(s.alone) > 0 ? [{ x: edge - 9, y: shared, w: 9, h: box.y - shared + corner }, { x: x + w - 9, y: box.y, w: edge - x - w + 9 - 4, h: corner }] : null;
    bars.push({
      key: `${s.lane}${s.name}${s.from}`, id: s.id, ...box, look: s.thing ? 'thing' : s.lane === 'empire' ? 'empire' : s.lane === 'prophets' ? (s.loose ? 'loose' : 'prophet') : s.id === JESUS ? 'life' : 'king', from: s.from, to: s.to,
      name: name && { ...name, x: cx, y: two ? cy - 7 : cy }, under: two ? { text: said, x: cx, y: cy + 9, size: s.of ? YEARS + 0.5 : YEARS } : null, tail, goesOn: { up, down }, ...(about && s.id === about && { here: true as const }),
    });
    // one too short to hold its own name has it under itself, where there's room
    if (turned && !name) loose.push({ s, i: i! });
  }

  // ---------------- the ones known from one year
  const dots: Dot[] = [];
  const taken: Array<{ x: number; y: number; w: number; h: number }> = bars.filter((b) => b.x >= third.x).map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h }));
  const free = (x: number, top: number, w: number, h: number) => top >= -2 && top + h <= high + 2 && !taken.some((t) => t.x < x + w && t.x + t.w > x && t.y < top + h && t.y + t.h > top);
  for (const { s, i } of loose) {
    const { x, w } = lane(i);
    const size = 12;
    const long = nameWide(s.name, size) + 6;
    const at = [y(s.to) + 3, y(s.from) - long - 3].find((t) => free(x, t, w, long));
    if (at === undefined) continue;
    const bar = bars.find((b) => b.key === `${s.lane}${s.name}${s.from}`)!;
    bar.name = { text: s.name, size, turned: true, x: x + w / 2, y: at + long / 2 };
    taken.push({ x, y: at, w, h: long });
  }
  if (chart === 'kings') {
    const years = new Map<number, Span[]>();
    for (const s of mine) if (s.lane === 'prophets' && s.to === s.from && seen(s)) years.set(s.from, [...(years.get(s.from) ?? []), s]);
    for (const [year, all] of years) {
      const text = all.map((s) => s.name).join(', ');
      const at = y(year);
      const place = [0, 1, 2, 3].flatMap((i) => [13, 12, 11].map((size) => ({ i, size, long: 14 + nameWide(text, size) }))).find(({ i, long }) => lane(i).x + long <= wide + 1 && free(lane(i).x, at - 9, long, 18));
      if (place) {
        dots.push({ key: text, x: lane(place.i).x + 5, y: at, year, words: { text, size: place.size } });
        taken.push({ x: lane(place.i).x, y: at - 9, w: place.long, h: 18 });
        continue;
      }
      const long = nameWide(text, 12) + 12;
      const i = [0, 1, 2, 3].find((n) => free(lane(n).x, at - 5, lean, long));
      if (i === undefined) continue; // there's no room for her. The card has her name
      dots.push({ key: text, x: lane(i).x + lean / 2, y: at, year, words: { text, size: 12, turned: true } });
      taken.push({ x: lane(i).x, y: at - 5, w: lean, h: long });
    }
  } else {
    const x = third.x + trips + 11;
    const sizeOf = (name: string) => [12, 11.5].find((n) => x + 8 + nameWide(name, n) <= wide + 1);
    // the first and the second to somebody are both written out, or neither is
    const pairs = LETTERS.filter((l) => /^\d/.test(l.name)).every((l) => sizeOf(l.name));
    for (const l of LETTERS) {
      const at = y(l.year);
      if (at < 6 || at > high - 6) continue;
      const size = /^\d/.test(l.name) && !pairs ? undefined : sizeOf(l.name);
      dots.push({ key: l.name, x, y: at, year: Math.floor(l.year), words: size ? { text: l.name, size } : { text: l.short, size: Math.min(12, (wide - x - 8) / nameWide(l.short, 1)) } });
    }
  }

  const middle = unplace(start + shown / 2, chart);
  const columns =
    chart === 'kings'
      ? [
          ...(start + shown <= -931 + 6 ? [{ title: 'One kingdom', ...slots.get('one')! }] : [{ title: 'Judah', ...slots.get('judah')! }, { title: start >= -722 ? 'Empires' : 'Israel', ...slots.get('israel')! }]),
          { title: 'Prophets', ...third },
        ]
      : [{ title: 'Judea', ...slots.get('judea')! }, { title: 'Rome', ...slots.get('rome')! }, { title: middle < 40 ? 'Jesus' : 'The church', ...third }];
  const ticks: Picture['ticks'] = [];
  for (let year = Math.ceil(first / each) * each; year <= last; year += each) {
    // no year 0, so the first of ours stands in for it
    const own = year === 0 ? 1 : year;
    const at = y(own);
    if (at >= -0.5 && at <= high + 0.5) ticks.push({ y: at, text: chart === 'kings' ? String(-own) : own < 0 ? `${-own} BC` : own === 1 ? 'AD 1' : String(own) });
  }
  return { wide, high, left, columns, ticks, bars, dots, turns, from: unplace(start, chart), to: unplace(start + shown, chart), ends: { up: start <= first, down: start >= place(last, chart) - shown } };
}
/** Lives side by side, from a year of their own. */
function lives(chart: 'fathers' | 'first', wide: number, about: string | null): Picture {
  const { far, shown, each } = SCALE[chart];
  const all: readonly Life[] = chart === 'fathers' ? FATHERS : FIRST;
  const left = 34;
  const gap = chart === 'first' ? 3 : 6;
  const w = (wide - left - gap * (all.length - 1)) / all.length;
  const y = (year: number) => yOf(chart, 0, year);
  const bars = all.map((p, i): Bar => {
    const box = { x: left + i * (w + gap), y: y(p.born) + 1, w, h: p.lived * far - 2 };
    const age = String(p.lived);
    const under = plotWide(age, YEARS) <= w - 2 && box.h > 60;
    const name = fit([p.name], w, box.h - (under ? 20 : 0), true)!;
    return { key: p.id, id: p.id, ...box, look: 'life', from: p.born, to: p.born + p.lived, name: { ...name, x: box.x + w / 2, y: box.y + (box.h - (under ? 14 : 0)) / 2 }, under: under ? { text: age, x: box.x + w / 2, y: box.y + box.h - 11, size: YEARS } : null, tail: null, goesOn: { up: false, down: false }, ...(about === p.id && { here: true as const }) };
  });
  const ticks: Picture['ticks'] = [];
  for (let year = 0; year <= shown; year += each) ticks.push({ y: y(year), text: String(year) });
  return { wide, high: shown * far, left, columns: [{ title: chart === 'fathers' ? 'Years from Abraham’s birth' : 'Years from Adam', x: left, w: wide - left }], ticks, bars, dots: [], turns: chart === 'first' ? [{ key: 'flood', x: left + (wide - left) * 0.4, y: y(FLOOD), lines: ['The flood'], size: 11.5 }] : [], from: 0, to: shown, ends: { up: true, down: true } };
}

const EXODUS = { first: -1530, last: -1040, far: 0.86 };
/** The same story twice, from the two years scholars give for the Exodus. */
function exodus(wide: number, stage: number | undefined): Picture {
  const { first, last, far } = EXODUS;
  const left = 38;
  const gap = 10;
  const w = (wide - left - gap) / 2;
  const y = (year: number) => (year - first) * far;
  const bars = STRETCHES.flatMap((s, n) =>
    (['early', 'late'] as const).map((which, i): Bar => {
      const [from, to] = s[which];
      const box = { x: left + i * (w + gap), y: y(from) + 1, w, h: (to - from) * far - 2 };
      const name = fit([s.short ?? s.name], w, box.h)!;
      const under = box.h >= 36;
      return { key: `${s.name}${which}`, id: null, ...box, look: 'stage', from, to, name: { ...name, x: box.x + w / 2, y: box.y + box.h / 2 - (under ? 7 : 0) }, under: under ? { text: `${-from}–${-to}`, x: box.x + w / 2, y: box.y + box.h / 2 + 9, size: YEARS } : null, tail: null, goesOn: { up: false, down: false }, ...(n === stage && { here: true as const }) };
    }),
  );
  const ticks: Picture['ticks'] = [];
  for (let year = -1500; year <= last; year += 100) ticks.push({ y: y(year), text: String(-year) });
  return { wide, high: (last - first) * far, left, columns: [{ title: 'An early Exodus', x: left, w }, { title: 'A late Exodus', x: left + w + gap, w }], ticks, bars, dots: [], turns: [], from: first, to: last, ends: { up: true, down: true } };
}

/** The picture of a time, `wide` points wide, from the year `start` on (startFor). */
export function pictureOf(w: Years, wide: number, start: number, about: string | null = null): Picture {
  if (w.chart === 'exodus') return exodus(wide, w.stage);
  return w.chart === 'kings' || w.chart === 'church' ? reigns(w.chart, wide, start, about) : lives(w.chart, wide, about);
}

/** The line at `y`, in pieces, so it stops short of any name it would strike out. */
export function lineParts(p: Picture, y: number): Array<readonly [from: number, to: number]> {
  const [half, room] = [0.62, 4];
  const beside = p.dots.map(({ x, y: at, words }) => {
    const [long, size] = [nameWide(words.text, words.size), words.size];
    return words.turned ? { x, wide: size * half + room, high: long / 2, y: at + 9 + long / 2 } : { x: x + 9 + long / 2, wide: long / 2 + room, high: size * half, y: at - 3.5 - size * 0.36 };
  });
  const gaps = p.bars
    .flatMap((b) => [...(b.name ? [{ t: b.name, long: nameWide }] : []), ...(b.under ? [{ t: b.under, long: b.look === 'empire' ? nameWide : plotWide }] : [])])
    .map(({ t, long }) => {
      const [along, across] = [long(t.text, t.size) / 2, t.size * half];
      return { x: t.x, wide: (t.turned ? across : along) + room, high: t.turned ? along : across, y: t.y };
    })
    .concat(beside)
    .filter((t) => Math.abs(t.y - y) < t.high)
    .sort((a, b) => a.x - b.x);
  const parts: Array<readonly [number, number]> = [];
  let at = p.left - 6;
  for (const g of gaps) {
    if (g.x - g.wide > at) parts.push([at, g.x - g.wide]);
    at = Math.max(at, g.x + g.wide);
  }
  if (at < p.wide) parts.push([at, p.wide]);
  return parts;
}

/** What to call the year the line is at: "734 BC", "Abraham is 99", "Year 930". */
export function lineWords(chart: Chart, year: number): string {
  if (chart === 'first') return `${year} years from Adam`;
  if (chart !== 'fathers') return yearWords(year);
  // whoever the story is about by then
  const [abraham, , , isaac, jacob, joseph] = FATHERS;
  const who = year <= 175 ? abraham! : year < 237 ? isaac! : year < 268 ? jacob! : joseph!;
  return `${who.name} is ${year - who.born}`;
}
/** In the handle of the line, where there's only room for a number. */
export const handleWords = (chart: Chart, year: number): string => (chart === 'church' && year < 0 ? `${-year} BC` : String(Math.abs(year)));

/** What to know about the years on a picture, from the dictionary's own article on them. */
export const SURE: Record<Chart, string> = {
  kings: 'Dates in the days of David and Solomon can be off by ten years or so, and later ones by a year or two.',
  church: 'Most of the rulers are known to within a year or two. The letters are less sure.',
  fathers: 'The years are counted from Abraham’s birth, by the ages Genesis gives.',
  first: 'These are the numbers in the Hebrew text. The old Greek and Samaritan ones differ, and a family list like this can leave out names, so it isn’t a calendar.',
  exodus: 'Scholars give two dates for the Exodus. 1 Kings 6:1 puts it 480 years before Solomon’s fourth year, about 967 BC, which makes it 1446 BC. Those who read the 480 as twelve generations put it about 1270 BC.',
};
/** An article to read about it: the dictionary's on each Testament's dates. */
export const ABOUT_DATES: Record<Chart, string> = { kings: 'ChronologyoftheBibleOldTestament', church: 'ChronologyoftheBibleNewTestament', fathers: 'ChronologyoftheBibleOldTestament', first: 'ChronologyoftheBibleOldTestament', exodus: 'ChronologyoftheBibleOldTestament' };
