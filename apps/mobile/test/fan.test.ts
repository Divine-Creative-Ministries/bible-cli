import { describe, expect, it } from 'vitest';
import { angleOf, atRest, between, bookAt, bookIn, R, spread, voiceReach, type Spread } from '@/lib/fan';

const deg = (a: number) => (a * 180) / Math.PI;
const BOOKS = Array.from({ length: 66 }, (_, i) => i + 1);
/** each page's two edges, from the Genesis side to the Revelation side */
const edges = (s: Spread) => BOOKS.flatMap((b) => [s.angle[b - 1]! + s.wide[b - 1]! / 2, s.angle[b - 1]! - s.wide[b - 1]! / 2]);

describe('the fan spread open around a book', () => {
  it('stays a whole fan: every page in order, none over another, flat edge to flat edge', () => {
    for (const book of BOOKS) {
      const all = edges(spread(book));
      expect(all[0]).toBeCloseTo(Math.PI);
      expect(all.at(-1)).toBeCloseTo(0);
      for (let i = 1; i < all.length; i++) expect(all[i], `${book}: edge ${i}`).toBeLessThan(all[i - 1]!);
    }
  });

  it('opens the book and three on either side wide enough to read, and keeps the rest wide enough to see', () => {
    for (const book of BOOKS) {
      const s = spread(book);
      for (const b of BOOKS) {
        if (Math.abs(b - book) <= 3) expect(deg(s.wide[b - 1]!)).toBeGreaterThan(6);
        else expect(s.wide[b - 1]!).toBeGreaterThanOrEqual(atRest.wide[b - 1]! / 2 - 1e-9);
      }
    }
  });

  it('keeps the book under your thumb, except near the ends where the pages between need the room', () => {
    for (const book of BOOKS) {
      const s = spread(book);
      const moved = Math.abs(s.angle[book - 1]! - atRest.angle[book - 1]!);
      // Song of Solomon to 2 Thessalonians: still on the same page. Further out, never more than three pages over.
      const pages = moved / (s.wide[book - 1]! + 0.02);
      expect(pages, String(book)).toBeLessThan(book >= 22 && book <= 53 ? 0.5 : 3);
    }
  });

  it('leans the cursor with the pages, always between Malachi and Matthew', () => {
    for (const book of BOOKS) {
      const { angle, cursor } = spread(book);
      expect(cursor).toBeLessThan(angle[38]!);
      expect(cursor).toBeGreaterThan(angle[39]!);
    }
  });

  it('moves smoothly between the two, and ends exactly there', () => {
    const open = spread(23);
    expect(between(atRest, open, 1)).toBe(open);
    expect(between(atRest, open, 0)).toEqual(atRest);
    expect(between(atRest, open, 0.5).angle[22]).toBeCloseTo((atRest.angle[22]! + open.angle[22]!) / 2);
  });
});

describe('the page under a thumb', () => {
  it('is the same one as ever while the fan is at rest', () => {
    for (let x = 0; x <= 300; x += 3) for (let y = 0; y < 150; y += 3) if (Math.hypot(x - R, y - R) > 40) expect(Math.abs(bookIn(atRest, angleOf(x, y)) - bookAt(x, y))).toBeLessThanOrEqual(x > 140 && x < 160 ? 1 : 0);
  });

  it('is the page you see, when the fan is open', () => {
    for (const book of BOOKS) for (const b of BOOKS) expect(bookIn(spread(book), spread(book).angle[b - 1]!)).toBe(b);
  });

  it('is the first or last book past either end of the fan', () => {
    expect(bookIn(atRest, angleOf(10, 190))).toBe(1);
    expect(bookIn(atRest, angleOf(290, 190))).toBe(66);
    expect(bookIn(spread(4), angleOf(10, 190))).toBe(1);
  });

  // held where the book was, and turned as far as the page went, a thumb still reaches every book near it
  it('can slide to every open page from where the thumb was', () => {
    for (const book of BOOKS) {
      const s = spread(book);
      const thumb = atRest.angle[book - 1]!;
      const turn = s.angle[book - 1]! - thumb;
      for (let b = Math.max(1, book - 3); b <= Math.min(66, book + 3); b++) {
        const to = s.angle[b - 1]! - turn;
        expect(bookIn(s, to + turn)).toBe(b);
        // no further than a thumb can go below the flat side
        expect(deg(to)).toBeLessThan(180 + 25);
        expect(deg(to)).toBeGreaterThan(-25);
      }
    }
  });
});

describe('the fan while someone speaks', () => {
  it('has the newest sound in the middle, and sends the rest out to both sides', () => {
    const reach = voiceReach([0.2, 0.5, 0.9]);
    expect(reach).toHaveLength(66);
    // Malachi and Matthew stand at the middle
    expect([reach[38], reach[37], reach[36]]).toEqual([0.9, 0.5, 0.2]);
    expect([reach[39], reach[40], reach[41]]).toEqual([0.9, 0.5, 0.2]);
    expect(reach.filter((r) => r > 0)).toHaveLength(6);
  });

  it('shows nothing before the first sound, and a short page for silence', () => {
    expect(voiceReach([]).every((r) => r === 0)).toBe(true);
    expect(voiceReach([0])[38]).toBeGreaterThan(0);
    expect(voiceReach([0])[38]).toBeLessThan(0.1);
  });

  it('lets go of what went over the end', () => {
    const reach = voiceReach(Array.from({ length: 200 }, (_, i) => i / 200));
    expect(reach[0]).toBeCloseTo(161 / 200);
    expect(reach[65]).toBeCloseTo(173 / 200);
  });

  it('moves as one when motion is reduced', () => {
    expect(new Set(voiceReach([0, 0.1, 0.2, 0.3, 0.4, 0.5], true)).size).toBe(1);
    expect(voiceReach([0, 0.1, 0.2, 0.3, 0.4, 0.5], true)[0]).toBeCloseTo(0.3);
  });
});
