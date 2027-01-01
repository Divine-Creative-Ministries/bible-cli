/**
 * Checks on everything the phone sends besides the reading position: study data
 * for agents to read, passages sent to an agent, and changes to an agent's
 * access. Pure, so it is unit-tested in Node. Anything unexpected is refused
 * rather than stored.
 */
import {
  ACCESS_KEYS,
  folderName,
  isHighlightKey,
  keyRead,
  plainKey,
  MAX_FOLDERS,
  MAX_KINDS,
  MAX_NOTE_SENT,
  MAX_PRAYED_SENT,
  MAX_PRAYER_ANSWER,
  MAX_SHARE_QUESTION,
  MAX_STUDY_BATCH,
  NOTE_TYPES,
  QUESTION_STATUSES,
  READING_TRANSLATIONS,
  readKind,
  STUDY_TYPES,
  type AccessKey,
  type AccountSettings,
  type AgentMode,
  type AgentPatch,
  type Anchor,
  type NoteType,
  type Plan,
  type QuestionAnswer,
  type QuestionStatus,
  type SentFolder,
  type StudyType,
} from '@bible-cli/api-schema';
import { isRealDay } from '@bible-cli/study/days';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { ofPrayer } from './prayer.ts';

export class InputError extends Error {}

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const isInt = (x: unknown, lo: number, hi: number): x is number => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi;
const oneOf = <T extends string>(all: readonly T[], x: unknown): x is T => all.includes(x as T);
const bad = (what: string): never => {
  throw new InputError(what);
};

function text(x: unknown, max: number, what: string): string {
  if (typeof x !== 'string' || !x.trim()) return bad(`${what} is required.`);
  return x.length > max ? bad(`${what} is ${x.length} characters; the limit is ${max}.`) : x;
}
const optional = (x: unknown, max: number, what: string): string | null => (x === undefined || x === null || x === '' ? null : text(x, max, what));

/** Milliseconds, never in the future: a fast clock would otherwise outrank every later edit. */
const when = (x: unknown, now: number, what: string): number => (isInt(x, 1, Number.MAX_SAFE_INTEGER) ? Math.min(x, now) : bad(`${what} must be a time in milliseconds.`));

function verse(x: unknown): x is number {
  if (!isInt(x, 1_001_000, 66_999_999)) return false;
  const book = byBookNum.get(Math.floor(x / 1_000_000));
  const chapter = Math.floor(x / 1000) % 1000;
  return !!book && chapter >= 1 && chapter <= book.chapters && x % 1000 <= 176;
}

/** Where a passage ends: a verse, or 999 for the rest of the chapter ("John 15"). */
const ending = (x: unknown): x is number => verse(x) || (isInt(x, 1_001_999, 66_999_999) && x % 1000 === 999 && verse(x - 999));

function anchorsOf(x: unknown, what: string, max = 50): Anchor[] {
  if (!Array.isArray(x)) return bad(`${what} must be a list of passages.`);
  if (x.length > max) return bad(`${what} has ${x.length} passages; the limit is ${max}.`);
  return x.map((a) => (isObject(a) && verse(a.start) && ending(a.end) && a.end >= a.start ? { start: a.start, end: a.end } : bad(`${what} holds something that isn't a passage.`)));
}

/** One day's reading, in a plan of passages chosen one by one. A psalm can start at 0, with its title. */
const reading = (u: unknown): Plan['units'][number] =>
  isObject(u) && verse(u.start) && ending(u.end) && u.end >= u.start ? { label: text(u.label, 80, 'units label'), start: u.start, end: u.end } : bad("units holds something that isn't a reading.");

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const idOf = (x: unknown, what: string): string => (typeof x === 'string' && ID.test(x) ? x : bad(`${what} is not a valid id.`));

interface Base {
  id: string;
  updated_at: number;
  start: number | null;
  end: number | null;
  deleted: boolean;
  /** and not to be put back, so nothing of it is kept */
  erased: boolean;
  /** from a version that knows less than we do: only the five colors the app came with, or nothing of folders, or of prayers that were answered */
  older?: true;
}
export interface CleanQuestion {
  text: string;
  status: QuestionStatus;
  anchors: Anchor[];
  position: number;
  created_at: number;
  /** only an answer the user wrote */
  answer: QuestionAnswer | null;
}
export type CleanStudy = (Base & { type: Exclude<StudyType, 'question'>; data: Raw | null }) | (Base & { type: 'question'; data: CleanQuestion | null });

const span = (anchors: Anchor[]) => ({ start: anchors.length ? Math.min(...anchors.map((a) => a.start)) : null, end: anchors.length ? Math.max(...anchors.map((a) => a.end)) : null });

/** Versions that know of more always send `field`, whatever's in it. */
const older = (x: unknown, field: 'own' | 'page' | 'folder_id' | 'answered_on'): { older?: true } => (isObject(x) && !Object.hasOwn(x, field) ? { older: true } : {});
/**
 * What such a version has sent, read beside what we had. It can put a verse in
 * another of the five, or rename one of them. It never takes away a kind the user
 * made, takes a note out of its folder, or makes a prayer one that was never
 * answered, because it never knew of any of them.
 */
export function besideOurs(type: StudyType, sent: Raw, had: Raw): Raw {
  const color = (said: unknown, was: unknown) => (isHighlightKey(was) && plainKey(was) === said ? was : said);
  const list = (x: unknown) => (Array.isArray(x) ? x.filter(isObject) : []);
  if (type === 'note') return { ...(Object.hasOwn(sent, 'folder_id') ? {} : { folder_id: had.folder_id ?? null }), ...(sent.type === 'prayer' ? ofPrayer(had) : {}), ...sent };
  if (type === 'highlight') return { ...sent, color_key: color(sent.color_key, had.color_key) };
  if (type === 'research') return { ...sent, ...(sent.marks ? { marks: list(sent.marks).map((m) => ({ ...m, color_key: color(m.color_key, list(had.marks).find((w) => w.quote === m.quote)?.color_key) })) } : {}) };
  if (type !== 'legend') return sent;
  const [said, ours] = [list(sent.entries), list(had.entries)];
  return { entries: [...ours.map((l) => ({ ...l, label: said.find((s) => s.key === l.key)?.label ?? l.label })), ...said.filter((s) => !ours.some((l) => l.key === s.key))] };
}

/** A prayer's days, and when and how it was answered. */
function prayerIn(d: Raw): Raw {
  if (!Object.hasOwn(d, 'answered_on')) return {};
  const answered_on = d.answered_on === null || isRealDay(d.answered_on) ? d.answered_on : bad('answered_on must be a date.');
  const days = Array.isArray(d.prayed) ? d.prayed.filter(isRealDay) : bad('prayed must be a list of dates.');
  return { answered_on, answer: answered_on ? optional(d.answer, MAX_PRAYER_ANSWER, 'answer') : null, prayed: [...new Set(days)].sort().slice(-MAX_PRAYED_SENT) };
}

function record(raw: unknown, now: number): CleanStudy {
  if (!isObject(raw) || !oneOf(STUDY_TYPES, raw.type)) return bad('Each record needs a type.');
  const type = raw.type;
  const base = { id: idOf(raw.id, 'id'), updated_at: when(raw.updated_at, now, 'updated_at'), start: null as number | null, end: null as number | null, deleted: false, erased: false };
  if (raw.data === null) return { ...base, type, data: null, deleted: raw.deleted === true, erased: raw.deleted === true && raw.erased === true } as CleanStudy;
  const d = isObject(raw.data) ? raw.data : bad('data must be an object or null.');
  switch (type) {
    case 'highlight': {
      if (!verse(d.verse_start) || !verse(d.verse_end) || d.verse_end < d.verse_start) return bad('A highlight needs its verses.');
      const color_key = keyRead(d) ?? bad('A highlight needs its color.');
      const tags = Array.isArray(d.tags) ? d.tags.filter((t): t is string => typeof t === 'string').slice(0, 20).map((t) => t.slice(0, 60)) : [];
      return { ...base, type, start: d.verse_start, end: d.verse_end, data: { color_key, tags }, ...older(d, 'own') };
    }
    case 'note': {
      const anchors = anchorsOf(d.anchors, 'anchors');
      const kind: NoteType = oneOf(NOTE_TYPES, d.type) ? d.type : 'journal';
      return {
        ...base, ...span(anchors), type, ...older(d, 'folder_id'), ...(kind === 'prayer' ? older(d, 'answered_on') : {}),
        data: {
          title: optional(d.title, 200, 'title'), body_md: text(d.body_md, MAX_NOTE_SENT, 'body_md'), type: kind, anchors, created_at: when(d.created_at, now, 'created_at'),
          // written on a day of a reading plan
          ...(typeof d.plan_id === 'string' && ID.test(d.plan_id) ? { plan_id: d.plan_id, plan_day: isInt(d.plan_day, 1, 2000) ? d.plan_day : null } : {}),
          ...(d.spoken === true ? { spoken: true } : {}),
          // about a report, or one sentence of it
          ...(typeof d.research_id === 'string' && ID.test(d.research_id) ? { research_id: d.research_id, ...(d.quote ? { quote: text(d.quote, 4000, 'quote') } : {}) } : {}),
          ...(Object.hasOwn(d, 'folder_id') ? { folder_id: d.folder_id === null ? null : idOf(d.folder_id, 'folder_id') } : {}),
          ...(kind === 'prayer' ? prayerIn(d) : {}),
        },
      };
    }
    case 'question': {
      const anchors = anchorsOf(d.anchors, 'anchors');
      if (!oneOf(QUESTION_STATUSES, d.status)) return bad('A question needs its column.');
      const a = isObject(d.answer) ? d.answer : null;
      return {
        ...base, ...span(anchors), type,
        data: {
          text: text(d.text, 2000, 'text'), status: d.status, anchors,
          position: typeof d.position === 'number' && Number.isFinite(d.position) ? d.position : 0,
          created_at: when(d.created_at, now, 'created_at'),
          answer: a && {
            body_md: text(a.body_md, 20_000, 'answer'), refs: anchorsOf(a.refs, 'answer refs'), sources: [],
            answered_by: { kind: 'user' }, answered_at: when(a.answered_at, now, 'answered_at'), research_id: null,
          },
        },
      };
    }
    case 'plan':
      return {
        ...base, type,
        data: {
          name: text(d.name, 200, 'name'), scope: text(d.scope, 200, 'scope'), pace: isInt(d.pace, 1, 1000) ? d.pace : bad('pace must be a whole number.'),
          start_date: typeof d.start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.start_date) ? d.start_date : bad('start_date must be a date.'),
          cursor: isInt(d.cursor, 0, 2000) ? d.cursor : bad('cursor must be a whole number.'), length: isInt(d.length, 0, 2000) ? d.length : 0,
          created_at: when(d.created_at, now, 'created_at'),
          ...(Array.isArray(d.units) ? { units: d.units.slice(0, 2000).map(reading) } : {}),
          ...(Array.isArray(d.answers) ? { answers: d.answers.slice(0, 500).filter(isObject).filter((a) => isInt(a.day, 1, 2000) && typeof a.question === 'string' && ID.test(a.question) && typeof a.picked === 'string').map((a) => ({ day: a.day, question: a.question, picked: (a.picked as string).slice(0, 400), correct: a.correct === true, tries: isInt(a.tries, 1, 10_000) ? a.tries : 1 })) } : {}),
        },
      };
    case 'read': {
      const at = Number(d.book) * 1_000_000 + Number(d.chapter) * 1000;
      if (!verse(at)) return bad('A chapter read needs its book and chapter.');
      if (!oneOf(READING_TRANSLATIONS, d.translation)) return bad('Unknown translation.');
      return { ...base, type, start: at, end: at + 999, data: { translation: d.translation, read_at: when(d.read_at, now, 'read_at') } };
    }
    case 'research':
      // the report itself is here already. This says it may be read, and which sentences of it they've marked
      return { ...base, type, ...(Array.isArray(d.marks) && d.marks.length ? older(d.marks[0], 'own') : {}), data: Array.isArray(d.marks) ? { marks: d.marks.slice(0, 200).filter(isObject).filter((m) => typeof m.quote === 'string' && keyRead(m)).map((m) => ({ quote: (m.quote as string).slice(0, 4000), color_key: keyRead(m) })) } : {} };
    case 'widget':
      return bad('A widget stays on your devices. Only that it was deleted is sent here.');
    case 'guide':
      return bad('What goes with a plan came from here. Only that it was taken out is sent back.');
    case 'legend': {
      const entries = Array.isArray(d.entries) ? d.entries : bad('The color names must be a list.');
      return {
        ...base, id: 'legend', type,
        data: { entries: entries.slice(0, MAX_KINDS).flatMap((e) => readKind(e) ?? []) }, ...older(entries[0], 'page'),
      };
    }
    case 'folders': {
      const entries = Array.isArray(d.entries) ? d.entries : bad('The folders must be a list.');
      return {
        ...base, id: 'folders', type,
        data: {
          entries: entries.slice(0, MAX_FOLDERS).filter(isObject).flatMap((e): SentFolder[] => {
            const name = typeof e.name === 'string' ? folderName(e.name) : '';
            const also = Array.isArray(e.also) ? e.also.filter((x): x is string => typeof x === 'string' && ID.test(x)).slice(0, MAX_FOLDERS) : [];
            return typeof e.id === 'string' && ID.test(e.id) && name ? [{ id: e.id, name, ...(also.length ? { also } : {}) }] : [];
          }),
        },
      };
    }
  }
}

export function validateStudy(raw: unknown, now = Date.now()): CleanStudy[] {
  if (!isObject(raw) || !Array.isArray(raw.records)) return bad("Body must be {records: [...]}.");
  if (raw.records.length > MAX_STUDY_BATCH) return bad(`Send at most ${MAX_STUDY_BATCH} records at a time.`);
  return raw.records.map((r) => record(r, now));
}

// ------------------------------------------------------------------ sending

export interface CleanShare {
  anchors: Anchor[];
  translation: string;
  question: string | null;
  note: string | null;
  question_id: string | null;
  agent_id: string | null;
}

export function validateShare(raw: unknown): CleanShare {
  if (!isObject(raw)) return bad('Body must be a JSON object.');
  const anchors = anchorsOf(raw.anchors, 'anchors');
  const question = optional(raw.question, MAX_SHARE_QUESTION, 'question');
  if (!anchors.length && !question) return bad('Send a passage, a question, or both.');
  return {
    anchors,
    question,
    translation: oneOf(READING_TRANSLATIONS, raw.translation) ? raw.translation : bad('Unknown translation.'),
    note: optional(raw.note, 500, 'note'),
    question_id: raw.question_id ? idOf(raw.question_id, 'question_id') : null,
    agent_id: raw.agent_id ? idOf(raw.agent_id, 'agent_id') : null,
  };
}

// ------------------------------------------------------------------- access

const MODES: readonly AgentMode[] = ['full', 'approval', 'read_only'];

export function validateAccess(raw: unknown): Partial<Record<AccessKey, boolean>> {
  if (raw === undefined || raw === null) return {};
  if (!isObject(raw)) return bad('data_access must be an object.');
  const out: Partial<Record<AccessKey, boolean>> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!oneOf(ACCESS_KEYS, k) || typeof v !== 'boolean') return bad(`data_access.${k} isn't something you can switch.`);
    out[k] = v;
  }
  return out;
}

export function validateSettings(raw: unknown): AccountSettings {
  return isObject(raw) && typeof raw.keep_reports === 'boolean' ? { keep_reports: raw.keep_reports } : bad('Body must be {keep_reports: true or false}.');
}

export function validateMode(raw: unknown): AgentMode {
  return oneOf(MODES, raw) ? raw : bad(`mode must be one of: ${MODES.join(', ')}.`);
}

export function validateAgentPatch(raw: unknown): AgentPatch {
  if (!isObject(raw)) return bad('Body must be a JSON object.');
  return {
    ...(raw.name === undefined ? {} : { name: text(raw.name, 60, 'name').replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim() }),
    ...(raw.mode === undefined ? {} : { mode: validateMode(raw.mode) }),
    ...(raw.data_access === undefined ? {} : { data_access: validateAccess(raw.data_access) }),
  };
}

export function validateAgentAsk(raw: unknown): { name: string; mode: AgentMode } {
  const { name, mode = 'full' } = validateAgentPatch(raw);
  return name ? { name, mode } : bad('name is required.');
}

export interface CleanDecision {
  code: string;
  approve: boolean;
  mode: AgentMode;
  dataAccess: Partial<Record<AccessKey, boolean>>;
  number: number | null;
}

export function validateDecision(raw: unknown): CleanDecision {
  if (!isObject(raw)) return bad('Body must be a JSON object.');
  if (raw.decision !== 'approve' && raw.decision !== 'deny') return bad('decision must be "approve" or "deny".');
  return {
    code: typeof raw.code === 'string' ? raw.code : bad('code is required.'),
    approve: raw.decision === 'approve',
    mode: raw.mode === undefined ? 'full' : validateMode(raw.mode),
    dataAccess: validateAccess(raw.data_access),
    number: isInt(raw.number, 10, 99) ? raw.number : null,
  };
}
