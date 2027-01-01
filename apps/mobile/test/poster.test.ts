import { describe, expect, it } from 'vitest';
import { balance, fill, fitting, LOOK_IDS, partsOf, pictureName, setType, shapesFor, type Measured } from '@bible-cli/open-light/poster';

/** every letter one unit wide, so widths can be checked by eye */
const plain = (text: string): Measured => {
  const words = text.split(' ');
  return { words, widths: words.map((w) => w.length), space: 1 };
};
const lamp = plain('Your word is a lamp to my feet and a light to my path.');

describe('setting a verse in a box', () => {
  it('never loses, repeats or reorders a word', () => {
    for (const room of [6, 9, 14, 23, 60]) {
      expect(fill(lamp, room)!.join(' ')).toBe(lamp.words.join(' '));
      expect(balance(lamp, room)!.join(' ')).toBe(lamp.words.join(' '));
    }
  });

  it('keeps every line inside the box', () => {
    for (const room of [6, 9, 14, 23]) for (const line of balance(lamp, room)!) expect(line.length).toBeLessThanOrEqual(room);
  });

  it('gives up on a word wider than the box', () => {
    expect(fill(plain('Maher-shalal-hash-baz'), 10)).toBeNull();
  });

  it('evens the lines out without adding one', () => {
    // greedy leaves "path." alone at the end
    const greedy = fill(lamp, 48)!;
    expect(greedy).toHaveLength(2);
    expect(greedy[1]).toBe('path.');
    const even = balance(lamp, 48)!;
    expect(even).toHaveLength(2);
    expect(Math.abs(even[0]!.length - even[1]!.length)).toBeLessThan(8);
  });

  it('uses the biggest type that fits, and says when none does', () => {
    const box = { width: 100, height: 40, max: 12, min: 1, leading: 1.2 };
    const s = setType(lamp, box)!;
    expect(s.lines.length * s.size * box.leading).toBeLessThanOrEqual(box.height);
    const bigger = s.size / 0.96;
    const more = fill(lamp, box.width / bigger);
    expect(bigger > box.max || !more || more.length * bigger * box.leading > box.height).toBe(true);
    expect(setType(lamp, { ...box, height: 1 })).toBeNull();
  });
});

describe('how much of a selection goes on a poster', () => {
  const shapes = shapesFor(19.5 / 9);
  /** letters about as wide as they are in a typeface */
  const real = (text: string): Measured => ({ words: text.split(' '), widths: text.split(' ').map((w) => w.length * 0.5), space: 0.25 });
  const verse = 'Remain in Me, and I will remain in you. Just as no branch can bear fruit by itself unless it remains in the vine, neither can you.';
  const cuts = (n: number, one = verse) => Array.from({ length: n }, (_, i) => ({ verses: n - i, text: Array.from({ length: n - i }, () => one).join(' ') }));

  it('is all of it when that fits, and otherwise as many verses as do', () => {
    expect(fitting(cuts(1), real, 'compass', shapes.post).chosen!.words.verses).toBe(1);
    const { chosen, next } = fitting(cuts(12), real, 'compass', shapes.square);
    expect(next).toBeNull();
    expect(chosen!.words.verses).toBeGreaterThan(1);
    expect(chosen!.words.verses).toBeLessThan(12);
  });
  it('asks for a measure only when it needs one', () => {
    const known = new Map<string, Measured>();
    const all = cuts(12);
    let asked = 0;
    for (;;) {
      const { chosen, next } = fitting(all, (t) => known.get(t), 'literata', shapes.post);
      if (chosen) break;
      known.set(next!, real(next!));
      asked++;
    }
    expect(asked).toBeLessThan(12);
  });
  it('is never nothing: the longest verse there is gets smaller letters', () => {
    const long = cuts(1, Array.from({ length: 90 }, () => 'provinces').join(' '));
    for (const shape of Object.values(shapes)) for (const face of ['compass', 'literata'] as const) {
      const { chosen } = fitting(long, real, face, shape);
      expect(chosen!.setting.lines.join(' ')).toBe(long[0]!.text);
    }
  });
});

describe('where things go on a poster', () => {
  it('has land down to its bottom edge and sky up to its top, whatever its shape and light', () => {
    for (const shape of Object.values(shapesFor(2.2))) for (const id of LOOK_IDS) {
      const at = partsOf(id, 'compass', shape, 1080, null);
      if (!at.light) continue;
      expect(at.sky!.y).toBeLessThanOrEqual(0);
      expect(at.sky!.y + at.sky!.height).toBeGreaterThanOrEqual(at.hills!.y + at.hills!.height * 0.475);
      expect(at.hills!.y + at.hills!.height).toBeGreaterThanOrEqual(at.height - 0.01);
      expect(at.hills!.x).toBeLessThanOrEqual(0);
      const shares = at.dusk!.stops.map(([share]) => share);
      expect(shares).toEqual([...shares].sort((a, b) => a - b));
    }
  });
  it('is a file with the passage for its name', () => {
    expect(pictureName('John 15:4–5, 7 BSB')).toBe('John 15.4–5, 7 BSB.png');
  });
});
