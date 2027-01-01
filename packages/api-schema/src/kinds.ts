/**
 * Your kinds of highlights. The app starts with five, each with a color and what
 * it stands for. You can name them, give them other colors, put them in another
 * order, put one away, and make as many more as you like.
 */

/** The five the app starts with. Stable: the colors themselves live in packages/open-light/src/hues.ts. */
export const HIGHLIGHT_COLOR_KEYS = ['amber', 'rose', 'sage', 'sky', 'lilac'] as const;
export type HighlightColorKey = (typeof HIGHLIGHT_COLOR_KEYS)[number];
/** One of the five, or one you made: whichever of the five was nearest to it, a dot, and an id of its own. */
export type HighlightKey = HighlightColorKey | `${HighlightColorKey}.${string}`;

export interface ColorLegendEntry {
  key: HighlightKey;
  /** what it stands for, in your words */
  label: string;
  /** its color, as a place on the fan: which page, 1 to 66, and which shade, 0 to 3 */
  page: number;
  shade: number;
  /** put away: what's marked with it keeps its color and name, but it's not there to pick */
  hidden: boolean;
}

/** What each stands for until you name it yourself, and where its color is on the fan. */
export const DEFAULT_LEGEND: ReadonlyArray<ColorLegendEntry & { key: HighlightColorKey }> = [
  { key: 'amber', label: 'Promise', page: 5, shade: 1, hidden: false },
  { key: 'rose', label: 'Command', page: 13, shade: 1, hidden: false },
  { key: 'sage', label: 'Insight', page: 58, shade: 1, hidden: false },
  { key: 'sky', label: 'Question', page: 41, shade: 1, hidden: false },
  { key: 'lilac', label: 'Prayer', page: 28, shade: 1, hidden: false },
];

/** How many stay in front, where marking a verse is one tap. */
export const IN_FRONT = 5;
export const MAX_KIND_LABEL = 60;
/** The most of them anything takes at once. */
export const MAX_KINDS = 300;

const KEY = new RegExp(`^(?:${HIGHLIGHT_COLOR_KEYS.join('|')})(?:\\.[a-z0-9]{4,16})?$`);
export const isHighlightKey = (x: unknown): x is HighlightKey => typeof x === 'string' && KEY.test(x);
/** The one of the five it goes by where nothing else is known: in an older version of the app, or before its name has come. */
export const plainKey = (key: HighlightKey): HighlightColorKey => key.split('.')[0] as HighlightColorKey;
export const isYours = (key: HighlightKey): boolean => key.includes('.');

/**
 * How a key travels. Versions from before you could make your own only know the
 * five, and would leave out a highlight in any other, so there it's the nearest
 * of them, with `own` beside it to say which it really is.
 */
export interface SentKey {
  color_key: HighlightColorKey;
  own: HighlightKey | null;
}
export const keySent = (key: HighlightKey): SentKey => ({ color_key: plainKey(key), own: isYours(key) ? key : null });
export function keyRead(r: { color_key?: unknown; own?: unknown }): HighlightKey | null {
  if (isHighlightKey(r.own)) return r.own;
  return isHighlightKey(r.color_key) ? r.color_key : null;
}

const isInt = (x: unknown, lo: number, hi: number): x is number => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi;
export const isHue = (x: { page?: unknown; shade?: unknown }): x is { page: number; shade: number } => isInt(x.page, 1, 66) && isInt(x.shade, 0, 3);

/** One from somewhere else, checked. One of the five can come with only its name. */
export function readKind(x: unknown): ColorLegendEntry | null {
  if (typeof x !== 'object' || x === null) return null;
  const { key, label, page, shade, hidden } = x as Record<string, unknown>;
  if (!isHighlightKey(key) || typeof label !== 'string' || !label.trim()) return null;
  const hue = { page, shade };
  const at = isHue(hue) ? hue : DEFAULT_LEGEND.find((d) => d.key === key);
  return at ? { key, label: label.trim().slice(0, MAX_KIND_LABEL), page: at.page, shade: at.shade, hidden: hidden === true } : null;
}

/** One by its key. For one whose name hasn't come yet, what the nearest of the five looks like and is called. */
export function kindOf(legend: readonly ColorLegendEntry[], key: HighlightKey): ColorLegendEntry {
  const plain = plainKey(key);
  return legend.find((l) => l.key === key) ?? { ...(legend.find((l) => l.key === plain) ?? DEFAULT_LEGEND.find((d) => d.key === plain)!), key };
}
/** The kinds these are, each once, in your order. */
export function kindsAmong(legend: readonly ColorLegendEntry[], keys: Iterable<HighlightKey>): ColorLegendEntry[] {
  const place = (k: HighlightKey) => legend.findIndex((l) => l.key === k) + 1 || legend.length + 1;
  return [...new Set(keys)].sort((a, b) => place(a) - place(b)).map((k) => kindOf(legend, k));
}
/** The ones there to pick, in your order. The first five are in front. */
export const kindsShown = (legend: readonly ColorLegendEntry[]): ColorLegendEntry[] => legend.filter((l) => !l.hidden);
/** Another with this name. An agent goes by what you call them, so there's only one of each. */
export const sameName = (legend: readonly ColorLegendEntry[], label: string, but?: HighlightKey): ColorLegendEntry | undefined =>
  kindsShown(legend).find((l) => l.key !== but && l.label.toLowerCase() === label.trim().replace(/\s+/g, ' ').toLowerCase());
/** Whether it's one of the five and still looks the way the app has it, so the mark that was drawn for it fits. */
export function isPlain({ key, page, shade }: Pick<ColorLegendEntry, 'key' | 'page' | 'shade'>): boolean {
  const was = DEFAULT_LEGEND.find((d) => d.key === key);
  return !!was && was.page === page && was.shade === shade;
}
/** What a page in a chat needs to draw one: nothing for one of the five as they are, which it knows. */
export const ownHue = (k: Pick<ColorLegendEntry, 'key' | 'page' | 'shade'>): { hue?: { page: number; shade: number } } => (isPlain(k) ? {} : { hue: { page: k.page, shade: k.shade } });
