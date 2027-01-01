/**
 * Working out a change to a study, and how to take it back, from what's there
 * now. Nothing here knows about a database, because it's done twice: by the
 * gateway on its copy, and by each device on what it has. Both have to come to
 * the same highlights with the same ids, or your devices would keep two of each.
 */
import { textMark, type Anchor, type Deletable, type EditOp, type EditWas, type FolderChange, type HighlightKey, type KindChange, type NoteType, type Painted, type PlanChange, type NoteChange, type QuestionChange } from '@bible-cli/api-schema';

/** The words after what's already written, as a paragraph of their own. */
export const joined = (body: string, more: string): string => [body.trimEnd(), more.trim()].filter(Boolean).join('\n\n');

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

// ------------------------------------------------------------- highlights

export interface Lit {
  id: string;
  start: number;
  end: number;
  color: HighlightKey;
  tags: string[];
  updated_at: number;
}
export type Fresh = Omit<Lit, 'updated_at'>;

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** An id that comes out the same wherever the change is made: its own time, and the rest from what it's for. */
export function idFrom(edit: string, what: string | number): string {
  const bare = edit.replace(/^[a-z]+_/, '');
  let out = bare.slice(0, 10);
  for (let i = 0; i < 16; i++) {
    let h = 0x811c9dc5;
    for (const ch of `${i}/${bare}/${what}`) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    out += ALPHABET[((h ^ (h >>> 13)) >>> 0) % 32];
  }
  return out;
}

/** No chapter has more verses than Psalm 119. */
const CHAPTER_MOST = 176;
/** A stretch of verses inside one chapter, which is all a highlight can be. */
export const inChapter = (a: Anchor): boolean => Number.isInteger(a.start) && Number.isInteger(a.end) && a.end >= a.start && Math.floor(a.start / 1000) === Math.floor(a.end / 1000) && a.end % 1000 <= CHAPTER_MOST;

const verses = (all: readonly Painted[]) => {
  const out = new Map<number, HighlightKey | null>();
  for (const p of all) if (inChapter(p)) for (let v = p.start; v <= p.end; v++) out.set(v, p.color);
  return out;
};
/** Verses put back together into stretches, wherever `like` says two next to each other are the same. */
function runs<T>(cells: ReadonlyMap<number, T>, like: (a: T, b: T) => boolean): Array<Anchor & { of: T }> {
  const out: Array<Anchor & { of: T }> = [];
  for (const [v, of] of [...cells].sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last && last.end + 1 === v && like(last.of, of)) last.end = v;
    else out.push({ start: v, end: v, of });
  }
  return out;
}
const painted = (cells: ReadonlyMap<number, HighlightKey | null>): Painted[] => runs(cells, (a, b) => a === b).map(({ start, end, of }) => ({ start, end, color: of }));

/** The highlight you see on each verse: of two that overlap, the later one. */
function onTop(rows: readonly Lit[]): Map<number, Lit> {
  const out = new Map<number, Lit>();
  for (const r of [...rows].sort((a, b) => a.updated_at - b.updated_at || (a.id < b.id ? -1 : 1))) for (let v = r.start; v <= r.end; v++) out.set(v, r);
  return out;
}

export interface Repainted {
  /** highlights that go, whole */
  drop: string[];
  /** and what's there instead, with what's left of the ones that went */
  make: Fresh[];
  /** the color each changed verse had */
  was: Painted[];
}
/**
 * Colors verses, or takes their color off. `rows` is every highlight that touches
 * them. One from `upto` or later is something you did since, so its verses stay.
 */
export function paint(rows: readonly Lit[], at: readonly Painted[], edit: string, upto = Infinity): Repainted {
  const now = onTop(rows);
  const held = new Set<number>();
  for (const r of rows) if (r.updated_at >= upto) for (let v = r.start; v <= r.end; v++) held.add(v);
  const change = new Map([...verses(at)].filter(([v, color]) => !held.has(v) && (now.get(v)?.color ?? null) !== color));
  const drop = rows.filter((r) => r.updated_at < upto && [...change.keys()].some((v) => v >= r.start && v <= r.end));
  const cells = new Map<number, Pick<Lit, 'color' | 'tags'>>(onTop(drop));
  for (const [v, color] of change) {
    if (color) cells.set(v, { color, tags: [] });
    else cells.delete(v);
  }
  return {
    drop: drop.map((r) => r.id),
    make: runs(cells, (a, b) => a.color === b.color && same(a.tags, b.tags)).map(({ start, end, of }) => ({ id: idFrom(edit, start), start, end, color: of.color, tags: of.tags })),
    was: painted(new Map([...change.keys()].map((v) => [v, now.get(v)?.color ?? null]))),
  };
}

/** The painting that takes one back: only the verses that are still the color it left them. */
export function unpaint(rows: readonly Lit[], at: readonly Painted[], was: readonly Painted[]): Painted[] {
  const now = onTop(rows);
  const left = verses(at);
  return painted(new Map([...verses(was)].filter(([v]) => left.has(v) && (now.get(v)?.color ?? null) === left.get(v))));
}

// ---------------------------------------------------- notes, plans, questions

/** `prayed` is every day it was prayed, the first one first. */
export type NoteNow = { title: string | null; body_md: string; type: NoteType; anchors: Anchor[]; answered_on: string | null; answer: string | null; prayed: string[] };
export type PlanNow = { cursor: number; pace: number; name: string; start_date: string };
export type QuestionNow = { text: string; anchors: Anchor[] };
export type KindNow = Required<KindChange>;
export const kindNow = ({ label, page, shade, hidden }: KindNow): KindNow => ({ label, page, shade, hidden });
type NoteOp = Extract<EditOp, { do: 'note' }>;
type PlanOp = Extract<EditOp, { do: 'plan' }>;
type QuestionOp = Extract<EditOp, { do: 'question' }>;
type KindOp = Extract<EditOp, { do: 'kind' }>;
export type FolderNow = Required<FolderChange>;
export type FolderOp = Extract<EditOp, { do: 'folder' }>;
type FolderWas = Extract<EditWas, { do: 'folder' }>;

const given = <T extends object>(set: T): Partial<T> => Object.fromEntries(Object.entries(set).filter(([, v]) => v !== undefined)) as Partial<T>;

/** How it is after the change. Null when it says something else by now than what the change was made from: then it's yours, and it stays. */
export function noteAfter(now: NoteNow, op: NoteOp): NoteNow | null {
  if (op.of !== undefined && textMark(now.body_md) !== op.of) return null;
  const { prayed = {}, ...set } = op.set;
  const days = [...now.prayed.filter((d) => prayed[d] !== false), ...Object.keys(prayed).filter((d) => prayed[d] && !now.prayed.includes(d))].sort();
  return { ...now, ...given(set), prayed: days, ...(op.add ? { body_md: joined(now.body_md, op.add) } : {}) } as NoteNow;
}
export const planAfter = (now: PlanNow, op: PlanOp): PlanNow | null => (op.from !== undefined && now.cursor !== op.from ? null : ({ ...now, ...given(op.set) } as PlanNow));
export const questionAfter = (now: QuestionNow, op: QuestionOp): QuestionNow | null => (op.of !== undefined && textMark(now.text) !== op.of ? null : ({ ...now, ...given(op.set) } as QuestionNow));

/** Only what's different, as it was. Null when nothing is. */
export function differing<T extends object>(now: T, after: T): Partial<T> | null {
  const was = Object.fromEntries(Object.entries(now).filter(([k, v]) => !same(v, after[k as keyof T])));
  return Object.keys(was).length ? (was as Partial<T>) : null;
}

/** The same for a note, whose days are only ever changed one by one. */
export function noteDiffers(now: NoteNow, after: NoteNow): NoteChange | null {
  const { prayed: _, ...was } = differing(now, after) ?? {};
  const days = [...new Set([...now.prayed, ...after.prayed])].filter((d) => now.prayed.includes(d) !== after.prayed.includes(d)).sort();
  const all: NoteChange = { ...was, ...(days.length ? { prayed: Object.fromEntries(days.map((d) => [d, now.prayed.includes(d)])) } : {}) };
  return Object.keys(all).length ? all : null;
}

/** What to set to put it back: only the parts that are still as the change left them. */
function back<T extends object>(now: T, left: Partial<T>, was: Partial<T>): Partial<T> | null {
  const set = Object.fromEntries(Object.entries(was).filter(([k]) => k in left && same(now[k as keyof T], left[k as keyof T])));
  return Object.keys(set).length ? (set as Partial<T>) : null;
}
/** The change that takes a change to a note back, from how the note is now. Null when there's nothing left of it to take back. */
export function noteBack(now: NoteNow, op: NoteOp, was: NoteChange): NoteOp | null {
  const { prayed: marked = {}, ...set } = op.set;
  const { prayed: days = {}, answered_on, answer, ...rest } = was;
  const left = { ...(given(set) as Partial<NoteNow>), ...(op.add && was.body_md !== undefined ? { body_md: joined(was.body_md, op.add) } : {}) };
  // the day it was answered and what happened belong together: once you've put it your way, it's you who says it was answered
  const yours = (['answered_on', 'answer'] as const).some((k) => k in left && left[k] !== now[k]);
  const words = back<NoteNow>(now, left, { ...rest, ...(yours ? {} : given({ answered_on, answer })) } as Partial<NoteNow>) as NoteChange | null;
  const again = Object.entries(days).filter(([d]) => now.prayed.includes(d) === marked[d]);
  if (!words && !again.length) return null;
  return { do: 'note', id: op.id, ...(words?.body_md === undefined ? {} : { of: textMark(now.body_md) }), set: { ...words, ...(again.length ? { prayed: Object.fromEntries(again) } : {}) } };
}
export function planBack(now: PlanNow, op: PlanOp, was: PlanChange): PlanOp | null {
  const set = back<PlanNow>(now, given(op.set) as Partial<PlanNow>, was as Partial<PlanNow>);
  return set && { do: 'plan', id: op.id, ...(set.cursor === undefined ? {} : { from: now.cursor }), set };
}
export function questionBack(now: QuestionNow, op: QuestionOp, was: QuestionChange): QuestionOp | null {
  const set = back<QuestionNow>(now, given(op.set) as Partial<QuestionNow>, was as Partial<QuestionNow>);
  return set && { do: 'question', id: op.id, ...(set.text === undefined ? {} : { of: textMark(now.text) }), set };
}

/** `now` is null for one that isn't there. A new one needs all it's made of. */
export function kindAfter(now: KindNow | null, op: KindOp): KindNow | null {
  const after = { hidden: false, ...now, ...given(op.set) };
  return after.label === undefined || after.page === undefined || after.shade === undefined ? null : (after as KindNow);
}
/** One that was made is put away again: what's been marked with it since keeps its color and its name. */
export function kindBack(now: KindNow, op: KindOp, was: KindChange | null): KindOp | null {
  if (!was) return now.hidden ? null : { do: 'kind', key: op.key, set: { hidden: true } };
  const left = given(op.set) as Partial<KindNow>;
  // a color is its page and its shade together: half of one you've picked since is a color nobody chose
  const yours = (['page', 'shade'] as const).some((k) => k in left && left[k] !== now[k]);
  const { page, shade, ...rest } = was as Partial<KindNow>;
  const set = back<KindNow>(now, left, yours ? rest : was as Partial<KindNow>);
  return set && { do: 'kind', key: op.key, set };
}

/** What there is of the folders, wherever a change to one is made. */
export interface FoldersNow {
  /** the folder an id comes to, whether or not it's been deleted */
  at(id: string): (FolderNow & { id: string }) | null;
  /** the folder a note is in, or null for none. Nothing when the note isn't there */
  of(note: string): string | null | undefined;
  /** the notes in a folder */
  held(id: string): string[];
}
/** The change that takes one back: notes that are still where it put them go back to where they were, and a folder it made goes when nothing's left in it. One of yours by the same name isn't one it made. */
export function folderBack(now: FoldersNow, op: FolderOp, was: FolderWas): FolderOp | null {
  const mine = now.at(op.id);
  const here = (id: string | null) => (id && now.at(id)?.id) ?? id;
  const notes = Object.fromEntries(Object.entries(was.notes).filter(([n]) => Object.hasOwn(op.notes, n) && now.of(n) !== undefined && here(now.of(n)!) === here(op.notes[n]!)));
  const made = !was.set && mine?.id === op.id && !mine.gone && now.held(op.id).every((n) => Object.hasOwn(notes, n));
  // one that has joined another by the same name since is the user's other folder too, and that one keeps its name
  const set = made ? { gone: true } : (was.set && mine?.id === op.id && back<FolderNow>({ name: mine.name, gone: mine.gone }, given(op.set) as Partial<FolderNow>, was.set as Partial<FolderNow>)) || {};
  if (!Object.keys(set).length && !Object.keys(notes).length) return null;
  // once the folder's gone, all there is to take back is that
  if ((!mine || mine.gone) && set.gone !== false) return null;
  return { do: 'folder', id: op.id, name: mine?.name ?? op.name, set, notes, ...(made ? { if_empty: true } : {}) };
}

// ------------------------------------------------------------------- words

/** Where a change shows. */
export type EditPlace = { to: 'verses'; start: number; end: number } | { to: 'note' | 'plan' | 'question' | 'research'; id: string } | { to: 'colors' } | { to: 'folder'; id: string } | { to: 'deleted' };
export function whereOf(op: EditOp): EditPlace {
  switch (op.do) {
    case 'highlight': {
      const [first] = [...op.at].sort((a, b) => a.start - b.start);
      return first ? { to: 'verses', start: first.start, end: first.end } : { to: 'colors' };
    }
    case 'mark': return { to: 'research', id: op.research_id };
    case 'name_color': case 'kind': return { to: 'colors' };
    case 'folder': return { to: 'folder', id: op.id };
    case 'plan': case 'note': case 'question': return { to: op.do, id: op.id };
    case 'restore': return op.items.length === 1 ? { to: op.items[0]!.kind, id: op.items[0]!.id } : { to: 'deleted' };
    case 'delete': return { to: 'deleted' };
  }
}
/** "Highlighted John 15:4–5" → "Claude highlighted John 15:4–5" */
export const saidBy = (agent: string, title: string): string => `${agent} ${title.slice(0, 1).toLowerCase()}${title.slice(1)}`;
/** One of each, and several. */
export const CALLED: Record<Deletable, readonly [string, string]> = { note: ['note', 'notes'], research: ['report', 'reports'], question: ['question', 'questions'], plan: ['plan', 'plans'] };
export const quoted = (s: string): string => `“${s.length > 80 ? `${s.slice(0, 79)}…` : s}”`;
/** What was deleted, by name: the note “The shepherd”, or “The shepherd” and 3 more notes. */
export function nameThings(things: ReadonlyArray<{ kind: Deletable; name: string }>): string {
  const [first] = things;
  const more = things.length - 1;
  if (!more) return `the ${CALLED[first!.kind][0]} ${quoted(first!.name)}`;
  if (more === 1) return things.map((t) => quoted(t.name)).join(' and ');
  return `${quoted(first!.name)} and ${more} more${things.every((t) => t.kind === first!.kind) ? ` ${CALLED[first!.kind][1]}` : ''}`;
}
/** When Undo finds nothing left of a change. */
export const STANDS = 'It’s been changed since, so it stays as it is.';
/** Under anything that asks whether to delete a note, a report, a question or a plan. */
export const CAN_COME_BACK = 'You can put it back for 30 days, from Recently Deleted.';
export const daysLeft = (n: number): string => (n === 1 ? 'Last day' : `${n} days left`);
