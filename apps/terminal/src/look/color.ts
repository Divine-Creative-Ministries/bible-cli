/**
 * Open Light in a terminal. Printed output sits on whatever background the
 * person chose, so it uses their own text color and adds as little as it can.
 * Full-screen views paint their own page.
 *
 * The brand's rule holds here too: gold is only ever ink on night. On a light
 * terminal the marks turn amber and references go bold instead.
 */
import { colorOn, type Hue } from '@bible-cli/open-light/hues';

export type Rgb = readonly [number, number, number];
const hex = (s: string): Rgb => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as unknown as Rgb;

export type Depth = 'none' | '256' | 'full';
export function colorDepth(env = process.env, tty = !!process.stdout.isTTY): Depth {
  if (env.NO_COLOR || env.TERM === 'dumb') return 'none';
  if (env.FORCE_COLOR === '0') return 'none';
  if (!tty && !env.FORCE_COLOR) return 'none';
  if (env.FORCE_COLOR === '3' || /truecolor|24bit/i.test(env.COLORTERM ?? '') || env.WT_SESSION || env.TERM_PROGRAM === 'iTerm.app') return 'full';
  return '256';
}
let depth: Depth = colorDepth();
export const setDepth = (d: Depth) => void (depth = d);
export const getDepth = () => depth;

/** The nearest of the 256 colors every terminal has. */
export function to256([r, g, b]: Rgb): number {
  const steps = [0, 95, 135, 175, 215, 255];
  const near = (v: number) => steps.reduce((best, s, i) => (Math.abs(s - v) < Math.abs(steps[best]! - v) ? i : best), 0);
  const [ri, gi, bi] = [near(r), near(g), near(b)];
  const far = (x: number, y: number, z: number) => (x - r) ** 2 + (y - g) ** 2 + (z - b) ** 2;
  const gray = Math.max(0, Math.min(23, Math.round(((r + g + b) / 3 - 8) / 10)));
  const level = 8 + gray * 10;
  return far(level, level, level) < far(steps[ri]!, steps[gi]!, steps[bi]!) ? 232 + gray : 16 + 36 * ri + 6 * gi + bi;
}

export interface Style {
  fg?: Rgb;
  bg?: Rgb;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** swap ink and page: how things stand out when there's no color */
  swap?: boolean;
}
const memo = new Map<string, string>();
/** The codes for a style, starting from nothing. */
export function sgr(s: Style): string {
  const key = `${depth}|${s.fg ?? ''}|${s.bg ?? ''}|${+!!s.bold}${+!!s.dim}${+!!s.italic}${+!!s.underline}${+!!s.swap}`;
  let out = memo.get(key);
  if (out === undefined) {
    const paint = (c: Rgb, on: 38 | 48) => (depth === 'full' ? `${on};2;${c.join(';')}` : `${on};5;${to256(c)}`);
    const parts = ['0'];
    if (s.bold) parts.push('1');
    if (s.dim) parts.push('2');
    if (s.italic) parts.push('3');
    if (s.underline) parts.push('4');
    if (s.swap) parts.push('7');
    if (s.fg && depth !== 'none') parts.push(paint(s.fg, 38));
    if (s.bg && depth !== 'none') parts.push(paint(s.bg, 48));
    memo.set(key, (out = `\x1b[${parts.join(';')}m`));
  }
  return out;
}
/** Text in a style, for printing. Plain when there's no color to be had. */
export const styled = (text: string, s: Style): string => (depth === 'none' || !text ? text : `${sgr(s)}${text}\x1b[0m`);

const gold = hex('#f4b13e');
const amber = hex('#c97a14');
const night = hex('#12131c');
const linen = hex('#f3ecdd');

/** For printed output. `light` when the terminal's own page is pale. */
export const inks = (light: boolean) => ({
  bold: { bold: true } as Style,
  dim: { dim: true } as Style,
  /** references and things to type */
  ref: (light ? { bold: true } : { fg: gold }) as Style,
  /** drawings: the logo, the bars */
  mark: { fg: light ? amber : gold } as Style,
  /** the one part of a drawing that isn't gold */
  needle: (light ? { bold: true } : { fg: linen }) as Style,
  bad: { fg: hex(light ? '#9c2f1b' : '#e98b70') } as Style,
});
export type Inks = ReturnType<typeof inks>;

export interface Page {
  /** which light it's in, for the colors of your highlights */
  light: 'dark' | 'light';
  bg: Rgb;
  /** panels and the line of keys */
  raised: Rgb;
  ink: Rgb;
  soft: Rgb;
  /** lines between things */
  line: Rgb;
  /** ink for references, on `bg` */
  ref: Rgb;
  /** the bar across the top, and the word you're on */
  held: { bg: Rgb; ink: Rgb };
  bad: Rgb;
}
/** A highlight's color by itself. */
export const inkOf = (h: Hue): Rgb => hex(colorOn('swatch', h));
/** A highlight's color behind the words on a page. */
export const behind = (p: Page, h: Hue): Rgb => hex(colorOn(p.light, h));
/** Full-screen views. The dark one is the concept art's window. */
export const PAGES: Record<'dark' | 'light', Page> = {
  dark: {
    light: 'dark',
    bg: hex('#17181f'),
    raised: hex('#1f2230'),
    ink: linen,
    soft: hex('#a7a39c'),
    line: hex('#44454b'),
    ref: gold,
    held: { bg: gold, ink: night },
    bad: hex('#e98b70'),
  },
  light: {
    light: 'light',
    bg: linen,
    raised: hex('#e9e0cd'),
    ink: night,
    soft: hex('#5f5c57'),
    line: hex('#c9c0ae'),
    ref: hex('#7a4a06'),
    held: { bg: gold, ink: night },
    bad: hex('#9c2f1b'),
  },
};
