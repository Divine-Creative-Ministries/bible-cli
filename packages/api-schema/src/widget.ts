/**
 * Widgets people make themselves, or ask their AI to make: a small set of parts
 * that every Bible CLI surface knows how to draw (a home screen, the app's
 * preview, a chat).
 *
 * A design names passages; it never holds the words of the Bible. Whoever draws
 * it looks those up, so a widget can't misquote Scripture.
 *
 * `drawWidget` works out what's shown and how large. The drawing itself is a few
 * lines in each place, because a home screen, a phone app and a web page each
 * have their own way to put words down.
 */
import { isHighlightKey, isYours, plainKey, type HighlightColorKey, type HighlightKey } from './kinds.ts';
import type { Source, SyncMeta } from './records.ts';
import type { Place } from './report.ts';

/** Stored: never rename these. */
export const WIDGET_LOOKS = ['paper', 'night', 'gold', 'rose', 'sage', 'sky', 'lilac'] as const;
export type WidgetLook = (typeof WIDGET_LOOKS)[number];
/** A highlight's color as one of these. */
export const COLOR_LOOK: Record<HighlightColorKey, WidgetLook> = { amber: 'gold', rose: 'rose', sage: 'sage', sky: 'sky', lilac: 'lilac' };
/** What they're called on screen. */
export const LOOK_NAMES: Record<WidgetLook, string> = { paper: 'Linen', night: 'Night', gold: 'Gold', rose: 'Scarlet', sage: 'Green', sky: 'Blue', lilac: 'Purple' };

export const WIDGET_BLOCK_TYPES = ['verse', 'verses', 'words', 'list', 'countdown', 'question', 'highlight', 'note', 'plan', 'resume', 'word', 'cards', 'buttons'] as const;
export type WidgetBlockType = (typeof WIDGET_BLOCK_TYPES)[number];

/** What a button can do, and what it's called when nobody has named it. The names of what they do are stored: never rename those. */
export const WIDGET_DOES = ['read', 'listen', 'note', 'record', 'ask', 'search', 'lexicon', 'plans', 'journal', 'questions'] as const;
export type WidgetDoes = (typeof WIDGET_DOES)[number];
export const DOES_NAMES: Record<WidgetDoes, string> = {
  read: 'Keep reading', listen: 'Listen', note: 'Write a note', record: 'Record', ask: 'Ask a question', search: 'Search', lexicon: 'Look up a word', plans: 'Plans', journal: 'Journal', questions: 'Questions',
};
/** Their pictures, by the names in our own icon set. */
export const DOES_ICONS = { read: 'bible', listen: 'play', note: 'pen', record: 'mic', ask: 'questions', search: 'search', lexicon: 'original', plans: 'plans', journal: 'journal', questions: 'list' } as const satisfies Record<WidgetDoes, string>;
/** The page each one opens. The first two go to a passage instead. */
const DOES_OPEN: Record<Exclude<WidgetDoes, 'read' | 'listen'>, string> = { note: 'note', record: 'note?record=1', ask: 'ask', search: 'search', lexicon: 'lexicon', plans: 'plans', journal: 'journal', questions: 'questions' };
/** The ones that can be about a passage. */
export const DOES_AT: readonly WidgetDoes[] = ['read', 'listen'];
export interface WidgetButton {
  does: WidgetDoes;
  /** what to read or listen to. Without it, wherever they stopped */
  at?: Place;
  name?: string;
}
/** Something to remember, by its two sides. */
export interface WidgetCard {
  front: string;
  back: string;
}

export type WidgetBlock =
  /** one passage. `learn` shows only first letters until it's tapped */
  | { type: 'verse'; at: Place; learn?: true }
  /** several passages, one a day */
  | { type: 'verses'; label?: string; places: Place[]; learn?: true }
  | { type: 'words'; text: string; by?: string }
  /** ticks start again each morning, and nothing counts them */
  | { type: 'list'; title?: string; items: string[] }
  /** days until something: `to` is YYYY-MM-DD */
  | { type: 'countdown'; label: string; to: string; yearly?: true }
  /** a question from the board, or the newest open one */
  | { type: 'question'; question_id: string | null }
  /** a highlight of theirs each day, from one color or all of them */
  | { type: 'highlight'; color?: HighlightKey }
  /** how a note begins, or their newest one */
  | { type: 'note'; note_id: string | null }
  /** what to read next in a plan, or in the one they're reading */
  | { type: 'plan'; plan_id: string | null }
  /** where they stopped reading */
  | { type: 'resume' }
  /** a Greek or Hebrew word, as the lexicon gives it. `at` is a verse that has it, to open it in */
  | { type: 'word'; strongs: string; word: string; say?: string; means?: string; at?: Place }
  /** one side shows until it's turned over. Several take turns: a new one each day, and the rest are a press away */
  | { type: 'cards'; label?: string; cards: WidgetCard[] }
  /** ways into the app */
  | { type: 'buttons'; buttons: WidgetButton[] };

export interface Widget extends SyncMeta {
  name: string;
  look: WidgetLook;
  /** the first shows at every size, the second from Medium, the third only on Large */
  blocks: WidgetBlock[];
  source: Source;
  /** the earlier design an agent made this one to stand in for */
  replaces: string | null;
}
export type WidgetDesign = Pick<Widget, 'name' | 'look' | 'blocks'>;

export const WIDGET_LIMITS = {
  /** designs one person can make, and as many again from agents */
  widgets: 24,
  blocks: 3,
  name: 40,
  label: 40,
  words: 240,
  by: 60,
  items: 12,
  itemText: 60,
  /** passages that take turns */
  places: 31,
  /** verses in one passage */
  verses: 8,
  /** cards that take turns, and the words on one side */
  cards: 31,
  side: 140,
  /** how many of them one day has on hand. A home screen is given two weeks of days at once */
  deck: 10,
  buttons: 4,
  buttonName: 24,
  /** a word in its own letters, and what it means */
  lemma: 60,
  means: 90,
  /** as much of a note as the largest one could show */
  note: 600,
} as const;

/** Every chapter of eight verses or fewer: "Psalm 23" says where it starts, and only this says where it ends. */
const SHORT_CHAPTERS = new Map(
  `3012:8 13020:8 17010:3 18025:6 19001:6 19003:8 19004:8 19011:7 19012:8 19013:6 19014:7 19015:5 19023:6 19043:5 19053:6 19054:7 19061:8 19067:7 19070:5 19082:8
19087:7 19093:5 19100:5 19101:8 19110:7 19114:8 19117:2 19120:7 19121:8 19123:4 19124:8 19125:5 19126:6 19127:5 19128:6 19129:8 19130:8 19131:3 19133:3 19134:3
19138:8 19142:7 19150:6 23004:6 23012:6 23018:7 23020:6 23039:8 24045:5 24047:7 26015:8 28003:5 39004:6 66015:8`
    .split(/\s+/)
    .map((x) => x.split(':').map(Number) as [number, number]),
);
/** The exact verses of a passage short enough for a widget, or null. */
export function shortPassage({ start, end }: { start: number; end: number }): { start: number; end: number } | null {
  const chapter = Math.floor(start / 1000);
  if (chapter !== Math.floor(end / 1000)) return null;
  const whole = end % 1000 === 999 && start % 1000 <= 1;
  const last = whole ? chapter * 1000 + (SHORT_CHAPTERS.get(chapter) ?? 999) : end;
  return last - start < WIDGET_LIMITS.verses ? { start: whole ? chapter * 1000 + 1 : start, end: last } : null;
}

type Loose = Record<string, unknown>;
const isObject = (x: unknown): x is Loose => typeof x === 'object' && x !== null && !Array.isArray(x);
const said = (x: unknown, most: number): string | undefined => (typeof x === 'string' && x.trim() ? x.replace(/\s+/g, ' ').trim().slice(0, most).trim() : undefined);
const inBible = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1_000_000 && (x as number) <= 66_999_999;
const placeIn = (x: unknown): Place | undefined => (isObject(x) && inBible(x.start) && inBible(x.end) && x.end >= x.start && said(x.ref, 80) ? { ref: said(x.ref, 80)!, start: x.start, end: x.end } : undefined);
const entries = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const idIn = (x: unknown): string | null => (typeof x === 'string' && x ? x : null);

/** A real day in the calendar, written YYYY-MM-DD. */
export function isCalendarDay(x: unknown): x is string {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const at = Date.parse(`${x}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === x;
}

function readBlock(x: unknown): WidgetBlock | null {
  if (!isObject(x)) return null;
  switch (x.type) {
    case 'verse': {
      const at = placeIn(x.at);
      return at ? { type: 'verse', at, ...(x.learn === true ? { learn: true } : {}) } : null;
    }
    case 'verses': {
      const places = entries(x.places).flatMap((p) => placeIn(p) ?? []).slice(0, WIDGET_LIMITS.places);
      const label = said(x.label, WIDGET_LIMITS.label);
      return places.length ? { type: 'verses', ...(label ? { label } : {}), places, ...(x.learn === true ? { learn: true } : {}) } : null;
    }
    case 'words': {
      const text = said(x.text, WIDGET_LIMITS.words);
      const by = said(x.by, WIDGET_LIMITS.by);
      return text ? { type: 'words', text, ...(by ? { by } : {}) } : null;
    }
    case 'list': {
      // each is known by its words, so the same one twice would be ticked twice
      const items = [...new Set(entries(x.items).flatMap((i) => said(i, WIDGET_LIMITS.itemText) ?? []))].slice(0, WIDGET_LIMITS.items);
      const title = said(x.title, WIDGET_LIMITS.label);
      return items.length ? { type: 'list', ...(title ? { title } : {}), items } : null;
    }
    case 'countdown': {
      const label = said(x.label, WIDGET_LIMITS.label);
      return label && isCalendarDay(x.to) ? { type: 'countdown', label, to: x.to, ...(x.yearly === true ? { yearly: true } : {}) } : null;
    }
    case 'question':
      return { type: 'question', question_id: idIn(x.question_id) };
    case 'highlight': {
      return { type: 'highlight', ...(isHighlightKey(x.color) ? { color: x.color } : {}) };
    }
    case 'note':
      return { type: 'note', note_id: idIn(x.note_id) };
    case 'plan':
      return { type: 'plan', plan_id: idIn(x.plan_id) };
    case 'resume':
      return { type: 'resume' };
    case 'word': {
      const strongs = typeof x.strongs === 'string' && /^[GH]\d{1,5}[A-Za-z]?$/.test(x.strongs) ? x.strongs : undefined;
      const word = said(x.word, WIDGET_LIMITS.lemma);
      const [say, means, at] = [said(x.say, WIDGET_LIMITS.lemma), said(x.means, WIDGET_LIMITS.means), placeIn(x.at)];
      return strongs && word ? { type: 'word', strongs, word, ...(say ? { say } : {}), ...(means ? { means } : {}), ...(at ? { at } : {}) } : null;
    }
    case 'cards': {
      const cards = entries(x.cards).flatMap((c): WidgetCard[] => {
        const [front, back] = isObject(c) ? [said(c.front, WIDGET_LIMITS.side), said(c.back, WIDGET_LIMITS.side)] : [];
        return front && back ? [{ front, back }] : [];
      });
      const label = said(x.label, WIDGET_LIMITS.label);
      return cards.length ? { type: 'cards', ...(label ? { label } : {}), cards: cards.slice(0, WIDGET_LIMITS.cards) } : null;
    }
    case 'buttons': {
      const buttons = entries(x.buttons).flatMap((b): WidgetButton[] => {
        const does = isObject(b) ? WIDGET_DOES.find((d) => d === b.does) : undefined;
        if (!does) return [];
        const { at: where, name: called } = b as Loose;
        const at = DOES_AT.includes(does) ? placeIn(where) : undefined;
        const name = said(called, WIDGET_LIMITS.buttonName);
        return [{ does, ...(at ? { at } : {}), ...(name ? { name } : {}) }];
      });
      return buttons.length ? { type: 'buttons', buttons: buttons.slice(0, WIDGET_LIMITS.buttons) } : null;
    }
    default:
      return null;
  }
}

/** A design's parts read back from storage, a backup file or a newer gateway. Null when nothing in it can be drawn. */
export function readWidgetBlocks(x: unknown): WidgetBlock[] | null {
  const blocks = entries(x).flatMap((b) => readBlock(b) ?? []).slice(0, WIDGET_LIMITS.blocks);
  return blocks.length ? blocks : null;
}

const nameOf = (b: WidgetBlock): string => {
  switch (b.type) {
    case 'verse':
      return b.at.ref;
    case 'verses':
      return b.label ?? 'A verse a day';
    case 'words':
      return 'My words';
    case 'list':
      return b.title ?? 'My list';
    case 'countdown':
      return b.label;
    case 'question':
      return 'A question';
    case 'highlight':
      return 'My highlights';
    case 'note':
      return 'A note';
    case 'plan':
      return 'Today’s reading';
    case 'resume':
      return 'Where I stopped';
    case 'word':
      return b.say ?? b.word;
    case 'cards':
      return b.label ?? 'My cards';
    case 'buttons':
      return b.buttons.length > 1 ? 'My buttons' : buttonName(b.buttons[0]!);
  }
};
/** What to call a design nobody has named. */
export const widgetName = (blocks: readonly WidgetBlock[]): string => (blocks[0] ? nameOf(blocks[0]).slice(0, WIDGET_LIMITS.name).trim() : 'My widget');
/** What a button says, over the passage it's for. */
export const pressName = ({ does, at, name }: WidgetButton): string => name ?? (at && does === 'read' ? 'Read' : DOES_NAMES[does]);
/** The same in one line, passage and all. */
export const buttonName = ({ does, at, name }: WidgetButton): string => name ?? (at && does === 'read' ? at.ref : at ? `Listen to ${at.ref}`.slice(0, 40) : DOES_NAMES[does]);

const date = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });

/** What a design shows, in words, one line for each part. */
export const widgetLines = (blocks: readonly WidgetBlock[]): string[] =>
  blocks.map((b) => {
    switch (b.type) {
      case 'verse':
        return b.learn ? `${b.at.ref}, first letters only until it’s tapped` : b.at.ref;
      case 'verses':
        return `${b.label ? `${b.label}: a` : 'A'} verse a day from ${b.places.map((p) => p.ref).join('; ')}${b.learn ? ', first letters only until it’s tapped' : ''}`;
      case 'words':
        return `“${b.text}”${b.by ? ` ${b.by}` : ''}`;
      case 'list':
        return `${b.title ?? 'A list'}: ${b.items.join(', ')}`;
      case 'countdown':
        return `Days until ${b.label}, ${date(b.to)}${b.yearly ? ', every year' : ''}`;
      case 'question':
        return b.question_id ? 'A question from your board' : 'Your newest open question';
      case 'highlight':
        return `One of your highlights a day${b.color ? (isYours(b.color) ? ', from one of your own kinds' : `, from the ${LOOK_NAMES[COLOR_LOOK[plainKey(b.color)]]} ones`) : ''}`;
      case 'note':
        return b.note_id ? 'One of your notes' : 'Your newest note';
      case 'plan':
        return b.plan_id ? 'What’s next in one of your plans' : 'What’s next in the plan you’re reading';
      case 'resume':
        return 'Where you stopped reading';
      case 'word':
        return `${b.word}${b.say ? ` (${b.say})` : ''}${b.means ? `, “${b.means}”` : ''}`;
      case 'cards':
        return `${b.label ?? (b.cards.length > 1 ? 'Cards to turn over' : 'A card to turn over')}: ${b.cards.map((c) => c.front).join('; ')}`;
      case 'buttons':
        return `${b.buttons.length > 1 ? 'Buttons' : 'A button'}: ${b.buttons.map(buttonName).join(', ')}`;
    }
  });

// ----------------------------------------------------------------------- days

/** Days since 1970 for a day in the calendar, whatever the time zone. */
export const dayNumber = (day: string): number => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
/** Today, by the clock of whoever is looking. */
export const dayNumberOf = (at: Date): number => Math.round(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) / 86_400_000);

/** The same shuffle for the same seed (mulberry32). */
function shuffled(n: number, seed: number): number[] {
  let a = seed >>> 0;
  const random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Which of `n` things to show in slot `slot`: each comes round once before any comes back, and never twice running. */
export function turn(n: number, slot: number): number {
  if (n < 3) return slot % n;
  const round = Math.floor(slot / n);
  const order = shuffled(n, round);
  if (order[0] === shuffled(n, round - 1)[n - 1]) [order[0], order[1]] = [order[1]!, order[0]!];
  return order[slot % n]!;
}

/** How many days it is to `to` from day number `day`; less than none once it's behind you. A yearly one is always ahead. */
export function daysTo(to: string, yearly: boolean, day: number): number {
  if (!yearly) return dayNumber(to) - day;
  const [, m, d] = to.split('-').map(Number) as [number, number, number];
  const year = new Date(day * 86_400_000).getUTCFullYear();
  // February 29 comes on the 28th in a year without one
  const on = (y: number) => Math.min(Date.UTC(y, m - 1, d), Date.UTC(y, m, 0)) / 86_400_000;
  return (on(year) >= day ? on(year) : on(year + 1)) - day;
}

// -------------------------------------------------------------------- drawing

export type WidgetSize = 'small' | 'medium' | 'large';
export const WIDGET_SIZES: readonly WidgetSize[] = ['small', 'medium', 'large'];
/** Points across and down for the preview, and the margin inside. Real ones are within a few points of these. */
export const WIDGET_BOX: Record<WidgetSize, [number, number]> = { small: [162, 162], medium: [342, 162], large: [342, 358] };
export const WIDGET_MARGIN = 16;
/** Between two parts. */
const GAP = 24;
/** The line under a passage that names it. */
const FOOT = 22;
const ROW = 27;
/** The same line with something to press on it: a round button, or by itself on a wider one, a named one. */
export const DISC = 28;
export const PILL = 32;
const WITH_DISC = DISC + 6;
const WITH_PILL = PILL + 8;

/** How many parts a size has room for. */
export const partsAt = (size: WidgetSize): number => ({ small: 1, medium: 2, large: 3 })[size];

/** Something for each size: a type size in points (0 when the words can't be shown whole), or a number of rows. */
export type PerSize = Record<WidgetSize, number>;

/** Something to press that goes somewhere in the app. */
export interface WidgetAct {
  does: WidgetDoes;
  name: string;
  url: string;
}
/** `acting` is how many of `acts` there's room for at each size, and it's always the first ones. */
interface Acting {
  acts: WidgetAct[];
  acting: PerSize;
}

/** Nothing in here is ever missing: a home screen can't be handed an empty value. */
export type WidgetPart =
  /** `mark` is the color it's highlighted in, or nothing. A covered one has a button that shows it, and `acting` says where there's room for that */
  | ({ kind: 'verse'; text: string; /** first letters, for one being learned */ cover: string; ref: string; label: string; mark: string; url: string; fit: PerSize } & Acting)
  | { kind: 'words'; text: string; by: string; fit: PerSize }
  /** more than `rows` times `cols` of them: the last place says how many more */
  | { kind: 'list'; title: string; items: string[]; rows: PerSize; cols: PerSize }
  | { kind: 'days'; big: string; line: string }
  /** a question, or a line that says why there's nothing to show */
  | ({ kind: 'question'; text: string; line: string; url: string; fit: PerSize } & Acting)
  /** somewhere to read. `share` is how far along the plan is, from 0 to 1, or -1 when there isn't one */
  | ({ kind: 'place'; top: string; big: string; line: string; share: number; url: string } & Acting)
  /** a note: as many lines of it as there are `rows` for */
  | ({ kind: 'note'; title: string; text: string; url: string; fit: PerSize; rows: PerSize } & Acting)
  | ({ kind: 'word'; word: string; say: string; means: string; line: string; url: string; fit: PerSize } & Acting)
  /** today's card and the ones after it, each side at its own size. `acting` is 1 where there's room for buttons that turn it over and go to the next */
  | { kind: 'card'; label: string; sides: WidgetSides[]; acting: PerSize }
  /** the first `shown` of them, in `cols` columns. One by itself is the whole widget, so it's drawn without a tile under it. `line` is what it would do right now, such as the chapter it plays. On `tall` ones the picture goes over the name, `disc` is how large its circle is, and `lined` ones have room for the line */
  | { kind: 'buttons'; items: Array<{ does: WidgetDoes; name: string; line: string; url: string }>; shown: PerSize; cols: PerSize; tall: PerSize; disc: PerSize; lined: PerSize };
export interface WidgetSides extends WidgetCard {
  fit: PerSize;
  backFit: PerSize;
}

export interface WidgetColors {
  ground: string;
  ink: string;
  soft: string;
  /** large numbers */
  strong: string;
  /** what's ticked, and the ink on it */
  fill: string;
  onFill: string;
  /** under a button that isn't the main one */
  wash: string;
  /** a button, the words on it, and the picture */
  press: string;
  onPress: string;
  glyph: string;
}
export interface WidgetFace {
  name: string;
  day: WidgetColors;
  night: WidgetColors;
  parts: WidgetPart[];
}

const NIGHT = '#12131c';
const LINEN = '#f3ecdd';
const GOLD = '#f4b13e';
/** Solid, because Android's widgets can't draw a color you can see through. */
function mix(ground: string, ink: string, share: number): string {
  const at = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(at(ground, i) * (1 - share) + at(ink, i) * share).toString(16).padStart(2, '0')).join('')}`;
}
const colors = (ground: string, ink: string, over: Partial<WidgetColors> = {}): WidgetColors => ({ ground, ink, soft: mix(ground, ink, 0.76), strong: ink, fill: ink, onFill: ground, wash: mix(ground, ink, 0.1), press: ink, onPress: ground, glyph: ground, ...over });
const GOLD_PRESS = { press: GOLD, onPress: NIGHT, glyph: NIGHT };
const ON_LINEN = colors(LINEN, NIGHT, { fill: GOLD, onFill: NIGHT, soft: mix(LINEN, NIGHT, 0.65), glyph: GOLD });
const ON_NIGHT = colors(NIGHT, LINEN, { strong: GOLD, fill: GOLD, onFill: NIGHT, soft: mix(NIGHT, LINEN, 0.65), ...GOLD_PRESS });
/** The grounds are the highlighter's own, by day and by night. */
export const WIDGET_COLORS: Record<WidgetLook, { day: WidgetColors; night: WidgetColors }> = {
  paper: { day: ON_LINEN, night: ON_NIGHT },
  night: { day: ON_NIGHT, night: ON_NIGHT },
  gold: { day: colors(GOLD, NIGHT), night: colors('#6a4a16', LINEN, { fill: GOLD, onFill: NIGHT, ...GOLD_PRESS }) },
  rose: { day: colors('#ef9a7d', NIGHT), night: colors('#6b3326', LINEN) },
  sage: { day: colors('#9dbf9f', NIGHT), night: colors('#2f4d40', LINEN) },
  sky: { day: colors('#9dbbd6', NIGHT), night: colors('#2c4560', LINEN) },
  lilac: { day: colors('#c0a6cf', NIGHT), night: colors('#4b3a5c', LINEN) },
};

/** How wide a letter and how tall a line is, for each point of type, in our reading face and our speaking one. */
const FACES = { read: { wide: 0.5, tall: 1.5 }, speak: { wide: 0.48, tall: 1.2 } } as const;
const STEPS = [40, 35, 30, 26, 23, 20, 18, 16, 14, 13, 12];

/** How many lines words take, with room for `across` letters in each. */
export function linesOf(text: string, across: number): number {
  let lines = 1;
  let x = 0;
  for (const { length } of text.split(' ')) {
    if (x && x + 1 + length > across) {
      lines++;
      x = 0;
    }
    x += (x ? 1 : 0) + length;
  }
  return lines;
}
/** The largest type that shows all of it, or 0. A passage that can't be shown whole isn't shown in part. */
function fitting(text: string, face: keyof typeof FACES, [width, height]: readonly [number, number], largest: number): number {
  const { wide, tall } = FACES[face];
  return STEPS.find((s) => s <= largest && linesOf(text, Math.floor(width / (s * wide))) * s * tall <= height) ?? 0;
}

/** The room for part `n` of `count` at each size: beside each other on Medium, one above another on Large. */
function roomFor(size: WidgetSize, count: number): [number, number] {
  const [w, h] = WIDGET_BOX[size].map((x) => x - WIDGET_MARGIN * 2) as [number, number];
  const here = Math.min(count, partsAt(size));
  const share = (whole: number) => (whole - GAP * (here - 1)) / here;
  return size === 'medium' ? [share(w), h] : [w, share(h)];
}
const perSize = (f: (size: WidgetSize) => number): PerSize => ({ small: f('small'), medium: f('medium'), large: f('large') });

/** A line cut into its words and what's between them: every second part is a word. */
export function wordsApart(text: string): string[] {
  const out: string[] = [];
  let at = 0;
  for (const m of text.matchAll(/[\p{L}\p{M}]+(?:[’'][\p{L}\p{M}]+)*/gu)) {
    out.push(text.slice(at, m.index), m[0]);
    at = m.index + m[0].length;
  }
  return [...out, text.slice(at)];
}
/** First letters, with a line for the rest of each word: enough to go on when you nearly know it. */
export const covered = (text: string): string => wordsApart(text).map((part, i) => (i % 2 ? [...part][0]! + '_'.repeat([...part].length - 1) : part)).join('');

/** The passage each part shows on this day, for looking up its words. */
export const placeOn = (b: WidgetBlock, day: number): Place | null => (b.type === 'verse' ? b.at : b.type === 'verses' ? b.places[turn(b.places.length, day)]! : null);

export interface WidgetLookups {
  /** from `dayNumberOf` */
  day: number;
  /** the words of a passage; nothing when they can't be had */
  words(at: Place): string;
  /** the question a part shows, or the newest open one for null */
  question(id: string | null): { id: string; text: string; answered: boolean } | null;
  /** the highlight whose turn it is, from one color or all of them */
  highlight?(color: HighlightKey | null): Found<WidgetMark>;
  /** a note, or the newest one with something written in it for null */
  note?(id: string | null): Found<WidgetNote>;
  /** a plan, or the one they're reading for null */
  plan?(id: string | null): Found<WidgetPlan>;
  stopped?(): Found<WidgetStop>;
}
/** Null when there isn't one, and 'closed' when whoever is drawing can't know, such as an agent the user hasn't let see it. */
export type Found<T> = T | null | 'closed';
export interface WidgetMark {
  at: Place;
  color: HighlightKey;
  /** what they call that color */
  label: string;
  /** the color itself, when they picked it. Otherwise it's the look's own */
  ink?: string;
}
export interface WidgetNote {
  id: string;
  title: string;
  /** without its markings */
  text: string;
}
export interface WidgetPlan {
  id: string;
  name: string;
  day: number;
  days: number;
  /** what that day reads, by name, and where it starts. Nothing once the plan is finished */
  next: Place | null;
  /** from 0 to 1 */
  share: number;
}
export interface WidgetStop {
  /** the chapter's name */
  chapter: string;
  /** the verse they stopped at, or 0 when that isn't known */
  verse: number;
  start: number;
}

/**
 * The highlight whose turn it is. The phone and the chat both ask this, so they
 * agree. A long one is stood for by one of its verses, a different one each time
 * round. `name` gives a passage its name.
 */
export function markOn(all: ReadonlyArray<{ start: number; end: number; color: HighlightKey; label: string; ink?: string }>, day: number, name: (start: number, end: number) => string): WidgetMark | null {
  if (!all.length) return null;
  const h = [...all].sort((a, b) => a.start - b.start || a.end - b.end || a.color.localeCompare(b.color))[turn(all.length, day)]!;
  const whole = Math.floor(h.start / 1000) === Math.floor(h.end / 1000) && h.end - h.start < MARK_VERSES;
  const verses = Math.floor(h.start / 1000) === Math.floor(h.end / 1000) ? h.end - h.start + 1 : 1;
  const at = whole ? h.start : h.start + (Math.floor(day / all.length) % verses);
  const end = whole ? h.end : at;
  return { at: { ref: name(at, end), start: at, end }, color: h.color, label: h.label, ...(h.ink ? { ink: h.ink } : {}) };
}
/** More verses than this and one of them stands for the rest. */
const MARK_VERSES = 3;

/** Where a passage opens in the app. A whole chapter opens at its top. */
const readUrl = ({ start, end }: { start: number; end: number }, listen = false): string => {
  const whole = end % 1000 === 999;
  const from = start % 1000 ? start : start + 1;
  const to = !whole && end > start ? end : listen ? from : 0;
  return `biblecli://read/${from}${to ? `?to=${to}` : ''}${listen ? '&listen=1' : ''}`;
};
const WORD_STEPS = [68, 58, 50, 44, 38, 33, 28, 24, 20, 17];
/** The largest type for a word on one line, or 0. Vowel points and accents take no room of their own. */
function wordFit(word: string, [w, h]: readonly [number, number]): number {
  const letters = [...word.normalize('NFD').replace(/\p{M}/gu, '')].length;
  return WORD_STEPS.find((n) => letters * n * 0.64 <= w && n * 1.35 <= h * 0.5) ?? 0;
}

/** Nothing was found, or there was nobody to ask. */
const orClosed = (asked: unknown): null | 'closed' => (asked ? null : 'closed');

/** What a design shows on one day, ready for any of our surfaces to draw. */
export function drawWidget(design: WidgetDesign, look: WidgetLookups): WidgetFace {
  const count = design.blocks.length;
  /** By itself on a wider one, a part has room for buttons with names on them. */
  const named = (s: WidgetSize) => count === 1 && s !== 'small';
  const NONE = perSize(() => 0);
  const fitAt = (text: string, face: keyof typeof FACES, foot: number, s: WidgetSize) => {
    const [w, h] = roomFor(s, count);
    return fitting(text, face, [w, h - foot], s === 'large' && count === 1 ? 40 : s === 'small' || count > 1 ? 20 : 23);
  };
  const fit = (text: string, face: keyof typeof FACES, foot: number) => perSize((s) => fitAt(text, face, foot, s));
  /** Whether there's still room for all of these words with something to press under them. The words come first: they're never made tiny, or left out, for a button. */
  const roomy = (texts: readonly string[], face: keyof typeof FACES, s: WidgetSize) =>
    texts.every((t) => {
      const beside = fitAt(t, face, named(s) ? WITH_PILL : WITH_DISC, s);
      return beside >= 14 || (beside > 0 && beside === fitAt(t, face, FOOT, s));
    });
  const beside = (text: string, face: keyof typeof FACES, acting: PerSize) => perSize((s) => fitAt(text, face, acting[s] ? (named(s) ? WITH_PILL : WITH_DISC) : FOOT, s));
  /** One round button can stand for the whole part, so it has to go where the part goes. With names on them there's room for more. */
  const acting = (acts: readonly WidgetAct[], url: string, room: (s: WidgetSize) => boolean) => perSize((s) => (!room(s) ? 0 : named(s) ? acts.length : acts[0]?.url === url ? 1 : 0));
  const reading = (at: { start: number; end: number }): WidgetAct[] => [{ does: 'read', name: 'Read', url: readUrl(at) }, { does: 'listen', name: 'Listen', url: readUrl(at, true) }];
  const verse = (at: Place, more: Partial<Extract<WidgetPart, { kind: 'verse' }>> & { learn?: true }): WidgetPart => {
    const text = look.words(at);
    const { learn, ...rest } = more;
    const url = `biblecli://read/${at.start}${at.end > at.start ? `?to=${at.end}` : ''}`;
    // one being learned has its own button, which shows it
    const acts = learn && text ? [] : reading(at).slice(1);
    const room = (s: WidgetSize) => roomy([text], 'read', s);
    const shows = !text ? NONE : acts.length ? acting(acts, url, room) : perSize((s) => (room(s) ? 1 : 0));
    return { kind: 'verse', text, cover: learn && text ? covered(text) : '', ref: at.ref, label: '', mark: '', url, fit: text ? beside(text, 'read', shows) : NONE, acts, acting: shows, ...rest };
  };
  const question = (text: string, foot: string, url: string, acts: WidgetAct[]): WidgetPart => {
    const shows = acting(acts, url, (s) => roomy([text], 'speak', s));
    return { kind: 'question', text, line: foot, url, fit: foot || acts.length ? beside(text, 'speak', shows) : fit(text, 'speak', 0), acts, acting: shows };
  };
  /** Why there's nothing to show, in the place of what would be there. */
  const line = (text: string, foot: string, url: string): WidgetPart => question(text, foot, url, []);
  const ON_PHONE = 'It’s filled in on your phone';
  const parts = design.blocks.map((b): WidgetPart => {
    switch (b.type) {
      case 'verse':
      case 'verses':
        return verse(placeOn(b, look.day)!, { label: (b.type === 'verses' && b.label) || '', learn: b.learn });
      case 'words':
        return { kind: 'words', text: b.text, by: b.by ?? '', fit: fit(b.text, 'speak', b.by ? FOOT : 0) };
      case 'list': {
        const head = b.title ? 24 : 0;
        const rows = perSize((s) => Math.max(1, Math.floor((roomFor(s, count)[1] - head) / ROW)));
        // on Medium by itself there's room for two side by side
        return { kind: 'list', title: b.title ?? '', items: b.items, rows, cols: perSize((s) => (s === 'medium' && count === 1 && b.items.length > rows.medium ? 2 : 1)) };
      }
      case 'countdown': {
        const n = daysTo(b.to, !!b.yearly, look.day);
        if (!n) return { kind: 'days', big: 'Today', line: b.label };
        const days = Math.abs(n) === 1 ? 'day' : 'days';
        return { kind: 'days', big: Math.abs(n).toLocaleString('en-US'), line: `${days} ${n > 0 ? 'until' : 'since'} ${b.label}` };
      }
      case 'question': {
        const q = look.question(b.question_id);
        if (!q) return line(b.question_id ? 'This question is gone' : 'No open questions', b.question_id ? '' : 'Ask one and it waits here', 'biblecli://questions');
        const url = `biblecli://question/${q.id}`;
        return question(q.text, q.answered ? 'Answered' : 'Still open', url, [{ does: 'ask', name: 'Open', url }]);
      }
      case 'highlight': {
        const h = look.highlight?.(b.color ?? null) ?? orClosed(look.highlight);
        if (h === 'closed') return line('A verse you’ve highlighted, a new one each day', ON_PHONE, 'biblecli://journal');
        if (!h) return line(b.color ? 'Nothing in this color yet' : 'No highlights yet', 'Mark a verse and it comes back here', 'biblecli:///');
        return verse(h.at, { label: h.label, mark: h.ink ?? WIDGET_COLORS[COLOR_LOOK[plainKey(h.color)]].day.ground });
      }
      case 'note': {
        const n = look.note?.(b.note_id) ?? orClosed(look.note);
        if (n === 'closed') return line(b.note_id ? 'The note you chose' : 'Your newest note', ON_PHONE, 'biblecli://journal');
        if (!n) return line(b.note_id ? 'This note isn’t here' : 'No notes yet', b.note_id ? '' : 'Write one and it shows here', b.note_id ? 'biblecli://journal' : 'biblecli://note');
        const url = `biblecli://note?id=${n.id}`;
        // a recording nobody has written anything about, say
        if (!n.title && !n.text) return line('Nothing is written in this note yet', '', url);
        const shows = perSize((s) => (named(s) ? 1 : 0));
        const tall = perSize((s) => {
          const [w, h] = roomFor(s, count);
          const head = n.title ? Math.min(2, linesOf(n.title, Math.floor(w / (17 * FACES.speak.wide)))) * 21 + 4 : 0;
          return h - head - (shows[s] ? WITH_PILL : 0);
        });
        const across = (s: WidgetSize, size: number) => Math.floor(roomFor(s, count)[0] / (size * 0.5));
        const lines = (s: WidgetSize, size: number) => n.text.split('\n').reduce((sum, l) => sum + linesOf(l, across(s, size)), 0);
        // a short one is set larger, and a long one shows as much as there's room for
        const size = perSize((s) => (named(s) ? [26, 22, 18, 16] : [18, 16]).find((x) => lines(s, x) * x * 1.36 <= tall[s]) ?? 14);
        const rows = perSize((s) => Math.max(1, Math.floor(tall[s] / (size[s] * 1.36))));
        return { kind: 'note', title: n.title, text: n.text.slice(0, WIDGET_LIMITS.note), url, fit: size, rows, acts: [{ does: 'note', name: 'Open', url }], acting: shows };
      }
      case 'plan': {
        const p = look.plan?.(b.plan_id) ?? orClosed(look.plan);
        if (p === 'closed') return line('What’s next in your reading plan', ON_PHONE, 'biblecli://plans');
        if (!p) return line(b.plan_id ? 'This plan isn’t here' : 'No plan yet', b.plan_id ? '' : 'Start one and today’s reading shows here', 'biblecli://plans');
        const url = p.next ? readUrl(p.next) : `biblecli://plan/${p.id}`;
        const acts: WidgetAct[] = p.next ? reading(p.next) : [{ does: 'plans', name: 'Open', url }];
        return { kind: 'place', top: p.name, big: p.next?.ref ?? 'All done', line: p.next ? `Day ${p.day} / ${p.days}` : `${p.days} ${p.days === 1 ? 'day' : 'days'}`, share: p.share, url, acts, acting: acting(acts, url, () => true) };
      }
      case 'resume': {
        const at = look.stopped?.() ?? orClosed(look.stopped);
        if (at === 'closed') return line('Where you stopped reading', ON_PHONE, 'biblecli:///');
        if (!at) return line('Start reading', 'Your place shows here', 'biblecli:///');
        const acts = reading({ start: at.start, end: at.start });
        const stop = { url: acts[0]!.url, acts, acting: acting(acts, acts[0]!.url, () => true) };
        return { kind: 'place', top: 'Keep reading', big: at.chapter, line: at.verse > 1 ? `From verse ${at.verse}` : at.verse ? 'From the start' : '', share: -1, ...stop };
      }
      case 'word': {
        const number = b.strongs.toUpperCase().replace(/^([GH])0+(?=\d)|[A-Z]$/g, '$1');
        const url = b.at ? `biblecli://read/${b.at.start}?to=${b.at.end}&look=interlinear&word=${number}` : `biblecli://lexicon?q=${number}`;
        return {
          kind: 'word', word: b.word, say: b.say ?? '', means: b.means ?? '', line: b.at ? b.at.ref : number, url, fit: perSize((s) => wordFit(b.word, roomFor(s, count)) || 17),
          acts: [{ does: 'lexicon', name: b.at ? 'Interlinear' : 'Look it up', url }], acting: perSize((s) => (named(s) ? 1 : 0)),
        };
      }
      case 'cards': {
        const n = b.cards.length;
        const cards = [...new Set(Array.from({ length: n * 2 }, (_, i) => turn(n, look.day + i)))].slice(0, WIDGET_LIMITS.deck).map((i) => b.cards[i]!);
        // every card has its buttons in the same place, so a finger can stay where it is
        const shows = perSize((s) => (roomy(cards.flatMap((c) => [c.front, c.back]), 'speak', s) ? 1 : 0));
        const side = (text: string) => {
          const whole = beside(text, 'speak', shows);
          // a word or two on a card can fill it
          return perSize((s) => (whole[s] ? Math.max(whole[s], Math.min(s === 'large' && count === 1 ? 68 : 44, wordFit(text, roomFor(s, count)))) : 0));
        };
        return { kind: 'card', label: b.label ?? '', sides: cards.map(({ front, back }) => ({ front, back, fit: side(front), backFit: side(back) })), acting: shows };
      }
      case 'buttons': {
        const n = b.buttons.length;
        // a small widget is one button wherever it's touched, so it has the first of them
        const shown = perSize((s) => (s === 'small' ? 1 : s === 'medium' && count === 2 ? Math.min(n, 3) : n));
        const cols = perSize((s) => (s === 'small' || (s === 'medium' && count === 2) || (s === 'large' && count === 1) ? 1 : n === 4 ? 2 : n));
        const cell = (s: WidgetSize): [number, number] => {
          const [w, h] = roomFor(s, count);
          const down = Math.ceil(shown[s] / cols[s]);
          return [(w - (cols[s] - 1) * 8) / cols[s], (h - (down - 1) * 8) / down];
        };
        const tall = perSize((s) => ((cell(s)[1] >= 84 && cell(s)[0] < 200) || cell(s)[1] >= 120 ? 1 : 0));
        const disc = perSize((s) => (shown[s] === 1 && count === 1 ? (s === 'small' ? 46 : 56) : s === 'small' ? 46 : tall[s] ? Math.min(48, Math.round(cell(s)[0] * 0.25) + 14, Math.round(cell(s)[1]) - 66) : Math.round(Math.max(24, Math.min(44, cell(s)[1] * 0.5)))));
        const lined = perSize((s) => (cell(s)[1] >= 54 ? 1 : 0));
        const here = look.stopped?.() ?? orClosed(look.stopped);
        const plan = b.buttons.some((x) => x.does === 'plans') ? look.plan?.(null) : null;
        const items = b.buttons.map((x) => {
          const reads = x.does === 'read' || x.does === 'listen';
          const at = x.at ?? (here && here !== 'closed' ? { ref: here.chapter, start: here.start, end: here.start } : null);
          const next = x.does === 'plans' && plan && plan !== 'closed' && plan.next ? `Day ${plan.day}: ${plan.next.ref}` : '';
          return {
            does: x.does,
            name: pressName(x),
            line: reads ? (at?.ref ?? '') : next,
            url: x.does === 'read' || x.does === 'listen' ? (at ? readUrl(at, x.does === 'listen') : 'biblecli:///') : `biblecli://${DOES_OPEN[x.does]}`,
          };
        });
        return { kind: 'buttons', items, shown, cols, tall, disc, lined };
      }
    }
  });
  return { name: design.name, ...WIDGET_COLORS[design.look], parts };
}

// ------------------------------------------------------------- for the agent

/** The tool's input. One flat shape for every part: some apps can't read a choice between shapes. */
export const WIDGET_INPUT = {
  name: { type: 'string', maxLength: WIDGET_LIMITS.name, description: 'What the user will pick it by, e.g. "Verses for peace".' },
  look: { type: 'string', enum: [...WIDGET_LOOKS], description: 'Its color: paper (linen by day, night by night), night, gold, or one of the highlighter colors. paper unless the user has a preference.' },
  blocks: {
    type: 'array',
    minItems: 1,
    maxItems: WIDGET_LIMITS.blocks,
    description:
      'What it shows, most important first. A small widget has room for the first, a medium one for two, a large one for three. One is usually best.\n' +
      '- verse: ref, learn? (true hides all but first letters until tapped, for memorizing)\n' +
      '- verses: refs (2 to 31, one shown each day), label? (e.g. "Peace"), learn?\n' +
      '- words: text (the user’s own words or a quotation, never Bible text), by?\n' +
      '- list: items (e.g. people to pray for), title? (can be ticked off, and starts fresh each day)\n' +
      '- countdown: date (YYYY-MM-DD), label (completes "days until …"), yearly?\n' +
      '- question: question_id? (from their Questions board; the newest open one when left out)\n' +
      '- highlight: a verse they’ve highlighted, a new one each day. color? keeps to one color\n' +
      '- note: how a note of theirs begins. note_id? (the newest one they wrote something in when left out)\n' +
      '- plan: what’s next in a reading plan and how far along it is. plan_id? (the one they’re reading when left out)\n' +
      '- resume: where they stopped reading, to go back to with one tap\n' +
      '- word: a Greek or Hebrew word with its sound and meaning. strongs (e.g. "G3306"), ref? (a verse that has it, which it opens in)\n' +
      '- cards: cards (each a front and a back, with a button to turn it over and one for the next), label?. For Greek words, facts, or a question and its answer. For verses use learn instead\n' +
      '- buttons: buttons (one to four, each with what it does; read and listen can have a ref). A small widget has room for the first one only\n' +
      'highlight, note, plan and resume follow what the user does: they fill themselves in on the phone and stay up to date there.\n' +
      'Never type out Bible text: give the ref and Bible CLI fills it in, in the translation the user reads. Short passages work best: about 100 characters fit a small widget, and a longer one shows its reference there instead.',
    items: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: [...WIDGET_BLOCK_TYPES] },
        ref: { type: 'string', description: 'e.g. "Philippians 4:6-7"' },
        refs: { type: 'array', maxItems: WIDGET_LIMITS.places, items: { type: 'string' } },
        learn: { type: 'boolean' },
        label: { type: 'string', maxLength: WIDGET_LIMITS.label },
        text: { type: 'string', maxLength: WIDGET_LIMITS.words },
        by: { type: 'string', maxLength: WIDGET_LIMITS.by },
        title: { type: 'string', maxLength: WIDGET_LIMITS.label },
        items: { type: 'array', maxItems: WIDGET_LIMITS.items, items: { type: 'string', maxLength: WIDGET_LIMITS.itemText } },
        date: { type: 'string', description: 'YYYY-MM-DD' },
        yearly: { type: 'boolean' },
        question_id: { type: 'string' },
        color: { type: 'string', maxLength: 60, description: 'For highlight: one of the colors in list_highlights, by its key' },
        note_id: { type: 'string' },
        plan_id: { type: 'string' },
        strongs: { type: 'string', description: 'e.g. "G3306" or "H2617"' },
        cards: { type: 'array', maxItems: WIDGET_LIMITS.cards, items: { type: 'object', properties: { front: { type: 'string', maxLength: WIDGET_LIMITS.side }, back: { type: 'string', maxLength: WIDGET_LIMITS.side } }, required: ['front', 'back'] } },
        buttons: {
          type: 'array',
          maxItems: WIDGET_LIMITS.buttons,
          items: {
            type: 'object',
            properties: {
              does: { type: 'string', enum: [...WIDGET_DOES], description: 'read or listen (with a ref, or where they stopped), note (write one), record (by voice), ask (put a question on their board), search, lexicon (look up a word), or open their plans, journal or questions' },
              ref: { type: 'string', description: 'For read and listen, e.g. "Psalm 23"' },
              name: { type: 'string', maxLength: WIDGET_LIMITS.buttonName, description: 'What it says, if not the usual' },
            },
            required: ['does'],
          },
        },
      },
      required: ['type'],
    },
  },
  replaces: { type: 'string', description: 'The id of a widget you made earlier that this is a new version of. Where the user has already put it, the new one shows.' },
} as const;

/** Is there room for this one, and for all of its words? A note goes on past any widget, so its beginning is enough. */
function partFits(p: WidgetPart, s: WidgetSize): boolean {
  if (p.kind === 'list') return p.items.length <= p.rows[s] * p.cols[s];
  if (p.kind === 'buttons') return p.items.length <= p.shown[s];
  if (p.kind === 'card') return p.sides.every((c) => c.fit[s] > 0 && c.backFit[s] > 0);
  return !('fit' in p) || p.fit[s] > 0 || !('text' in p && p.text);
}
/** Is there room at this size for every part of it? */
export const fitsAt = (face: WidgetFace, s: WidgetSize): boolean => partsAt(s) >= face.parts.length && face.parts.every((p) => partFits(p, s));
/** The size to show one at before it's on a home screen: the smallest it fits, but never the small one. */
export const sizeFor = (face: WidgetFace): WidgetSize => (fitsAt(face, 'medium') ? 'medium' : fitsAt(face, 'large') || face.parts.length > partsAt('medium') ? 'large' : 'medium');

/**
 * What a chat is given to draw one (a tool result's structuredContent). It's the
 * design and its words, not a drawing: what a widget shows depends on the day,
 * and only where it's seen is it known what day that is.
 */
export interface ShownWidget {
  widget: WidgetDesign;
  /** the words of the passages it shows around today, by `wordsKey` */
  words: Record<string, string>;
  /** the questions it shows, by id, and `''` for the newest open one */
  questions: Record<string, ReturnType<WidgetLookups['question']>>;
  /** what it shows of theirs. What the agent may not see is left out, and an older one has none of this */
  yours?: {
    /** by color, `''` for any, and then by the day */
    highlights?: Record<string, Record<string, WidgetMark | null>>;
    /** by id, and `''` for the newest */
    notes?: Record<string, WidgetNote | null>;
    /** by id, and `''` for the one they're reading */
    plans?: Record<string, WidgetPlan | null>;
    stopped?: WidgetStop | null;
  };
  /** empty for one that's only been shown */
  id: string;
  status: 'draft' | 'saved' | 'pending_approval';
  /** what adds one that's only been shown */
  draft_id?: string | null;
  app_url: string;
}
export const wordsKey = (at: Place): string => `${at.start}-${at.end}`;
/** The passages it shows on the days that are today somewhere in the world. */
export const placesAround = (blocks: readonly WidgetBlock[], day: number): Place[] => [
  ...new Map([day, day - 1, day + 1].flatMap((d) => blocks.flatMap((b) => placeOn(b, d) ?? [])).map((p) => [wordsKey(p), p])).values(),
];
/** One drawn for whoever is looking, today. A passage it wasn't given the words of shows as its reference. */
export const drawShown = ({ widget, words, questions, yours = {} }: ShownWidget, day = dayNumberOf(new Date())): WidgetFace =>
  drawWidget(widget, {
    day,
    words: (at) => words[wordsKey(at)] ?? '',
    question: (id) => questions[id ?? ''] ?? null,
    highlight: (color) => {
      if (!yours.highlights) return 'closed';
      const days = yours.highlights[color ?? ''] ?? {};
      // a chat opened again another day still has the ones from then
      return days[day] ?? Object.values(days).at(-1) ?? null;
    },
    note: (id) => (yours.notes ? (yours.notes[id ?? ''] ?? null) : 'closed'),
    plan: (id) => (yours.plans ? (yours.plans[id ?? ''] ?? null) : 'closed'),
    stopped: () => (yours.stopped === undefined ? 'closed' : yours.stopped),
  });
