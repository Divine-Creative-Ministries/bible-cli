/**
 * The echoes of a chapter as a picture: the 66 books in a row, and an arc from
 * the one you're in to each passage its words are heard in. This says where
 * each goes for a width in points, and whoever draws it gives it its look.
 */
import { nameWide } from '@bible-cli/facts/letters';
import type { Echo } from '@bible-cli/study-notes';

export interface Arc {
  /** which echo it is, in the order they were given */
  n: number;
  /** from this book's place, over, and down to the other's */
  d: string;
  /** how long the line is, for drawing it on */
  long: number;
  /** where it comes down */
  x: number;
  /** how high it goes */
  rise: number;
}
export interface Arcs {
  wide: number;
  high: number;
  /** the row the books stand on */
  base: number;
  /** the middle of each book's place, Genesis first */
  books: number[];
  /** how wide a book's mark is */
  mark: number;
  /** where you are */
  from: number;
  /** the longest first, so the short ones are drawn over them */
  arcs: Arc[];
}

/** a point on an arc from `a` to `b`, `t` of the way along */
const on = (a: number, b: number, rise: number, base: number, t: number): readonly [x: number, y: number] => {
  const u = 1 - t;
  // up from one end and down to the other, so it stands straight on both
  return [(u ** 3 + 3 * u * u * t) * a + (3 * u * t * t + t ** 3) * b, base - 4 * rise * u * t];
};
const f = (n: number) => String(Math.round(n * 10) / 10);

export function arcsOf(echoes: readonly Echo[], book: number, wide: number): Arcs {
  // room for the dot of Genesis or Revelation to be whole
  const edge = 8;
  const step = (wide - edge * 2) / 66;
  const books = Array.from({ length: 66 }, (_, i) => edge + (i + 0.5) * step);
  const from = books[book - 1]!;
  const tallest = Math.min(150, wide * 0.42);
  const rows = echoes.map((e, n) => ({ n, book: Math.floor(e.there / 1e6), verse: e.there })).sort((a, b) => a.book - b.book || a.verse - b.verse);
  const arcs = rows.map((r) => {
    // the ones that come down in one book stand over each other, the farther out the higher
    const mine = rows.filter((o) => o.book === r.book);
    const at = mine.indexOf(r);
    const x = books[r.book - 1]! + (at - (mine.length - 1) / 2) * Math.min(1.6, step / mine.length);
    const over = r.book < book ? mine.length - 1 - at : at;
    return { n: r.n, x, rise: Math.max(tallest * (1 - Math.exp(-Math.abs(x - from) / 90)), 16) + over * 8 };
  });
  const highest = Math.max(56, ...arcs.map((a) => a.rise));
  const base = highest + 6;
  return {
    wide, high: base + 12, base, books, mark: Math.max(step * 0.42, 1.8), from,
    arcs: arcs
      .map(({ n, x, rise }): Arc => {
        // a third of the way down the handles of the curve is a quarter less than their height
        const top = base - (rise * 4) / 3;
        let long = 0;
        for (let i = 1; i <= 24; i++) {
          const [a, b] = [on(from, x, rise, base, (i - 1) / 24), on(from, x, rise, base, i / 24)];
          long += Math.hypot(b[0] - a[0], b[1] - a[1]);
        }
        return { n, d: `M${f(from)} ${f(base)}C${f(from)} ${f(top)} ${f(x)} ${f(top)} ${f(x)} ${f(base)}`, long, x, rise };
      })
      .sort((a, b) => b.rise - a.rise),
  };
}

/** The arc nearest a touch, or null when it was near none. Where they all start, that's nobody's. */
export function arcAt({ arcs, from, base }: Arcs, x: number, y: number, within: number): number | null {
  let best: { n: number; off: number } | null = null;
  for (const a of arcs) {
    for (let i = 4; i <= 24; i++) {
      const [px, py] = on(from, a.x, a.rise, base, i / 24);
      const off = Math.hypot(px - x, Math.min(py, base) - Math.min(y, base));
      if (!best || off < best.off) best = { n: a.n, off };
    }
  }
  return best && best.off <= within ? best.n : null;
}

/** Where two names go under their places, side by side when they'd be on each other. The middle of each. */
export function namesUnder(names: ReadonlyArray<{ text: string; x: number }>, size: number, wide: number): number[] {
  const gap = 12;
  const all = names.map(({ text, x }) => {
    const half = nameWide(text, size) / 2;
    return { x, half, at: Math.min(Math.max(x, half), wide - half) };
  });
  const [a, b] = [...all].sort((p, q) => p.x - q.x);
  if (a && b) {
    const short = a.half + b.half + gap - (b.at - a.at);
    if (short > 0) {
      a.at = Math.min(Math.max(a.at - short / 2, a.half), wide - a.half - b.half * 2 - gap);
      b.at = a.at + a.half + b.half + gap;
    }
  }
  return all.map((p) => p.at);
}
