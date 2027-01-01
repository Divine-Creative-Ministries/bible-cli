/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { cuts, pages, R } from '@/lib/fan';
import { fanPicture } from '@/lib/fanPicture';

const { inflateSync, crc32 } = process.getBuiltinModule('node:zlib');

/** Reads a picture back the way any decoder would, checking every sum on the way. */
function decode(png: Uint8Array) {
  const file = Buffer.from(png);
  expect([...file.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks: Record<string, Buffer> = {};
  for (let at = 8; at < file.length; ) {
    const size = file.readUInt32BE(at);
    expect(file.readUInt32BE(at + 8 + size)).toBe(crc32(file.subarray(at + 4, at + 8 + size)));
    chunks[file.toString('latin1', at + 4, at + 8)] = file.subarray(at + 8, at + 8 + size);
    at += size + 12;
  }
  const width = chunks.IHDR!.readUInt32BE(0);
  const height = chunks.IHDR!.readUInt32BE(4);
  const rows = inflateSync(chunks.IDAT!); // throws when the checksum is wrong
  expect(rows.length).toBe(height * (width + 1));
  const dot = (x: number, y: number) => {
    const i = rows[Math.floor(y) * (width + 1) + 1 + Math.floor(x)]!;
    return { color: `#${chunks.PLTE!.toString('hex', i * 3, i * 3 + 3)}`, alpha: chunks.tRNS![i]! / 255 };
  };
  return { width, height, dot };
}

const COLORS = { ink: '#f4b13e', cursor: '#f3ecdd', dim: 0.2, lit: 0.6, bright: 1 };
const lengths = new Array<number>(66).fill(0);
lengths[0] = 1; // Genesis, the whole page
lengths[65] = 0.5; // Revelation, half of it

describe('the fan as a picture', () => {
  const { width, height, dot } = decode(fanPicture(lengths, new Set([1]), COLORS, 540));
  /** the dot at a distance out along a book's page */
  const on = (book: number, out: number) => {
    const { angle } = pages.full[book - 1]!;
    const k = width / (2 * R);
    return dot((R + Math.cos(angle) * out) * k, (R - Math.sin(angle) * out) * k);
  };

  it('is a PNG any phone can open', () => expect([width, height]).toEqual([540, 270]));

  it('lights each book’s page as far as it goes', () => {
    expect(on(1, 140)).toEqual({ color: COLORS.ink, alpha: 1 });
    expect(on(66, 60).alpha).toBeCloseTo(0.6, 1);
    expect(on(66, 140).alpha).toBeCloseTo(0.2, 1);
    expect(on(43, 100).alpha).toBeCloseTo(0.2, 1);
  });

  it('leaves the middle, the corners and the gaps between pages empty', () => {
    expect(on(1, cuts.full.hole - 6).alpha).toBe(0);
    expect(dot(2, 2).alpha).toBe(0);
    const [a, b] = [pages.full[60]!, pages.full[61]!];
    const between = (a.angle + b.angle) / 2;
    expect(dot(((R + Math.cos(between) * 145) * width) / 300, ((R - Math.sin(between) * 145) * width) / 300).alpha).toBeLessThan(0.05);
  });

  it('stands the cursor where the Testaments meet', () => {
    expect(dot(270, 20)).toEqual({ color: COLORS.cursor, alpha: 1 });
    expect(dot(270, 230).alpha).toBe(0);
  });
});
