/**
 * The Open Light fan, in the same numbers as the brand library.
 * The view box is 300 by 150. Every page is a wedge of a ring centered on (150, 150),
 * one per book: 39 on the left for the Old Testament, 27 on the right for the New.
 */
export const R = 150;

export const cuts = {
  full: { pages: [39, 27], hole: 40, share: 0.6, cursor: 9, gutter: 0.075 },
  /** ten rays, for anything drawn under 96 px */
  small: { pages: [5, 5], hole: 46, share: 0.74, cursor: 24, gutter: 0.155 },
} as const;
export type Cut = keyof typeof cuts;

const n = (v: number): string => {
  'worklet';
  return String(Math.round(v * 100) / 100);
};

export interface Page {
  /** 1 to 66 in the full cut */
  book: number;
  /** 0 points right and grows counterclockwise, so Genesis sits near π */
  angle: number;
  wide: number;
}

function layout(cut: Cut): Page[] {
  const { pages: counts, share, gutter } = cuts[cut];
  const [ot, nt] = counts;
  const half = Math.PI / 2 - gutter;
  const step = (count: number) => half / (count - 1 + share);
  const list: Page[] = [];
  for (let i = 0; i < ot; i++) list.push({ book: i + 1, angle: Math.PI - step(ot) * (i + share / 2), wide: step(ot) * share });
  for (let i = 0; i < nt; i++) list.push({ book: ot + i + 1, angle: half - step(nt) * (i + share / 2), wide: step(nt) * share });
  return list;
}
export const pages: Record<Cut, Page[]> = { full: layout('full'), small: layout('small') };

/** Path of one page between two radii. */
export function wedge({ angle, wide }: Pick<Page, 'angle' | 'wide'>, from: number, to: number = R): string {
  'worklet';
  const p = (q: number, s: number) => `${n(R + Math.cos(angle + (s * wide) / 2) * q)} ${n(R - Math.sin(angle + (s * wide) / 2) * q)}`;
  return `M${p(from, -1)}L${p(to, -1)}A${n(to)} ${n(to)} 0 0 0 ${p(to, 1)}L${p(from, 1)}A${n(from)} ${n(from)} 0 0 1 ${p(from, -1)}Z`;
}

const whole = (cut: Cut) => pages[cut].map((page) => wedge(page, cuts[cut].hole)).join('');
export const fanPath: Record<Cut, string> = { full: whole('full'), small: whole('small') };

/** The cursor that stands where the Testaments meet. */
export const cursorBox = (cut: Cut) => ({ x: R - cuts[cut].cursor / 2, y: 0, width: cuts[cut].cursor, height: R - cuts[cut].hole });

/** Lit pages for a set of per-book numbers (index 0 is Genesis). The longer the page, the bigger the number. */
export const litPath = (values: readonly number[], max?: number): string => pagesIn(atRest, litReach(values, max));
/** How far out each of those pages reaches. */
export function litReach(values: readonly number[], max = Math.max(1, ...values)): number[] {
  const { hole } = cuts.full;
  // even a single hit gets a page long enough to see
  return pages.full.map(({ book }) => ((values[book - 1] ?? 0) > 0 ? hole + 11 + ((R - hole - 11) * values[book - 1]!) / max : 0));
}

/** The book nearest to a point in view box units. Under the flat side it follows the point sideways. */
export function bookAt(x: number, y: number): number {
  const angle = y < R ? Math.atan2(R - y, x - R) : x < R ? Math.PI : 0;
  let best = pages.full[0]!;
  for (const page of pages.full) if (Math.abs(page.angle - angle) < Math.abs(best.angle - angle)) best = page;
  return best.book;
}

/** Room around the dial for the page that stands out under your thumb. */
export const DIAL_PAD = 10;
const LIFT = [0, 6.5, 4, 2];

/** Where every page stands: its middle and its width. The first is Genesis. */
export interface Spread {
  angle: number[];
  wide: number[];
  /** the cursor between the Testaments, which leans when the pages beside it are pushed over */
  cursor: number;
}

/** The fan as it's always drawn, every page as wide as the next. */
export const atRest: Spread = { angle: pages.full.map((p) => p.angle), wide: pages.full.map((p) => p.wide), cursor: Math.PI / 2 };

/** A page that's spread open, and the space after it. Wide enough for a name to run along it. */
const OPEN = { page: 0.106, gap: 0.02 };
/** How far open a page is, by how many books it is from the one being held. */
const NEAR = [1, 1, 1, 1, 0.6, 0.25];
/** The furthest the other pages can be squeezed to make the room. */
const TIGHT = 0.5;

/**
 * The fan spread open around a book, the way you'd part the pages of one with a thumb: three pages either
 * side open up, and the rest close up to make room. The book stays where it was unless it's so near an
 * end that the pages between have nowhere else to go.
 */
export function spread(book: number): Spread {
  const { angle, wide } = atRest;
  const open = (i: number) => NEAR[Math.abs(i + 1 - book)] ?? 0;
  // the fan from end to end: a page, the space after it, a page...
  const parts = wide.flatMap((w, i) => {
    if (i === 65) return [{ size: w, to: OPEN.page, k: open(i) }];
    const gap = angle[i]! - w / 2 - (angle[i + 1]! + wide[i + 1]! / 2);
    // the Testaments keep the space between them
    return [{ size: w, to: OPEN.page, k: open(i) }, { size: gap, to: i === 38 ? gap : OPEN.gap, k: Math.min(open(i), open(i + 1)) }];
  });
  // each side is some room that's spoken for, and some that can be squeezed
  const held = 2 * (book - 1);
  const side = (some: typeof parts) => some.reduce((s, p) => ({ set: s.set + p.k * p.to, loose: s.loose + (1 - p.k) * p.size }), { set: OPEN.page / 2, loose: 0 });
  const left = side(parts.slice(0, held));
  const right = side(parts.slice(held + 1));
  const middle = Math.min(Math.max(Math.PI - angle[book - 1]!, left.set + TIGHT * left.loose), Math.PI - right.set - TIGHT * right.loose);
  const squeeze = [left.loose ? (middle - left.set) / left.loose : 1, right.loose ? (Math.PI - middle - right.set) / right.loose : 1];
  const out: Spread = { angle: [], wide: [], cursor: 0 };
  let at = Math.PI;
  parts.forEach((p, i) => {
    const size = p.k * p.to + (1 - p.k) * p.size * (i < held ? squeeze[0]! : squeeze[1]!);
    if (i % 2 === 0) {
      out.angle.push(at - size / 2);
      out.wide.push(size);
    } else if (i === 77) out.cursor = at - size / 2;
    at -= size;
  });
  return out;
}

/** Part of the way from one to the other. */
export function between(a: Spread, b: Spread, t: number): Spread {
  'worklet';
  if (t >= 1) return b;
  const mix = (x: number[], y: number[]) => x.map((v, i) => v + (y[i]! - v) * t);
  return { angle: mix(a.angle, b.angle), wide: mix(a.wide, b.wide), cursor: a.cursor + (b.cursor - a.cursor) * t };
}

/** The angle of a point in view box units. It keeps counting past the flat side, so a thumb can run off either end. */
export function angleOf(x: number, y: number): number {
  const a = Math.atan2(R - y, x - R);
  return a < -Math.PI / 2 ? a + 2 * Math.PI : a;
}

/** The book whose page is nearest to an angle. */
export function bookIn({ angle, wide }: Spread, a: number): number {
  let best = 0;
  let near = Infinity;
  angle.forEach((mid, i) => {
    const off = Math.abs(mid - a) - wide[i]! / 2;
    if (off < near) [best, near] = [i, off];
  });
  return best + 1;
}

/** Every page, each reaching as far out as `to` says. A page that reaches nowhere isn't drawn. */
export function pagesIn(s: Spread, to: readonly number[]): string {
  'worklet';
  let d = '';
  for (let i = 0; i < 66; i++) if (to[i]) d += wedge({ angle: s.angle[i]!, wide: s.wide[i]! }, cuts.full.hole, to[i]);
  return d;
}

/** How far out each page of the dial reaches: the neighbors of the chosen one toward it, like pages under a thumb. */
export function dialReach(book: number): number[] {
  'worklet';
  return pages.full.map((p) => (p.book === book ? 0 : R + (LIFT[Math.abs(p.book - book)] ?? 0)));
}
/** The chosen page, wider than the rest and standing out from them at both ends. Nothing when no book is chosen. */
export function chosenIn(s: Spread, book: number): string {
  'worklet';
  if (!book) return '';
  return wedge({ angle: s.angle[book - 1]!, wide: s.wide[book - 1]! + 0.35 * atRest.wide[book - 1]! }, cuts.full.hole - 8, R + DIAL_PAD);
}
/** The cursor between the Testaments. */
export function cursorIn(s: Spread, wide: number): string {
  'worklet';
  const [cos, sin] = [Math.cos(s.cursor), Math.sin(s.cursor)];
  const p = (q: number, side: number) => `${n(R + cos * q + (sin * side * wide) / 2)} ${n(R - sin * q + (cos * side * wide) / 2)}`;
  const { hole } = cuts.full;
  return `M${p(hole, -1)}L${p(R, -1)}L${p(R, 1)}L${p(hole, 1)}Z`;
}

/** How wide a page has to be before there's room to tell its shades apart. */
const ROOM = { from: 0.06, to: 0.09 };
/** On the color wheel every page is drawn by itself, because each has its own color. */
export function hueIn(s: Spread, page: number, on: number): string {
  'worklet';
  if (page === on) return chosenIn(s, on);
  return wedge({ angle: s.angle[page - 1]!, wide: s.wide[page - 1]! }, cuts.full.hole, R + (LIFT[Math.abs(page - on)] ?? 0));
}
/** One shade of a page: the page cut across in as many as there are, the first of them at the rim. */
export function shadeIn(s: Spread, page: number, on: number, shade: number, of: number): string {
  'worklet';
  const top = page === on ? R + DIAL_PAD : R + (LIFT[Math.abs(page - on)] ?? 0);
  const step = (top - cuts.full.hole) / of;
  const wide = s.wide[page - 1]! + (page === on ? 0.35 * atRest.wide[page - 1]! : 0);
  return wedge({ angle: s.angle[page - 1]!, wide }, top - step * (shade + 1) + 1, top - step * shade - 1);
}
/** How much of a page's shades can be seen, from none while it's as narrow as the rest to all once it's open. */
export function shadesShow(s: Spread, page: number): number {
  'worklet';
  return Math.min(1, Math.max(0, (s.wide[page - 1]! - ROOM.from) / (ROOM.to - ROOM.from)));
}
/** The pages that have room for theirs while the fan is open around one. */
export const openPages = (around: number): number[] => pages.full.map((p) => p.book).filter((b) => Math.abs(b - around) < 4);
/** How far out a point is along a page: 0 at the hole and 1 at the rim, or past either. */
export const outAt = (x: number, y: number): number => (Math.hypot(x - R, y - R) - cuts.full.hole) / (R - cuts.full.hole);

/** The dial at rest around a chosen book. */
export const dialPath = (book: number): string => pagesIn(atRest, dialReach(book));
export const dialPagePath = (book: number): string => chosenIn(atRest, book);

/**
 * How far out each page reaches while someone speaks, 0 to 1. `levels` are 0 to 1
 * too, the newest last: it's in the middle, and goes out through both Testaments.
 * A page nothing has come to yet is 0. `still` is for Reduce Motion: they all rise
 * and fall together, and nothing travels.
 */
export function voiceReach(levels: readonly number[], still = false): number[] {
  const least = 0.04; // a page that hears nothing is still there
  if (still) {
    const last = levels.slice(-5);
    const level = last.length ? Math.max(least, last.reduce((sum, l) => sum + l, 0) / last.length) : 0;
    return pages.full.map(() => level);
  }
  const [old] = cuts.full.pages;
  return pages.full.map((_, i) => {
    const heard = levels[levels.length - 1 - (i < old ? old - 1 - i : i - old)];
    return heard === undefined ? 0 : Math.max(least, heard);
  });
}

/**
 * The fan part way open: 0 is every page folded behind the cursor, 1 is the finished mark.
 * Runs on the UI thread, once per frame.
 */
export function openingPath(t: number, cut: Cut): string {
  'worklet';
  const { hole } = cuts[cut];
  let d = '';
  for (const page of pages[cut]) {
    // pages near the cursor settle first, the outer ones sweep furthest and land last
    const far = Math.abs(page.angle - Math.PI / 2) / (Math.PI / 2);
    const k = Math.min(1, Math.max(0, t * 1.25 - (1 - far) * 0.25));
    const angle = Math.PI / 2 + (page.angle - Math.PI / 2) * (1 - Math.pow(1 - k, 3));
    const a = angle - page.wide / 2;
    const b = angle + page.wide / 2;
    const at = (q: number, w: number) => {
      const x = Math.round((R + Math.cos(w) * q) * 100) / 100;
      const y = Math.round((R - Math.sin(w) * q) * 100) / 100;
      return x + ' ' + y;
    };
    d += 'M' + at(hole, a) + 'L' + at(R, a) + 'A' + R + ' ' + R + ' 0 0 0 ' + at(R, b) + 'L' + at(hole, b) + 'A' + hole + ' ' + hole + ' 0 0 1 ' + at(hole, a) + 'Z';
  }
  return d;
}
