/**
 * Cross-references as threads over the fan. Each one leaves its book's page at
 * the rim, swings out over the top, and comes down on the page it leads to.
 *
 * Every thread is part of a circle. Its center sits halfway round between the
 * two pages, and rises further off the rim the further apart they are: close
 * neighbors make a small loop, and Genesis to Revelation goes over everything.
 */
import { byBookNum, splitVerseId } from '@divine-creative-ministries/bible-core';
import { cuts, pages, R } from './fan.ts';

/** Threads start just off the rim, so the pages stay whole. */
const RIM = R + 9;
/** how far the middle of the longest thread's circle stands off the fan's flat side, in rims */
const LIFT = 1.1;
/** the smallest loop, for two places in the same book */
const LOOP = 11;

/** The circle for two pages this far apart (half the angle between them): how far out its middle is, and how big it is. */
function circle(half: number) {
  const chord = Math.sin(half);
  const lift = LIFT * chord * chord;
  return { out: Math.cos(half) + lift, r: Math.hypot(chord, lift) };
}

/** Room for the longest threads. The fan keeps the place it has in fan.ts, so its paths work here as they are. */
export const threadBox = (() => {
  let side = 0;
  let top = 0;
  for (let i = 0; i <= 90; i++) {
    const half = (i * Math.PI) / 180;
    const { out, r } = circle(half);
    side = Math.max(side, out * Math.cos(half) + r); // leaning all the way over, one foot on the flat side
    top = Math.max(top, out + r);
  }
  const reach = Math.ceil(side * RIM) + 3;
  const height = Math.ceil(top * RIM) + 3;
  return { x: R - reach, y: R - height, width: 2 * reach, height: height + 3 };
})();

/**
 * The part of that room a set of threads needs, always with the whole fan in the
 * middle. A few short ones get a bigger fan; a chapter's worth gets the lot.
 */
export function frameFor(threads: readonly Thread[]): { x: number; y: number; width: number; height: number } {
  let side = R + 14;
  let top = 40;
  for (const t of threads) {
    for (let i = 1; i < 24; i++) {
      const w = t.from + (t.sweep * i) / 24;
      side = Math.max(side, Math.abs(t.cx + Math.cos(w) * t.r) + 8);
      top = Math.max(top, t.cy + Math.sin(w) * t.r - R + 10);
    }
  }
  return { x: R - side, y: -top, width: 2 * side, height: R + top + 3 };
}

export interface Thread {
  /** where it leads */
  start: number;
  end: number;
  book: number;
  votes: number;
  /** its circle, with y pointing up from the middle of the fan's flat side */
  cx: number;
  cy: number;
  r: number;
  /** the angle on that circle where it leaves, and how far round it goes: more than 0 runs toward Genesis */
  from: number;
  sweep: number;
}

/** Where a verse stands on the rim. Chapters share out their book's page from left to right, the way you'd read them. */
export function rimAngle(verse: number): number {
  const { bookNum, chapter } = splitVerseId(verse);
  const page = pages.full[bookNum - 1]!;
  const through = (Math.max(1, chapter) - 0.5) / (byBookNum.get(bookNum)?.chapters ?? 1);
  return page.angle + page.wide / 2 - page.wide * through;
}

export function threadTo(from: number, ref: { start: number; end: number; votes: number }): Thread {
  const a = rimAngle(from);
  const b = rimAngle(ref.start);
  const book = Math.floor(ref.start / 1e6);
  // a loop back to the same chapter still needs two feet to stand on
  const half = Math.max(0.004, Math.abs(b - a) / 2);
  const toward = b > a ? 1 : b < a ? -1 : ref.start > from ? -1 : 1;
  const chord = RIM * Math.sin(half);
  // within a book the loops grow with the distance, so they nest instead of lying on top of each other
  const least = book === Math.floor(from / 1e6) ? LOOP + 17 * Math.min(1, half / (pages.full[book - 1]!.wide / 2)) : LOOP;
  const r = Math.max(circle(half).r * RIM, least);
  const out = RIM * Math.cos(half) + Math.sqrt(r * r - chord * chord);
  const middle = a + toward * half;
  const cx = Math.cos(middle) * out;
  const cy = Math.sin(middle) * out;
  const leaves = Math.atan2(RIM * Math.sin(a) - cy, RIM * Math.cos(a) - cx);
  const sweep = toward * (2 * Math.PI - 2 * Math.asin(Math.min(1, chord / r)));
  return { ...ref, book, cx, cy, r, from: leaves, sweep };
}

/** A set of threads as one path, drawn out as far as `t` (0 to 1). Runs on the UI thread, once per frame. */
export function threadsPath(threads: readonly Pick<Thread, 'cx' | 'cy' | 'r' | 'from' | 'sweep'>[], t: number): string {
  'worklet';
  if (t <= 0) return 'M0 0';
  let d = '';
  for (const th of threads) {
    const to = th.from + th.sweep * t;
    const at = (w: number) => Math.round((R + th.cx + Math.cos(w) * th.r) * 10) / 10 + ' ' + Math.round((R - th.cy - Math.sin(w) * th.r) * 10) / 10;
    const r = Math.round(th.r * 10) / 10;
    // up is minus on screen, so running toward Genesis is counterclockwise there: flag 0
    d += 'M' + at(th.from) + 'A' + r + ' ' + r + ' 0 ' + (Math.abs(th.sweep * t) > Math.PI ? 1 : 0) + ' ' + (th.sweep > 0 ? 0 : 1) + ' ' + at(to);
  }
  return d;
}

/** Where a thread comes down, in view box units. */
export const threadFoot = (t: Thread) => ({ x: R + t.cx + Math.cos(t.from + t.sweep) * t.r, y: R - t.cy - Math.sin(t.from + t.sweep) * t.r });

/**
 * The thread nearest a finger, in view box units. On the fan itself it's the
 * strongest one that leads to the page under the finger, or to the closest page
 * with any. `threads` runs from strongest to weakest.
 */
export function threadAt(threads: readonly Thread[], x: number, y: number, reach: number): number | null {
  const dx = x - R;
  const dy = R - y;
  if (Math.hypot(dx, dy) < R + 4) {
    if (Math.hypot(dx, dy) < cuts.full.hole * 0.6) return null;
    const angle = Math.atan2(Math.max(0, dy), dx);
    let best: number | null = null;
    let least = 0.12;
    threads.forEach((t, i) => {
      const off = Math.abs(pages.full[t.book - 1]!.angle - angle);
      if (off < least - 1e-9) {
        least = off;
        best = i;
      }
    });
    return best;
  }
  let best: number | null = null;
  let least = reach;
  threads.forEach((t, i) => {
    const px = dx - t.cx;
    const py = dy - t.cy;
    // how far round the thread the finger is, going the way the thread goes
    const round = (((Math.atan2(py, px) - t.from) * Math.sign(t.sweep)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    if (round > Math.abs(t.sweep)) return;
    const off = Math.abs(Math.hypot(px, py) - t.r);
    if (off < least - 1e-9) {
      least = off;
      best = i;
    }
  });
  return best;
}
