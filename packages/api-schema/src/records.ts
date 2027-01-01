/**
 * Core records (docs/mobile-app-plan.md §8). Every record syncs with a ULID
 * id, updated_at (ms epoch) and a soft-delete marker; conflicts resolve
 * last-write-wins per record. Verse ranges are BBCCCVVV ids on the canonical
 * spine, so they work in every translation.
 */

import type { Folder } from './folders.ts';
import type { HighlightKey } from './kinds.ts';
import type { ReportBlock } from './report.ts';

export type Ulid = string;
export type VerseId = number;

export interface Anchor {
  start: VerseId;
  end: VerseId;
}

export interface SyncMeta {
  id: Ulid;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

/**
 * Who made an item. Drives the "Saved by Claude" label. `yours` is on what the
 * user wrote or did themselves on a page in that agent's chat: it came by way of
 * the agent, and is shown as their own.
 */
export type Source = { kind: 'user' } | { kind: 'agent'; agent_id: string; display_name: string; yours?: true };

export interface Highlight extends SyncMeta {
  verse_start: VerseId;
  verse_end: VerseId;
  color_key: HighlightKey;
  tags: string[];
}

export const NOTE_TYPES = ['journal', 'sermon', 'observation', 'question', 'prayer', 'conclusion'] as const;
export type NoteType = (typeof NOTE_TYPES)[number];
/** The most of one note that goes to the gateway for agents: a sermon of two hours or so, word for word. */
export const MAX_NOTE_SENT = 200_000;

export interface Note extends SyncMeta {
  title: string | null;
  body_md: string;
  type: NoteType;
  anchors: Anchor[];
  /** Visible to agents by default (decision #9). */
  agent_visible: boolean;
  source: Source;
  /** set when the note was taken on a Questions-board question */
  question_id?: string | null;
  /** set when it was written on a day of a reading plan (1 is the first), or for the whole plan when there's no day */
  plan_id?: string | null;
  plan_day?: number | null;
  /** which part of the plan's guide it answers (askKey), or which question of a quiz (quizKey) */
  plan_ask?: string | null;
  /** 1 when it was recorded, at least in part. The words are in `body_md`, which can be empty until they're written down */
  spoken?: 0 | 1;
  /** set when it's about a report: the version it was written on */
  research_id?: string | null;
  /** the sentence of the report it's about, word for word. None when it's about all of it */
  quote?: string | null;
  /** how it was before an agent laid it out differently, so it can go back. None once you've changed it since */
  earlier?: EarlierNote | null;
  /** the folder it's in, if it's in one */
  folder?: Folder | null;
  /** when its words last changed. Moving it to a folder or hiding it changes the note, but isn't writing in it */
  written_at?: number;
  /** of a prayer: the days you prayed it, "2026-12-03", the first one first */
  prayed?: string[];
  /** of a prayer: the day it was answered, or null while you're still praying for it */
  answered_on?: string | null;
  /** and what happened, in your own words */
  answer?: string | null;
}
/** The most that can be said about how a prayer was answered. */
export const MAX_PRAYER_ANSWER = 4000;
/** The most days of one prayer that go to the gateway for agents, the latest ones. */
export const MAX_PRAYED_SENT = 1000;

/** A note as you had it, before an agent gave it a new layout. */
export interface EarlierNote {
  title: string | null;
  body_md: string;
  /** who laid it out */
  by: string;
  at: number;
}

/** A recording that belongs to a note. The sound itself is kept apart, in pieces. */
export interface Voice extends SyncMeta {
  note_id: Ulid;
  seconds: number;
  /** how loud it was from start to end, a digit from 0 to 9 for each step: for drawing it */
  shape: string;
  /** how the sound is written. Only m4a so far */
  kind: string;
  /** how many pieces the sound is in, so it's known when they're all here */
  parts: number;
  /** 1 once its words are in the note, or there were none to write down */
  heard: 0 | 1;
}

/** A sentence of a report you've marked with one of your highlights. */
export interface ReportMark extends SyncMeta {
  /** the version it was marked on. It shows on later ones that still say the same */
  research_id: Ulid;
  quote: string;
  color_key: HighlightKey;
}

/** Your answer to one multiple-choice question of a plan's quiz, the last time you took it. */
export interface QuizAnswer extends SyncMeta {
  plan_id: Ulid;
  plan_day: number;
  /** which question (quizKey) */
  question: string;
  picked: string;
  correct: 0 | 1;
  /** how many times you've answered it */
  tries: number;
  agent_visible: boolean;
}

export interface Research extends SyncMeta {
  title: string;
  summary: string | null;
  body_md: string;
  anchors: Anchor[]; // none when it isn't about a passage
  tags: string[];
  method: string | null;
  conversation_url: string | null;
  related: string[];
  agent_visible: boolean;
  source: Source;
  /** set when the research is the full write-up of a question's answer */
  question_id?: string | null;
  /** a report: the same thing laid out in parts (report.ts). `body_md` says it all in plain text too */
  blocks?: ReportBlock[] | null;
  /** the earlier version this one stands in for. Both are kept; lists show the newest */
  replaces?: string | null;
}

export interface ReadingEvent extends SyncMeta {
  book: number;
  chapter: number;
  translation: string;
  read_at: number;
}

export interface Plan extends SyncMeta {
  name: string;
  scope: string;
  unit: 'chapter' | 'chunk';
  units: Array<{ label: string; start: VerseId; end: VerseId }>;
  pace: number;
  start_date: string; // YYYY-MM-DD
  cursor: number;
  source: Source;
}
/** The reading plans that are ready to start, shortest first (packages/study/src/ready.ts). Agents say which one by these, so never rename them. */
export const READY_PLANS = ['john', 'psalms_in_a_month', 'gospels_in_a_month', 'proverbs', 'nt_in_three_months', 'bible_in_a_year', 'mcheyne'] as const;
export type ReadyPlanId = (typeof READY_PLANS)[number];

/**
 * Questions board: a research to-do list the user leaves for their agents.
 * Kept separate from notes/research; links in both directions:
 *   - note.question_id → notes taken on the question (shown on its detail)
 *   - research.question_id + question.answer.research_id → an answer that was
 *     also saved as a full research write-up
 */
export const QUESTION_STATUSES = ['inbox', 'researching', 'answered'] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

export interface QuestionAnswer {
  body_md: string;
  refs: Anchor[]; // passages the answer cites (may differ from the question's)
  sources: string[]; // e.g. tool calls / lexicons / URLs the agent used
  answered_by: Source; // agent (or the user writing their own answer)
  answered_at: number;
  research_id: string | null;
}

export interface Question extends SyncMeta {
  text: string;
  status: QuestionStatus;
  anchors: Anchor[]; // optional verse tags
  /** who is working on it (set when an agent moves it to Researching) */
  researching_by: Source | null;
  answer: QuestionAnswer | null;
  /** manual order within its column (lower first) */
  position: number;
  source: Source; // who asked: the user, or an agent via create_question
}

export type AgentMode = 'full' | 'approval' | 'read_only';

export interface DataAccess {
  history: boolean;
  history_window_days: number;
  highlights: boolean;
  notes: boolean;
  research: boolean;
  plans: boolean;
  shares: boolean;
  questions: boolean;
  /** live "what the user is reading right now" from their linked app(s) */
  current_reading: boolean;
  /** change or delete what's there already, when asked to. What it may change is also only what it may read */
  edits: boolean;
  /** open a passage, or something of theirs, in the app they have in front of them */
  open: boolean;
}

export const DEFAULT_DATA_ACCESS: DataAccess = {
  history: true,
  history_window_days: 366,
  highlights: true,
  notes: true,
  research: true,
  plans: true,
  shares: true,
  questions: true,
  current_reading: true,
  edits: true,
  open: true,
};

export const DEFAULT_DAILY_LIMIT = 100;
