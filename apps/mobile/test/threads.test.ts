import { describe, expect, it } from 'vitest';
import { BOOKS, makeVerseId } from '@divine-creative-ministries/bible-core';
import { pages, R } from '@/lib/fan';
import { frameFor, rimAngle, threadAt, threadBox, threadFoot, threadsPath, threadTo, type Thread } from '@/lib/threads';

const v = makeVerseId;
const JOHN = v(43, 1, 1);
const to = (from: number, start: number, votes = 10) => threadTo(from, { start, end: start, votes });
/** a point part way along, in view box units */
const along = (t: Thread, part: number) => ({ x: R + t.cx + Math.cos(t.from + t.sweep * part) * t.r, y: R - t.cy - Math.sin(t.from + t.sweep * part) * t.r });
const fromMiddle = (p: { x: number; y: number }) => ({ q: Math.hypot(p.x - R, R - p.y), angle: Math.atan2(R - p.y, p.x - R) });

describe('threads over the fan', () => {
  it('leave from one verse’s page and land on the other’s, just off the rim', () => {
    for (const { bookNum, chapters } of BOOKS) {
      const there = v(bookNum, chapters, 1);
      const t = to(JOHN, there);
      const a = fromMiddle(along(t, 0));
      const b = fromMiddle(threadFoot(t));
      expect(a.q).toBeCloseTo(R + 9, 0);
      expect(b.q).toBeCloseTo(R + 9, 0);
      expect(Math.abs(a.angle - rimAngle(JOHN))).toBeLessThan(0.01);
      expect(Math.abs(b.angle - rimAngle(there))).toBeLessThan(0.01);
      expect(Math.abs(b.angle - pages.full[bookNum - 1]!.angle)).toBeLessThan(pages.full[bookNum - 1]!.wide);
    }
  });

  it('never cross the fan or leave the picture, wherever they run', () => {
    const ends = BOOKS.flatMap((b) => [v(b.bookNum, 1, 1), v(b.bookNum, b.chapters, 1)]);
    const points = ends.flatMap((a) => ends.flatMap((b) => Array.from({ length: 17 }, (_, i) => along(to(a, b), i / 16))));
    const least = (of: (p: { x: number; y: number }) => number) => points.reduce((low, p) => Math.min(low, of(p)), Infinity);
    expect(points.every((p) => Number.isFinite(p.x + p.y))).toBe(true);
    expect(least((p) => fromMiddle(p).q)).toBeGreaterThan(R + 7);
    expect(least((p) => p.x)).toBeGreaterThan(threadBox.x);
    expect(least((p) => -p.x)).toBeGreaterThan(-threadBox.x - threadBox.width);
    expect(least((p) => p.y)).toBeGreaterThan(threadBox.y);
    // and the picture is no bigger than the longest of them needs
    expect(least((p) => p.x)).toBeLessThan(threadBox.x + 40);
    expect(least((p) => p.y)).toBeLessThan(threadBox.y + 10);
  });

  it('get a frame that holds them and the whole fan, and no more', () => {
    for (const set of [[], [to(JOHN, v(43, 3, 19))], [to(JOHN, v(1, 1, 1)), to(JOHN, v(66, 22, 5))], [to(v(1, 1, 1), v(66, 22, 5))]]) {
      const f = frameFor(set);
      const inside = (p: { x: number; y: number }) => p.x > f.x && p.x < f.x + f.width && p.y > f.y;
      expect(f.x).toBeLessThan(0);
      expect(f.y + f.height).toBeGreaterThanOrEqual(R);
      expect(set.every((t) => [0.1, 0.25, 0.5, 0.75, 0.9].every((part) => inside(along(t, part))))).toBe(true);
      expect(f.width).toBeLessThanOrEqual(threadBox.width + 16);
    }
    expect(frameFor([to(JOHN, v(43, 3, 19))]).width).toBeLessThan(340);
  });

  it('are found under a finger anywhere along the way', () => {
    const threads = [to(JOHN, v(1, 1, 1)), to(JOHN, v(19, 33, 6)), to(JOHN, v(66, 19, 13)), to(JOHN, v(43, 17, 5))];
    threads.forEach((t, i) => {
      const p = along(t, 0.5);
      expect(threadAt(threads, p.x + 2, p.y + 2, 20)).toBe(i);
    });
    expect(threadAt(threads, threadBox.x + 5, threadBox.y + 5, 20)).toBeNull();
  });

  it('answer to the page they lead to, the strongest first', () => {
    const threads = [to(JOHN, v(19, 33, 6), 90), to(JOHN, v(1, 1, 1), 50), to(JOHN, v(19, 90, 2), 5)];
    const { angle } = pages.full[18]!;
    expect(threadAt(threads, R + Math.cos(angle) * 100, R - Math.sin(angle) * 100, 20)).toBe(0);
    expect(threadAt(threads, 2, 148, 20)).toBe(1);
  });

  it('draw out from the verse a little at a time', () => {
    const t = to(JOHN, v(1, 1, 1));
    expect(threadsPath([t], 0)).toBe('M0 0');
    const start = /^M(\S+ \S+)A/.exec(threadsPath([t], 0.3))![1];
    expect(/^M(\S+ \S+)A/.exec(threadsPath([t], 1))![1]).toBe(start);
    expect(threadsPath([t], 0.3)).toMatch(/ 0 0 0 /);
    expect(threadsPath([t], 1)).toMatch(/ 0 1 0 /);
    // toward Revelation it runs the other way
    expect(threadsPath([to(JOHN, v(66, 1, 1))], 1)).toMatch(/ 0 1 1 /);
  });
});
