/**
 * Changes agents make to what's already in someone's study, when they ask:
 * highlights, notes, plans, questions, marks in reports, and deleting. Each is
 * worked out from our copy, made on it, and kept with what was there before, so
 * it can be undone. The devices hear of it with everything else in `changes` and
 * make the same change on what they have (packages/study/src/editsHere.ts).
 *
 * Something waiting for a yes is worked out again once it has one, from how
 * things are by then. When they've changed in the meantime, theirs stands.
 *
 * Nothing here is kept for longer than 30 days, or once the thing it's about is
 * hidden or deleted for good.
 */
import {
  COLOR_LOOK,
  editSent,
  folderCalled,
  folderName,
  isPlain,
  sameName,
  kindOf,
  lastVerse,
  LOOK_NAMES,
  MAX_PRAYED_SENT,
  ownHue,
  plainKey,
  PUT_BACK_MS,
  textMark,
  type AccessKey,
  type Anchor,
  type ChangeCard,
  type Deletable,
  type Deleted,
  type EditOp,
  type EditWas,
  type FolderChange,
  type ColorLegendEntry,
  type HighlightColorKey,
  type HighlightKey,
  type KindChange,
  type NoteChange,
  type NoteType,
  type Painted,
  type PlanChange,
  type QuestionChange,
  type QuoteMark,
  type StudyEdit,
  type Source,
} from '@bible-cli/api-schema';
import { hueOf, nearestOf } from '@bible-cli/open-light/hues';
import { chapterName, plainRef } from '@bible-cli/scripture/names';
import { formatRange } from '@divine-creative-ministries/bible-core';
import { dayName } from '@bible-cli/study/days';
import { CALLED, differing, folderBack, joined, kindAfter, kindBack, kindNow, nameThings, noteAfter, noteBack, noteDiffers, paint, planAfter, planBack, questionAfter, questionBack, quoted, unpaint, type FoldersNow, type Lit, type NoteNow, type PlanNow, type QuestionNow } from '@bible-cli/study/edits';
import { noteName } from '@bible-cli/study/noteWords';
import { handPicked, planDay, portionName } from '@bible-cli/study/plans';
import { quotesFor, quotesIn } from '@bible-cli/study/reportWords';
import { bareId, MADE_PREFIX, refsOf, type Companion } from './companion.ts';
import { unitsIn } from './guide.ts';
import { ofPrayer } from './prayer.ts';
import { ulid } from './util.ts';
import { MAX_NOTE } from './validate.ts';

/** What an agent asked for, checked. */
export type EditAsk =
  /** a color is a key or a name, as the agent said it */
  | { do: 'highlight'; at: Array<Anchor & { color: string | null }> }
  /** no color is a new one */
  | { do: 'kind'; color: string | null; label: string | null; hex: string | null }
  | { do: 'mark'; id: string; at: Array<{ sentence: string; color: string | null }> }
  | { do: 'plan'; id: string; day?: number; pace?: number; name?: string; start?: string }
  | { do: 'note'; id: string; add?: string; set: NoteChange }
  | { do: 'question'; id: string; set: QuestionChange }
  /** a folder goes by its name, as the agent said it */
  | { do: 'folder'; folder: string; rename?: string; gone?: true; add: string[]; out: string[] }
  | { do: 'delete'; ids: string[] }
  | { do: 'undo'; id: string | null };

/** A change that's ready to be made. */
export interface Ready {
  op: EditOp;
  /** "Highlighted John 15:4–5" */
  title: string;
  /** the same before it's done: "Highlight John 15:4–5" */
  asks: string;
  /** what's in it, a line each */
  lines: string[];
  /** what it's about, by the ids the devices know */
  touches: string[];
  anchors: Anchor[];
  undoes?: string;
}
/** Why it can't be, for the agent. `same` is when it's like that already. */
export type NotReady = { no: string; same?: true };

export interface EditPayload extends Omit<Ready, 'anchors' | 'title'> {
  /** once it's made */
  was?: EditWas;
  upto?: number;
  /** the change that took this one back */
  undone?: string;
  /** the user did it themselves, on a page in the agent's chat */
  yours?: true;
}
/** One of an agent's changes as it stands now, for the card in a chat (pages.ts). */
export interface ChangeNow extends Pick<ChangeCard, 'id' | 'title' | 'by' | 'at' | 'state' | 'undo' | 'lines' | 'marks' | 'color'> {
  op: EditOp;
  /** what it's about, as the switches in the app have it */
  about: AccessKey[];
}
interface EditRow {
  id: string;
  agent_id: string;
  agent_name: string;
  status: string;
  created_at: number;
  title: string;
  payload: string;
  edited_at: number | null;
  [k: string]: SqlStorageValue;
}

/** Where each kind that has an own copy here waits, once an agent deleted it, for it to be put back. */
const ASIDE = { note: 'deleted_note', plan: 'deleted_plan' } as const;
export type Aside = keyof typeof ASIDE;
const KINDS: Record<string, Deletable> = { nte: 'note', rsc: 'research', qst: 'question', pln: 'plan' };
const ACCESS: Record<Deletable, AccessKey> = { note: 'notes', research: 'research', question: 'questions', plan: 'plans' };
/** What a change is about, as the switches in the app have it. */
function aboutOf(op: EditOp): AccessKey[] {
  switch (op.do) {
    case 'highlight': case 'name_color': case 'kind': return ['highlights'];
    case 'mark': return ['research', 'highlights'];
    case 'folder': return ['notes'];
    case 'plan': case 'note': case 'question': return [ACCESS[op.do]];
    case 'delete': case 'restore': return [...new Set(op.items.map((i) => ACCESS[i.kind]))];
  }
}

const capital = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const colorName = (key: HighlightKey) => LOOK_NAMES[COLOR_LOOK[plainKey(key)]].toLowerCase();
/** What people call the five, for when that's all an agent was told. */
const COLOR_WORDS: Record<string, HighlightColorKey> = { gold: 'amber', yellow: 'amber', scarlet: 'rose', red: 'rose', green: 'sage', blue: 'sky', purple: 'lilac', violet: 'lilac' };
const plural = (n: number, [one, many]: readonly [string, string]) => `${n === 1 ? one : `${n} ${many}`}`;
const andMore = (all: string[]) => (all.length < 3 ? all.join(' and ') : `${all[0]} and ${all.length - 1} more places`);
/** "John 15:4–5", or "John 15" when it's all of it */
export function versesName({ start, end }: Anchor): string {
  const [book, chapter] = [Math.floor(start / 1e6), Math.floor(start / 1000) % 1000];
  return start % 1000 <= 1 && end % 1000 === lastVerse(book, chapter) ? chapterName(book, chapter) : plainRef(formatRange(start, end));
}
const span = (anchors: readonly Anchor[]) => [anchors.length ? Math.min(...anchors.map((a) => a.start)) : null, anchors.length ? Math.max(...anchors.map((a) => a.end)) : null] as const;

type PlanHere = { own: boolean; now: PlanNow; at: number; length: number; units: ReturnType<typeof unitsIn>; scope: string };

export class Edits {
  constructor(private sql: SqlStorage, private companion: Companion) {}

  // ------------------------------------------------------- what's here now

  private one<T extends Record<string, SqlStorageValue>>(q: string, ...args: SqlStorageValue[]): T | null {
    return this.sql.exec<T>(q, ...args).toArray()[0] ?? null;
  }
  private own(type: Aside, id: string) {
    const r = this.one<{ data: string; updated_at: number }>('SELECT data, updated_at FROM study WHERE type = ? AND id = ?', type, id);
    return r && { d: JSON.parse(r.data) as Record<string, unknown>, at: r.updated_at };
  }
  private made(type: 'note' | 'plan' | 'research', id: string) {
    const r = this.one<{ payload: string; anchors: string; title: string; edited_at: number | null; created_at: number }>("SELECT payload, anchors, title, edited_at, created_at FROM items WHERE id = ? AND kind = ? AND status = 'saved'", `${MADE_PREFIX[type]}_${id}`, type);
    return r && { p: JSON.parse(r.payload) as Record<string, unknown>, anchors: JSON.parse(r.anchors) as Anchor[], title: r.title, at: r.edited_at ?? r.created_at, created_at: r.created_at };
  }
  private note(id: string): { own: boolean; now: NoteNow; at: number } | null {
    const of = (d: Record<string, unknown>, anchors: Anchor[]): NoteNow => ({ title: (d.title as string | null) || null, body_md: String(d.body_md), type: (d.type as NoteType | undefined) ?? 'journal', anchors, ...ofPrayer(d) });
    const mine = this.own('note', id);
    if (mine) return { own: true, now: of(mine.d, (mine.d.anchors as Anchor[] | undefined) ?? []), at: mine.at };
    const theirs = this.made('note', id);
    return theirs && { own: false, now: of(theirs.p, theirs.anchors), at: theirs.at };
  }
  private plan(id: string): PlanHere | null {
    const mine = this.own('plan', id);
    const theirs = mine ? null : this.made('plan', id);
    const d = mine?.d ?? theirs?.p;
    if (!d) return null;
    const units = unitsIn(d);
    return {
      own: !!mine, at: (mine ?? theirs)!.at, units, scope: String(d.scope), length: units?.length ?? (Number(d.length ?? d.chapter_count) || 0),
      now: { cursor: Number(d.cursor) || 0, pace: Math.max(1, Math.round(Number(d.pace)) || 1), name: String(d.name), start_date: String(d.start_date || new Date(theirs?.created_at ?? Date.now()).toISOString().slice(0, 10)) },
    };
  }
  private question(id: string): { row: string; now: QuestionNow; at: number } | null {
    const r = this.one<{ id: string; text: string; anchors: string; updated_at: number }>('SELECT id, text, anchors, updated_at FROM questions WHERE id IN (?, ?) AND deleted_at IS NULL', id, `qst_${id}`);
    return r && { row: r.id, now: { text: r.text, anchors: JSON.parse(r.anchors) as Anchor[] }, at: r.updated_at };
  }
  /** The folders and what's in them. `after` is a change that may have deleted one: nothing's kept here of a folder that's gone. */
  private foldersNow(after?: EditOp): FoldersNow {
    const at = this.companion.folders.finder();
    const inside = (d: Record<string, unknown>) => at(d.folder_id)?.id ?? null;
    return {
      at: (id) => {
        const f = at(id);
        return f ? { id: f.id, name: f.name, gone: false } : after?.do === 'folder' && after.id === id && after.set.gone ? { id, name: after.name, gone: true } : null;
      },
      of: (note) => {
        const d = this.own('note', note)?.d ?? this.made('note', note)?.p;
        return d && inside(d);
      },
      held: (id) => [
        ...this.sql.exec<{ id: string; data: string }>("SELECT id, data FROM study WHERE type = 'note' AND json_extract(data, '$.folder_id') IS NOT NULL").toArray(),
        ...this.sql.exec<{ id: string; data: string }>("SELECT id, payload AS data FROM items WHERE kind = 'note' AND status = 'saved' AND json_extract(payload, '$.folder_id') IS NOT NULL").toArray(),
      ].filter((n) => inside(JSON.parse(n.data) as Record<string, unknown>) === id).map((n) => bareId(n.id)),
    };
  }
  private lit(at: readonly Anchor[]): Lit[] {
    const [a, z] = span(at);
    if (a === null || z === null) return [];
    return this.sql
      .exec<{ id: string; v_start: number; v_end: number; updated_at: number; data: string }>("SELECT id, v_start, v_end, updated_at, data FROM study WHERE type = 'highlight' AND v_start <= ? AND v_end >= ?", z, a)
      .toArray()
      .map((r) => {
        const d = JSON.parse(r.data) as { color_key: HighlightKey; tags?: string[] };
        return { id: r.id, start: r.v_start, end: r.v_end, color: d.color_key, tags: d.tags ?? [], updated_at: r.updated_at };
      });
  }
  /** A color, for people: "gold (Promise)", or the name of one of their own. */
  private means = (color: HighlightKey): string => {
    const kind = kindOf(this.companion.legend(), color);
    return isPlain(kind) ? `${colorName(color)} (${kind.label})` : quoted(kind.label);
  };
  /** The kind of highlight an agent means: by its key, what the user calls it, or for one of the five, its color. */
  private kind(said: string): ColorLegendEntry | null {
    const legend = this.companion.legend();
    const low = said.toLowerCase();
    const named = (l: ColorLegendEntry) => l.label.toLowerCase() === low;
    return legend.find((l) => l.key === low) ?? legend.find((l) => !l.hidden && named(l)) ?? legend.find((l) => l.key === COLOR_WORDS[low] && isPlain(l)) ?? legend.find(named) ?? null;
  }
  private noSuch(said: string): NotReady {
    const have = this.companion.legend().filter((l) => !l.hidden).map((l) => `${l.key} (${l.label})`);
    return { no: `The user has no highlight called ${quoted(said)}. They have ${have.join(', ')}. If they want a new one, call name_color with a name and a hex, and leave color out.` };
  }
  /** The same list with each color as its key, or the first that isn't one of theirs. */
  private keyed<T extends { color: string | null }>(all: readonly T[]): Array<Omit<T, 'color'> & { color: HighlightKey | null }> | NotReady {
    const out = [];
    for (const x of all) {
      const kind = x.color === null ? null : this.kind(x.color);
      if (x.color !== null && !kind) return this.noSuch(x.color);
      out.push({ ...x, color: kind?.key ?? null });
    }
    return out;
  }
  private marks(id: string): Array<{ quote: string; color_key: HighlightKey }> | null {
    const r = this.made('research', id);
    return r && ((r.p.marks as Array<{ quote: string; color_key: HighlightKey }> | undefined) ?? []);
  }

  /** What an id is of. The user's own have nothing in front to say. */
  private kindOf(given: string): { kind: Deletable; id: string } | null {
    const id = bareId(given);
    const said = given === id ? undefined : KINDS[given.slice(0, 3)];
    if (given !== id && !said) return null;
    const here = { note: () => this.note(id), plan: () => this.plan(id), question: () => this.question(id), research: () => this.made('research', id) };
    for (const kind of said ? [said] : (['note', 'question', 'plan', 'research'] as const)) if (here[kind]()) return { kind, id };
    return null;
  }
  private nameOf(kind: Deletable, id: string): string {
    if (kind === 'note') return noteName(this.note(id)!.now);
    if (kind === 'question') return this.question(id)!.now.text;
    return kind === 'plan' ? this.plan(id)!.now.name : String(this.made('research', id)!.title);
  }

  // ----------------------------------------------------- what was asked for

  /** Works out what an agent asked for, from what's here. `may` is what it's allowed to read: it can't change anything else. */
  ready(agent: string, ask: EditAsk, may: (what: AccessKey) => boolean): Ready | NotReady {
    const off = (what: string) => ({ no: `The user turned off ${what} access for this agent, so it can't change those.` });
    switch (ask.do) {
      case 'highlight': {
        const want = this.keyed(ask.at);
        if ('no' in want) return want;
        // the ones that aren't that color yet
        if (!paint(this.lit(want), want, 'x').was.length) return { no: want.some((a) => a.color) ? 'Those verses are highlighted that way already.' : 'Those verses have no highlight to take off.', same: true };
        // one of them is named in the title already
        const lines = want.map((a) => (want.length === 1 ? capital(a.color ? this.means(a.color) : 'no color') : `${versesName(a)}: ${a.color ? this.means(a.color) : 'no color'}`));
        const [on, gone] = [want.filter((a) => a.color), want.filter((a) => !a.color)];
        const where = (all: readonly Anchor[]) => andMore([...new Set(all.map(versesName))]);
        const [title, asks] = on.length ? [`Highlighted ${where(on)}`, `Highlight ${where(on)}`] : [`Took the color off ${where(gone)}`, `Take the color off ${where(gone)}`];
        return { op: { do: 'highlight', at: want, made: [], over: [] }, title, asks, lines, touches: [], anchors: want.map(({ start, end }) => ({ start, end })).slice(0, 50) };
      }
      case 'kind':
        return this.readyKind(ask);
      case 'mark': {
        if (!may('highlights')) return off('highlights');
        const id = bareId(ask.id);
        const report = this.made('research', id);
        if (!report) return { no: `No report or research with id "${ask.id}" that you may read. Find it with search_research.` };
        const all = quotesIn(report.p as { summary?: string; body_md: string; blocks?: unknown });
        const want = this.keyed(ask.at);
        if ('no' in want) return want;
        const at = new Map<string, HighlightKey | null>();
        for (const { sentence, color } of want) {
          const quotes = quotesFor(all, sentence);
          if (!quotes.length) return { no: `That report has no sentence ${quoted(sentence)}. Give each one word for word, as get_research has it.` };
          for (const q of quotes) at.set(q, color);
        }
        const have = this.marks(id)!;
        const change = [...at].filter(([quote, color]) => (have.find((m) => m.quote === quote)?.color_key ?? null) !== color).map(([quote, color]) => ({ quote, color }));
        if (!change.length) return { no: 'Those sentences are marked that way already.', same: true };
        const what = change.length === 1 ? 'a sentence' : `${change.length} sentences`;
        const on = change.some((m) => m.color);
        return {
          op: { do: 'mark', research_id: id, at: change }, title: on ? `Highlighted ${what} in ${quoted(report.title)}` : `Took the color off ${what} in ${quoted(report.title)}`, asks: on ? `Highlight ${what} in ${quoted(report.title)}` : `Take the color off ${what} in ${quoted(report.title)}`,
          lines: change.map((m) => `${m.quote}: ${m.color ? this.means(m.color) : 'no color'}`), touches: [id], anchors: [],
        };
      }
      case 'plan':
        return this.readyPlan(ask);
      case 'note':
        return this.readyNote(ask);
      case 'folder':
        return this.readyFolder(ask);
      case 'question': {
        const id = bareId(ask.id);
        const q = this.question(id);
        if (!q) return { no: `No question with id "${ask.id}" on the user's board. Use list_questions to find question ids.` };
        if (!differing(q.now, { ...q.now, ...ask.set } as QuestionNow)) return { no: 'The question says that already.', same: true };
        const text = ask.set.text ?? q.now.text;
        return {
          op: { do: 'question', id, ...(ask.set.text === undefined ? {} : { of: textMark(q.now.text) }), set: ask.set },
          title: `Edited a question: ${quoted(text)}`, asks: `Edit a question: ${quoted(text)}`,
          lines: [...(ask.set.text === undefined ? [] : [`Before: ${q.now.text}`, `After: ${ask.set.text}`]), ...(ask.set.anchors ? [`About: ${refsOf(ask.set.anchors).map(plainRef).join(', ') || 'no passage'}`] : [])],
          touches: [id], anchors: (ask.set.anchors ?? q.now.anchors).slice(0, 50),
        };
      }
      case 'delete': {
        const items: Deleted[] = [];
        const names: string[] = [];
        for (const given of new Set(ask.ids)) {
          const it = this.kindOf(given);
          if (!it) return { no: given.startsWith('wgt_') ? 'Widgets are deleted in the app, under My widgets.' : `Nothing with id "${given}" that you may delete. It takes the ids of notes, reports, research, questions and plans, as the other tools give them. Nothing was deleted.` };
          if (!may(ACCESS[it.kind])) return off(ACCESS[it.kind]);
          if (items.some((i) => i.id === it.id)) continue;
          const words = it.kind === 'note' ? this.note(it.id)!.now.body_md : it.kind === 'question' ? this.question(it.id)!.now.text : null;
          items.push({ ...it, ...(words === null ? {} : { of: textMark(words) }) });
          names.push(this.nameOf(it.kind, it.id));
        }
        return { op: { do: 'delete', items }, ...this.called('Deleted', 'Delete', items, names), touches: items.map((i) => i.id), anchors: [] };
      }
      case 'undo': {
        const row = ask.id
          ? this.one<EditRow>("SELECT * FROM items WHERE kind = 'edit' AND status = 'saved' AND agent_id = ? AND id = ?", agent, ask.id.startsWith('edt_') ? ask.id : `edt_${ask.id}`)
          : this.one<EditRow>("SELECT * FROM items WHERE kind = 'edit' AND status = 'saved' AND agent_id = ? AND json_extract(payload, '$.undone') IS NULL AND json_extract(payload, '$.undoes') IS NULL ORDER BY edited_at DESC, id DESC LIMIT 1", agent);
        if (!row) return { no: ask.id ? `No change of yours with id "${ask.id}". It may be more than 30 days old, or made by another agent. The user can undo any of them in the app.` : 'There’s no change of yours to undo.' };
        const p = JSON.parse(row.payload) as EditPayload;
        const closed = aboutOf(p.op).find((what) => !may(what));
        if (closed) return off(closed);
        if (p.undoes) return { no: 'That was undoing something already. To do it again, make the change again.' };
        const op = p.undone ? null : this.takeBack(p.op, p.was!);
        if (!op) return { no: 'There’s nothing left of that to undo: it’s been undone, or the user has changed it since. The app has the rest.', same: true };
        const small = `${row.title.slice(0, 1).toLowerCase()}${row.title.slice(1)}`;
        return { op, title: `Undid a change: ${small}`, asks: `Undo a change: ${small}`, lines: p.lines, touches: p.touches, anchors: [], undoes: row.id };
      }
    }
  }

  private called(did: string, does: string, items: readonly Deleted[], names: string[]): Pick<Ready, 'title' | 'asks' | 'lines'> {
    const what = nameThings(items.map((it, i) => ({ kind: it.kind, name: names[i]! })));
    return { title: `${did} ${what}`, asks: `${does} ${what}`, lines: names.length === 1 ? [] : names.map((n, i) => `${capital(CALLED[items[i]!.kind][0])}: ${n}`) };
  }

  private readyPlan(ask: Extract<EditAsk, { do: 'plan' }>): Ready | NotReady {
    const id = bareId(ask.id);
    const plan = this.plan(id);
    if (!plan) return { no: `No plan with id "${ask.id}" that you may change. list_plans has them. One that's waiting for the user's OK can't be changed yet.` };
    const { now, length } = plan;
    if (ask.pace !== undefined && ask.pace !== now.pace) {
      if (handPicked(plan)) return { no: 'This plan has a reading chosen for each day, so it has no pace to change. Make a new plan with save_plan.' };
      if (this.companion.guide(id)?.guide.days?.length || this.companion.guide(`${MADE_PREFIX.plan}_${id}`)?.guide.days?.length) return { no: 'This plan has something written for certain days, and another pace would put it with the wrong readings. Make a new plan with save_plan.' };
    }
    const pace = ask.pace ?? now.pace;
    const days = Math.max(1, Math.ceil(length / pace));
    if (ask.day !== undefined && ask.day > days + 1) return { no: `That plan has ${days} days${ask.pace ? ' at that pace' : ''}. To finish it, use day ${days + 1}.` };
    const all: PlanChange = { cursor: ask.day === undefined ? undefined : Math.min((ask.day - 1) * pace, length), pace: ask.pace, name: ask.name, start_date: ask.start };
    // only what's different, so taking it back touches nothing else
    const set = Object.fromEntries(Object.entries(all).filter(([k, v]) => v !== undefined && v !== now[k as keyof PlanNow])) as PlanChange;
    const parts = Object.keys(set);
    if (!parts.length) return { no: 'The plan is like that already.', same: true };
    const name = quoted(now.name);
    const at = (cursor: number) => (cursor >= length ? days + 1 : Math.floor(cursor / pace) + 1);
    let [title, asks] = [`Changed ${name}`, `Change ${name}`];
    const lines: string[] = [];
    if (set.cursor !== undefined) {
      const [from, to] = [at(now.cursor), at(set.cursor)];
      const which = to - from === 1 ? `day ${from}` : `days ${from}–${to - 1}`;
      if (parts.length === 1) [title, asks] = to > days ? [`Finished ${name}`, `Finish ${name}`] : to > from ? [`Marked ${which} read in ${name}`, `Mark ${which} read in ${name}`] : [`Went back to day ${to} in ${name}`, `Go back to day ${to} in ${name}`];
      const reads = plan.units?.slice(Math.min(now.cursor, set.cursor), Math.max(now.cursor, set.cursor)) ?? [];
      lines.push(to > from ? `Read: ${portionName(reads) || which}` : `Not read any more: ${portionName(reads) || which}`);
      if (to <= days && plan.units) lines.push(`Next: day ${to}, ${planDay({ cursor: set.cursor, pace, units: plan.units }).today.join(', ')}`);
    }
    if (set.pace !== undefined) {
      if (parts.length === 1) [title, asks] = [`Changed ${name} to ${plural(set.pace, ['1 chapter', 'chapters'])} a day`, `Change ${name} to ${plural(set.pace, ['1 chapter', 'chapters'])} a day`];
      lines.push(`${plural(set.pace, ['1 chapter', 'chapters'])} a day, ${days} days`);
    }
    if (set.name !== undefined) {
      if (parts.length === 1) [title, asks] = [`Renamed ${name} to ${quoted(set.name)}`, `Rename ${name} to ${quoted(set.name)}`];
      lines.push(`Name: ${set.name}`);
    }
    if (set.start_date !== undefined) {
      if (parts.length === 1) [title, asks] = [`Changed when ${name} started`, `Change when ${name} started`];
      lines.push(`Started: ${set.start_date}`);
    }
    return { op: { do: 'plan', id, ...(set.cursor === undefined ? {} : { from: now.cursor }), set }, title, asks, lines, touches: [id], anchors: [] };
  }

  private readyNote(ask: Extract<EditAsk, { do: 'note' }>): Ready | NotReady {
    const id = bareId(ask.id);
    const note = this.note(id);
    if (!note) return { no: `No note with id "${ask.id}" that you may read. Find it with search_notes or search_my_study.` };
    const { now } = note;
    const most = (n: number, what: string) => ({ no: `That note is ${n.toLocaleString('en-US')} characters, and ${MAX_NOTE.toLocaleString('en-US')} is the most that can be ${what}. Offer to save a new note instead.` });
    if (ask.set.body_md !== undefined && now.body_md.length > MAX_NOTE) return most(now.body_md.length, 'rewritten at once');
    if (ask.add && now.body_md.length + ask.add.length > MAX_NOTE) return most(now.body_md.length + ask.add.length, 'in a note');
    const { prayed, answered_on: on = now.answered_on, answer } = ask.set;
    if ((prayed || ask.set.answered_on !== undefined || answer !== undefined) && (ask.set.type ?? now.type) !== 'prayer') return { no: `${quoted(noteName(now))} isn’t a prayer, so it can’t be marked as prayed or answered. If the user means it as one, give type: "prayer" in the same call.` };
    if (answer && !on) return { no: 'Say when it was answered too, with answered_on. If they haven’t said, ask them.' };
    const op: Extract<EditOp, { do: 'note' }> = { do: 'note', id, ...(ask.set.body_md === undefined ? {} : { of: textMark(now.body_md) }), ...(ask.add ? { add: ask.add } : {}), set: ask.set };
    const was = noteDiffers(now, noteAfter(now, op)!);
    if (!was) return { no: 'The note is like that already.', same: true };
    const name = quoted(noteName(now));
    // the day it was answered and what happened are one thing to say
    const parts = new Set(Object.keys(was).map((k) => (k === 'answer' ? 'answered_on' : k)));
    const { set } = ask;
    const days = Object.entries(was.prayed ?? {});
    const [marked, taken] = [days.filter(([, had]) => !had).map(([d]) => d), days.filter(([, had]) => had).map(([d]) => d)];
    const which = (all: string[]) => (all.length === 1 ? `on ${dayName(all[0]!, this.companion.today())}` : `on ${all.length} days`);
    let [title, asks] = [`Edited ${name}`, `Edit ${name}`];
    if (parts.size === 1) {
      if (ask.add) [title, asks] = [`Added to ${name}`, `Add to ${name}`];
      else if (was.body_md !== undefined) [title, asks] = [`Rewrote ${name}`, `Rewrite ${name}`];
      else if (was.title !== undefined) [title, asks] = set.title ? [`Renamed ${name} to ${quoted(set.title)}`, `Rename ${name} to ${quoted(set.title)}`] : [`Took the title off ${name}`, `Take the title off ${name}`];
      else if (was.anchors) [title, asks] = [`Changed which passages ${name} is about`, `Change which passages ${name} is about`];
      else if (parts.has('answered_on')) [title, asks] = !on ? [`Marked ${name} as not answered yet`, `Mark ${name} as not answered yet`] : now.answered_on ? [`Changed how ${name} was answered`, `Change how ${name} was answered`] : [`Marked ${name} as answered`, `Mark ${name} as answered`];
      else if (marked.length && !taken.length) [title, asks] = [`Marked ${name} as prayed ${which(marked)}`, `Mark ${name} as prayed ${which(marked)}`];
      else if (taken.length && !marked.length) [title, asks] = [`Marked ${name} as not prayed ${which(taken)}`, `Mark ${name} as not prayed ${which(taken)}`];
      else if (days.length) [title, asks] = [`Changed the days ${name} was prayed`, `Change the days ${name} was prayed`];
    }
    // named in the title already when it's one day and nothing else
    const named = parts.size === 1 && days.length === 1;
    const said = (all: string[]) => all.map((d) => dayName(d, this.companion.today())).join(', ');
    return {
      op, title, asks,
      lines: [
        ...(set.title === undefined || !('title' in was) ? [] : [`Title: ${set.title ?? 'none'}`]), ...(set.type && was.type ? [`Kind: ${set.type}`] : []),
        ...(set.anchors && was.anchors ? [`About: ${refsOf(set.anchors).map(plainRef).join(', ') || 'no passage'}`] : []), ...(marked.length && !named ? [`Prayed: ${said(marked)}`] : []), ...(taken.length && !named ? [`Not prayed: ${said(taken)}`] : []),
        ...(on && parts.has('answered_on') ? [`Answered: ${dayName(on, '')}`, ...(answer && 'answer' in was ? [answer] : [])] : []), ...(ask.add ? [ask.add] : set.body_md === undefined ? [] : [set.body_md]),
      ],
      touches: [id], anchors: (set.anchors ?? now.anchors).slice(0, 50),
    };
  }

  private readyFolder(ask: Extract<EditAsk, { do: 'folder' }>): Ready | NotReady {
    const { folders } = this.companion;
    const mine = folders.called(ask.folder);
    const name = mine?.name ?? folderName(ask.folder);
    const said = quoted(name);
    const now = this.foldersNow();
    if (!mine && (ask.gone || ask.rename || (ask.out.length && !ask.add.length))) {
      const have = folders.all().map((f) => quoted(f.name));
      return { no: `The user has no folder called ${said}. ${have.length ? `They have ${have.join(', ')}.` : 'They have no folders yet.'}` };
    }
    if (mine && ask.gone) {
      const left = now.held(mine.id).length;
      return {
        op: { do: 'folder', id: mine.id, name, set: { gone: true }, notes: {} }, title: `Deleted the folder ${said}`, asks: `Delete the folder ${said}`,
        lines: left ? [`${left === 1 ? 'The note in it stays' : `The ${left} notes in it stay`} in the journal`] : [], touches: [], anchors: [],
      };
    }
    const taken = ask.rename && folderCalled(folders.all(), ask.rename, mine!.id);
    if (taken) return { no: `They already have another folder called ${quoted(taken.name)}. Give this one a different name, or put its notes in that one.` };
    const id = mine?.id ?? ulid();
    const notes: Record<string, string | null> = {};
    const moved: Record<'in' | 'out', string[]> = { in: [], out: [] };
    for (const [way, given] of [...ask.add.map((x) => ['in', x] as const), ...ask.out.map((x) => ['out', x] as const)]) {
      const note = bareId(given);
      const words = this.note(note);
      if (!words) return { no: `No note with id "${given}" that you may read, so nothing was changed. Use the ids from search_notes.` };
      // like that already, or named twice
      if ((now.of(note) === id) === (way === 'in') || Object.hasOwn(notes, note)) continue;
      notes[note] = way === 'in' ? id : null;
      moved[way].push(noteName(words.now));
    }
    const set: FolderChange = !mine ? { name } : ask.rename && ask.rename !== mine.name ? { name: ask.rename } : {};
    const touches = Object.keys(notes);
    if (mine && !set.name && !touches.length) return { no: ask.add.length || ask.out.length || ask.rename ? 'It’s like that already.' : `They already have a folder called ${said}.`, same: true };
    const some = (all: string[]) => (all.length === 1 ? quoted(all[0]!) : `${all.length} notes`);
    const [into, out] = [moved.in, moved.out];
    const [title, asks] =
      !mine ? ['Made', 'Make'].map((did) => `${did} a folder called ${said}${into.length ? ` with ${plural(into.length, ['a note', 'notes'])} in it` : ''}`)
      : !touches.length ? ['Renamed', 'Rename'].map((did) => `${did} the folder ${said} to ${quoted(set.name!)}`)
      : set.name || (into.length && out.length) ? ['Changed', 'Change'].map((did) => `${did} the folder ${said}`)
      : into.length ? [`Put ${some(into)} in ${said}`, `Put ${some(into)} in ${said}`]
      : ['Took', 'Take'].map((did) => `${did} ${some(out)} out of ${said}`);
    // when it's all in the title already, there's nothing more to say
    const told = !!mine && touches.length === 1 && !set.name;
    return {
      op: { do: 'folder', id, name, set, notes }, title: title!, asks: asks!, touches, anchors: [],
      lines: told ? [] : [...(mine && set.name && touches.length ? [`Name: ${set.name}`] : []), ...into.map((n) => (out.length ? `In: ${n}` : n)), ...out.map((n) => (into.length ? `Out: ${n}` : n))],
    };
  }

  /** A new kind of highlight, or another name or color for one they have. */
  private readyKind({ color, label, hex }: Extract<EditAsk, { do: 'kind' }>): Ready | NotReady {
    const made = { lines: [] as string[], touches: [], anchors: [] };
    const hue = hex ? hueOf(hex) : null;
    const kind = color ? this.kind(color) : null;
    if (color && !kind) return this.noSuch(color);
    const same = label ? sameName(this.companion.legend(), label, kind?.key) : undefined;
    if (!kind) {
      if (same) return { no: `They already have one called ${quoted(same.label)}, with the key ${same.key}. Use that one, or give the new one another name.`, same: true };
      const key: HighlightKey = `${nearestOf(hue!)}.${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
      return { ...made, op: { do: 'kind', key, set: { label: label!, ...hue! } }, title: `Made a highlight called ${quoted(label!)}`, asks: `Make a highlight called ${quoted(label!)}` };
    }
    // they're asked for by name, so there's only one of each
    if (same) return { no: `They already have another one called ${quoted(same.label)}, with the key ${same.key}. Give this one a different name.` };
    const set: KindChange = { ...(label && label !== kind.label ? { label } : {}), ...(hue && (hue.page !== kind.page || hue.shade !== kind.shade) ? hue : {}) };
    if (!Object.keys(set).length) return { no: 'It’s like that already.', same: true };
    const before = set.label ? [`Before: ${kind.label}`] : [];
    // the five by name alone, the way every version of the app knows it
    if (set.label && set.page === undefined && isPlain(kind)) {
      const said = colorName(kind.key);
      return { ...made, op: { do: 'name_color', color: plainKey(kind.key), label: set.label }, title: `Named the ${said} color ${quoted(set.label)}`, asks: `Name the ${said} color ${quoted(set.label)}`, lines: before };
    }
    const [title, asks] =
      set.label === undefined ? [`Gave ${quoted(kind.label)} another color`, `Give ${quoted(kind.label)} another color`]
      : set.page === undefined ? [`Renamed a highlight ${quoted(set.label)}`, `Rename a highlight ${quoted(set.label)}`]
      : [`Renamed a highlight ${quoted(set.label)} and gave it another color`, `Rename a highlight ${quoted(set.label)} and give it another color`];
    return { ...made, op: { do: 'kind', key: kind.key, set }, title, asks, lines: before };
  }

  /** The change that takes one back, from how our copy is now. */
  private takeBack(op: EditOp, was: EditWas): EditOp | null {
    if (op.do === 'highlight' && was.do === 'highlight') {
      const at = unpaint(this.lit(was.at), op.at, was.at);
      return at.length ? { do: 'highlight', at, made: [], over: [] } : null;
    }
    if (op.do === 'mark' && was.do === 'mark') {
      const have = this.marks(op.research_id);
      const at = !have ? [] : was.at.filter((w) => (have.find((m) => m.quote === w.quote)?.color_key ?? null) === op.at.find((m) => m.quote === w.quote)?.color);
      return at.length ? { do: 'mark', research_id: op.research_id, at } : null;
    }
    if (op.do === 'name_color' && was.do === 'name_color') return kindOf(this.companion.legend(), op.color).label === op.label ? { do: 'name_color', color: op.color, label: was.label } : null;
    if (op.do === 'kind' && was.do === 'kind') {
      const mine = this.companion.legend().find((l) => l.key === op.key);
      return mine ? kindBack(kindNow(mine), op, was.set) : null;
    }
    if (op.do === 'plan' && was.do === 'plan') {
      const plan = this.plan(op.id);
      return plan && planBack(plan.now, op, was.set);
    }
    if (op.do === 'note' && was.do === 'note') {
      const note = this.note(op.id);
      return note && noteBack(note.now, op, was.set);
    }
    if (op.do === 'question' && was.do === 'question') {
      const q = this.question(op.id);
      return q && questionBack(q.now, op, was.set);
    }
    if (op.do === 'folder' && was.do === 'folder') return folderBack(this.foldersNow(op), op, was);
    if (op.do === 'delete' && was.do === 'items') {
      const items = op.items.filter((i) => Object.hasOwn(was.at, i.id) && this.deletedAt(i.kind, i.id) !== null).map(({ kind, id }) => ({ kind, id }));
      return items.length ? { do: 'restore', items } : null;
    }
    return null;
  }

  // ----------------------------------------------------------- making it

  /** Makes a change on our copy and puts it in line for the devices. False when there's nothing of it to make by now. */
  make(item: string): boolean {
    const row = this.one<EditRow>('SELECT * FROM items WHERE id = ?', item)!;
    const p = JSON.parse(row.payload) as EditPayload;
    const now = Date.now();
    const done = this.apply(item, p.op, now);
    if (!done) return false;
    this.sql.exec('UPDATE items SET payload = ?, edited_at = ? WHERE id = ?', JSON.stringify({ ...p, op: done.op, was: done.was, upto: done.upto } satisfies EditPayload), now, item);
    if (p.undoes) this.sql.exec("UPDATE items SET payload = json_set(payload, '$.undone', ?) WHERE id = ?", item, p.undoes);
    this.companion.changed('edit', item);
    return true;
  }

  /** `upto` is later than all it touches, so every device can tell what came before it. */
  private apply(edit: string, op: EditOp, now: number): { op: EditOp; was: EditWas; upto: number } | null {
    const after = (...at: number[]) => Math.max(now, ...at.map((t) => t + 1));
    switch (op.do) {
      case 'highlight': {
        const rows = this.lit(op.at);
        const { drop, make, was } = paint(rows, op.at, edit);
        if (!was.length) return null;
        const upto = after(...rows.map((r) => r.updated_at));
        const over = rows.filter((r) => drop.includes(r.id));
        for (const id of drop) this.sql.exec("DELETE FROM study WHERE type = 'highlight' AND id = ?", id);
        for (const h of make) this.sql.exec("INSERT OR REPLACE INTO study (type, id, updated_at, v_start, v_end, data) VALUES ('highlight', ?, ?, ?, ?, ?)", h.id, upto, h.start, h.end, JSON.stringify({ color_key: h.color, tags: h.tags }));
        return { op: { do: 'highlight', at: op.at, made: make.map((h) => h.id), over: over.map(({ updated_at: _, ...h }) => h) }, was: { do: 'highlight', at: was }, upto };
      }
      case 'mark': {
        const have = this.marks(op.research_id);
        if (!have) return null;
        const at = op.at.filter((m) => (have.find((h) => h.quote === m.quote)?.color_key ?? null) !== m.color);
        if (!at.length) return null;
        const was: QuoteMark[] = at.map((m) => ({ quote: m.quote, color: have.find((h) => h.quote === m.quote)?.color_key ?? null }));
        const marks = [...have.filter((h) => !at.some((m) => m.quote === h.quote)), ...at.flatMap((m) => (m.color ? [{ quote: m.quote, color_key: m.color }] : []))];
        this.sql.exec("UPDATE items SET payload = json_set(payload, '$.marks', json(?)) WHERE id = ?", JSON.stringify(marks), `${MADE_PREFIX.research}_${op.research_id}`);
        return { op: { ...op, at }, was: { do: 'mark', at: was }, upto: now };
      }
      case 'name_color': case 'kind': {
        const change = op.do === 'kind' ? op : ({ do: 'kind', key: op.color, set: { label: op.label } } as const);
        const legend = this.companion.legend();
        const mine = legend.find((l) => l.key === change.key);
        const next = kindAfter(mine ? kindNow(mine) : null, change);
        const was = mine && next ? differing(kindNow(mine), next) : null;
        if (!next || (mine && !was)) return null;
        const upto = after(this.one<{ updated_at: number }>("SELECT updated_at FROM study WHERE type = 'legend'")?.updated_at ?? 0);
        const entries: ColorLegendEntry[] = mine ? legend.map((l) => (l === mine ? { ...l, ...next } : l)) : [...legend, { key: change.key, ...next }];
        this.sql.exec("INSERT OR REPLACE INTO study (type, id, updated_at, v_start, v_end, data) VALUES ('legend', 'legend', ?, NULL, NULL, ?)", upto, JSON.stringify({ entries }));
        return { op, was: op.do === 'kind' ? { do: 'kind', set: was } : { do: 'name_color', label: mine!.label }, upto };
      }
      case 'plan': {
        const plan = this.plan(op.id);
        const next = plan && planAfter(plan.now, op);
        const was = next && differing(plan.now, next);
        if (!was) return null;
        const upto = after(plan.at);
        this.write('plan', op.id, plan.own, next, upto);
        return { op, was: { do: 'plan', set: was }, upto };
      }
      case 'note': {
        const note = this.note(op.id);
        const next = note && noteAfter(note.now, op);
        const was = next && noteDiffers(note.now, next);
        if (!was) return null;
        const upto = after(note.at);
        const { prayed, answered_on, answer, ...words } = next;
        // what's only said of a prayer isn't put with any other note
        this.write('note', op.id, note.own, words.type === 'prayer' ? { ...words, prayed: prayed.slice(-MAX_PRAYED_SENT), answered_on, answer } : words, upto, next.anchors);
        return { op, was: { do: 'note', set: was }, upto };
      }
      case 'question': {
        const q = this.question(op.id);
        const next = q && questionAfter(q.now, op);
        const was = next && differing(q.now, next);
        if (!was) return null;
        const upto = after(q.at);
        this.sql.exec('UPDATE questions SET text = ?, anchors = ?, refs = ?, updated_at = ? WHERE id = ?', next.text, JSON.stringify(next.anchors), JSON.stringify(refsOf(next.anchors)), upto, q.row);
        return { op, was: { do: 'question', set: was }, upto };
      }
      case 'folder': {
        const { folders } = this.companion;
        const [had, all, at] = [this.foldersNow(), folders.all(), folders.finder()];
        const mine = all.find((f) => f.id === at(op.id)?.id);
        const back = op.set.gone === false;
        // deleted since, or here again already
        if (!mine && op.set.name !== op.name && !back) return null;
        const moves = Object.entries(op.notes).flatMap(([id, to]) => {
          const [note, from, goes] = [this.note(id), had.of(id), to && (at(to)?.id ?? to)];
          return note && from !== undefined && from !== goes ? [{ id, own: note.own, at: note.at, from, goes }] : [];
        });
        // something else may have been put in it since
        const stays = !!op.if_empty && !!mine && had.held(mine.id).some((n) => !moves.some((m) => m.id === n));
        const [next, set]: [typeof all, FolderChange | null | undefined] =
          !mine ? [[...all, { id: op.id, name: op.set.name ?? op.name }], back ? { gone: true } : null]
          : op.set.gone && !stays ? [all.filter((f) => f !== mine), { gone: false }]
          : op.set.name && op.set.name !== mine.name ? [all.map((f) => (f === mine ? { ...f, name: op.set.name! } : f)), { name: mine.name }]
          : [all, undefined];
        if (set === undefined && !moves.length) return null;
        const upto = after(folders.changed(), ...moves.map((m) => m.at));
        folders.keep(next, upto);
        for (const m of moves) this.putIn(m.id, m.own, m.goes, upto);
        return { op, was: { do: 'folder', set: set === undefined ? {} : set, notes: Object.fromEntries(moves.map((m) => [m.id, m.from])) }, upto };
      }
      case 'delete': {
        const items = op.items.filter((i) => this.still(i));
        if (!items.length) return null;
        const upto = after(...items.map(({ kind, id }) => (kind === 'research' ? this.made(kind, id) : this[kind](id))!.at));
        for (const i of items) this.remove(i.kind, i.id, upto);
        return { op: { do: 'delete', items }, was: { do: 'items', at: Object.fromEntries(items.map((i) => [i.id, upto])) }, upto };
      }
      case 'restore': {
        const gone = op.items.map((i) => [i, this.deletedAt(i.kind, i.id)] as const).filter((x): x is [Deleted, number] => x[1] !== null);
        if (!gone.length) return null;
        const upto = after(...gone.map(([, at]) => at));
        for (const [i] of gone) this.putBack(i.kind, i.id, upto);
        return { op: { do: 'restore', items: gone.map(([i]) => i) }, was: { do: 'items', at: Object.fromEntries(gone.map(([i, at]) => [i.id, at])) }, upto };
      }
    }
  }

  private write(type: Aside, id: string, own: boolean, next: Record<string, unknown>, upto: number, anchors?: Anchor[]): void {
    if (own) {
      const { d } = this.own(type, id)!;
      const [a, z] = anchors ? span(anchors) : [null, null];
      this.sql.exec('UPDATE study SET data = ?, updated_at = ?, v_start = ?, v_end = ? WHERE type = ? AND id = ?', JSON.stringify({ ...d, ...next }), upto, a, z, type, id);
      return;
    }
    const item = this.made(type, id)!;
    const { anchors: _, ...said } = next;
    const about = anchors ?? item.anchors;
    const title = String((type === 'note' ? next.title : next.name) || (type === 'note' ? noteName(next as { title: string | null; body_md: string }) : item.title));
    this.sql.exec('UPDATE items SET payload = ?, title = ?, anchors = ?, edited_at = ? WHERE id = ?', JSON.stringify({ ...item.p, ...said }), title, JSON.stringify(about), upto, `${MADE_PREFIX[type]}_${id}`);
    if (anchors) this.sql.exec('UPDATE items SET refs = ? WHERE id = ?', JSON.stringify(refsOf(about)), `${MADE_PREFIX[type]}_${id}`);
  }

  /** Puts a note in a folder, or in none. */
  private putIn(id: string, own: boolean, folder: string | null, upto: number): void {
    if (own) this.sql.exec("UPDATE study SET data = json_set(data, '$.folder_id', ?), updated_at = ? WHERE type = 'note' AND id = ?", folder, upto, id);
    else this.sql.exec("UPDATE items SET payload = json_set(payload, '$.folder_id', ?, '$.folder_name', ?), edited_at = ? WHERE id = ?", folder, this.companion.folders.at(folder)?.name ?? null, upto, `${MADE_PREFIX.note}_${id}`);
  }

  // ------------------------------------------------- deleted, and put back

  /** Here, and still what it was when the agent looked. */
  private still({ kind, id, of }: Deleted): boolean {
    const words = kind === 'note' ? this.note(id)?.now.body_md : kind === 'question' ? this.question(id)?.now.text : (kind === 'plan' ? this.plan(id) : this.made('research', id)) ? null : undefined;
    return words !== undefined && (words === null || of === undefined || textMark(words) === of);
  }
  private remove(kind: Deletable, id: string, at: number): void {
    if (kind === 'question') {
      this.sql.exec('UPDATE questions SET deleted_at = ?, updated_at = ? WHERE id IN (?, ?)', at, at, id, `qst_${id}`);
      return;
    }
    if (kind === 'note') this.companion.dropLayouts(id);
    if (kind === 'plan') this.companion.setGuideAside(id, at);
    if (kind !== 'research' && this.own(kind, id)) {
      // a line of its own rather than another kind of the same one, so what's kept for finding it goes
      this.sql.exec('INSERT OR REPLACE INTO study (type, id, updated_at, v_start, v_end, data) SELECT ?, id, ?, v_start, v_end, data FROM study WHERE type = ? AND id = ?', ASIDE[kind], at, kind, id);
      this.sql.exec('DELETE FROM study WHERE type = ? AND id = ?', kind, id);
    } else this.sql.exec("UPDATE items SET status = 'deleted', gone_at = ? WHERE id = ?", at, `${MADE_PREFIX[kind]}_${id}`);
  }
  /** When it was deleted, if it was and can still be put back. */
  private deletedAt(kind: Deletable, id: string): number | null {
    if (kind === 'question') return this.one<{ at: number }>("SELECT deleted_at AS at FROM questions WHERE id IN (?, ?) AND deleted_at IS NOT NULL AND text <> ''", id, `qst_${id}`)?.at ?? null;
    if (kind !== 'research') {
      if (this.own(kind, id)) return null;
      const aside = this.asideAt(kind, id);
      if (aside !== null) return aside;
    }
    return this.one<{ at: number }>("SELECT gone_at AS at FROM items WHERE id = ? AND status = 'deleted'", `${MADE_PREFIX[kind]}_${id}`)?.at ?? null;
  }
  private putBack(kind: Deletable, id: string, at: number): void {
    if (kind === 'question') {
      const { id: row } = this.one<{ id: string }>('SELECT id FROM questions WHERE id IN (?, ?)', id, `qst_${id}`)!;
      this.sql.exec('UPDATE questions SET deleted_at = NULL, updated_at = ? WHERE id = ?', at, row);
      this.companion.changed('question', row);
      return;
    }
    if (kind !== 'research' && this.asideAt(kind, id) !== null) {
      this.sql.exec('INSERT OR REPLACE INTO study (type, id, updated_at, v_start, v_end, data) SELECT ?, id, ?, v_start, v_end, data FROM study WHERE type = ? AND id = ?', kind, at, ASIDE[kind], id);
      this.dropAside(kind, id);
    } else {
      const made = `${MADE_PREFIX[kind]}_${id}`;
      this.sql.exec("UPDATE items SET status = 'saved', gone_at = NULL, edited_at = ? WHERE id = ?", at, made);
      // for a device that has never had it. One that has goes by the change itself
      this.companion.changed(kind, made);
    }
    if (kind === 'plan') this.companion.putGuideBack(id);
  }

  /** When an agent deleted one of the user's own, while it's kept here. */
  asideAt(kind: Aside, id: string): number | null {
    return this.one<{ updated_at: number }>('SELECT updated_at FROM study WHERE type = ? AND id = ?', ASIDE[kind], id)?.updated_at ?? null;
  }
  dropAside(kind: Aside, id: string): void {
    this.sql.exec('DELETE FROM study WHERE type = ? AND id = ?', ASIDE[kind], id);
  }

  // ----------------------------------------------------------- in the chat

  /** One of this agent's own changes, for the card about it. Null once it's turned down, or no longer kept. */
  shown(agent: string, id: string): ChangeNow | null {
    const row = this.one<EditRow>("SELECT * FROM items WHERE id = ? AND kind = 'edit' AND agent_id = ? AND status IN ('saved', 'pending_approval')", id, agent);
    if (!row) return null;
    const { op, asks, lines, was, undone, undoes } = JSON.parse(row.payload) as EditPayload;
    const waiting = row.status !== 'saved';
    const undo = !waiting && !undone && !undoes && this.takeBack(op, was!) !== null;
    const legend = this.companion.legend();
    return {
      id: row.id, title: waiting ? asks : row.title, by: row.agent_name, at: new Date(row.edited_at ?? row.created_at).toISOString(), op, undo, lines,
      state: waiting ? 'waiting' : undone ? 'undone' : undo || undoes ? 'done' : 'over',
      marks: op.do === 'mark' ? op.at.map(({ quote, color }) => ({ text: quote, color, meaning: color && kindOf(legend, color).label, ...(color ? ownHue(kindOf(legend, color)) : {}) })) : [],
      color: colorIn(op, legend),
      about: aboutOf(op),
    };
  }

  // ----------------------------------------------------------- the devices

  /** A change as a device hears it. Null for one that was made before the device was here: what came of it is what it has. */
  view(item: string, since: number): StudyEdit | null {
    const row = this.one<EditRow>("SELECT * FROM items WHERE id = ? AND kind = 'edit' AND status = 'saved'", item);
    if (!row || row.edited_at === null || row.edited_at < since) return null;
    const p = JSON.parse(row.payload) as EditPayload;
    const source: Source = { kind: 'agent', agent_id: row.agent_id, display_name: row.agent_name, ...(p.yours ? { yours: true } : {}) };
    return editSent({ id: bareId(row.id), source, created_at: row.edited_at, upto: p.upto!, title: row.title, op: p.op, was: p.was!, ...(p.undoes ? { undoes: bareId(p.undoes) } : {}) });
  }

  // ----------------------------------------------------------- letting go

  private dropWhere(where: string, ...args: SqlStorageValue[]): void {
    for (const { id } of this.sql.exec<{ id: string }>(`SELECT id FROM items WHERE kind = 'edit' AND ${where}`, ...args).toArray()) {
      this.sql.exec("DELETE FROM changes WHERE type = 'edit' AND id = ?", id);
      this.sql.exec('DELETE FROM items WHERE id = ?', id);
    }
  }
  /** Something was hidden, or deleted for good: how it was goes too, wherever that's kept. */
  forget(id: string): void {
    // One of several notes put in a folder: the others still go in it, and this one isn't named any more. When it was the only one, it all goes, since the folder may have only hidden notes now
    for (const { id: item, payload } of this.sql.exec<{ id: string; payload: string }>("SELECT id, payload FROM items WHERE kind = 'edit' AND json_extract(payload, '$.op.do') = 'folder' AND EXISTS (SELECT 1 FROM json_each(items.payload, '$.touches') WHERE value = ?)", id).toArray()) {
      const p = JSON.parse(payload) as EditPayload;
      if (p.op.do !== 'folder' || p.touches.length === 1) continue;
      // the notes are named last, in the order they're in here
      const line = p.lines.length - p.touches.length + p.touches.indexOf(id);
      const without = <T extends object>(notes: T) => Object.fromEntries(Object.entries(notes).filter(([n]) => n !== id)) as T;
      this.sql.exec('UPDATE items SET payload = ? WHERE id = ?', JSON.stringify({
        ...p, lines: p.lines.filter((_, i) => i !== line), touches: p.touches.filter((t) => t !== id), op: { ...p.op, notes: without(p.op.notes) },
        ...(p.was?.do === 'folder' ? { was: { ...p.was, notes: without(p.was.notes) } } : {}),
      } satisfies EditPayload), item);
    }
    this.dropWhere("EXISTS (SELECT 1 FROM json_each(items.payload, '$.touches') WHERE value = ?)", id);
  }
  /** Consent was taken back, so none of what was there before is kept. */
  clear(): void {
    this.dropWhere('1');
    this.tidy(Infinity);
  }
  /** What's been kept long enough: how things were, and what was deleted. */
  tidy(now: number): void {
    const old = now === Infinity ? Number.MAX_SAFE_INTEGER : now - PUT_BACK_MS;
    this.dropWhere('edited_at <= ?', old);
    this.sql.exec("DELETE FROM items WHERE status = 'deleted' AND gone_at <= ?", old);
    for (const type of Object.values(ASIDE)) this.sql.exec('DELETE FROM study WHERE type = ? AND updated_at <= ?', type, old);
    for (const { id } of this.sql.exec<{ id: string }>("SELECT id FROM questions WHERE deleted_at <= ? AND text <> ''", old).toArray()) this.companion.eraseQuestion(id);
  }
  /** When there's next something of that to let go. */
  nextTidy(): number {
    const first = (q: string) => this.one<{ at: number | null }>(q)?.at ?? Infinity;
    return PUT_BACK_MS + Math.min(
      first("SELECT MIN(edited_at) AS at FROM items WHERE kind = 'edit' AND edited_at IS NOT NULL"),
      first('SELECT MIN(gone_at) AS at FROM items WHERE gone_at IS NOT NULL'),
      first("SELECT MIN(updated_at) AS at FROM study WHERE type IN ('deleted_note', 'deleted_plan')"),
      first("SELECT MIN(deleted_at) AS at FROM questions WHERE deleted_at IS NOT NULL AND text <> ''"),
    );
  }
}

/** The kind of highlight a change is about, the way the change leaves it. */
function colorIn(op: EditOp, legend: readonly ColorLegendEntry[]): ChangeCard['color'] {
  if (op.do !== 'name_color' && op.do !== 'kind') return null;
  const [key, set] = op.do === 'kind' ? [op.key, op.set] : [op.color, { label: op.label }];
  const kind = { ...kindOf(legend, key), ...set };
  return { key, name: kind.label, ...ownHue(kind) };
}

/** The words a change makes of a note, for a page that shows it before it's been said yes to. */
export const wouldSay = (now: string, op: EditOp): string => (op.do !== 'note' ? now : op.add ? joined(now, op.add) : (op.set.body_md ?? now));
