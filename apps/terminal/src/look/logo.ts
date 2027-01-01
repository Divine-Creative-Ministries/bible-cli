/** The 66-page fan as the terminal draws it: 17 dots by 8, two dots to a cell. */
import type { Rgb } from './color.ts';
import { getDepth, sgr } from './color.ts';

const DOTS = [
  '.......#A#.......',
  '...##..#A#..##...',
  '....##.#A#.##....',
  '#....#..A..#....#',
  '###...#.A.#...###',
  '..###...A...###..',
  '.................',
  '#####.......#####',
];
const WIDTH = 17;
export const LOGO_WIDTH = WIDTH;

/** Four lines. Half blocks put one dot in the top of a cell and one in the bottom. */
export function logo(gold: Rgb, needle: Rgb | null): string[] {
  const plain = getDepth() === 'none';
  const ink = (d: string) => (d === '#' ? gold : d === 'A' ? needle : undefined);
  const out: string[] = [];
  for (let y = 0; y < DOTS.length; y += 2) {
    let line = '';
    for (let x = 0; x < WIDTH; x++) {
      const top = DOTS[y]![x]!;
      const low = DOTS[y + 1]![x]!;
      const t = top !== '.';
      const l = low !== '.';
      const glyph = t && l ? (top === low || plain ? '█' : '▀') : t ? '▀' : l ? '▄' : ' ';
      if (plain || glyph === ' ') {
        line += glyph;
        continue;
      }
      const fg = ink(t ? top : low) ?? undefined;
      const bg = glyph === '▀' && l ? (ink(low) ?? undefined) : undefined;
      line += `${sgr({ fg, bg, bold: fg === undefined })}${glyph}\x1b[0m`;
    }
    out.push(line);
  }
  return out;
}
