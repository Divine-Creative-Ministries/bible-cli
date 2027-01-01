/**
 * Bible CLI theme layer: the ONLY place colors, type and spacing live.
 *
 * The look is Open Light, the Bible CLI brand. Night ink on linen, linen on
 * night, and gold as the one accent. Three rules from the brand decide most of
 * what's below:
 *   - Gold and amber are too pale to read on linen, so there they are only ever
 *     fills behind night ink. On night, gold can be ink.
 *   - Compass Sans speaks (titles, buttons, names). Plot Mono carries
 *     references, counts and Strong's numbers. The serif is only ever Scripture.
 *   - The rays of the fan are never red.
 * Change the look here; components read tokens via useTheme().
 */
import { Platform } from 'react-native';
import { isPlain, plainKey, type ColorLegendEntry, type HighlightColorKey } from '@bible-cli/api-schema';
import { colorOn, leanOf, notchPath, rayGlyph, type Ground, type Hue } from '@bible-cli/open-light/hues';

/** Stored in settings: never rename these. On screen they are Linen, Lamp and Night. */
export type ThemeName = 'light' | 'sepia' | 'dark';

/**
 * `gold` is the field for choosing and arriving (book picker, welcome).
 * `lifted` is Night one step up, for night sheets that open over a night page.
 */
export type PaletteName = ThemeName | 'gold' | 'lifted';

export const brand = { gold: '#f4b13e', night: '#12131c', linen: '#f3ecdd', amber: '#c97a14' } as const;

const night = (a: number) => `rgba(18,19,28,${a})`;
const linen = (a: number) => `rgba(243,236,221,${a})`;
const umber = (a: number) => `rgba(42,26,18,${a})`;

export interface Palette {
  name: PaletteName;
  statusBar: 'dark' | 'light';
  bg: string; // pages
  raised: string; // sheets and modals
  card: string;
  fill: string; // quiet buttons, pills, fields and pressed rows
  fillStrong: string; // switch tracks, chapters already read, selected verses
  text: string;
  text2: string; // secondary text, still at least 4.5:1
  line: string; // hairlines and outlines
  /** main buttons and the round "add" button */
  primary: string;
  onPrimary: string;
  primaryIcon: string;
  /** what is on, chosen or found: always a fill, with onGold ink */
  gold: string;
  onGold: string;
  /** ink for links and live references: gold where it can be read, night where it can't */
  link: string;
  /** the text cursor */
  cursor: string;
  verseNum: string;
  danger: string;
  scrim: string;
  shadow: string;
  /** the 66-page fan: lit pages, pages at rest, the cursor between the Testaments */
  fan: { ink: string; dim: string; cursor: string };
  /** anything an agent made: always gold on night with a cursor, whatever the theme */
  agent: { bg: string; ink: string; line: string };
  /** the word you're pressing on the page: the page's colors turned inside out */
  held: { bg: string; ink: string; soft: string };
  tabBar: { bg: string; ink: string };
  /** a quiet block on a card, like a king who wasn't there that year */
  block: string;
  /** a map of then or today. `own` is a river it's about, `wet` the names of water, and `far` the names of lands */
  map: { sea: string; ground: string; stream: string; own: string; edge: string; ink: string; far: string; wet: string };
  /** the five the app starts with. Any of yours, whichever it is: inkBehind() and inkOf(), below */
  highlight: Record<HighlightColorKey, string>; // behind verse text
  swatch: Record<HighlightColorKey, string>; // solid picker swatches and bars
}

/**
 * The five colors come from the offering in Exodus 25: gold, scarlet, bronze
 * (in its green patina, so it never passes for gold), blue and purple.
 */
const swatch: Record<HighlightColorKey, string> = {
  amber: '#f4b13e',
  rose: '#d9684a',
  sage: '#6fa08b',
  sky: '#6f93b8',
  lilac: '#9a7aa8',
};

const light: Palette = {
  name: 'light',
  statusBar: 'dark',
  bg: brand.linen,
  raised: brand.linen,
  card: '#fbf7ec',
  fill: night(0.07),
  fillStrong: night(0.16),
  text: brand.night,
  text2: night(0.64),
  line: night(0.14),
  primary: brand.night,
  onPrimary: brand.linen,
  primaryIcon: brand.gold,
  gold: brand.gold,
  onGold: brand.night,
  link: brand.night,
  cursor: brand.amber,
  verseNum: night(0.64),
  danger: '#9c2f1b',
  scrim: night(0.42),
  shadow: night(0.5),
  fan: { ink: brand.night, dim: night(0.15), cursor: brand.amber },
  agent: { bg: brand.night, ink: brand.gold, line: brand.night },
  held: { bg: brand.night, ink: brand.gold, soft: brand.linen },
  tabBar: { bg: brand.night, ink: linen(0.78) },
  block: '#e6ddc8',
  map: { sea: '#c0d0d7', ground: '#efe5ce', stream: '#8caebf', own: '#2f6d92', edge: '#83796a', ink: brand.night, far: '#4d4a45', wet: '#3d6076' },
  highlight: { amber: '#f4b13e', rose: '#ef9a7d', sage: '#9dbf9f', sky: '#9dbbd6', lilac: '#c0a6cf' },
  swatch,
};

/** Lamplight: the same page by a warm lamp, for long evening reading. */
const sepia: Palette = {
  ...light,
  name: 'sepia',
  bg: '#ead7ae',
  raised: '#ead7ae',
  card: '#f4e7c9',
  fill: umber(0.09),
  fillStrong: umber(0.19),
  text: '#2a1a12',
  text2: umber(0.68),
  line: umber(0.18),
  primary: '#2a1a12',
  onPrimary: '#f4e7c9',
  onGold: '#2a1a12',
  link: '#2a1a12',
  cursor: '#a85f0c',
  verseNum: umber(0.68),
  scrim: umber(0.45),
  shadow: umber(0.5),
  fan: { ink: '#2a1a12', dim: umber(0.17), cursor: '#a85f0c' },
  agent: { bg: '#2a1a12', ink: brand.gold, line: '#2a1a12' },
  held: { bg: '#2a1a12', ink: brand.gold, soft: '#f4e7c9' },
  tabBar: { bg: '#2a1a12', ink: 'rgba(244,231,201,0.8)' },
  block: '#dfc99e',
  map: { sea: '#b4c1b9', ground: '#f4e7c9', stream: '#87a29c', own: '#2f6577', edge: '#8a7555', ink: '#2a1a12', far: '#5a4632', wet: '#3b5854' },
  highlight: { amber: '#eea92f', rose: '#e0896a', sage: '#9db58a', sky: '#93b0c2', lilac: '#b89ab8' },
};

const dark: Palette = {
  name: 'dark',
  statusBar: 'light',
  bg: brand.night,
  raised: '#171924',
  card: '#1d1f2c',
  fill: linen(0.1),
  fillStrong: linen(0.2),
  text: brand.linen,
  text2: linen(0.64),
  line: linen(0.16),
  primary: brand.gold,
  onPrimary: brand.night,
  primaryIcon: brand.night,
  gold: brand.gold,
  onGold: brand.night,
  link: brand.gold,
  cursor: brand.linen,
  verseNum: linen(0.64),
  danger: '#f2957f',
  scrim: 'rgba(4,4,8,0.62)',
  shadow: 'rgba(0,0,0,0.6)',
  fan: { ink: brand.gold, dim: 'rgba(244,177,62,0.2)', cursor: brand.linen },
  agent: { bg: '#2a2c3b', ink: brand.gold, line: 'rgba(244,177,62,0.55)' },
  held: { bg: brand.gold, ink: brand.night, soft: brand.night },
  tabBar: { bg: '#242635', ink: linen(0.78) },
  block: '#383a46',
  map: { sea: '#101a26', ground: '#2b2d39', stream: '#4d7087', own: '#7db6d8', edge: '#8f897f', ink: brand.linen, far: '#c4bdb0', wet: '#93b7cb' },
  // deep enough to keep a night page dim, with linen ink at 6.8:1 or better
  highlight: { amber: '#6a4a16', rose: '#6b3326', sage: '#2f4d40', sky: '#2c4560', lilac: '#4b3a5c' },
  swatch,
};

export const palettes: Record<PaletteName, Palette> = {
  light,
  sepia,
  dark,
  lifted: { ...dark, name: 'lifted', bg: '#1d1f2c', raised: '#1d1f2c', card: '#292b3b', agent: { ...dark.agent, bg: brand.night } },
  gold: {
    ...light,
    name: 'gold',
    bg: brand.gold,
    raised: brand.gold,
    card: night(0.09),
    fill: night(0.1),
    fillStrong: night(0.24),
    text2: night(0.74),
    line: night(0.24),
    cursor: brand.linen,
    fan: { ink: brand.night, dim: night(0.24), cursor: brand.linen },
    // the ground is this color already, so a mark on it is a lighter one
    highlight: { ...light.highlight, amber: '#fbdc9b' },
  },
};

/** What a highlight looks like: one of the five the way the app has it, or a color from the fan. */
export type Kind = Pick<ColorLegendEntry, 'key' | 'page' | 'shade'>;
const groundOf: Record<PaletteName, Ground> = { light: 'light', gold: 'light', sepia: 'sepia', dark: 'dark', lifted: 'dark' };
/** A color from the fan behind words, in this light. */
export const hueBehind = (c: Palette, hue: Hue): string => colorOn(groundOf[c.name], hue);
export const inkBehind = (c: Palette, k: Kind): string => (isPlain(k) ? c.highlight[plainKey(k.key)] : hueBehind(c, k));
/** By itself, as a dot or a bar. */
export const inkOf = (c: Palette, k: Kind): string => (isPlain(k) ? c.swatch[plainKey(k.key)] : colorOn('swatch', k));
/** Its notch, where its color is on the fan: a letter of Plot Mono by a verse number, and a path in a swatch 20 across. */
export const glyphOf = (k: Kind): string => rayGlyph(leanOf(k));
export const notchOf = (k: Kind): string => notchPath(leanOf(k));

/** Scripture typefaces (all OFL). */
export type ScriptureFont = 'literata' | 'inter' | 'system-serif';

export const scriptureFonts: Record<ScriptureFont, { label: string; regular: string; italic: string; bold: string }> = {
  literata: { label: 'Literata', regular: 'Literata_400Regular', italic: 'Literata_400Regular_Italic', bold: 'Literata_700Bold' },
  inter: { label: 'Inter', regular: 'Inter_400Regular', italic: 'Inter_400Regular_Italic', bold: 'Inter_600SemiBold' },
  'system-serif': {
    label: Platform.OS === 'ios' ? 'Georgia' : 'Noto Serif',
    regular: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    italic: Platform.OS === 'ios' ? 'Georgia-Italic' : 'serif',
    bold: Platform.OS === 'ios' ? 'Georgia-Bold' : 'serif',
  },
};

export const fonts = {
  /** Compass Sans, the brand's own face */
  display: 'CompassSans-Medium',
  displayBold: 'CompassSans-Bold',
  /** Plot Mono: one case, so never use it for a URL, token or anything to be typed */
  plot: 'PlotMono-Regular',
  body: 'Figtree_400Regular',
  bodyItalic: 'Figtree_400Regular_Italic',
  bodyBold: 'Figtree_600SemiBold',
  bodyBoldItalic: 'Figtree_700Bold_Italic',
  scripture: 'Literata_400Regular',
  scriptureItalic: 'Literata_400Regular_Italic',
  hebrew: 'NotoSerifHebrew_400Regular',
  greek: 'Literata_400Regular', // Literata covers polytonic Greek
  /** case-sensitive text to copy: URLs, tokens, shared text */
  code: Platform.select({ ios: 'Menlo', default: 'monospace' }),
};

/** Type ramp. Every size scales with the system text setting; `cap` limits chrome that has to fit. */
export const type = {
  hero: { fontFamily: fonts.display, fontSize: 46, lineHeight: 48, letterSpacing: -0.6 },
  display: { fontFamily: fonts.display, fontSize: 40, lineHeight: 46, letterSpacing: -0.4 },
  title: { fontFamily: fonts.display, fontSize: 34, lineHeight: 40, letterSpacing: -0.3 },
  h1: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.2 },
  h2: { fontFamily: fonts.display, fontSize: 23, lineHeight: 28, letterSpacing: -0.1 },
  h3: { fontFamily: fonts.display, fontSize: 19, lineHeight: 25 },
  name: { fontFamily: fonts.display, fontSize: 17.5, lineHeight: 23 },
  button: { fontFamily: fonts.displayBold, fontSize: 17, lineHeight: 22 },
  label: { fontFamily: fonts.displayBold, fontSize: 15, lineHeight: 19 },
  body: { fontFamily: fonts.body, fontSize: 17, lineHeight: 24 },
  small: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21 },
  note: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19 },
  quote: { fontFamily: fonts.scripture, fontSize: 18, lineHeight: 27 },
  ref: { fontFamily: fonts.plot, fontSize: 13.5, lineHeight: 18 },
  refSmall: { fontFamily: fonts.plot, fontSize: 11.5, lineHeight: 15 },
  code: { fontFamily: fonts.code, fontSize: 13, lineHeight: 19 },
} as const;
export type TypeName = keyof typeof type;

/**
 * How far chrome (pills, tab names, buttons) may grow with the system text size, and the tiles of a verse word
 * by word and the names under a picture, so a long one stays whole. Reading text has no limit.
 */
export const cap = { chrome: 1.35, title: 1.5, tile: 2 };

/** Reader text sizes (pt). Index into this from settings. */
export const fontSizes = [15, 17, 19, 21, 23, 26, 29, 33];
export const DEFAULT_FONT_SIZE_INDEX = 3;
export const lineHeights = { compact: 1.45, normal: 1.62, airy: 1.85 } as const;
export type LineSpacing = keyof typeof lineHeights;

/** The floating tab bar. */
export const tabBar = { height: 68, item: 54, margin: 18, maxWidth: 440 };

/** What's being read aloud, standing on the tab bar. */
export const miniPlayer = { height: 60, gap: 8 };

/** Pages stay a comfortable measure on tablets. */
export const measure = { reading: 680, page: 640 };

export const space = { xs: 4, s: 8, m: 12, l: 18, xl: 24, xxl: 32 };
export const radius = { s: 10, m: 14, l: 22, xl: 28, sheet: 34, pill: 999 };
/** smallest touch target */
export const TOUCH = 44;

/** One easing for the whole app: light arrives quickly and settles softly. */
export const motion = { quick: 180, base: 260, open: 900, curve: [0.2, 0.75, 0.15, 1] as const };
