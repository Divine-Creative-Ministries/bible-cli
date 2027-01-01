/** A widget while it's being made: every field at once, so half of one is allowed and nothing typed is lost. */
import { DOES_AT, readWidgetBlocks, shortPassage, WIDGET_LIMITS, type HighlightKey, type Place, type WidgetBlock, type WidgetCard, type WidgetDoes } from '@bible-cli/api-schema';
import type { IconName } from '@bible-cli/open-light/icons';
import { dayOf } from '@bible-cli/study/days';
import { parseTags } from '@/data/questions';
import { passageName } from './names';

/** One passage or many is one kind here: a second one just means they take turns. */
export type PartKind = 'verses' | 'highlight' | 'word' | 'resume' | 'plan' | 'note' | 'question' | 'list' | 'cards' | 'words' | 'countdown' | 'buttons';
export const PART: Record<PartKind, { name: string; about: string; icon: IconName }> = {
  verses: { name: 'Verses', about: 'One to keep in front of you, or a new one each morning', icon: 'bible' },
  highlight: { name: 'Your highlights', about: 'One of them comes back to you each day', icon: 'sun' },
  word: { name: 'Greek or Hebrew word', about: 'In its own letters, with what it means', icon: 'original' },
  resume: { name: 'Where you stopped', about: 'One tap, and you’re back at your place', icon: 'return' },
  plan: { name: 'Reading plan', about: 'What’s next, and how far along you are', icon: 'plans' },
  note: { name: 'A note', about: 'Your newest, or one you choose', icon: 'note' },
  question: { name: 'A question', about: 'The newest on your board, or one you choose', icon: 'questions' },
  list: { name: 'Prayer list', about: 'People and things to pray for, fresh each day', icon: 'heart' },
  cards: { name: 'Cards to turn over', about: 'One side shows, and the other when you tap', icon: 'quiz' },
  words: { name: 'Your own words', about: 'A prayer, a quote, something to remember', icon: 'pen' },
  countdown: { name: 'Countdown', about: 'Days until a baptism, a trip, or Easter', icon: 'clock' },
  buttons: { name: 'Shortcuts', about: 'Buttons that open the app right where you want it', icon: 'keypad' },
};
export const PART_KINDS = Object.keys(PART) as PartKind[];

/** A button, with the passage it goes to as it was typed. */
export interface DraftButton {
  does: WidgetDoes;
  name: string;
  where: string;
  /** what `where` stood for when it was opened, kept while nobody has typed over it */
  at?: Place;
}

export interface Part {
  key: string;
  kind: PartKind;
  places: Place[];
  learn: boolean;
  label: string;
  title: string;
  items: string[];
  to: string;
  yearly: boolean;
  question: string | null;
  note: string | null;
  plan: string | null;
  color: HighlightKey | null;
  word: Extract<WidgetBlock, { type: 'word' }> | null;
  cards: WidgetCard[];
  /** the two sides of the card being written */
  front: string;
  back: string;
  buttons: DraftButton[];
  text: string;
  by: string;
  /** in the field, and not yet one of the passages or items */
  typed: string;
  problem: string | null;
}

let made = 0;
export function newPart(kind: PartKind, more: Partial<Part> = {}): Part {
  const soon = new Date();
  soon.setDate(soon.getDate() + 30);
  return { key: `part-${++made}`, kind, places: [], learn: false, label: '', title: '', items: [], to: dayOf(soon.getTime()), yearly: false, question: null, note: null, plan: null, color: null, word: null, cards: [], front: '', back: '', buttons: [], text: '', by: '', typed: '', problem: null, ...more };
}

export function partOf(b: WidgetBlock): Part {
  switch (b.type) {
    case 'verse':
      return newPart('verses', { places: [b.at], learn: !!b.learn });
    case 'verses':
      return newPart('verses', { places: b.places, learn: !!b.learn, label: b.label ?? '' });
    case 'words':
      return newPart('words', { text: b.text, by: b.by ?? '' });
    case 'list':
      return newPart('list', { title: b.title ?? '', items: b.items });
    case 'countdown':
      return newPart('countdown', { label: b.label, to: b.to, yearly: !!b.yearly });
    case 'question':
      return newPart('question', { question: b.question_id });
    case 'highlight':
      return newPart('highlight', { color: b.color ?? null });
    case 'note':
      return newPart('note', { note: b.note_id });
    case 'plan':
      return newPart('plan', { plan: b.plan_id });
    case 'resume':
      return newPart('resume');
    case 'word':
      return newPart('word', { word: b });
    case 'cards':
      return newPart('cards', { label: b.label ?? '', cards: b.cards });
    case 'buttons':
      return newPart('buttons', { buttons: b.buttons.map(({ does, name, at }) => ({ does, name: name ?? '', where: at?.ref ?? '', at })) });
  }
}

/** What this part would show, or null while there's nothing in it. */
export function blockOf(p: Part): WidgetBlock | null {
  const learn = p.learn || undefined;
  const raw = {
    verses: () => (p.places.length === 1 ? { type: 'verse', at: p.places[0], learn } : { type: 'verses', label: p.label, places: p.places, learn }),
    words: () => ({ type: 'words', text: p.text, by: p.by }),
    list: () => ({ type: 'list', title: p.title, items: p.items }),
    countdown: () => ({ type: 'countdown', label: p.label, to: p.to, yearly: p.yearly }),
    question: () => ({ type: 'question', question_id: p.question }),
    highlight: () => ({ type: 'highlight', color: p.color }),
    note: () => ({ type: 'note', note_id: p.note }),
    plan: () => ({ type: 'plan', plan_id: p.plan }),
    resume: () => ({ type: 'resume' }),
    word: () => p.word,
    // the one being written is drawn along with the rest
    cards: () => ({ type: 'cards', label: p.label, cards: [...p.cards, { front: p.front, back: p.back }] }),
    buttons: () => ({ type: 'buttons', buttons: p.buttons.map((b) => ({ does: b.does, name: b.name, at: placeOf(b) })) }),
  }[p.kind]();
  return readWidgetBlocks([raw])?.[0] ?? null;
}
export const blocksOf = (parts: readonly Part[]): WidgetBlock[] => parts.flatMap((p) => blockOf(p) ?? []);

/** A passage short enough to go on a widget, by name; nothing for a longer one. */
export function placesFor(start: number, end: number): Place[] {
  const exact = shortPassage({ start, end });
  return exact ? [{ ref: passageName(start, end), ...exact }] : [];
}

export function addPlaces(p: Part, more: readonly Place[]): Part {
  const places = [...p.places];
  for (const m of more) if (!places.some((x) => x.start === m.start && x.end === m.end)) places.push(m);
  return { ...p, places: places.slice(0, WIDGET_LIMITS.places), problem: places.length > WIDGET_LIMITS.places ? `${WIDGET_LIMITS.places} is the most: one for each day of a month` : null };
}

/** The one passage somebody typed, of any length, or nothing when it can't be read. */
export function placeTyped(typed: string): Place | undefined {
  const { anchors, bad } = parseTags(typed);
  const [at] = anchors;
  return at && anchors.length === 1 && !bad.length ? { ref: passageName(at.start, at.end), start: at.start, end: at.end } : undefined;
}
/** Can this one be about a passage? */
export const goesSomewhere = (b: DraftButton): boolean => DOES_AT.includes(b.does);
/** The passage it's about, or nothing: then it's wherever they stopped. */
export const placeOf = (b: DraftButton): Place | undefined => (b.at?.ref === b.where ? b.at : placeTyped(b.where));

/** A card back in the fields, to change. What was there is put away first. */
export function editCard(p: Part, card: WidgetCard): Part {
  const kept = settle(p);
  if (kept.problem) return kept;
  return { ...kept, cards: kept.cards.filter((c) => c !== card), front: card.front, back: card.back };
}

/** Turns what's typed into passages or an item. What can't be read stays in the field, with why. */
export function settle(p: Part): Part {
  if (p.kind === 'cards') {
    const [front, back] = [p.front.trim(), p.back.trim()];
    if (!front && !back) return p.problem ? { ...p, problem: null } : p;
    if (!front || !back) return { ...p, problem: front ? 'What’s on the other side?' : 'What’s on the side that shows?' };
    if (p.cards.length >= WIDGET_LIMITS.cards) return { ...p, problem: `${WIDGET_LIMITS.cards} is the most: one for each day of a month` };
    return { ...p, cards: [...p.cards, { front, back }], front: '', back: '', problem: null };
  }
  if (p.kind === 'buttons') {
    const lost = p.buttons.find((b) => goesSomewhere(b) && b.where.trim() && !placeOf(b));
    return { ...p, problem: lost ? `Couldn’t read “${lost.where.trim()}”. Try Psalm 23.` : null };
  }
  const typed = p.typed.trim();
  if (!typed) return p.problem || p.typed ? { ...p, typed: '', problem: null } : p;
  if (p.kind === 'list') {
    const items = [...new Set([...p.items, ...typed.split('\n').map((i) => i.trim().slice(0, WIDGET_LIMITS.itemText)).filter(Boolean)])];
    if (items.length > WIDGET_LIMITS.items) return { ...p, problem: `${WIDGET_LIMITS.items} is the most one list can hold` };
    return { ...p, items, typed: '', problem: null };
  }
  if (p.kind !== 'verses') return p;
  const { anchors, bad } = parseTags(typed);
  const long = anchors.filter((a) => !shortPassage(a)).map((a) => passageName(a.start, a.end));
  const next = addPlaces(p, anchors.flatMap((a) => placesFor(a.start, a.end)));
  if (bad.length) return { ...next, typed: [...bad, ...long].join(', '), problem: `Couldn’t read “${bad.join('”, “')}”. Try John 15:5.` };
  if (long.length) return { ...next, typed: long.join(', '), problem: `${long.join(' and ')} ${long.length > 1 ? 'are' : 'is'} too long. Choose ${WIDGET_LIMITS.verses} verses or fewer.` };
  return { ...next, typed: '' };
}
