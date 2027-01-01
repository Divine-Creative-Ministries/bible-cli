/** The parts every full-screen view shares: the gold bar, the line of keys, and the panel at the side. */
import type { Page, Style } from '../look/color.ts';
import { fit, lines, width } from '../look/width.ts';
import type { Canvas } from './canvas.ts';

export function bar(c: Canvas, p: Page, title: string, parts: string[], right = ''): void {
  const { bg, ink } = p.held;
  c.fill(0, 0, c.width, 1, { bg, fg: ink });
  const tail = width(right) + 3 < c.width / 2 ? right : '';
  const end = c.width - (tail ? width(tail) + 3 : 1);
  let x = 2;
  x += c.put(x, 0, fit(title, end - x), { bg, fg: ink, bold: true });
  for (const t of parts.filter(Boolean)) {
    if (end - x - 3 < Math.min(width(t), 12)) break;
    x += 3;
    x += c.put(x, 0, fit(t, end - x), { bg, fg: ink });
  }
  if (tail) c.put(c.width - width(tail) - 2, 0, tail, { bg, fg: ink });
}

/** As many of these as fit, the most useful first. The last is the way out, so it's always there. */
export function keys(c: Canvas, p: Page, list: Array<[key: string, does: string]>, bg = p.bg): void {
  c.fill(0, c.height - 2, c.width, 1, { bg: p.bg, fg: p.line }, '─');
  keyRow(c, p, list, bg);
}
/** Without the line over them, for under something being typed. */
export function keyRow(c: Canvas, p: Page, list: Array<[key: string, does: string]>, bg: Page['bg']): void {
  const y = c.height - 1;
  c.fill(0, y, c.width, 1, { bg });
  const long = ([k, does]: [string, string]) => width(k) + 1 + width(does);
  const out = list.at(-1);
  const end = c.width - 1 - (out ? long(out) + 3 : 0);
  let fits = 0;
  for (let at = 2; fits < list.length - 1 && at + long(list[fits]!) <= end; fits++) at += long(list[fits]!) + 3;
  let x = 2;
  for (const [k, does] of [...list.slice(0, fits), ...(out ? [out] : [])]) {
    x += c.put(x, y, k, { bg, fg: p.ref, bold: true }) + 1;
    x += c.put(x, y, does, { bg, fg: p.soft }) + 3;
  }
}

export interface Piece {
  text: string;
  style?: Style;
  /** blank lines above it */
  above?: number;
}
/** Text down a column. Returns the line after the last one used. */
export function column(c: Canvas, x: number, y: number, room: number, bottom: number, base: Style, pieces: Piece[]): number {
  for (const { text, style, above = 0 } of pieces) {
    if (!text) continue;
    y += above;
    for (const l of lines(text, room)) {
      if (y >= bottom) return y;
      c.put(x, y++, text.slice(l.start, l.end).trimEnd(), { ...base, ...style }, room);
    }
  }
  return y;
}
