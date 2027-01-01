/** A square code for a phone's camera, two rows to a line. Always dark on light: some cameras can't read the other way round. */
import { encode } from 'uqr';
import { getDepth, sgr } from './color.ts';

export function qr(text: string): { lines: string[]; width: number } | null {
  if (getDepth() === 'none') return null;
  const { data, size } = encode(text, { ecc: 'L', border: 2 });
  const [paper, ink] = [[243, 236, 221], [18, 19, 28]] as const;
  const lines: string[] = [];
  for (let y = 0; y < size; y += 2) {
    let line = sgr({ fg: ink, bg: paper });
    for (let x = 0; x < size; x++) {
      const top = data[y]![x];
      const low = data[y + 1]?.[x] ?? false;
      line += top && low ? '█' : top ? '▀' : low ? '▄' : ' ';
    }
    lines.push(`${line}\x1b[0m`);
  }
  return { lines, width: size };
}
