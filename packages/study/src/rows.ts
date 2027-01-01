/**
 * Rows that come from outside this device's database: a backup file, or another
 * of your devices that may run a newer or older version. Each is checked before
 * it's kept, and what can't be read is left out.
 */
import { folderName, isHighlightKey, isHue, isYours, keyRead, MAX_KIND_LABEL, MAX_PRAYER_ANSWER, NOTE_TYPES, QUESTION_STATUSES, READING_TRANSLATIONS, readBlocks, readGuide, readWidgetBlocks, WIDGET_LIMITS, WIDGET_LOOKS, widgetName, type EarlierNote, type HighlightKey, type NoteType, type QuestionStatus, type WidgetLook } from '@bible-cli/api-schema';
import { byBookNum, chapterUnits, resolveScope, splitVerseId } from '@divine-creative-ministries/bible-core';
import { isRealDay } from './days.ts';
import { HEARD_ID, placeId } from './places.ts';
import { PROFILE_ID, tidyName, tidyPhoto, type Profile } from './profile.ts';
import type { Spent } from './shelf.ts';

export interface Dated {
  id: string;
  created_at: number;
  updated_at: number;
}
// JSON columns stay as text here, checked but not unpacked
export type HighlightRow = Dated & { verse_start: number; verse_end: number; color_key: HighlightKey; tags: string };
export type NoteRow = Dated & { title: string | null; body_md: string; type: NoteType; anchors: string; anchor_start: number | null; anchor_end: number | null; agent_visible: 0 | 1; source: string; question_id: string | null; plan_id: string | null; plan_day: number | null; plan_ask: string | null; spoken: 0 | 1; research_id: string | null; quote: string | null; earlier: string | null; folder_id: string | null; written_at: number | null; answered_on: string | null; answer: string | null };
/** A day a prayer was prayed. */
export type PrayedRow = Dated & { note_id: string; day: string };
/** `same_as` is the one that stays, when two devices each made one with the same name. */
export type FolderRow = Dated & { name: string; same_as: string | null };
export type ReadingRow = Dated & { book: number; chapter: number; translation: string; read_at: number };
/** Where you stopped reading in a book, or listening: `voice` and `time` are for that one. `shut` when you've put it away. */
export type PlaceRow = Dated & { book: number; chapter: number; verse: number; translation: string; voice: string | null; time: number | null; shut: 0 | 1 };
/** What you go by, and your picture. */
export type ProfileRow = Dated & Profile;
export type PlanRow = Dated & { name: string; scope: string; unit: 'chapter' | 'chunk'; units: string; pace: number; start_date: string; cursor: number; source: string };
export type ResearchRow = Dated & { title: string; summary: string | null; body_md: string; anchors: string; anchor_start: number | null; anchor_end: number | null; tags: string; method: string | null; conversation_url: string | null; question_id: string | null; blocks: string | null; replaces: string | null; agent_visible: 0 | 1; source: string };
export type QuestionRow = Dated & { text: string; status: QuestionStatus; anchors: string; anchor_start: number | null; anchor_end: number | null; researching_by: string | null; answer: string | null; position: number; source: string };
export type GuideRow = Dated & { body: string; made_at: number; source: string };
export type WidgetRow = Dated & { name: string; look: WidgetLook; blocks: string; replaces: string | null; source: string };

export type VoiceRow = Dated & { note_id: string; seconds: number; shape: string; kind: string; parts: number; heard: 0 | 1 };
export type VoicePartRow = Dated & { voice_id: string; n: number; data: string };
export type MarkRow = Dated & { research_id: string; quote: string; color_key: HighlightKey };
export type AnswerRow = Dated & { plan_id: string; plan_day: number; question: string; picked: string; correct: 0 | 1; tries: number; agent_visible: 0 | 1 };

export type Raw = Record<string, unknown>;
export const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
export const isInt = (x: unknown, lo: number, hi: number): x is number => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi;
export const isText = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
export const oneOf = <T extends string>(all: readonly T[], x: unknown): x is T => all.includes(x as T);
export const list = (x: unknown): Raw[] => (Array.isArray(x) ? x.filter(isObject) : []);
export const isChapter = (book: unknown, chapter: unknown) => isInt(book, 1, 66) && isInt(chapter, 1, byBookNum.get(book)!.chapters);

export function json(x: unknown): unknown {
  if (typeof x !== 'string') return undefined;
  try {
    return JSON.parse(x);
  } catch {
    return undefined;
  }
}

const isUlid = (x: unknown): x is string => typeof x === 'string' && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(x);

/** Ids and dates every record has. A date in the future would outrank every later edit, so it becomes now. */
export function dated(r: Raw, now: number): Dated | null {
  if (!isUlid(r.id)) return null;
  const date = (x: unknown) => (typeof x === 'number' && x > 0 ? Math.min(Math.round(x), now) : now);
  return { id: r.id, created_at: date(r.created_at), updated_at: date(r.updated_at) };
}

const DAY = 86_400_000;
/** A real day that isn't still to come (or tomorrow, from a phone further east). */
const isDay = (x: unknown, now: number): x is string => isRealDay(x) && Date.parse(`${x}T00:00:00Z`) <= now + DAY;

type Span = { start: number; end: number };
const isSpan = (a: unknown): a is Span => isObject(a) && isInt(a.start, 1_000_000, 66_999_999) && isInt(a.end, a.start, 66_999_999);
function anchorsOf(r: Raw) {
  const all = json(r.anchors);
  const good = Array.isArray(all) ? all.filter(isSpan).map(({ start, end }) => ({ start, end })) : [];
  return {
    anchors: JSON.stringify(good),
    anchor_start: good.length ? Math.min(...good.map((a) => a.start)) : null,
    anchor_end: good.length ? Math.max(...good.map((a) => a.end)) : null,
  };
}

function tagsOf(x: unknown): string {
  const tags = json(x);
  return JSON.stringify(Array.isArray(tags) ? tags.filter((t) => typeof t === 'string') : []);
}

/** A report's parts, or nothing: the research still has its text. */
function blocksOf(x: unknown): string | null {
  const blocks = readBlocks(json(x));
  return blocks && JSON.stringify(blocks);
}

function sourceOf(x: unknown): string | null {
  const s = json(x);
  if (!isObject(s)) return null;
  if (s.kind === 'user') return JSON.stringify({ kind: 'user' });
  if (s.kind === 'agent' && typeof s.agent_id === 'string' && typeof s.display_name === 'string') return JSON.stringify({ kind: 'agent', agent_id: s.agent_id, display_name: s.display_name, ...(s.yours === true ? { yours: true } : {}) });
  return null;
}
const USER = JSON.stringify({ kind: 'user' });

function answerOf(x: unknown): string | null {
  const a = json(x);
  if (!isObject(a) || typeof a.body_md !== 'string') return null;
  return JSON.stringify({
    body_md: a.body_md,
    refs: Array.isArray(a.refs) ? a.refs.filter(isSpan).map(({ start, end }) => ({ start, end })) : [],
    sources: Array.isArray(a.sources) ? a.sources.filter((s) => typeof s === 'string') : [],
    answered_by: JSON.parse(sourceOf(JSON.stringify(a.answered_by)) ?? USER),
    answered_at: typeof a.answered_at === 'number' ? a.answered_at : 0,
    research_id: typeof a.research_id === 'string' ? a.research_id : null,
  });
}

export const readHighlight = (r: Raw): Omit<HighlightRow, keyof Dated> | null => {
  // verse 0 is a psalm's title, which can be highlighted too
  if (!isInt(r.verse_start, 1_001_000, 66_999_999) || !isInt(r.verse_end, r.verse_start, Math.floor(r.verse_start / 1000) * 1000 + 176)) return null;
  const { bookNum, chapter } = splitVerseId(r.verse_start);
  const color_key = keyRead(r);
  if (!isChapter(bookNum, chapter) || !color_key) return null;
  return { verse_start: r.verse_start, verse_end: r.verse_end, color_key, tags: tagsOf(r.tags) };
};

/** What a kind of highlight is called and how it looks. One of the five only has what you've changed about it, and an older version sends no more than its name. */
export type KindRow = { label: string; page: number | null; shade: number | null; rank: number | null; hidden: 0 | 1 };
export function readKindRow(key: unknown, r: Raw): KindRow | null {
  if (!isHighlightKey(key) || !isText(r.label)) return null;
  const hue = isHue(r) ? { page: r.page, shade: r.shade } : isYours(key) ? null : { page: null, shade: null };
  return hue && { label: r.label.trim().slice(0, MAX_KIND_LABEL), ...hue, rank: typeof r.rank === 'number' && Number.isFinite(r.rank) ? r.rank : null, hidden: r.hidden === 1 || r.hidden === true ? 1 : 0 };
}

export const readNote = (r: Raw, base: { updated_at: number }): Omit<NoteRow, keyof Dated> | null =>
  // a recording can come before its words
  (isText(r.body_md) || r.spoken === 1) && oneOf(NOTE_TYPES, r.type)
    ? {
        title: isText(r.title) ? r.title : null,
        body_md: isText(r.body_md) ? r.body_md : '',
        type: r.type,
        ...anchorsOf(r),
        agent_visible: r.agent_visible === 1 ? 1 : 0,
        source: sourceOf(r.source) ?? USER,
        question_id: typeof r.question_id === 'string' ? r.question_id : null,
        plan_id: typeof r.plan_id === 'string' ? r.plan_id : null,
        plan_day: typeof r.plan_id === 'string' && isInt(r.plan_day, 1, 2000) ? r.plan_day : null,
        plan_ask: typeof r.plan_id === 'string' && isText(r.plan_ask) ? r.plan_ask.slice(0, 40) : null,
        spoken: r.spoken === 1 ? 1 : 0,
        research_id: isUlid(r.research_id) ? r.research_id : null,
        quote: isUlid(r.research_id) && isText(r.quote) ? r.quote.slice(0, QUOTE_MOST) : null,
        earlier: earlierOf(r.earlier),
        folder_id: isUlid(r.folder_id) ? r.folder_id : null,
        written_at: typeof r.written_at === 'number' && r.written_at > 0 && r.written_at < base.updated_at ? Math.round(r.written_at) : null,
        answered_on: isRealDay(r.answered_on) ? r.answered_on : null,
        answer: isRealDay(r.answered_on) && isText(r.answer) ? r.answer.slice(0, MAX_PRAYER_ANSWER) : null,
      }
    : null;

export const readPrayed = (r: Raw): Omit<PrayedRow, keyof Dated> | null => (isUlid(r.note_id) && isRealDay(r.day) ? { note_id: r.note_id, day: r.day } : null);

/** One is only ever the same as an older one, so following them always comes to an end. */
export const readFolder = (r: Raw, base: Dated): Omit<FolderRow, keyof Dated> | null =>
  isText(r.name) ? { name: folderName(r.name), same_as: isUlid(r.same_as) && r.same_as < base.id ? r.same_as : null } : null;

function earlierOf(x: unknown): string | null {
  const e = json(x);
  return isObject(e) && isText(e.body_md) && isText(e.by) && typeof e.at === 'number' ? JSON.stringify({ title: isText(e.title) ? e.title : null, body_md: e.body_md, by: e.by, at: e.at } satisfies EarlierNote) : null;
}

/** The most of a report one mark or comment can be about. */
export const QUOTE_MOST = 4000;
/** A day of talking. */
const LONGEST_VOICE = DAY / 1000;

export const readVoice = (r: Raw): Omit<VoiceRow, keyof Dated> | null =>
  isUlid(r.note_id) && typeof r.seconds === 'number' && r.seconds >= 0 && r.seconds <= LONGEST_VOICE && isInt(r.parts, 1, 100_000)
    ? {
        note_id: r.note_id,
        seconds: r.seconds,
        shape: typeof r.shape === 'string' && /^\d{0,400}$/.test(r.shape) ? r.shape : '',
        kind: typeof r.kind === 'string' && /^[a-z0-9]{1,8}$/.test(r.kind) ? r.kind : 'm4a',
        parts: r.parts,
        heard: r.heard === 1 ? 1 : 0,
      }
    : null;

export const readVoicePart = (r: Raw): Omit<VoicePartRow, keyof Dated> | null =>
  isUlid(r.voice_id) && isInt(r.n, 0, 99_999) && typeof r.data === 'string' && r.data.length <= 400_000 && /^[A-Za-z0-9_-]+$/.test(r.data) ? { voice_id: r.voice_id, n: r.n, data: r.data } : null;

export const readMark = (r: Raw): Omit<MarkRow, keyof Dated> | null =>
  isUlid(r.research_id) && isText(r.quote) && r.quote.length <= QUOTE_MOST && keyRead(r) ? { research_id: r.research_id, quote: r.quote, color_key: keyRead(r)! } : null;

export const readAnswer = (r: Raw): Omit<AnswerRow, keyof Dated> | null =>
  isUlid(r.plan_id) && isInt(r.plan_day, 1, 2000) && isText(r.question) && r.question.length <= 40 && isText(r.picked) && r.picked.length <= 400
    ? { plan_id: r.plan_id, plan_day: r.plan_day, question: r.question, picked: r.picked, correct: r.correct === 1 ? 1 : 0, tries: isInt(r.tries, 1, 10_000) ? r.tries : 1, agent_visible: r.agent_visible === 1 ? 1 : 0 }
    : null;

export const readReading = (r: Raw, base: Dated, now: number): Omit<ReadingRow, keyof Dated> | null =>
  isChapter(r.book, r.chapter) && oneOf(READING_TRANSLATIONS, r.translation)
    ? { book: r.book as number, chapter: r.chapter as number, translation: r.translation, read_at: typeof r.read_at === 'number' && r.read_at > 0 ? Math.min(r.read_at, now) : base.created_at }
    : null;

export const readPlace = (r: Raw, base: Dated): Omit<PlaceRow, keyof Dated> | null => {
  if (!isChapter(r.book, r.chapter) || !isInt(r.verse, 1, 200) || !oneOf(READING_TRANSLATIONS, r.translation)) return null;
  const place = { book: r.book as number, chapter: r.chapter as number, verse: r.verse, translation: r.translation };
  if (base.id === placeId(place.book)) return { ...place, voice: null, time: null, shut: 0 };
  // which voices there are changes, so one that isn't known here is for whoever plays it to see
  if (base.id !== HEARD_ID || typeof r.voice !== 'string' || !/^[a-z0-9_-]{1,40}$/.test(r.voice) || typeof r.time !== 'number' || !(r.time >= 0 && r.time < 36_000)) return null;
  return { ...place, voice: r.voice, time: r.time, shut: r.shut === 1 ? 1 : 0 };
};

export const readProfile = (r: Raw, base: Dated): Profile | null => (base.id === PROFILE_ID ? { name: tidyName(r.name), photo: tidyPhoto(r.photo) } : null);

/** A plan's chapters follow from its scope, so they don't travel. Null for passages chosen one by one, which have to. */
export function unitsOf(scope: unknown): string | null {
  try {
    return JSON.stringify(chapterUnits(resolveScope(String(scope))));
  } catch {
    return null;
  }
}

export const readPlan = (r: Raw): Omit<PlanRow, keyof Dated> | null => {
  const units = json(r.units);
  if (!isText(r.name) || !isText(r.scope) || !Array.isArray(units) || !units.length || !units.every((u) => isSpan(u) && isText((u as Raw).label))) return null;
  if (typeof r.start_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.start_date)) return null;
  return {
    name: r.name,
    scope: r.scope,
    unit: r.unit === 'chunk' ? 'chunk' : 'chapter',
    units: JSON.stringify(units.map((u) => ({ label: u.label, start: u.start, end: u.end }))),
    pace: isInt(r.pace, 1, 1189) ? r.pace : 1,
    start_date: r.start_date,
    cursor: isInt(r.cursor, 0, units.length) ? r.cursor : 0,
    source: sourceOf(r.source) ?? USER,
  };
};

export const readPlanGuide = (r: Raw): Omit<GuideRow, keyof Dated> | null => {
  const body = readGuide(json(r.body));
  const source = sourceOf(r.source);
  return body && source ? { body: JSON.stringify(body), made_at: isInt(r.made_at, 0, Number.MAX_SAFE_INTEGER) ? r.made_at : 0, source } : null;
};

export const readQuestion = (r: Raw): Omit<QuestionRow, keyof Dated> | null => {
  if (!isText(r.text) || !oneOf(QUESTION_STATUSES, r.status)) return null;
  const answer = answerOf(r.answer);
  return {
    text: r.text,
    status: r.status === 'answered' && !answer ? 'inbox' : r.status,
    ...anchorsOf(r),
    researching_by: sourceOf(r.researching_by),
    answer,
    position: typeof r.position === 'number' ? r.position : 0,
    source: sourceOf(r.source) ?? USER,
  };
};

export const readResearch = (r: Raw): Omit<ResearchRow, keyof Dated> | null =>
  isText(r.title) && isText(r.body_md)
    ? {
        title: r.title,
        summary: isText(r.summary) ? r.summary : null,
        body_md: r.body_md,
        ...anchorsOf(r),
        tags: tagsOf(r.tags),
        method: isText(r.method) ? r.method : null,
        conversation_url: typeof r.conversation_url === 'string' && /^https:\/\//.test(r.conversation_url) ? r.conversation_url : null,
        question_id: typeof r.question_id === 'string' ? r.question_id : null,
        blocks: blocksOf(r.blocks),
        replaces: typeof r.replaces === 'string' ? r.replaces : null,
        agent_visible: r.agent_visible === 1 ? 1 : 0,
        source: sourceOf(r.source) ?? USER,
      }
    : null;

export const readWidget = (r: Raw): Omit<WidgetRow, keyof Dated> | null => {
  const blocks = readWidgetBlocks(json(r.blocks));
  return blocks
    ? {
        name: isText(r.name) ? r.name.trim().slice(0, WIDGET_LIMITS.name) : widgetName(blocks),
        look: oneOf(WIDGET_LOOKS, r.look) ? r.look : 'paper',
        blocks: JSON.stringify(blocks),
        replaces: typeof r.replaces === 'string' ? r.replaces : null,
        source: sourceOf(r.source) ?? USER,
      }
    : null;
};

export const readTime = (r: Raw, now: number): Spent | null =>
  isDay(r.day, now) && isInt(r.book, 1, 66) && isInt(r.read_s, 0, DAY / 1000) && isInt(r.heard_s, 0, DAY / 1000) ? { day: r.day, book: r.book, read_s: r.read_s, heard_s: r.heard_s } : null;
