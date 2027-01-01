/**
 * A verse as a picture: in the valley, with the fan for its sun, or on a plain
 * field. The phone lays one out with views and the window draws one, both from
 * the numbers here, so a poster is the same wherever it was made.
 */

// ------------------------------------------------------------ setting a verse

/**
 * Setting a verse in a box: the biggest size that fits, with lines of about the
 * same length, so a poster never ends on one lonely word. Widths are measured
 * once at a known size and everything else is arithmetic.
 */
export interface Measured {
  words: string[];
  /** width of each word, and of a space, when the type is 1 unit high */
  widths: number[];
  space: number;
}

export interface Setting {
  lines: string[];
  size: number;
}

/** Fill each line before starting the next. */
export function fill({ words, widths, space }: Measured, room: number): string[] | null {
  const lines: string[] = [];
  let line: string[] = [];
  let used = 0;
  for (let i = 0; i < words.length; i++) {
    const w = widths[i]!;
    if (w > room) return null;
    if (line.length && used + space + w > room) {
      lines.push(line.join(' '));
      line = [];
      used = 0;
    }
    used += (line.length ? space : 0) + w;
    line.push(words[i]!);
  }
  if (line.length) lines.push(line.join(' '));
  return lines;
}

/** The narrowest column that still takes the same number of lines, which evens them out. */
export function balance(m: Measured, room: number): string[] | null {
  const lines = fill(m, room);
  if (!lines || lines.length < 2) return lines;
  let lo = room / 2;
  let hi = room;
  let best = lines;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const tried = fill(m, mid);
    if (tried && tried.length === lines.length) {
      best = tried;
      hi = mid;
    } else lo = mid;
  }
  return best;
}

/** Null when it can't fit at a size anyone could read. */
export function setType(m: Measured, box: { width: number; height: number; max: number; min: number; leading: number }): Setting | null {
  for (let size = box.max; size >= box.min; size *= 0.96) {
    const lines = fill(m, box.width / size);
    if (lines && lines.length * size * box.leading <= box.height) return { size, lines: balance(m, box.width / size) ?? lines };
  }
  return null;
}

// ----------------------------------------------------------------- the valley

/** The valley from the brand's poster, in five lights. Its pictures are in art/, as <light>-sky and <light>-hills. */
export type Light = 'night' | 'ember' | 'gold' | 'morning' | 'lamp';
export const LIGHTS: Record<Light, { /** the ground below the picture */ ground: string; /** the fan behind the hills */ sun: { ink: string; cursor: string } }> = {
  night: { ground: '#0d0e18', sun: { ink: '#f4b13e', cursor: '#f3ecdd' } },
  ember: { ground: '#12131c', sun: { ink: '#f4b13e', cursor: '#f3ecdd' } },
  gold: { ground: '#3b1a14', sun: { ink: '#fff3d3', cursor: '#12131c' } },
  morning: { ground: '#42371f', sun: { ink: '#f4b13e', cursor: '#12131c' } },
  lamp: { ground: '#2a1414', sun: { ink: '#ffd296', cursor: '#2a1a12' } },
};
/** Where the hills meet the sky in the pictures, as a share of their height, and their shape. */
export const HORIZON = 0.475;
export const ART = 1920 / 1080;

// ------------------------------------------------------------------- a poster

const [GOLD, NIGHT, LINEN, AMBER] = ['#f4b13e', '#12131c', '#f3ecdd', '#c97a14'];

export type PosterFace = 'compass' | 'literata';
/** How each typeface is set, in shares of its size. */
export const FACES: Record<PosterFace, { leading: number; spacing: number }> = {
  compass: { leading: 1.14, spacing: -0.012 },
  literata: { leading: 1.32, spacing: 0 },
};

type Look = { name: string; ink: string; ref: string } & ({ light: Light; shade?: number } | { light?: undefined; bg: string; fan: string; cursor: string });
export const LOOKS = {
  ember: { name: 'Dusk', light: 'ember', ink: LINEN, ref: GOLD },
  morning: { name: 'Morning', light: 'morning', shade: 0.72, ink: '#fdf6e4', ref: GOLD },
  night: { name: 'Night', light: 'night', ink: LINEN, ref: GOLD },
  gold: { name: 'Harvest', light: 'gold', shade: 0.6, ink: '#fff3d3', ref: '#ffc963' },
  lamp: { name: 'Lamplight', light: 'lamp', ink: '#f8e8c8', ref: '#ffc684' },
  plainGold: { name: 'Gold', bg: GOLD, fan: NIGHT, cursor: LINEN, ink: NIGHT, ref: NIGHT },
  plainNight: { name: 'Ink', bg: NIGHT, fan: GOLD, cursor: LINEN, ink: LINEN, ref: GOLD },
  plainLinen: { name: 'Linen', bg: LINEN, fan: NIGHT, cursor: AMBER, ink: NIGHT, ref: 'rgba(18,19,28,0.64)' },
} as const satisfies Record<string, Look>;
export type LookId = keyof typeof LOOKS;
export const LOOK_IDS = Object.keys(LOOKS) as LookId[];

export interface Shape {
  /** height for a width of 1 */
  tall: number;
  /** where the hills meet the sky, and how wide the fan is */
  horizon: number;
  sun: number;
  /** the box the verse is set in, as shares of the height, and its side margins as a share of the width */
  top: number;
  bottom: number;
  side: number;
}
export type ShapeId = 'post' | 'story' | 'square' | 'screen';
export const SHAPE_NAMES: ReadonlyArray<{ value: ShapeId; label: string }> = [
  { value: 'post', label: 'Post' },
  { value: 'story', label: 'Story' },
  { value: 'square', label: 'Square' },
  { value: 'screen', label: 'Wallpaper' },
];
/** `screen` is how tall the screen it's a wallpaper for is, for a width of 1. */
export const shapesFor = (screen: number): Record<ShapeId, Shape> => ({
  post: { tall: 1.25, horizon: 0.47, sun: 0.66, top: 0.545, bottom: 0.875, side: 0.09 },
  story: { tall: 16 / 9, horizon: 0.46, sun: 0.72, top: 0.55, bottom: 0.84, side: 0.09 },
  square: { tall: 1, horizon: 0.42, sun: 0.56, top: 0.5, bottom: 0.855, side: 0.08 },
  // leaves the top of the screen to the clock
  screen: { tall: Math.min(2.3, Math.max(1.3, screen)), horizon: 0.52, sun: 0.62, top: 0.59, bottom: 0.83, side: 0.11 },
});
/** For a small picture of a look, with no words on it. */
export const SWATCH: Shape = { tall: 1, horizon: 0.6, sun: 0.66, top: 0, bottom: 2, side: 0 };
/** How many pixels wide the picture that's shared is. */
export const PIXELS = 1080;

/** The box the verse is set in, on a poster this wide. */
export const boxOf = (s: Shape, width: number) => ({ width: width * (1 - 2 * s.side), height: width * s.tall * (s.bottom - s.top), max: width * 0.115, min: width * 0.036 });

/**
 * The most verses that fit, set for a poster 1 wide. `choices` are ever fewer of
 * them. They're measured one at a time, and only as many as it takes: `next`
 * still needs it.
 */
export function fitting<W extends { text: string }>(choices: readonly W[], measured: (text: string) => Measured | undefined, face: PosterFace, shape: Shape): { chosen: { words: W; setting: Setting } | null; next: string | null } {
  const box = { ...boxOf(shape, 1), leading: FACES[face].leading };
  for (const [i, words] of choices.entries()) {
    const m = measured(words.text);
    if (!m) return { chosen: null, next: words.text };
    // the last one is a single verse, and can't be cut any shorter: Esther 8:9 is set smaller instead
    const setting = setType(m, i < choices.length - 1 ? box : { ...box, min: box.max / 50 });
    if (setting) return { chosen: { words, setting }, next: null };
  }
  return { chosen: null, next: null };
}

/** Where everything goes on a poster this wide, from the back to the front. `setting` is for the same width. */
export function partsOf(id: LookId, face: PosterFace, shape: Shape, width: number, setting: Setting | null) {
  const look: Look = LOOKS[id];
  const height = width * shape.tall;
  const horizon = height * shape.horizon;
  const sun = width * shape.sun;
  const { leading, spacing } = FACES[face];
  const light = look.light ? LIGHTS[look.light] : null;
  const ground = look.light ? LIGHTS[look.light].ground : look.bg;
  const sky = Math.max(horizon, height * 0.5);
  // the picture always reaches the bottom edge, whatever shape it's cut to
  const wide = Math.max(width, (height - horizon) / (1 - HORIZON) / ART);
  const land = wide * ART;
  // the ground is this dark where the first line stands: more so under a bright sky
  const words = setting ? setting.lines.length * setting.size * leading : 0;
  const first = (height * (shape.top + shape.bottom)) / 2 - words / 2;
  const line = Math.max(6, Math.min(60, ((first - horizon) / (height - horizon)) * 100));
  const shade = `${ground}${Math.round(((look.light && look.shade) || 0.42) * 255).toString(16).padStart(2, '0')}`;
  return {
    height,
    ground,
    light: look.light ?? null,
    sky: light && { x: 0, y: horizon - sky, width, height: sky * 2 },
    fan: { x: (width - sun) / 2, y: horizon - sun / 2 + (light ? sun * 0.03 : 0), width: sun, ink: light ? light.sun.ink : (look as { fan: string }).fan, cursor: light ? light.sun.cursor : (look as { cursor: string }).cursor },
    hills: light && { x: (width - wide) / 2, y: horizon - land * HORIZON, width: wide, height: land },
    /** the land darkens toward the reader, which is what the words stand on. It goes from the horizon to the bottom, by percent */
    dusk: light && { y: horizon, stops: [[0, `${ground}00`], [line, shade], [line + 24, `${ground}d8`], [100, ground]] as ReadonlyArray<readonly [at: number, color: string]> },
    /** the lines stand in the middle of this */
    words: { y: height * shape.top, height: height * (shape.bottom - shape.top), leading, spacing, ink: look.ink },
    ref: { y: height * shape.bottom + width * 0.035, size: width * 0.034, leading: width * 0.045, spacing: width * 0.001, ink: look.ref },
  };
}

/** Whoever it's sent to sees the name of the file: "John 15.4–5 BSB.png" */
export const pictureName = (reference: string): string => `${reference.replace(/:/g, '.').replace(/[^\p{L}\p{N} .,–-]/gu, '')}.png`;
