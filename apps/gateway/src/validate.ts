/**
 * Server-side validation for the write tools (plan §5.3). Pure: no Workers
 * APIs, so it is unit-tested in Node. Refs are parsed with bible-core and
 * anything unparseable is rejected with a message the agent can act on.
 */
import { parseRef, resolveScope, chapterUnits, formatRange, RefError } from '@divine-creative-ministries/bible-core';
import { EDIT_LIMITS, folderName, lastVerse, MAX_FOLDER_NAME, MAX_PRAYER_ANSWER, NOTE_TYPES, QUESTION_STATUSES, READY_PLANS, type Anchor, type NoteChange, type NoteType, type QuestionStatus } from '@bible-cli/api-schema';
import { isRealDay } from '@bible-cli/study/days';
import { handPicked } from '@bible-cli/study/plans';
import { readyPlans } from '@bible-cli/study/ready';
import type { EditAsk } from './edits.ts';
import { chosenBooks, chosenReadings, chosenScope, daysIn, planGuide } from './guide.ts';

/** Item kinds in the DO `items` table. The question_* kinds are ledger/pending entries for board writes; plan_add is what add_to_plan put with a plan, note_format a new layout for a note that's there, and edit any other change to what's there (edits.ts). */
export type WriteKind = 'research' | 'note' | 'note_format' | 'plan' | 'plan_add' | 'widget' | 'question' | 'question_move' | 'question_answer' | 'edit';

export interface ValidatedWrite {
  kind: WriteKind;
  title: string;
  anchors: Anchor[];
  /** Canonical display refs, e.g. ["John 15:1–11"]. */
  refs: string[];
  /** The record body stored in the Durable Object (markdown kept as text). */
  payload: Record<string, unknown>;
}

export class ValidationError extends Error {}

const MAX_REFS = 50;
const MAX_TAGS = 20;
/** the longest note an agent can write or lay out */
export const MAX_NOTE = 50_000;

export const WRITE_TOOL_KIND: Record<string, WriteKind> = {
  save_research: 'research',
  save_note: 'note',
  save_plan: 'plan',
};

function str(args: Record<string, unknown>, key: string, opts: { required?: boolean; max: number }): string | null {
  const v = args[key];
  if (v === undefined || v === null || v === '') {
    if (opts.required) throw new ValidationError(`'${key}' is required.`);
    return null;
  }
  if (typeof v !== 'string') throw new ValidationError(`'${key}' must be a string.`);
  if (opts.required && !v.trim()) throw new ValidationError(`'${key}' must not be empty.`);
  if (v.length > opts.max) throw new ValidationError(`'${key}' is ${v.length} characters; the limit is ${opts.max}.`);
  return v;
}

/** A folder's name the way it's kept, under `as`. Nothing when none was given. */
function folderSaid<K extends string>(args: Record<string, unknown>, key: string, as: K): { [k in K]?: string } {
  const name = folderName(str(args, key, { max: MAX_FOLDER_NAME }) ?? '');
  return name ? ({ [as]: name } as { [k in K]?: string }) : {};
}

function strList(args: Record<string, unknown>, key: string, maxItems: number, maxLen: number): string[] {
  const v = args[key];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) {
    throw new ValidationError(`'${key}' must be an array of strings.`);
  }
  if (v.length > maxItems) throw new ValidationError(`'${key}' has ${v.length} items; the limit is ${maxItems}.`);
  for (const s of v) if (s.length > maxLen) throw new ValidationError(`An item in '${key}' is longer than ${maxLen} characters.`);
  return v as string[];
}

/** A day something happened, so there really is one and it isn't still to come. It may be tomorrow here already where they are. */
function dayPast(x: string, key: string): string {
  if (!isRealDay(x)) throw new ValidationError(`'${key}' takes a date in YYYY-MM-DD form, and "${String(x).slice(0, 20)}" isn't one.`);
  if (Date.parse(`${x}T00:00:00Z`) > Date.now() + 86_400_000) throw new ValidationError(`'${key}' has ${x}, which hasn't come yet.`);
  return x;
}
const daysPast = (args: Record<string, unknown>, key: string): string[] => strList(args, key, EDIT_LIMITS.days, 40).map((x) => dayPast(x.trim(), key));

/** Parse `refs` into verse-id anchors; every entry must parse. None at all is fine: not everything is about a passage. */
export function validateRefs(value: unknown): { anchors: Anchor[]; refs: string[] } {
  if (value === undefined || value === null) return { anchors: [], refs: [] };
  if (!Array.isArray(value)) throw new ValidationError(`'refs' must be an array of passages, e.g. ["John 15:1-11"].`);
  if (value.length > MAX_REFS) throw new ValidationError(`'refs' has ${value.length} passages; the limit is ${MAX_REFS}.`);
  const anchors: Anchor[] = [];
  const refs: string[] = [];
  value.forEach((raw, i) => {
    if (typeof raw !== 'string' || !raw.trim()) {
      throw new ValidationError(`refs[${i}] must be a non-empty string like "John 15:1-11".`);
    }
    try {
      const parsed = parseRef(raw);
      anchors.push({ start: parsed.start, end: parsed.end });
      refs.push(formatRange(parsed.start, parsed.end));
    } catch (err) {
      if (err instanceof RefError) {
        throw new ValidationError(
          `refs[${i}] "${raw}" is not a Bible reference: ${err.message} ` +
            `Use a book of the 66-book canon with chapter and verse, e.g. "John 15:1-11", "Psalm 23", "Gen 1:1-2:3". ` +
            `The parse_reference tool can check a reference first.`,
        );
      }
      throw err;
    }
  });
  return { anchors, refs };
}

function validateConversationUrl(v: string | null): string | null {
  if (v === null) return null;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    throw new ValidationError(`'conversation_url' must be an absolute https URL.`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new ValidationError(`'conversation_url' must be an http(s) URL.`);
  }
  return url.toString();
}

export function validateWrite(tool: string, rawArgs: unknown): ValidatedWrite {
  const kind = WRITE_TOOL_KIND[tool];
  if (!kind) throw new ValidationError(`Unknown write tool '${tool}'.`);
  if (rawArgs !== undefined && (typeof rawArgs !== 'object' || rawArgs === null || Array.isArray(rawArgs))) {
    throw new ValidationError('Arguments must be an object.');
  }
  const args = (rawArgs ?? {}) as Record<string, unknown>;

  if (kind === 'research') {
    const title = str(args, 'title', { required: true, max: 120 })!;
    const body_md = str(args, 'body_md', { required: true, max: 50_000 })!;
    const { anchors, refs } = validateRefs(args.refs);
    return {
      kind,
      title,
      anchors,
      refs,
      payload: {
        title,
        body_md,
        summary: str(args, 'summary', { max: 280 }),
        tags: strList(args, 'tags', MAX_TAGS, 60),
        method: str(args, 'method', { max: 5_000 }),
        conversation_url: validateConversationUrl(str(args, 'conversation_url', { max: 2_000 })),
        related: strList(args, 'related', 50, 200),
      },
    };
  }

  if (kind === 'note') {
    const text = str(args, 'text', { required: true, max: MAX_NOTE })!;
    const title = str(args, 'title', { max: 120 });
    const typeRaw = str(args, 'type', { max: 40 }) ?? 'journal';
    if (!(NOTE_TYPES as readonly string[]).includes(typeRaw)) {
      throw new ValidationError(`'type' must be one of: ${NOTE_TYPES.join(', ')}.`);
    }
    const { anchors, refs } = validateRefs(args.refs);
    return {
      kind,
      title: title ?? text.slice(0, 80),
      anchors,
      refs,
      // which folder that is, folders.ts finds once it's saved
      payload: { title, body_md: text, type: typeRaw as NoteType, ...folderSaid(args, 'folder', 'folder_name') },
    };
  }

  // plan
  const name = str(args, 'name', { required: true, max: 120 })!;
  const start = str(args, 'start', { max: 10 });
  if (start !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(start)))) {
    throw new ValidationError(`'start' must be a date in YYYY-MM-DD form.`);
  }
  const ready = str(args, 'ready', { max: 40 });
  if (ready) {
    const p = readyPlans.find((x) => x.id === ready);
    if (!p) throw new ValidationError(`'ready' must be one of: ${READY_PLANS.join(', ')}.`);
    if (args.scope || args.pace || chosenReadings(args)) throw new ValidationError(`'ready' has its readings already, so leave out 'scope', 'pace' and 'read'.`);
    const units = p.units();
    const guide = planGuide(args, daysIn({ units, pace: p.pace }));
    return {
      kind,
      title: name,
      ...chosenBooks(units),
      payload: { name, scope: p.scope, unit: 'chapter', pace: p.pace, start_date: start, chapter_count: units.length, ...(handPicked(p) ? { units } : {}), ...(guide ? { guide } : {}) },
    };
  }
  const chosen = chosenReadings(args);
  if (chosen) {
    const guide = planGuide(args, chosen.length);
    return {
      kind,
      title: name,
      ...chosenBooks(chosen),
      payload: { name, scope: chosenScope(chosen), unit: 'chapter', pace: 1, start_date: start, chapter_count: chosen.length, units: chosen, ...(guide ? { guide } : {}) },
    };
  }
  const scope = str(args, 'scope', { max: 200 });
  if (!scope) throw new ValidationError(`'scope' is required, e.g. "Isaiah 40-55" (or choose the passages yourself, with 'read' on every day in 'days').`);
  const unit = args.unit ?? 'chapter';
  if (unit !== 'chapter' && unit !== 'chunk') throw new ValidationError(`'unit' must be "chapter" or "chunk".`);
  const pace = args.pace;
  if (typeof pace !== 'number' || !Number.isInteger(pace) || pace < 1 || pace > 100) {
    throw new ValidationError(`'pace' must be a whole number of units per day, from 1 to 100.`);
  }
  let ranges;
  try {
    ranges = resolveScope(scope);
  } catch (err) {
    if (err instanceof RefError) {
      throw new ValidationError(
        `'scope' "${scope}" is not a Bible range: ${err.message} Use a book, chapter range or book range, e.g. "Isaiah 40-55", "Romans", "Gen-Deu", "nt".`,
      );
    }
    throw err;
  }
  const units = chapterUnits(ranges);
  if (units.length === 0) throw new ValidationError(`'scope' "${scope}" covers no chapters.`);
  const guide = planGuide(args, daysIn({ units, pace }));
  return {
    kind,
    title: name,
    anchors: ranges.map((r) => ({ start: r.start, end: r.end })),
    refs: ranges.map((r) => r.label),
    payload: {
      name,
      scope,
      unit,
      pace,
      start_date: start,
      // Chunk units need chapter character counts from the app's text; M0 stores chapter units.
      chapter_count: units.length,
      ...(guide ? { guide } : {}),
    },
  };
}

// --------------------------------------------------------------- new layouts

export interface NoteLayoutAsk {
  id: string;
  title: string | null;
  body_md: string;
}
export function validateLayout(rawArgs: unknown): NoteLayoutAsk {
  const args = objectArgs(rawArgs);
  return { id: str(args, 'id', { required: true, max: 64 })!.trim(), title: str(args, 'title', { max: 120 }), body_md: str(args, 'body_md', { required: true, max: MAX_NOTE })!.trim() };
}

/** The words of a note, without the marks that lay it out. */
function wordsIn(md: string): string[] {
  const plain = md
    .replace(/^[ \t]*(?:(?:#{1,6}|>|[-*+]|\d{1,3}[.)])[ \t]+|\[[ xX]\][ \t]+|>)+/gm, '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘]/g, "'");
  return plain.match(/[\p{L}\p{M}\p{N}]+(?:'[\p{L}\p{M}]+)*/gu) ?? [];
}
const tally = (words: string[]) => words.reduce((all, w) => all.set(w, (all.get(w) ?? 0) + 1), new Map<string, number>());

/**
 * What's wrong with a new layout, for the agent to put right, or null when the
 * note still says what it said. A few words may change, for spelling, and
 * headings may be added. More than that is a different note.
 */
export function wordsChanged(before: string, after: string): string | null {
  const [was, now] = [wordsIn(before), wordsIn(after)];
  const [had, has] = [tally(was), tally(now)];
  const lost: string[] = [];
  for (const [w, n] of had) for (let i = has.get(w) ?? 0; i < n; i++) lost.push(w);
  if (lost.length > Math.max(3, Math.floor(was.length * 0.05))) {
    return `This leaves out ${lost.length} of the user's words, like "${[...new Set(lost)].slice(0, 8).join('", "')}". Keep everything they wrote, in their own wording, and only change how it's laid out. To shorten or rewrite it, save a new note with save_note.`;
  }
  const added = now.length - (was.length - lost.length);
  if (added > Math.max(40, Math.floor(was.length * 0.2))) {
    return `This adds ${added} words the user didn't write. Headings are fine, but keep the rest theirs. To add thoughts of your own, save a new note with save_note.`;
  }
  return null;
}

// ----------------------------------------------------- changing what's there

const EDIT_TOOLS = ['highlight', 'name_color', 'mark_report', 'update_plan', 'edit_note', 'edit_folder', 'edit_question', 'delete_items', 'undo_change'] as const;
export type EditTool = (typeof EDIT_TOOLS)[number];
export const isEditTool = (tool: string): tool is EditTool => (EDIT_TOOLS as readonly string[]).includes(tool);

/** chapters one call can highlight */
const CHAPTERS = 12;

/** The verses of a reference, a chapter at a time: a highlight never runs from one into the next. */
function versesOf(raw: unknown, what: string): Anchor[] {
  const { anchors } = validateRefs([raw]);
  const { start, end } = anchors[0]!;
  const last = Math.floor(end / 1000);
  const out: Anchor[] = [];
  for (let at = Math.floor(start / 1000); at <= last; at++) {
    const verses = lastVerse(Math.floor(at / 1000), at % 1000);
    // past the last chapter of a book is the first of the next
    if (!verses) {
      at = (Math.floor(at / 1000) + 1) * 1000;
      continue;
    }
    const from = at === Math.floor(start / 1000) ? Math.max(1, start % 1000) : 1;
    const to = at === last ? Math.min(end % 1000 || 1, end % 1000 === 999 ? verses : 999) : verses;
    if (from > verses || to > verses) throw new ValidationError(`${what} "${String(raw)}" goes past the end of the chapter, which has ${verses} verses.`);
    out.push({ start: at * 1000 + from, end: at * 1000 + to });
    if (out.length > CHAPTERS) throw new ValidationError(`${what} "${String(raw)}" is more than ${CHAPTERS} chapters. Highlight the verses they mean, not all of it.`);
  }
  return out;
}
/** A color by its key or its name, as it was said. Which one that is depends on what the user has, so that's for edits.ts to say. Null takes a color off. */
function colorSaid(v: unknown, what: string): string | null {
  const said = typeof v === 'string' ? v.trim() : '';
  if (!said || said.length > EDIT_LIMITS.colorName) throw new ValidationError(`${what} must be one of the colors in list_highlights, by its key or its name, or none.`);
  return said.toLowerCase() === 'none' ? null : said;
}
function objects(args: Record<string, unknown>, key: string, most: number): Array<Record<string, unknown>> {
  const v = args[key];
  if (!Array.isArray(v) || !v.length || !v.every((x) => typeof x === 'object' && x !== null && !Array.isArray(x))) throw new ValidationError(`'${key}' must be a list with at least one thing in it.`);
  if (v.length > most) throw new ValidationError(`'${key}' has ${v.length} things in it; the limit is ${most} at a time.`);
  return v as Array<Record<string, unknown>>;
}
const day = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
function whole(args: Record<string, unknown>, key: string, most: number): number | undefined {
  const v = args[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > most) throw new ValidationError(`'${key}' must be a whole number from 1 to ${most}.`);
  return v;
}

/** What a tool that changes something was asked to change, checked. Whether it's there is for edits.ts to say. */
export function validateEdit(tool: EditTool, rawArgs: unknown): EditAsk {
  const args = objectArgs(rawArgs);
  const id = () => str(args, 'id', { required: true, max: 64 })!.trim();
  switch (tool) {
    case 'highlight': {
      const at = objects(args, 'highlights', EDIT_LIMITS.highlights).flatMap((h, i) => {
        const color = colorSaid(h.color, `highlights[${i}].color`);
        return versesOf(h.ref, `highlights[${i}].ref`).map((a) => ({ ...a, color }));
      });
      return { do: 'highlight', at };
    }
    case 'name_color': {
      const color = str(args, 'color', { max: EDIT_LIMITS.colorName })?.trim() || null;
      const label = str(args, 'name', { max: EDIT_LIMITS.colorName })?.replace(/\s+/g, ' ').trim() || null;
      const hex = str(args, 'hex', { max: 7 })?.trim() || null;
      if (hex && !/^#[0-9a-f]{6}$/i.test(hex)) throw new ValidationError(`'hex' must be a color like "#7a3fa0".`);
      if (!color && !(label && hex)) throw new ValidationError(`Say which color to change with 'color', or give 'name' and 'hex' to make a new one.`);
      if (!label && !hex) throw new ValidationError(`Say what to change: 'name', 'hex' or both.`);
      return { do: 'kind', color, label, hex };
    }
    case 'mark_report':
      return { do: 'mark', id: id(), at: objects(args, 'marks', EDIT_LIMITS.quotes).map((m, i) => ({ sentence: str(m, 'sentence', { required: true, max: 4000 })!, color: colorSaid(m.color, `marks[${i}].color`) })) };
    case 'update_plan': {
      const name = str(args, 'name', { max: 120 })?.trim();
      const start = str(args, 'start', { max: 10 });
      if (start && !day(start)) throw new ValidationError(`'start' must be a date in YYYY-MM-DD form.`);
      const change = { day: whole(args, 'day', 2001), pace: whole(args, 'pace', 100), name: name || undefined, start: start ?? undefined };
      if (Object.values(change).every((v) => v === undefined)) throw new ValidationError(`Say what to change: 'day', 'pace', 'name' or 'start'.`);
      return { do: 'plan', id: id(), ...change };
    }
    case 'edit_note': {
      const add = str(args, 'add', { max: MAX_NOTE })?.trim();
      const body = str(args, 'body_md', { max: MAX_NOTE })?.trim();
      if (add && body) throw new ValidationError(`Use 'add' to put something at the end, or 'body_md' to send the whole note again, not both.`);
      const prayed = Object.fromEntries((['prayed_on', 'not_prayed_on'] as const).flatMap((key) => daysPast(args, key).map((d) => [d, key === 'prayed_on'])));
      if (daysPast(args, 'prayed_on').some((d) => !prayed[d])) throw new ValidationError(`A day can't be in both 'prayed_on' and 'not_prayed_on'.`);
      const on = str(args, 'answered_on', { max: 10 })?.trim().toLowerCase();
      if (on && on !== 'none') dayPast(on, 'answered_on');
      const how = typeof args.answer === 'string' ? str(args, 'answer', { max: MAX_PRAYER_ANSWER })?.trim() || null : undefined;
      if (on === 'none' && how) throw new ValidationError(`'answer' goes with the day it was answered. With answered_on: "none", leave it out.`);
      const type = str(args, 'type', { max: 40 });
      if (type && !(NOTE_TYPES as readonly string[]).includes(type)) throw new ValidationError(`'type' must be one of: ${NOTE_TYPES.join(', ')}.`);
      const set: NoteChange = {
        ...(typeof args.title === 'string' ? { title: str(args, 'title', { max: 120 })?.trim() || null } : {}), ...(body ? { body_md: body } : {}), ...(type ? { type: type as NoteType } : {}),
        ...(Array.isArray(args.refs) ? { anchors: validateRefs(args.refs).anchors } : {}),
        // one that wasn't answered after all has nothing to say of how
        ...(on === 'none' ? { answered_on: null, answer: null } : { ...(on ? { answered_on: on } : {}), ...(how === undefined ? {} : { answer: how }) }), ...(Object.keys(prayed).length ? { prayed } : {}),
      };
      if (!add && !Object.keys(set).length) throw new ValidationError(`Say what to change: 'add', 'body_md', 'title', 'type' or 'refs', or for a prayer 'prayed_on', 'not_prayed_on', 'answered_on' or 'answer'. To delete the note, use delete_items.`);
      return { do: 'note', id: id(), ...(add ? { add } : {}), set };
    }
    case 'edit_folder': {
      const { folder } = folderSaid(args, 'folder', 'folder');
      if (!folder) throw new ValidationError(`'folder' is required: which folder, by its name.`);
      const { rename } = folderSaid(args, 'rename_to', 'rename');
      const notes = (key: 'add' | 'take_out') => [...new Set(strList(args, key, EDIT_LIMITS.filed, 64).map((x) => x.trim()).filter(Boolean))];
      const [add, out] = [notes('add'), notes('take_out')];
      if (add.some((x) => out.includes(x))) throw new ValidationError(`A note can't be in both 'add' and 'take_out'.`);
      if (args.delete !== undefined && args.delete !== null && typeof args.delete !== 'boolean') throw new ValidationError(`'delete' must be true or false.`);
      const gone = args.delete === true;
      if (gone && (rename || add.length || out.length)) throw new ValidationError(`Deleting a folder goes on its own: leave out 'rename_to', 'add' and 'take_out'. The notes in it stay in the journal.`);
      return { do: 'folder', folder, ...(rename ? { rename } : {}), ...(gone ? { gone } : {}), add, out };
    }
    case 'edit_question': {
      const text = str(args, 'text', { max: MAX_QUESTION_TEXT })?.trim();
      const set = { ...(text ? { text } : {}), ...(Array.isArray(args.refs) ? { anchors: validateRefs(args.refs).anchors } : {}) };
      if (!Object.keys(set).length) throw new ValidationError(`Say what to change: 'text' or 'refs'. To delete the question, use delete_items.`);
      return { do: 'question', id: id(), set };
    }
    case 'delete_items': {
      const ids = strList(args, 'ids', EDIT_LIMITS.deletes, 64).map((x) => x.trim()).filter(Boolean);
      if (!ids.length) throw new ValidationError(`'ids' is required: what to delete, by the ids the other tools give.`);
      return { do: 'delete', ids };
    }
    case 'undo_change':
      return { do: 'undo', id: str(args, 'change_id', { max: 64 })?.trim() || null };
  }
}

// ------------------------------------------------------------ Questions board

export const QUESTION_WRITE_TOOLS = ['create_question', 'move_question', 'answer_question'] as const;
export type QuestionWriteTool = (typeof QUESTION_WRITE_TOOLS)[number];
export const isQuestionWriteTool = (tool: string): tool is QuestionWriteTool =>
  (QUESTION_WRITE_TOOLS as readonly string[]).includes(tool);

export const MAX_QUESTION_TEXT = 500;
export const MAX_ANSWER = 20_000;
export const MAX_SOURCES = 20;

export type QuestionWrite =
  | { tool: 'create_question'; kind: 'question'; text: string; anchors: Anchor[]; refs: string[] }
  | { tool: 'move_question'; kind: 'question_move'; id: string; status: QuestionStatus }
  | {
      tool: 'answer_question';
      kind: 'question_answer';
      id: string;
      answer: string;
      anchors: Anchor[];
      refs: string[];
      sources: string[];
      saveAsResearch: boolean;
    };

function objectArgs(rawArgs: unknown): Record<string, unknown> {
  if (rawArgs !== undefined && (typeof rawArgs !== 'object' || rawArgs === null || Array.isArray(rawArgs))) {
    throw new ValidationError('Arguments must be an object.');
  }
  return (rawArgs ?? {}) as Record<string, unknown>;
}

function questionId(args: Record<string, unknown>): string {
  const id = str(args, 'id', { required: true, max: 64 })!;
  return id.trim();
}

function questionStatus(v: unknown, key: string): QuestionStatus {
  if (typeof v !== 'string' || !(QUESTION_STATUSES as readonly string[]).includes(v)) {
    throw new ValidationError(`'${key}' must be one of: ${QUESTION_STATUSES.join(', ')}.`);
  }
  return v as QuestionStatus;
}

/** Validate create_question / move_question / answer_question arguments. */
export function validateQuestionWrite(tool: string, rawArgs: unknown): QuestionWrite {
  if (!isQuestionWriteTool(tool)) throw new ValidationError(`Unknown write tool '${tool}'.`);
  const args = objectArgs(rawArgs);

  if (tool === 'create_question') {
    const text = str(args, 'text', { required: true, max: MAX_QUESTION_TEXT })!.trim();
    const { anchors, refs } = validateRefs(args.refs);
    return { tool, kind: 'question', text, anchors, refs };
  }

  if (tool === 'move_question') {
    const id = questionId(args);
    if (args.status === undefined) throw new ValidationError(`'status' is required: one of ${QUESTION_STATUSES.join(', ')}.`);
    const status = questionStatus(args.status, 'status');
    if (status === 'answered') {
      throw new ValidationError(
        `A question can't be moved to "answered" without an answer. Use answer_question with the answer (and its refs and sources); it moves the question to Answered.`,
      );
    }
    return { tool, kind: 'question_move', id, status };
  }

  const id = questionId(args);
  const answer = str(args, 'answer', { required: true, max: MAX_ANSWER })!;
  const { anchors, refs } = validateRefs(args.refs);
  const sources = strList(args, 'sources', MAX_SOURCES, 500);
  const sar = args.save_as_research;
  if (sar !== undefined && sar !== null && typeof sar !== 'boolean') {
    throw new ValidationError(`'save_as_research' must be true or false.`);
  }
  return { tool, kind: 'question_answer', id, answer, anchors, refs, sources, saveAsResearch: sar === true };
}

export interface QuestionListFilter {
  statuses: QuestionStatus[];
  anchor: Anchor | null;
  limit: number;
}

/** list_questions arguments: status (default inbox + researching), ref (anchor overlap), limit (1–100, default 50). */
export function validateListQuestions(rawArgs: unknown): QuestionListFilter {
  const args = objectArgs(rawArgs);
  const statuses: QuestionStatus[] =
    args.status === undefined || args.status === null || args.status === ''
      ? ['inbox', 'researching']
      : [questionStatus(args.status, 'status')];
  let anchor: Anchor | null = null;
  if (args.ref !== undefined && args.ref !== null && args.ref !== '') {
    if (typeof args.ref !== 'string') throw new ValidationError(`'ref' must be a string like "John 15".`);
    try {
      const p = parseRef(args.ref);
      anchor = { start: p.start, end: p.end };
    } catch (err) {
      if (err instanceof RefError) {
        throw new ValidationError(
          `'ref' "${args.ref}" is not a Bible reference: ${err.message} ` +
            `Use a book of the 66-book canon, optionally with chapter and verse, e.g. "John 15", "John 15:5", "Psalm 23".`,
        );
      }
      throw err;
    }
  }
  let limit = 50;
  if (args.limit !== undefined && args.limit !== null) {
    if (typeof args.limit !== 'number' || !Number.isInteger(args.limit) || args.limit < 1) {
      throw new ValidationError(`'limit' must be a whole number from 1 to 100.`);
    }
    limit = Math.min(args.limit, 100);
  }
  return { statuses, anchor, limit };
}
