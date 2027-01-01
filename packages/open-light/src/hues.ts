/**
 * The fan as a color wheel. Every page has a color of its own, from gold at
 * Genesis through scarlet, purple, blue and green to where it began, and each
 * color comes in four shades, lighter at the rim and deeper toward the middle.
 *
 * The app's own five stand where they fall along it, and everything between is
 * mixed from the two beside it. So a color you pick sits with the five on every
 * page: linen, lamp and night.
 */

import { cuts, pages, wedge } from './fan.ts';

/** A color on the wheel: which page, 1 to 66, and which shade, 0 to 3. The second shade is the color as it is. */
export interface Hue {
  page: number;
  shade: number;
}
export const SHADES = 4;
export const PLAIN = 1;

/** What a color is for: a dot or a bar by itself, or behind the words of a page in each of its three lights. */
export type Ground = 'swatch' | 'light' | 'sepia' | 'dark';

type Five = readonly [amber: string, rose: string, lilac: string, sky: string, sage: string];
/** The five in every light, in the order the wheel goes by them. The phone's tokens.ts has the same ones, and a test holds the two together. */
export const FIVE: Record<Ground, Five> = {
  swatch: ['#f4b13e', '#d9684a', '#9a7aa8', '#6f93b8', '#6fa08b'],
  light: ['#f4b13e', '#ef9a7d', '#c0a6cf', '#9dbbd6', '#9dbf9f'],
  sepia: ['#eea92f', '#e0896a', '#b89ab8', '#93b0c2', '#9db58a'],
  dark: ['#6a4a16', '#6b3326', '#4b3a5c', '#2c4560', '#2f4d40'],
};
export const FIVE_KEYS = ['amber', 'rose', 'lilac', 'sky', 'sage'] as const;
export type FiveKey = (typeof FIVE_KEYS)[number];

/** The shade that far out along a page: 1 is the rim, where they're lightest, and 0 is the hole. */
export const shadeAt = (out: number): number => Math.min(SHADES - 1, Math.max(0, Math.floor((1 - out) * SHADES)));

/** How much lighter or darker each shade is. Behind words the steps are smaller, so every one of them can be read on. */
const STEP: Record<Ground, readonly number[]> = {
  swatch: [0.1, 0, -0.11, -0.21],
  light: [0.075, 0, -0.045, -0.085],
  sepia: [0.07, 0, -0.035, -0.06],
  dark: [0.07, 0, -0.05, -0.09],
};

interface Lch {
  l: number;
  c: number;
  /** degrees */
  h: number;
}
const RAD = Math.PI / 180;

function lch(hex: string): Lch {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const x = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const y = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const z = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * x - 2.428592205 * y + 0.4505937099 * z;
  const B = 0.0259040371 * x + 0.7827717662 * y - 0.808675766 * z;
  return { l: 0.2104542553 * x + 0.793617785 * y - 0.0040720468 * z, c: Math.hypot(A, B), h: Math.atan2(B, A) / RAD };
}
function rgb({ l, c, h }: Lch): [number, number, number] {
  const [A, B] = [c * Math.cos(h * RAD), c * Math.sin(h * RAD)];
  const x = (l + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const y = (l - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const z = (l - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
}
function hexOf(color: Lch): string {
  let { c } = color;
  // a screen can't show some of them this strong, so those are toned down until it can
  const shows = (at: number) => rgb({ ...color, c: at }).every((v) => v >= -0.0005 && v <= 1.0005);
  while (c > 0 && !shows(c)) c -= 0.004;
  return `#${rgb({ ...color, c: Math.max(0, c) })
    .map((v) => Math.min(1, Math.max(0, v)))
    .map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Where the wheel starts, and how far round it goes. It stops short of a whole turn, so the last page isn't the first one over again. */
const START = 95;
const TURN = 330;
const turned = (h: number) => (((START - h) % 360) + 360) % 360;
const at = (page: number) => (TURN * (page - 1)) / 65;
const pageAt = (turn: number) => Math.min(66, Math.max(1, 1 + Math.round((turn * 65) / TURN)));

/** The page each of the five stands on. */
export const PAGE_OF = Object.fromEntries(FIVE_KEYS.map((k, i) => [k, pageAt(turned(lch(FIVE.swatch[i]!).h))])) as Record<FiveKey, number>;

interface Stop extends Lch {
  at: number;
}
const rings = Object.fromEntries(
  (Object.keys(FIVE) as Ground[]).map((ground) => {
    const stops: Stop[] = FIVE[ground].map((hex, i) => {
      const color = lch(hex);
      const spot = at(PAGE_OF[FIVE_KEYS[i]!]);
      // counted on from the wheel's own angle, so mixing two goes the short way round
      const off = ((((color.h - (START - spot)) % 360) + 540) % 360) - 180;
      return { ...color, h: off, at: spot };
    });
    return [ground, [{ ...stops[4]!, at: stops[4]!.at - 360 }, ...stops, { ...stops[0]!, at: stops[0]!.at + 360 }]];
  }),
) as Record<Ground, Stop[]>;

const made = new Map<string, string>();
/** A color from the wheel, as it is on this ground. */
export function colorOn(ground: Ground, { page, shade }: Hue): string {
  const key = `${ground} ${page} ${shade}`;
  const known = made.get(key) ?? mixed(ground, { page, shade });
  made.set(key, known);
  return known;
}
function mixed(ground: Ground, { page, shade }: Hue): string {
  const ring = rings[ground];
  const spot = at(page);
  const i = Math.max(0, ring.findIndex((s, k) => k < ring.length - 1 && spot >= s.at && spot <= ring[k + 1]!.at));
  const [a, b] = [ring[i]!, ring[i + 1]!];
  const t = (spot - a.at) / (b.at - a.at);
  const mix = (x: number, y: number) => x + (y - x) * t;
  // two colors mixed go gray, so it's made a little stronger halfway
  const c = mix(a.c, b.c) + (ground === 'dark' ? 0.012 : 0.03) * Math.sin(Math.PI * t);
  return hexOf({ l: mix(a.l, b.l) + STEP[ground][shade]!, c: c * (shade === 3 ? 0.9 : 1), h: START - spot + mix(a.h, b.h) });
}

/** The one of the five that's nearest, for anything that only knows those. */
export function nearestOf({ page }: Hue): FiveKey {
  const spot = at(page);
  const far = (k: FiveKey) => {
    const d = Math.abs(at(PAGE_OF[k]) - spot);
    return Math.min(d, 360 - d);
  };
  return [...FIVE_KEYS].sort((x, y) => far(x) - far(y))[0]!;
}

/** The place on the wheel nearest to any color, for one that's asked for by its code. */
export function hueOf(hex: string): Hue {
  const { l, h, c } = lch(hex);
  const turn = turned(h);
  // past the end of the wheel, before it starts again
  const page = c < 0.02 ? PAGE_OF.sky : turn > TURN ? (turn - TURN < 360 - turn ? 66 : 1) : pageAt(turn);
  const off = (shade: number) => Math.abs(lch(colorOn('swatch', { page, shade })).l - l);
  return { page, shade: [0, 1, 2, 3].sort((x, y) => off(x) - off(y))[0]! };
}

/**
 * A highlight's notch, because color alone isn't enough: one ray of the fan, where
 * its color is on the wheel. There are nine, from flat on the left to flat on the
 * right. By a verse number it stands alone, and a round swatch has it cut into its edge.
 */
export const LEANS = 9;
export const leanOf = ({ page }: Pick<Hue, 'page'>): number => Math.round(((page - 1) * (LEANS - 1)) / 65);
/** A point that far along the ray from the middle of a box of 20, and that far to its side. */
const onRay = (lean: number) => {
  const angle = Math.PI * (1 - lean / (LEANS - 1));
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return (along: number, side: number) => `${(10 + cos * along - sin * side).toFixed(2)} ${(10 - sin * along - cos * side).toFixed(2)}`;
};
/** The ray by itself, in the middle of the box. Plot Mono has the same nine, from U+E010 (apps/mobile/scripts/brand/build-fonts.py). */
export function rayPath(lean: number): string {
  const p = onRay(lean);
  return `M${p(-5.5, 0.9)}L${p(5.5, 1.9)}L${p(5.5, -1.9)}L${p(-5.5, -0.9)}Z`;
}
/** The notch in a round swatch that fills the box. */
export function notchPath(lean: number): string {
  const p = onRay(lean);
  const rim = Math.sqrt(100 - 1.7 ** 2);
  return `M${p(3.2, 0.8)}L${p(rim, 1.7)}A10 10 0 0 1 ${p(rim, -1.7)}L${p(3.2, -0.8)}Z`;
}
export const rayGlyph = (lean: number): string => String.fromCharCode(0xe010 + lean);

/** What each stretch of the wheel is called, up to that page, for someone who hears it. */
const NAMES: ReadonlyArray<readonly [upTo: number, name: string]> = [[2, 'yellow'], [6, 'gold'], [10, 'orange'], [14, 'scarlet'], [18, 'crimson'], [23, 'pink'], [30, 'purple'], [35, 'violet'], [39, 'indigo'], [44, 'blue'], [48, 'sky blue'], [53, 'teal'], [63, 'green'], [66, 'lime']];
export function hueName({ page, shade }: Hue): string {
  const name = NAMES.find(([upTo]) => page <= upTo)![1];
  return shade === PLAIN ? name : `${['light', '', 'deep', 'dark'][shade]} ${name}`;
}
/** A color by its name ("teal", "deep green") or its code ("#2a9d8f"). Null for a word that isn't one. */
export function hueCalled(said: string): Hue | null {
  const low = said.trim().toLowerCase();
  if (/^#?[0-9a-f]{6}$/.test(low)) return hueOf(`#${low.replace('#', '')}`);
  const [, how, name] = /^(?:(light|deep|dark) )?(.*)$/.exec(low)!;
  const i = NAMES.findIndex(([, n]) => n === (name === 'red' ? 'scarlet' : name));
  if (i < 0) return null;
  const from = (NAMES[i - 1]?.[0] ?? 0) + 1;
  return { page: Math.round((from + NAMES[i]![0]) / 2), shade: how ? ['light', '', 'deep', 'dark'].indexOf(how) : PLAIN };
}
/** The names there are to say. */
export const hueNames: readonly string[] = NAMES.map(([, name]) => name);
/** The place on the wheel with the most room around it, so a new color starts out unlike the ones there are. */
export function freeSpot(taken: ReadonlyArray<Pick<Hue, 'page'>>): Hue {
  const room = (page: number) => Math.min(360, ...taken.map((t) => Math.abs(at(t.page) - at(page))).map((d) => Math.min(d, 360 - d)));
  const pages = Array.from({ length: 66 }, (_, i) => i + 1);
  return { page: pages.reduce((best, p) => (room(p) > room(best) + 1e-9 ? p : best), 1), shade: PLAIN };
}

/** The wheel standing still and small, for a button: the way to a new color, or to all of yours. */
export const smallWheel: ReadonlyArray<{ d: string; fill: string }> = pages.small.map((p, i) => ({ d: wedge(p, cuts.small.hole), fill: colorOn('swatch', { page: Math.round(2 + (62 * i) / 9), shade: PLAIN }) }));

/** How well one color can be read on another: 1 is not at all, 21 is black on white. */
export function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
