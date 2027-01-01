/**
 * show_widget and save_widget: checks a home screen widget an agent designed. It
 * names passages, words and things of the user's, and we look them up, so what
 * the user sees can't be misquoted.
 */
import { colorOn } from '@bible-cli/open-light/hues';
import { tidyQuote, withoutTitle } from '@bible-cli/scripture/tidy';
import {
  DOES_AT,
  HIGHLIGHT_COLOR_KEYS,
  isCalendarDay,
  isHighlightKey,
  markOn,
  readWidgetBlocks,
  READING_TRANSLATIONS,
  shortPassage,
  WIDGET_BLOCK_TYPES,
  WIDGET_DOES,
  WIDGET_LIMITS as MAX,
  WIDGET_LOOKS,
  widgetName,
  wordsKey,
  type AccessKey,
  type CurrentReading,
  type HighlightKey,
  type OwnHue,
  type ShownWidget,
  type Place,
  type WidgetBlock,
  type WidgetButton,
  type WidgetDesign,
  type WidgetLook,
} from '@bible-cli/api-schema';
import { passageName } from '@bible-cli/scripture/names';
import { noteOpens } from '@bible-cli/study/noteWords';
import { theirs, type PageSources } from './pages.ts';
import { bad, idOf, isObject, list, lookUpPassage, lookUpWord, needed, oneOf, place, strongsOf, tidy, words, type Lookup } from './report.ts';
import { UpstreamError } from './upstream.ts';

export const WIDGETS_FULL = `There are ${MAX.widgets} widgets made here already, which is as many as the phone keeps ready. Make a new version of one with 'replaces', or ask the user to delete some in the app.`;

/** A passage short enough for a home screen: a few verses of one chapter. */
function short(v: unknown, name: string): Place {
  const at = place(v, name);
  const exact = shortPassage(at) ?? bad(`${name}: ${at.ref} is too long for a widget. Use at most ${MAX.verses} verses of one chapter; one or two are best.`);
  return { ref: at.ref, ...exact };
}

const yes = (v: unknown, name: string): true | undefined => (v === undefined || v === null || v === false ? undefined : v === true ? true : bad(`${name} must be true or false.`));

function button(raw: unknown, at: string): WidgetButton {
  const b = isObject(raw) ? raw : bad(`${at} must be an object with what it does.`);
  if (!oneOf(WIDGET_DOES, b.does)) return bad(`${at}.does must be one of: ${WIDGET_DOES.join(', ')}.`);
  // left alone, a passage under another name would make a button that goes somewhere else
  const other = Object.keys(b).find((k) => k !== 'does' && k !== 'ref' && k !== 'name');
  if (other) return bad(`${at} has only does, ref (the passage) and name, so "${other.slice(0, 40)}" can't be used.`);
  const about = b.ref !== undefined && b.ref !== null && b.ref !== '';
  if (about && !DOES_AT.includes(b.does)) return bad(`${at}.ref is only for ${DOES_AT.join(' and ')}.`);
  return tidy({ does: b.does, at: about ? place(b.ref, `${at}.ref`) : undefined, name: words(b.name, MAX.buttonName, `${at}.name`) });
}

/** A word is looked up once the rest has been checked, so until then it's only its number. */
const UNKNOWN = '…';

function block(raw: unknown, i: number): WidgetBlock {
  const at = `blocks[${i}]`;
  const b = isObject(raw) ? raw : bad(`${at} must be an object with a type.`);
  if (!oneOf(WIDGET_BLOCK_TYPES, b.type)) return bad(`${at}.type must be one of: ${WIDGET_BLOCK_TYPES.join(', ')}.`);
  switch (b.type) {
    case 'verse':
      return tidy({ type: b.type, at: short(b.ref, `${at}.ref`), learn: yes(b.learn, `${at}.learn`) });
    case 'verses': {
      const places = list(b.refs, MAX.places, `${at}.refs`).map((r, n) => short(r, `${at}.refs[${n}]`));
      if (places.length < 2) return bad(`${at}.refs needs at least two passages. For one, use type verse.`);
      return tidy({ type: b.type, label: words(b.label, MAX.label, `${at}.label`), places, learn: yes(b.learn, `${at}.learn`) });
    }
    case 'words':
      return tidy({ type: b.type, text: needed(b.text, MAX.words, `${at}.text`), by: words(b.by, MAX.by, `${at}.by`) });
    case 'list': {
      const items = list(b.items, MAX.items, `${at}.items`).map((x, n) => needed(x, MAX.itemText, `${at}.items[${n}]`));
      return items.length ? tidy({ type: b.type, title: words(b.title, MAX.label, `${at}.title`), items }) : bad(`${at}.items needs at least one.`);
    }
    case 'countdown': {
      const to = needed(b.date, 10, `${at}.date`);
      if (!isCalendarDay(to)) return bad(`${at}.date "${to}" is not a day in the calendar. Write it YYYY-MM-DD.`);
      return tidy({ type: b.type, label: needed(b.label, MAX.label, `${at}.label`), to, yearly: yes(b.yearly, `${at}.yearly`) });
    }
    case 'question':
      return { type: b.type, question_id: idOf(b.question_id, `${at}.question_id`) };
    case 'highlight':
      if (b.color !== undefined && b.color !== null && !isHighlightKey(b.color)) return bad(`${at}.color must be one of: ${HIGHLIGHT_COLOR_KEYS.join(', ')}, or the key of one of their own from list_highlights. Leave it out for all of them.`);
      return tidy({ type: b.type, color: (b.color ?? undefined) as HighlightKey | undefined });
    case 'note':
      return { type: b.type, note_id: idOf(b.note_id, `${at}.note_id`) };
    case 'plan':
      return { type: b.type, plan_id: idOf(b.plan_id, `${at}.plan_id`) };
    case 'resume':
      return { type: b.type };
    case 'word':
      return tidy({ type: b.type, strongs: strongsOf(b.strongs, `${at}.strongs`), word: UNKNOWN, at: b.ref ? short(b.ref, `${at}.ref`) : undefined });
    case 'cards': {
      const cards = list(b.cards, MAX.cards, `${at}.cards`).map((x, n) => {
        const c = isObject(x) ? x : bad(`${at}.cards[${n}] must have a front and a back.`);
        return { front: needed(c.front, MAX.side, `${at}.cards[${n}].front`), back: needed(c.back, MAX.side, `${at}.cards[${n}].back`) };
      });
      return cards.length ? tidy({ type: b.type, label: words(b.label, MAX.label, `${at}.label`), cards }) : bad(`${at}.cards needs at least one.`);
    }
    case 'buttons': {
      const buttons = list(b.buttons, MAX.buttons, `${at}.buttons`).map((x, n) => button(x, `${at}.buttons[${n}]`));
      return buttons.length ? { type: b.type, buttons } : bad(`${at}.buttons needs at least one.`);
    }
  }
}

export interface CheckedWidget extends WidgetDesign {
  replaces: string | null;
  /** every passage in it */
  places: Place[];
}

/** One of our colors, or nothing when it wasn't said. */
export function lookIn(v: unknown): WidgetLook | null {
  if (v === undefined || v === null) return null;
  return oneOf(WIDGET_LOOKS, v) ? v : bad(`'look' must be one of: ${WIDGET_LOOKS.join(', ')}.`);
}

/** What our lexicon says of each word in it. A number nothing is written with is refused, with why. */
export async function withWords<T extends WidgetDesign>(look: Lookup, design: T): Promise<T> {
  const blocks = await Promise.all(design.blocks.map(async (b): Promise<WidgetBlock> => {
    if (b.type !== 'word') return b;
    const w = await lookUpWord(look, b.strongs);
    return tidy({ ...b, word: w.lemma.slice(0, MAX.lemma), say: w.translit ?? undefined, means: w.gloss?.slice(0, MAX.means) });
  }));
  // a name it was given for want of one can say more now
  return { ...design, name: design.name === UNKNOWN ? widgetName(blocks) : design.name, blocks };
}

/** What it shows of the user's, as far as this agent may see it. A kind it may not see has nothing here, and is filled in on the phone. */
export async function widgetYours(blocks: readonly WidgetBlock[], day: number, from: Pick<PageSources, 'store' | 'agent'>): Promise<NonNullable<ShownWidget['yours']>> {
  const { store } = from;
  const { may, notes } = theirs(from);
  const has = (type: WidgetBlock['type'], key: AccessKey) => may(key) && blocks.some((b) => b.type === type || (b.type === 'buttons' && b.buttons.some((x) => (type === 'resume' ? x.does === 'read' || x.does === 'listen' : type === 'plan' && x.does === 'plans'))));
  const yours: NonNullable<ShownWidget['yours']> = {};
  if (has('highlight', 'highlights')) {
    const { highlights } = (await store.highlights({ limit: 100_000 })) as unknown as { highlights: Array<{ start: number; end: number; color: HighlightKey; meaning: string; hue?: OwnHue }> };
    const all = highlights.map((h) => ({ start: h.start, end: h.end, color: h.color, label: h.meaning, ...(h.hue ? { ink: colorOn('light', h.hue) } : {}) }));
    yours.highlights = Object.fromEntries(blocks.flatMap((b) => (b.type === 'highlight' ? [[b.color ?? '', Object.fromEntries([day - 1, day, day + 1].map((d) => [d, markOn(b.color ? all.filter((h) => h.color === b.color) : all, d, passageName)]))]] : [])));
  }
  if (has('note', 'notes')) {
    yours.notes = {};
    for (const b of blocks) {
      if (b.type !== 'note') continue;
      const id = b.note_id ?? (await notes({}, 20)).find((n) => n.title || noteOpens(String(n.excerpt ?? n.body_md ?? '')))?.id;
      const [n] = id ? await notes({ id: String(id) }, 1) : [];
      yours.notes[b.note_id ?? ''] = n ? { id: String(n.id), title: typeof n.title === 'string' ? n.title : '', text: noteOpens(String(n.body_md ?? '')) } : null;
    }
  }
  if (has('plan', 'plans')) {
    yours.plans = {};
    // a button that opens their plans says what's next in the one they're reading
    for (const id of new Set(blocks.flatMap((b) => (b.type === 'plan' ? [b.plan_id] : b.type === 'buttons' && b.buttons.some((x) => x.does === 'plans') ? [null] : [])))) yours.plans[id ?? ''] = await store.planStands(id);
  }
  if (has('resume', 'current_reading')) {
    // which chapter is all we know. The verse is only on the phone
    const { book, chapter } = (await store.currentReading()) as CurrentReading;
    const at = book && chapter ? book * 1e6 + chapter * 1e3 : 0;
    yours.stopped = at ? { chapter: passageName(at, at + 999), verse: 0, start: at + 1 } : null;
  }
  return yours;
}

export function checkWidget(args: unknown): CheckedWidget {
  const a = isObject(args) ? args : bad('Arguments must be an object.');
  const sent = list(a.blocks, MAX.blocks, "'blocks'").map(block);
  if (!sent.length) return bad("'blocks' needs at least one part.");
  const look = lookIn(a.look);
  // read the way a phone will, so what's stored is what it can show
  const blocks = readWidgetBlocks(sent)!;
  const places = blocks.flatMap((b) => (b.type === 'verse' ? [b.at] : b.type === 'verses' ? b.places : []));
  return {
    name: words(a.name, MAX.name, "'name'") ?? widgetName(blocks),
    look: look ?? 'paper',
    blocks,
    replaces: idOf(a.replaces, "'replaces'"),
    places: [...new Map(places.map((p) => [`${p.start}-${p.end}`, p])).values()],
  };
}

/** The words of these passages. One that can't be had is left out, and shows as its reference, as it would on the phone. */
export async function widgetWords(look: Lookup, places: readonly Place[], reading: string | null | undefined): Promise<ShownWidget['words']> {
  const translation = READING_TRANSLATIONS.find((t) => t === reading) ?? 'BSB';
  const found: ShownWidget['words'] = {};
  await Promise.all(places.map(async (at) => {
    const [p] = await lookUpPassage(look, at, [translation]).catch((err: unknown) => {
      if (err instanceof UpstreamError) return [];
      throw err;
    });
    if (p) found[wordsKey(at)] = tidyQuote(p.verses.map((v) => withoutTitle(translation, v.id, v.text)).join(' '));
  }));
  return found;
}
