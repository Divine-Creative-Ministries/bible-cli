/**
 * The fan as a PNG, drawn without a screen. A widget can show a picture but not
 * a path, and it has to be ready before anyone looks, so this does the drawing
 * itself: one measurement per dot, straight from the geometry in fan.ts.
 */
import { cursorBox, cuts, pages, R } from './fan';

export interface FanColors {
  /** "#rrggbb" */
  ink: string;
  cursor: string;
  /** how strongly the pages at rest, the lit ones and the brightest ones show, from 0 to 1 */
  dim: number;
  lit: number;
  bright: number;
}

const SHADES = 127; // for each of the two inks; the first entry is empty

/**
 * `lengths` runs from 0 to 1 for each book, Genesis first. `bright` lists the
 * books that stand out. The picture is twice as wide as it is tall.
 */
export function fanPicture(lengths: readonly number[], bright: ReadonlySet<number>, colors: FanColors, width: number): Uint8Array {
  const height = width / 2;
  const k = R / height; // view box units in one dot
  const { hole } = cuts.full;
  const bar = cursorBox('full');
  const sorted = [...pages.full].sort((a, b) => a.angle - b.angle);
  const rows = new Uint8Array(height * (width + 1)); // each row starts with its filter, 0
  const cover = (inside: number) => Math.min(1, Math.max(0, 0.5 + inside / k));
  for (let y = 0; y < height; y++) {
    const dy = R - (y + 0.5) * k;
    let next = sorted.length - 1; // angles only fall as x grows
    for (let x = 0; x < width; x++) {
      const px = (x + 0.5) * k;
      const dx = px - R;
      const at = y * (width + 1) + 1 + x;
      const q = Math.sqrt(dx * dx + dy * dy);
      if (q > R + k) continue;
      const inBar = Math.min(cover(Math.min(px - bar.x, bar.x + bar.width - px)), cover(Math.min((y + 0.5) * k - bar.y, bar.y + bar.height - (y + 0.5) * k)));
      if (inBar > 0) {
        rows[at] = SHADES + Math.round(inBar * SHADES);
        continue;
      }
      if (q < hole - k) continue;
      const angle = Math.atan2(dy, dx);
      while (next > 0 && Math.abs(sorted[next - 1]!.angle - angle) < Math.abs(sorted[next]!.angle - angle)) next--;
      while (next < sorted.length - 1 && Math.abs(sorted[next + 1]!.angle - angle) < Math.abs(sorted[next]!.angle - angle)) next++;
      const page = sorted[next]!;
      const across = cover((page.wide / 2 - Math.abs(page.angle - angle)) * q);
      if (!across) continue;
      const long = lengths[page.book - 1] ?? 0;
      const whole = Math.min(cover(q - hole), cover(R - q));
      const tip = long > 0 ? cover(hole + 11 + (R - hole - 11) * long - q) : 0;
      const strength = colors.dim * (1 - tip) + (bright.has(page.book) ? colors.bright : colors.lit) * tip;
      rows[at] = Math.round(across * whole * strength * SHADES);
    }
  }
  return png(width, height, rows, colors);
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function png(width: number, height: number, rows: Uint8Array, { ink, cursor }: FanColors): Uint8Array {
  const palette = new Uint8Array((2 * SHADES + 1) * 3);
  const alpha = new Uint8Array(2 * SHADES + 1);
  for (const [color, from] of [[rgb(ink), 0], [rgb(cursor), SHADES]] as const) {
    for (let i = 1; i <= SHADES; i++) {
      palette.set(color, (from + i) * 3);
      alpha[from + i] = Math.round((i / SHADES) * 255);
    }
  }
  const head = new Uint8Array(13);
  const view = new DataView(head.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  head.set([8, 3, 0, 0, 0], 8); // a byte per dot, each one a place in the palette
  return join([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', head), chunk('PLTE', palette), chunk('tRNS', alpha), chunk('IDAT', zlib(rows)), chunk('IEND', new Uint8Array(0))]);
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(name: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 4; i < data.length + 8; i++) c = CRC[(c ^ out[i]!) & 255]! ^ (c >>> 8);
  view.setUint32(data.length + 8, (c ^ 0xffffffff) >>> 0);
  return out;
}

/** Stored as it is, without squeezing: a picture this size isn't worth a compressor. */
function zlib(data: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [Uint8Array.of(0x78, 0x01)];
  for (let i = 0; i < data.length; i += 65_535) {
    const block = data.subarray(i, i + 65_535);
    const last = i + 65_535 >= data.length ? 1 : 0;
    parts.push(Uint8Array.of(last, block.length & 255, block.length >> 8, ~block.length & 255, (~block.length >> 8) & 255), block);
  }
  let a = 1;
  let b = 0;
  for (let i = 0; i < data.length; ) {
    // small enough steps that the sums can't overflow
    for (const end = Math.min(i + 3800, data.length); i < end; i++) {
      a += data[i]!;
      b += a;
    }
    a %= 65_521;
    b %= 65_521;
  }
  const sum = new Uint8Array(4);
  new DataView(sum.buffer).setUint32(0, ((b << 16) | a) >>> 0);
  parts.push(sum);
  return join(parts);
}
