/**
 * What the phone sees and decides, on the same SQLite database as the user's
 * agents (user-store.ts owns the Durable Object and calls in here):
 *
 *   - connected agents, what each may read, and what each did
 *   - saves waiting for approval, and the answer to each
 *   - passages sent to an agent, and what came of them
 *   - a copy of the study data the user lets agents read
 *   - `changes`: everything an agent made, in order, for the phone to pick up
 *
 * Activity is a tool name, a status and a count. It never holds content.
 */
import { portionName, unitsOn } from '@bible-cli/study/plans';
import { formatRange, planDays } from '@divine-creative-ministries/bible-core';
import {
  ACCESS_KEYS,
  DEFAULT_DATA_ACCESS,
  DEFAULT_LEGEND,
  kindOf,
  ownHue,
  readKind,
  guideLines,
  mergeGuide,
  SHARE_WINDOW_MS,
  textMark,
  widgetLines,
  type ActivityEvent,
  type AgentGuide,
  type AgentMode,
  type AgentPatch,
  type Anchor,
  type Change,
  type ConnectedAgent,
  type DataAccess,
  type Guide,
  type ColorLegendEntry,
  type HighlightKey,
  type ItemAction,
  type PendingItem,
  type Plan,
  type QuestionAnswer,
  type QuestionStatus,
  type ReportBlock,
  type SentFolder,
  type Share,
  type Source,
  type WidgetBlock,
  type WidgetDesign,
} from '@bible-cli/api-schema';
import { Edits, type EditPayload } from './edits.ts';
import { Folders } from './folders.ts';
import { ofPrayer, prayerTold } from './prayer.ts';
import { StudyRecord } from './studied.ts';
import { besideOurs, type CleanShare, type CleanStudy } from './study.ts';
import type { WriteKind } from './validate.ts';
import { ulid } from './util.ts';

export const COMPANION_SCHEMA = `
CREATE TABLE IF NOT EXISTS changes (
  rev INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,                 -- note | research | plan | question | widget | guide (by its plan's id) | layout | edit
  id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS changes_item ON changes(type, id);
CREATE TABLE IF NOT EXISTS shares (
  id TEXT PRIMARY KEY,                -- shr_<ulid>
  anchors TEXT NOT NULL,              -- JSON Anchor[]
  translation TEXT NOT NULL,
  question TEXT,                      -- what the user typed
  note TEXT,                          -- the user's own highlight, when they included it
  question_id TEXT,
  agent_id TEXT,                      -- NULL = any connected agent
  created_at INTEGER NOT NULL,
  picked_up_at INTEGER,
  picked_up_by TEXT
);
CREATE TABLE IF NOT EXISTS study (
  type TEXT NOT NULL,                 -- highlight | note | plan | read | legend | folders, and deleted_note | deleted_plan for what an agent deleted (edits.ts)
  id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,        -- the phone's clock
  v_start INTEGER,
  v_end INTEGER,
  data TEXT NOT NULL,
  PRIMARY KEY (type, id)
);
CREATE INDEX IF NOT EXISTS study_when ON study(type, updated_at);
CREATE TABLE IF NOT EXISTS drafts (
  id TEXT PRIMARY KEY,                -- drf_<ulid>: a report an agent showed, kept for a week in case you want it
  agent_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  title TEXT NOT NULL,
  payload TEXT NOT NULL,              -- the research it would become
  anchors TEXT NOT NULL,
  refs TEXT NOT NULL,
  item_id TEXT                        -- once it's saved
);
`;

const SHARE_KEEP_MS = 30 * 86_400_000;
const ACTIVITY_KEEP = 2000;
export const DRAFT_KEEP_MS = 7 * 86_400_000;
const DRAFTS_KEPT = 40;

export interface AgentRow {
  id: string;
  kind: 'oauth' | 'token';
  display_name: string;
  client_id: string | null;
  mode: AgentMode;
  data_access: string;
  daily_limit: number | null;
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
  [k: string]: SqlStorageValue;
}

export interface QuestionRow {
  id: string;
  text: string;
  status: QuestionStatus;
  anchors: string;
  refs: string;
  position: number;
  source: string;
  researching_by: string | null;
  answer: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  [k: string]: SqlStorageValue;
}

interface FullItem {
  id: string;
  kind: WriteKind;
  agent_id: string;
  agent_name: string;
  status: string;
  reason: string | null;
  created_at: number;
  title: string;
  payload: string;
  anchors: string;
  refs: string;
  /** when it was last changed, or for a change, when it was made */
  edited_at: number | null;
  /** when it was deleted, while it can be put back */
  gone_at: number | null;
  [k: string]: SqlStorageValue;
}

interface ShareRow {
  id: string;
  anchors: string;
  translation: string;
  question: string | null;
  note: string | null;
  question_id: string | null;
  agent_id: string | null;
  created_at: number;
  picked_up_at: number | null;
  picked_up_by: string | null;
  [k: string]: SqlStorageValue;
}

interface StudyRow {
  type: string;
  id: string;
  updated_at: number;
  v_start: number | null;
  v_end: number | null;
  data: string;
  [k: string]: SqlStorageValue;
}

export interface DraftRow {
  id: string;
  title: string;
  payload: string;
  anchors: string;
  refs: string;
  item_id: string | null;
  [k: string]: SqlStorageValue;
}

export type ActionResult = 'ok' | 'missing' | 'not_pending' | 'question_gone' | 'plan_gone' | 'note_changed' | 'changed_since';

/** What an agent sees of a passage that was sent to it. */
export interface SentPassage {
  id: string;
  refs: string[];
  translation: string;
  question: string | null;
  note: string | null;
  question_id: string | null;
  sent_at: string;
}

export const MADE_PREFIX = { note: 'nte', plan: 'pln', research: 'rsc', widget: 'wgt' } as const;
/** A line of the log. A save that asked first stops saying it's waiting once you've answered. */
const STEP = `seq, ts, agent_id, tool, count,
  CASE WHEN status = 'pending_approval' AND NOT EXISTS (SELECT 1 FROM items WHERE items.id = activity.item AND items.status = 'pending_approval') THEN 'answered' ELSE status END AS status`;
export const refsOf = (anchors: Anchor[]) => anchors.map((a) => formatRange(a.start, a.end));
/** Record ids on the phone are bare ULIDs; here they carry a prefix that says what they are. */
export const bareId = (id: string): string => id.replace(/^[a-z]{3}_/, '');

export class Companion {
  readonly edits: Edits;
  readonly folders: Folders;
  readonly studied: StudyRecord;

  constructor(
    private sql: SqlStorage,
    private transaction: <T>(f: () => T) => T,
    /** the calendar day in the user's time zone */
    readonly today: () => string,
    /** They've agreed that what's deleted is kept here for 30 days, so it can be put back. */
    private keepsDeleted: () => boolean,
    /** They let agents read their study. */
    agreed: () => boolean,
  ) {
    this.folders = new Folders(sql, agreed);
    this.edits = new Edits(sql, this);
    this.studied = new StudyRecord(sql);
  }

  // ---------------------------------------------------------------- agents

  private agentRow(id: string): AgentRow | null {
    return this.sql.exec<AgentRow>('SELECT * FROM agents WHERE id = ? AND revoked_at IS NULL', id).toArray()[0] ?? null;
  }

  private viewAgent(r: AgentRow): ConnectedAgent {
    const one = (q: string, ...args: SqlStorageValue[]) => this.sql.exec<{ n: number }>(q, ...args).one().n;
    return {
      id: r.id,
      kind: r.kind,
      name: r.display_name,
      domain: domainOf(r.client_id),
      mode: r.mode,
      data_access: { ...DEFAULT_DATA_ACCESS, ...(JSON.parse(r.data_access) as Partial<DataAccess>) },
      daily_limit: r.daily_limit,
      saves_today: one("SELECT COUNT(*) AS n FROM items WHERE agent_id = ? AND local_day = ? AND status IN ('saved', 'hidden') AND counts_toward_limit = 1", r.id, this.today()),
      pending: one("SELECT COUNT(*) AS n FROM items WHERE agent_id = ? AND status = 'pending_approval'", r.id),
      created_at: r.created_at,
      last_used_at: r.last_used_at,
    };
  }

  agents(): ConnectedAgent[] {
    return this.sql
      .exec<AgentRow>('SELECT * FROM agents WHERE revoked_at IS NULL ORDER BY COALESCE(last_used_at, created_at) DESC')
      .toArray()
      .map((r) => this.viewAgent(r));
  }

  patchAgent(id: string, patch: AgentPatch): ConnectedAgent | null {
    const row = this.agentRow(id);
    if (!row) return null;
    const access = { ...DEFAULT_DATA_ACCESS, ...(JSON.parse(row.data_access) as Partial<DataAccess>) };
    for (const k of ACCESS_KEYS) if (patch.data_access?.[k] !== undefined) access[k] = patch.data_access[k];
    this.sql.exec(
      'UPDATE agents SET display_name = ?, mode = ?, data_access = ? WHERE id = ?',
      patch.name ?? row.display_name, patch.mode ?? row.mode, JSON.stringify(access), id,
    );
    return this.viewAgent(this.agentRow(id)!);
  }

  /** Sign an agent out. Its waiting saves go too; what it already saved stays yours. */
  revokeAgent(id: string): { hashes: string[] } | null {
    if (!this.agentRow(id)) return null;
    const now = Date.now();
    return this.transaction(() => {
      const hashes = this.sql.exec<{ hash: string }>('SELECT hash FROM tokens WHERE agent_id = ? AND revoked_at IS NULL', id).toArray().map((r) => r.hash);
      this.sql.exec('UPDATE tokens SET revoked_at = ? WHERE agent_id = ? AND revoked_at IS NULL', now, id);
      this.sql.exec('UPDATE agents SET revoked_at = ? WHERE id = ?', now, id);
      this.sql.exec("DELETE FROM items WHERE agent_id = ? AND status = 'pending_approval'", id);
      this.sql.exec('DELETE FROM shares WHERE agent_id = ? AND picked_up_at IS NULL', id);
      this.sql.exec('DELETE FROM drafts WHERE agent_id = ?', id);
      return { hashes };
    });
  }

  // -------------------------------------------------------------- activity

  activity(after: number, limit: number): ActivityEvent[] {
    return this.sql
      .exec(`SELECT ${STEP} FROM activity WHERE seq > ? ORDER BY seq DESC LIMIT ?`, after, limit)
      .toArray() as unknown as ActivityEvent[];
  }

  /** The lines of the log that are saves still waiting for a yes. */
  waiting(): number[] {
    return this.sql
      .exec<{ seq: number }>("SELECT seq FROM activity WHERE status = 'pending_approval' AND item IN (SELECT id FROM items WHERE status = 'pending_approval') ORDER BY seq DESC LIMIT 300")
      .toArray()
      .map((r) => r.seq);
  }

  lastSeq(): number {
    return this.sql.exec<{ n: number | null }>('SELECT MAX(seq) AS n FROM activity').one().n ?? 0;
  }

  prune(): void {
    this.sql.exec('DELETE FROM activity WHERE seq <= ?', this.lastSeq() - ACTIVITY_KEEP);
  }

  /** What you sent an agent, reports nobody kept, what was deleted and how things were before a change all go once they've been here long enough. */
  tidy(): void {
    const now = Date.now();
    this.edits.tidy(now);
    this.sql.exec('DELETE FROM shares WHERE created_at <= ?', now - SHARE_KEEP_MS);
    this.sql.exec('DELETE FROM drafts WHERE created_at <= ?', now - DRAFT_KEEP_MS);
    this.studied.tidy(now);
  }

  /** When there's next something to clear. The ids are in the order they were made, so the first is the oldest. */
  nextTidy(): number | null {
    const oldest = (table: 'shares' | 'drafts') => this.sql.exec<{ created_at: number }>(`SELECT created_at FROM ${table} ORDER BY id LIMIT 1`).toArray()[0]?.created_at ?? Infinity;
    const at = Math.min(oldest('shares') + SHARE_KEEP_MS, oldest('drafts') + DRAFT_KEEP_MS, this.edits.nextTidy(), this.studied.nextTidy());
    return Number.isFinite(at) ? at : null;
  }

  // --------------------------------------------------------------- changes

  /** Note that something an agent made is new or different. Only its latest place in line is kept. */
  changed(type: Change['type'], id: string): void {
    this.sql.exec('DELETE FROM changes WHERE type = ? AND id = ?', type, id);
    this.sql.exec('INSERT INTO changes (type, id) VALUES (?, ?)', type, id);
  }

  lastRev(): number {
    return this.sql.exec<{ n: number | null }>('SELECT MAX(rev) AS n FROM changes').one().n ?? 0;
  }

  /** `since` is when the device asking came to the account. */
  changes(after: number, limit: number, since = 0): Change[] {
    const rows = this.sql.exec<{ rev: number; type: Change['type']; id: string }>('SELECT rev, type, id FROM changes WHERE rev > ? ORDER BY rev LIMIT ?', after, limit).toArray();
    return rows.map(({ rev, type, id }): Change => {
      if (type === 'question') {
        const q = this.sql.exec<QuestionRow>('SELECT * FROM questions WHERE id = ?', id).toArray()[0];
        if (!q || q.deleted_at !== null) return { rev, type, id: bareId(id), gone: true, ...(q?.deleted_at ? { at: q.deleted_at } : {}) };
        return {
          rev, type, id: bareId(id), gone: false,
          question: {
            id: bareId(q.id),
            text: q.text,
            status: q.status,
            anchors: JSON.parse(q.anchors) as Anchor[],
            researching_by: q.researching_by ? (JSON.parse(q.researching_by) as Source) : null,
            answer: q.answer ? withBareResearch(JSON.parse(q.answer) as QuestionAnswer) : null,
            position: q.position,
            source: JSON.parse(q.source) as Source,
            created_at: q.created_at,
            updated_at: q.updated_at,
          },
        };
      }
      if (type === 'layout') {
        const item = this.sql.exec<FullItem>("SELECT * FROM items WHERE id = ? AND status = 'saved'", id).toArray()[0];
        if (!item) return { rev, type, id: bareId(id), gone: true };
        const p = JSON.parse(item.payload) as LayoutPayload;
        return {
          rev, type, id: bareId(id), gone: false,
          layout: { note_id: bareId(p.note_id), of: p.of, title: p.title, body_md: p.body_md, source: { kind: 'agent', agent_id: item.agent_id, display_name: item.agent_name }, created_at: item.created_at },
        };
      }
      if (type === 'edit') {
        const edit = this.edits.view(id, since);
        return edit ? { rev, type, id: edit.id, gone: false, edit } : { rev, type, id: bareId(id), gone: true };
      }
      if (type === 'guide') {
        const guide = this.guide(id);
        return guide ? { rev, type, id: guide.id, gone: false, guide } : { rev, type, id: bareId(id), gone: true };
      }
      // hidden is hidden from agents, not from the user's own phones
      const item = this.sql.exec<FullItem>("SELECT * FROM items WHERE id = ? AND status IN ('saved', 'hidden', 'deleted')", id).toArray()[0];
      if (!item || item.status === 'deleted') return { rev, type, id: bareId(id), gone: true, ...(item?.gone_at ? { at: item.gone_at } : {}) } as Change;
      const since_then = item.edited_at ? { updated_at: item.edited_at } : {};
      const p = JSON.parse(item.payload) as Record<string, unknown>;
      const made = { id: bareId(id), created_at: item.created_at, source: { kind: 'agent', agent_id: item.agent_id, display_name: item.agent_name, ...(p.yours ? { yours: true } : {}) } as Source };
      const anchors = JSON.parse(item.anchors) as Anchor[];
      const text = (v: unknown) => (typeof v === 'string' ? v : null);
      if (type === 'note') return { rev, type, id: made.id, gone: false, note: { ...made, ...since_then, title: text(p.title), body_md: String(p.body_md), type: p.type as never, anchors, folder: this.folders.ofMade(p), ...(p.type === 'prayer' ? ofPrayer(p) : {}) } };
      if (type === 'plan') return { rev, type, id: made.id, gone: false, plan: { ...made, ...since_then, name: String(p.name), scope: String(p.scope), pace: Number(p.pace), start_date: text(p.start_date) ?? '', ...(typeof p.cursor === 'number' ? { cursor: p.cursor } : {}), ...(Array.isArray(p.units) ? { units: p.units as Plan['units'] } : {}) } };
      if (type === 'widget') return { rev, type, id: made.id, gone: false, widget: { ...made, ...designOf(p), replaces: typeof p.replaces === 'string' ? bareId(p.replaces) : null } };
      return {
        rev, type: 'research', id: made.id, gone: false,
        research: {
          ...made, title: item.title, summary: text(p.summary), body_md: String(p.body_md), anchors,
          tags: Array.isArray(p.tags) ? (p.tags as string[]) : [], method: text(p.method), conversation_url: text(p.conversation_url),
          question_id: typeof p.question_id === 'string' ? bareId(p.question_id) : null,
          blocks: Array.isArray(p.blocks) ? (p.blocks as ReportBlock[]) : null, replaces: typeof p.replaces === 'string' ? bareId(p.replaces) : null,
        },
      };
    });
  }

  // --------------------------------------------------------------- layouts

  /** A note agents may read, the user's own or one an agent made, with all its words. */
  readableNote(id: string): { id: string; title: string | null; body_md: string; made: boolean } | null {
    const mine = this.sql.exec<StudyRow>("SELECT * FROM study WHERE type = 'note' AND id = ?", id).toArray()[0];
    if (mine) {
      const d = JSON.parse(mine.data) as { title?: string | null; body_md: string };
      return { id, title: d.title ?? null, body_md: d.body_md, made: false };
    }
    const madeId = this.madeId('note', id);
    const item = this.sql.exec<FullItem>("SELECT * FROM items WHERE kind = 'note' AND status = 'saved' AND id = ?", madeId).toArray()[0];
    if (!item) return null;
    const p = JSON.parse(item.payload) as { title?: string | null; body_md: string };
    return { id: madeId, title: p.title ?? null, body_md: p.body_md, made: true };
  }

  /** Puts a new layout in our copy of the note and in line for the phone, which has the last word. False when the note has changed since. */
  layOut(item: string): boolean {
    const row = this.sql.exec<FullItem>('SELECT * FROM items WHERE id = ?', item).one();
    const p = JSON.parse(row.payload) as LayoutPayload;
    const note = this.readableNote(p.note_id);
    if (!note || textMark(note.body_md) !== p.of) return false;
    const [table, column] = note.made ? (['items', 'payload'] as const) : (['study', 'data'] as const);
    const title = note.title || p.title;
    this.sql.exec(`UPDATE ${table} SET ${column} = json_set(${column}, '$.body_md', ?, '$.title', ?) WHERE id = ?${note.made ? '' : " AND type = 'note'"}`, p.body_md, title, note.id);
    if (note.made && title) this.sql.exec('UPDATE items SET title = ? WHERE id = ?', title, note.id);
    this.changed('layout', item);
    return true;
  }

  /** The note was hidden or deleted, so what was made of its words goes too. Without an id, every one of them. */
  dropLayouts(note?: string): void {
    const which = `SELECT id FROM items WHERE kind = 'note_format'${note === undefined ? '' : " AND json_extract(payload, '$.note_id') IN (?, ?)"}`;
    const ids = this.sql.exec<{ id: string }>(which, ...(note === undefined ? [] : [note, `${MADE_PREFIX.note}_${note}`])).toArray();
    for (const { id } of ids) {
      this.sql.exec("DELETE FROM changes WHERE type = 'layout' AND id = ?", id);
      this.sql.exec('DELETE FROM items WHERE id = ?', id);
    }
  }

  // ----------------------------------------------------------------- plans

  /** Everything agents have put around a plan, the later on top of the earlier. */
  guide(plan: string): AgentGuide | null {
    const rows = this.sql
      .exec<FullItem>(
        `SELECT * FROM items WHERE status IN ('saved', 'hidden') AND ((kind = 'plan' AND id = ?) OR (kind = 'plan_add' AND json_extract(payload, '$.plan_id') = ?))
         ORDER BY json_extract(payload, '$.guide_at'), created_at, id`,
        plan, plan,
      )
      .toArray();
    let guide: Guide | null = null;
    let last: FullItem | null = null;
    let at = 0;
    for (const r of rows) {
      const p = JSON.parse(r.payload) as { guide?: Guide; guide_at?: number };
      if (!p.guide) continue;
      guide = mergeGuide(guide, p.guide);
      last = r;
      at = p.guide_at ?? r.created_at;
    }
    return guide && last && { id: bareId(plan), guide, source: { kind: 'agent', agent_id: last.agent_id, display_name: last.agent_name }, created_at: last.created_at, at };
  }

  /** Stamps what goes with a plan with when it was saved, and puts it in line for the phone. */
  keepGuide(item: string, plan: string, now: number): void {
    // two in the same moment still come one after the other
    const at = Math.max(now, (this.guide(plan)?.at ?? 0) + 1);
    this.sql.exec("UPDATE items SET payload = json_set(payload, '$.guide_at', ?) WHERE id = ?", at, item);
    this.changed('guide', plan);
  }

  /** A plan was deleted, and what agents put with it waits along with it. */
  setGuideAside(id: string, at: number): void {
    for (const plan of [id, `${MADE_PREFIX.plan}_${id}`]) this.sql.exec("UPDATE items SET status = 'deleted', gone_at = ? WHERE kind = 'plan_add' AND status IN ('saved', 'hidden') AND json_extract(payload, '$.plan_id') = ?", at, plan);
  }
  /** The plan is back, and what went with it. */
  putGuideBack(id: string): void {
    for (const plan of [id, `${MADE_PREFIX.plan}_${id}`]) {
      this.sql.exec("UPDATE items SET status = 'saved', gone_at = NULL WHERE kind = 'plan_add' AND status = 'deleted' AND json_extract(payload, '$.plan_id') = ?", plan);
      if (this.guide(plan)) this.changed('guide', plan);
    }
  }

  /** What agents put with a plan goes where the plan does. `back` is when it's here again. */
  private guideWith(id: string, back: boolean, at: number, forGood: boolean): void {
    if (back) this.putGuideBack(id);
    else if (forGood) this.dropGuide(id, true);
    else this.setGuideAside(id, at);
  }

  /** The user took it out, or deleted the plan. What's still waiting for a yes goes only with the plan. */
  private dropGuide(id: string, withPlan: boolean): void {
    for (const plan of [id, `${MADE_PREFIX.plan}_${id}`]) {
      const had = this.guide(plan);
      this.sql.exec(`DELETE FROM items WHERE kind = 'plan_add' AND json_extract(payload, '$.plan_id') = ?${withPlan ? '' : " AND status != 'pending_approval'"}`, plan);
      this.sql.exec("UPDATE items SET payload = json_remove(payload, '$.guide', '$.guide_at') WHERE kind = 'plan' AND id = ?", plan);
      if (had) this.changed('guide', plan);
    }
  }

  // ------------------------------------------------------------- questions

  question(id: string): QuestionRow | null {
    return this.sql.exec<QuestionRow>('SELECT * FROM questions WHERE id = ? AND deleted_at IS NULL', id).toArray()[0] ?? null;
  }

  nextPosition(status: QuestionStatus): number {
    return (this.sql.exec<{ p: number | null }>('SELECT MAX(position) AS p FROM questions WHERE status = ? AND deleted_at IS NULL', status).one().p ?? 0) + 1;
  }

  askQuestion(q: { id: string; text: string; anchors: Anchor[]; refs: string[]; by: Source; now: number }): void {
    this.sql.exec(
      `INSERT INTO questions (id, text, status, anchors, refs, position, source, researching_by, answer, created_at, updated_at)
       VALUES (?, ?, 'inbox', ?, ?, ?, ?, NULL, NULL, ?, ?)`,
      q.id, q.text, JSON.stringify(q.anchors), JSON.stringify(q.refs), this.nextPosition('inbox'), JSON.stringify(q.by), q.now, q.now,
    );
    this.changed('question', q.id);
  }

  moveQuestion(id: string, to: QuestionStatus, by: Source, now: number): void {
    this.sql.exec(
      'UPDATE questions SET status = ?, researching_by = ?, position = ?, updated_at = ? WHERE id = ?',
      to, to === 'researching' ? JSON.stringify(by) : null, this.nextPosition(to), now, id,
    );
    this.changed('question', id);
  }

  answerQuestion(id: string, answer: QuestionAnswer, now: number): void {
    this.sql.exec(
      "UPDATE questions SET status = 'answered', answer = ?, position = ?, updated_at = ? WHERE id = ?",
      JSON.stringify(answer), this.nextPosition('answered'), now, id,
    );
    this.changed('question', id);
  }

  // ------------------------------------------------------------- approvals

  pendingCount(): number {
    return this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM items WHERE status = 'pending_approval'").one().n;
  }

  pending(): PendingItem[] {
    return this.sql
      .exec<FullItem>("SELECT * FROM items WHERE status = 'pending_approval' ORDER BY created_at DESC LIMIT 200")
      .toArray()
      .map((r) => {
        const p = JSON.parse(r.payload) as Record<string, unknown>;
        const widget = r.kind === 'widget' ? designOf(p) : null;
        const plan = r.kind === 'plan' || r.kind === 'plan_add';
        const body = p.body_md ?? p.answer ?? (widget && widgetLines(widget.blocks).join('\n')) ?? (r.kind === 'question' ? p.text : r.kind === 'edit' ? (p as unknown as EditPayload).lines.join('\n\n') : plan ? planLines(p) : null);
        return {
          // more for a plan is about the plan, whichever way it came
          id: r.id, kind: r.kind === 'plan_add' ? 'plan' : r.kind === 'note_format' ? 'note' : r.kind, agent_id: r.agent_id, agent_name: r.agent_name,
          // a change hasn't been made yet, so it's said as something to do
          reason: (r.reason as PendingItem['reason']) ?? null, title: r.kind === 'edit' ? (p as unknown as EditPayload).asks : r.title,
          body: typeof body === 'string' ? body : null, ...(Array.isArray(p.blocks) ? (widget ? { widget } : { blocks: p.blocks as ReportBlock[] }) : {}), refs: JSON.parse(r.refs) as string[], ...(typeof p.folder_name === 'string' ? { folder: p.folder_name } : {}), created_at: r.created_at,
        };
      });
  }

  act(id: string, action: ItemAction): ActionResult {
    const item = this.sql.exec<FullItem>('SELECT * FROM items WHERE id = ?', id).toArray()[0];
    if (!item) return 'missing';
    return this.transaction(() => (action === 'reject' ? this.reject(item) : this.approve(item)));
  }

  private reject(item: FullItem): ActionResult {
    if (item.status !== 'pending_approval') return 'not_pending';
    // turned down means gone: nothing of it is kept
    this.sql.exec('DELETE FROM items WHERE id = ?', item.id);
    return 'ok';
  }

  private approve(item: FullItem): ActionResult {
    if (item.status !== 'pending_approval') return 'not_pending';
    const now = Date.now();
    const by: Source = { kind: 'agent', agent_id: item.agent_id, display_name: item.agent_name };
    const p = JSON.parse(item.payload) as Record<string, unknown>;
    const anchors = JSON.parse(item.anchors) as Anchor[];
    if (item.kind === 'question') {
      this.askQuestion({ id: item.id, text: String(p.text), anchors, refs: JSON.parse(item.refs) as string[], by, now });
    } else if (item.kind === 'question_move' || item.kind === 'question_answer') {
      const q = this.question(String(p.question_id));
      if (!q) {
        this.sql.exec('DELETE FROM items WHERE id = ?', item.id);
        return 'question_gone';
      }
      if (item.kind === 'question_move') this.moveQuestion(q.id, p.to as QuestionStatus, by, now);
      else {
        const sources = Array.isArray(p.sources) ? (p.sources as string[]) : [];
        const about = anchors.length ? anchors : (JSON.parse(q.anchors) as Anchor[]);
        let research: string | null = null;
        if (p.save_as_research === true) {
          research = `rsc_${ulid(now)}`;
          const title = q.text.length > 120 ? `${q.text.slice(0, 119)}…` : q.text;
          this.sql.exec(
            `INSERT INTO items (id, kind, agent_id, agent_name, status, reason, local_day, created_at, title, payload, anchors, refs, counts_toward_limit)
             SELECT ?, 'research', agent_id, agent_name, 'saved', NULL, local_day, ?, ?, ?, ?, ?, 0 FROM items WHERE id = ?`,
            research, now, title,
            JSON.stringify({ title, body_md: p.answer, summary: null, tags: [], method: sources.join('\n').slice(0, 5000) || null, conversation_url: null, related: [], question_id: q.id }),
            JSON.stringify(about), JSON.stringify(refsOf(about)), item.id,
          );
          this.changed('research', research);
        }
        this.answerQuestion(q.id, { body_md: String(p.answer), refs: anchors, sources, answered_by: by, answered_at: now, research_id: research }, now);
      }
    } else if (item.kind === 'plan_add') {
      const plan = String(p.plan_id);
      if (plan.startsWith(`${MADE_PREFIX.plan}_`) && !this.sql.exec("SELECT id FROM items WHERE kind = 'plan' AND status IN ('saved', 'hidden') AND id = ?", plan).toArray().length) {
        this.sql.exec('DELETE FROM items WHERE id = ?', item.id);
        return 'plan_gone';
      }
    } else if (item.kind === 'note_format' && !this.layOut(item.id)) {
      this.sql.exec('DELETE FROM items WHERE id = ?', item.id);
      return 'note_changed';
    } else if (item.kind === 'edit' && !this.edits.make(item.id)) {
      this.sql.exec('DELETE FROM items WHERE id = ?', item.id);
      return 'changed_since';
    }
    // approving is the user's own act, so it doesn't use up the agent's saves for the day
    this.sql.exec("UPDATE items SET status = 'saved', reason = NULL, counts_toward_limit = 0 WHERE id = ?", item.id);
    if (item.kind === 'note') this.folders.file(item.id, now);
    if (item.kind === 'note' || item.kind === 'research' || item.kind === 'plan' || item.kind === 'widget') this.changed(item.kind, item.id);
    if (p.guide) this.keepGuide(item.id, item.kind === 'plan_add' ? String(p.plan_id) : item.id, now);
    return 'ok';
  }

  // ---------------------------------------------------------------- drafts

  keepDraft(d: { agent: string; title: string; payload: Record<string, unknown>; anchors: Anchor[]; refs: string[] }): string {
    const now = Date.now();
    const id = `drf_${ulid(now)}`;
    this.sql.exec('INSERT INTO drafts (id, agent_id, created_at, title, payload, anchors, refs) VALUES (?, ?, ?, ?, ?, ?, ?)', id, d.agent, now, d.title, JSON.stringify(d.payload), JSON.stringify(d.anchors), JSON.stringify(d.refs));
    this.sql.exec('DELETE FROM drafts WHERE created_at < ? OR id NOT IN (SELECT id FROM drafts ORDER BY created_at DESC, id DESC LIMIT ?)', now - DRAFT_KEEP_MS, DRAFTS_KEPT);
    return id;
  }

  /** Only the agent that made it can save it. */
  draft(agent: string, id: string): DraftRow | null {
    return this.sql.exec<DraftRow>('SELECT * FROM drafts WHERE id = ? AND agent_id = ? AND created_at >= ?', id, agent, Date.now() - DRAFT_KEEP_MS).toArray()[0] ?? null;
  }

  draftSaved(id: string, item: string): void {
    this.sql.exec('UPDATE drafts SET item_id = ? WHERE id = ?', item, id);
  }

  // ---------------------------------------------------------------- shares

  share(input: CleanShare): Share | null {
    if (input.agent_id && !this.agentRow(input.agent_id)) return null;
    // the phone knows a question by its bare id; without consent the question isn't here to be answered at all
    const question = input.question_id ? this.sql.exec<{ id: string }>('SELECT id FROM questions WHERE id IN (?, ?) AND deleted_at IS NULL', input.question_id, `qst_${input.question_id}`).toArray()[0] : null;
    const now = Date.now();
    const id = `shr_${ulid(now)}`;
    this.sql.exec(
      'INSERT INTO shares (id, anchors, translation, question, note, question_id, agent_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id, JSON.stringify(input.anchors), input.translation, input.question, input.note, question?.id ?? null, input.agent_id, now,
    );
    return this.getShare(id);
  }

  getShare(id: string): Share | null {
    const r = this.sql.exec<ShareRow>('SELECT * FROM shares WHERE id = ?', id).toArray()[0];
    if (!r) return null;
    const anchors = JSON.parse(r.anchors) as Anchor[];
    const out: Share = {
      id: r.id, anchors, refs: refsOf(anchors), translation: r.translation, question: r.question, note: r.note,
      question_id: r.question_id && bareId(r.question_id), agent_id: r.agent_id, created_at: r.created_at, picked_up_at: r.picked_up_at, picked_up_by: null, steps: [], saved: [],
    };
    if (r.picked_up_at === null || !r.picked_up_by) return out;
    const who = this.sql.exec<{ display_name: string }>('SELECT display_name FROM agents WHERE id = ?', r.picked_up_by).toArray()[0];
    out.picked_up_by = { agent_id: r.picked_up_by, name: who?.display_name ?? 'An agent' };
    // its work counts until it picks up something else, or the window closes
    const next = this.sql.exec<{ t: number | null }>('SELECT MIN(picked_up_at) AS t FROM shares WHERE picked_up_by = ? AND picked_up_at > ?', r.picked_up_by, r.picked_up_at).one().t;
    const end = Math.min(r.picked_up_at + SHARE_WINDOW_MS, next ?? Infinity);
    out.steps = this.sql
      .exec(
        `SELECT ${STEP} FROM activity
         WHERE agent_id = ? AND ts >= ? AND ts < ? AND tool NOT IN ('get_share', 'get_inbox') ORDER BY seq LIMIT 100`,
        r.picked_up_by, r.picked_up_at, end,
      )
      .toArray() as unknown as ActivityEvent[];
    out.saved = this.sql
      .exec(
        `SELECT CASE kind WHEN 'plan_add' THEN json_extract(payload, '$.plan_id') WHEN 'note_format' THEN json_extract(payload, '$.note_id') ELSE id END AS id, CASE kind WHEN 'plan_add' THEN 'plan' WHEN 'note_format' THEN 'note' ELSE kind END AS kind, title, status FROM items
         WHERE agent_id = ? AND created_at >= ? AND created_at < ? AND status IN ('saved', 'pending_approval') AND kind NOT IN ('question_move', 'edit') ORDER BY created_at`,
        r.picked_up_by, r.picked_up_at, end,
      )
      // a plan and what was added to it are one thing to open
      .toArray()
      .filter((s, i, all) => all.findIndex((x) => x.id === s.id) === i) as unknown as Share['saved'];
    return out;
  }

  /** get_inbox / get_share: hand over what was sent, and note that it was picked up. */
  pickUp(agentId: string, want: { id: string } | { limit: number }): SentPassage[] {
    const mine = '(agent_id IS NULL OR agent_id = ?)';
    const rows =
      'id' in want
        ? this.sql.exec<ShareRow>(`SELECT * FROM shares WHERE id = ? AND ${mine}`, want.id, agentId).toArray()
        : this.sql.exec<ShareRow>(`SELECT * FROM shares WHERE ${mine} ORDER BY created_at DESC LIMIT ?`, agentId, want.limit).toArray();
    const now = Date.now();
    for (const r of rows) if (r.picked_up_at === null) this.sql.exec('UPDATE shares SET picked_up_at = ?, picked_up_by = ? WHERE id = ?', now, agentId, r.id);
    return rows.map((r) => ({
      id: r.id, refs: refsOf(JSON.parse(r.anchors) as Anchor[]), translation: r.translation, question: r.question, note: r.note,
      question_id: r.question_id, sent_at: new Date(r.created_at).toISOString(),
    }));
  }

  // ----------------------------------------------------------------- study

  /** Apply what the phone sent. An older copy never replaces a newer one. */
  putStudy(records: CleanStudy[]): number {
    let stored = 0;
    this.transaction(() => {
      for (const r of records) {
        if (r.type === 'question') {
          stored += this.putQuestion(r) ? 1 : 0;
          continue;
        }
        const forGood = !r.data && (!r.deleted || r.erased || !this.keepsDeleted());
        if (r.type === 'guide' && r.deleted) this.dropGuide(r.id, false);
        if (r.type === 'note' && !r.data) this.dropLayouts(r.id);
        if (forGood && (r.type === 'note' || r.type === 'plan' || r.type === 'research')) this.edits.forget(r.id);
        if (this.putMade(r, forGood)) {
          stored++;
          continue;
        }
        const have = this.sql.exec<{ updated_at: number; data: string }>('SELECT updated_at, data FROM study WHERE type = ? AND id = ?', r.type, r.id).toArray()[0];
        if (have && have.updated_at > r.updated_at) continue;
        if (have && r.data && r.older) r.data = besideOurs(r.type, r.data, JSON.parse(have.data) as Record<string, unknown>);
        if (r.type === 'note' || r.type === 'plan') {
          // an agent deleted it, and this device hasn't heard yet
          const aside = this.edits.asideAt(r.type, r.id);
          if (aside !== null && r.data && r.updated_at < aside) continue;
          if (aside !== null && (r.data || forGood)) this.edits.dropAside(r.type, r.id);
          if (r.type === 'plan' && !(r.data && have)) this.guideWith(r.id, !!r.data, r.updated_at, forGood);
        }
        if (!r.data) this.sql.exec('DELETE FROM study WHERE type = ? AND id = ?', r.type, r.id);
        else {
          this.sql.exec(
            'INSERT OR REPLACE INTO study (type, id, updated_at, v_start, v_end, data) VALUES (?, ?, ?, ?, ?, ?)',
            r.type, r.id, r.updated_at, r.start, r.end, JSON.stringify(r.data),
          );
        }
        stored++;
      }
    });
    return stored;
  }

  /** Something an agent saved, since edited, hidden or deleted on the phone. False when it isn't one. */
  private putMade(r: Exclude<CleanStudy, { type: 'question' }>, forGood: boolean): boolean {
    if (r.type !== 'note' && r.type !== 'plan' && r.type !== 'research' && r.type !== 'widget') return false;
    const id = `${MADE_PREFIX[r.type]}_${r.id}`;
    const item = this.sql.exec<FullItem>("SELECT * FROM items WHERE id = ? AND status IN ('saved', 'hidden', 'deleted')", id).toArray()[0];
    // these two are only ever here because an agent made them
    if (!item) return r.type === 'research' || r.type === 'widget';
    const gone = item.status === 'deleted';
    // Whatever it says, it's not to be read. Nothing is ever too late for that
    if (!r.data && !r.deleted) this.sql.exec("UPDATE items SET status = 'hidden', gone_at = NULL WHERE id = ?", id);
    // From before an agent changed or deleted it here. This device hears of that next, and has the last word once it has.
    else if (!r.erased && r.updated_at < (item.gone_at ?? item.edited_at ?? 0)) return true;
    else if (r.deleted) {
      if (forGood || r.type === 'widget') this.sql.exec('DELETE FROM items WHERE id = ?', id);
      else if (!gone) this.sql.exec("UPDATE items SET status = 'deleted', gone_at = ? WHERE id = ?", r.updated_at, id);
      if (r.type === 'plan') this.guideWith(r.id, false, r.updated_at, forGood);
      if (!gone) this.changed(r.type, id);
    } else {
      const made = JSON.parse(item.payload) as Record<string, unknown>;
      const { anchors, created_at: _, ...edited } = (r.older ? besideOurs(r.type, r.data!, made) : r.data) as { anchors?: Anchor[]; created_at?: number } & Record<string, unknown>;
      // the name it was saved with is that folder's, and no other's
      if (r.type === 'note' && edited.folder_id !== made.folder_id) delete made.folder_name;
      // and what was said of it as a prayer goes when it isn't one any more
      if (r.type === 'note' && edited.type !== 'prayer') for (const k of ['prayed', 'answered_on', 'answer']) delete made[k];
      const about = anchors ?? (JSON.parse(item.anchors) as Anchor[]);
      const title = edited.title ?? edited.name;
      this.sql.exec(
        "UPDATE items SET status = 'saved', gone_at = NULL, title = ?, payload = ?, anchors = ?, refs = ? WHERE id = ?",
        typeof title === 'string' ? title : item.title, JSON.stringify({ ...made, ...edited }), JSON.stringify(about),
        anchors ? JSON.stringify(refsOf(about)) : item.refs, id,
      );
      // a report goes by when it was hidden or put back, not by when a sentence in it was marked
      if (r.type !== 'research') this.sql.exec('UPDATE items SET edited_at = ? WHERE id = ?', r.updated_at, id);
      if (r.type === 'plan' && gone) this.guideWith(r.id, true, r.updated_at, false);
    }
    return true;
  }

  private putQuestion(r: Extract<CleanStudy, { type: 'question' }>): boolean {
    const have = this.sql.exec<QuestionRow>('SELECT * FROM questions WHERE id IN (?, ?)', r.id, `qst_${r.id}`).toArray()[0];
    if (have && have.updated_at > r.updated_at) return false;
    if (!r.data) {
      if (!have) return false;
      // the mark that it's gone stays, so an older copy can't bring it back
      this.sql.exec('UPDATE questions SET deleted_at = ?, updated_at = ? WHERE id = ?', r.updated_at, r.updated_at, have.id);
      if (r.erased || !this.keepsDeleted()) {
        this.eraseQuestion(have.id);
        this.edits.forget(r.id);
      }
      return true;
    }
    const d = r.data;
    const refs = JSON.stringify(refsOf(d.anchors));
    if (have) {
      // who asked never changes, and an agent stays on a question it's working on
      this.sql.exec(
        'UPDATE questions SET text = ?, status = ?, anchors = ?, refs = ?, position = ?, researching_by = ?, answer = ?, updated_at = ?, deleted_at = NULL WHERE id = ?',
        d.text, d.status, JSON.stringify(d.anchors), refs, d.position, d.status === 'researching' ? have.researching_by : null,
        // only the user's own answer comes from the phone. An agent's stays, wherever the question is moved: the phone may not have seen it yet
        d.answer ? JSON.stringify(d.answer) : have.answer, r.updated_at, have.id,
      );
    } else {
      this.sql.exec(
        `INSERT INTO questions (id, text, status, anchors, refs, position, source, researching_by, answer, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
        r.id, d.text, d.status, JSON.stringify(d.anchors), refs, d.position, JSON.stringify({ kind: 'user' } satisfies Source), d.answer ? JSON.stringify(d.answer) : null, d.created_at, r.updated_at,
      );
    }
    return true;
  }

  /** A deleted question's words go, with any answer to it and what's still waiting to be done with it. */
  eraseQuestion(id: string): void {
    this.sql.exec("UPDATE questions SET text = '', anchors = '[]', refs = '[]', researching_by = NULL, answer = NULL WHERE id = ?", id);
    this.sql.exec("DELETE FROM items WHERE id = ? OR (kind IN ('question_move', 'question_answer') AND json_extract(payload, '$.question_id') = ?)", id, id);
  }

  /** Consent withdrawn: the copy of the user's own words goes. */
  clearStudy(): void {
    this.sql.exec('DELETE FROM study');
    this.dropLayouts();
    this.edits.clear();
    // out of the line of changes first: a phone still behind would take a missing question for a deleted one
    this.sql.exec(`DELETE FROM changes WHERE type = 'question' AND id IN (SELECT id FROM questions WHERE json_extract(source, '$.kind') = 'user')`);
    this.sql.exec(`DELETE FROM questions WHERE json_extract(source, '$.kind') = 'user'`);
  }

  private rows(type: string, order: string, limit: number): StudyRow[] {
    return this.sql.exec<StudyRow>(`SELECT * FROM study WHERE type = ? ORDER BY ${order} LIMIT ?`, type, limit).toArray();
  }

  /** Every kind of highlight they have, in their order, by the names they gave them. The five the app starts with are always among them. */
  legend(): ColorLegendEntry[] {
    const row = this.rows('legend', 'id', 1)[0];
    // a copy from before there were more than five has only their names
    const theirs = row ? (JSON.parse(row.data) as { entries: unknown[] }).entries.flatMap((e) => readKind(e) ?? []) : [];
    return [...theirs, ...DEFAULT_LEGEND.filter((d) => !theirs.some((l) => l.key === d.key))];
  }

  highlights(f: { range?: Anchor; color?: string; tag?: string; since?: number; limit: number }): Array<Record<string, unknown>> {
    const legend = this.legend();
    const color = f.color?.toLowerCase();
    return this.rows('highlight', 'v_start', 100_000)
      .map((r) => ({ r, d: JSON.parse(r.data) as { color_key: HighlightKey; tags: string[] } }))
      .map((h) => ({ ...h, kind: kindOf(legend, h.d.color_key) }))
      .filter(({ r, d, kind }) =>
        (!f.range || (r.v_start! <= f.range.end && r.v_end! >= f.range.start)) &&
        (!color || d.color_key === color || kind.label.toLowerCase() === color) &&
        (!f.tag || d.tags.includes(f.tag)) &&
        (!f.since || r.updated_at >= f.since))
      .slice(0, f.limit)
      .map(({ r, d, kind }) => ({
        id: r.id, ref: formatRange(r.v_start!, r.v_end!), start: r.v_start, end: r.v_end,
        color: d.color_key, meaning: kind.label, ...ownHue(kind), tags: d.tags, updated_at: new Date(r.updated_at).toISOString(),
      }));
  }

  /** The id an agent knows a plan or report by: the phone leaves off the front of one an agent made. */
  madeId(type: keyof typeof MADE_PREFIX, id: string): string {
    const made = `${MADE_PREFIX[type]}_${id}`;
    return this.sql.exec('SELECT 1 FROM items WHERE id = ?', made).toArray().length ? made : id;
  }

  /** The user's own notes and plans, in the same shape as the ones agents saved. */
  own(type: 'note' | 'plan', f: { id?: string; query?: string; range?: Anchor; since?: number; before?: number; noteType?: string; /** a kind to leave out */ besides?: string; /** by its id, or null for none */ folder?: string | null; /** only prayers: the ones that were answered, or the ones that weren't yet */ answered?: boolean; limit?: number }): Array<Record<string, unknown>> {
    const rows = f.id
      ? this.sql.exec<StudyRow>('SELECT * FROM study WHERE type = ? AND id = ?', type, f.id)
      : this.sql.exec<StudyRow>("SELECT * FROM study WHERE type = ? ORDER BY json_extract(data, '$.created_at') DESC", type);
    const folder = this.folders.finder();
    const kept: Array<{ r: StudyRow; d: Record<string, unknown> & { anchors?: Anchor[]; title?: string | null; body_md?: string; created_at: number } }> = [];
    // read one at a time, so a study of any size can be gone through to the end
    for (const r of rows) {
      const d = JSON.parse(r.data) as (typeof kept)[number]['d'];
      if (f.query && !`${d.title ?? ''}\n${d.body_md ?? ''}\n${d.type === 'prayer' ? (d.answer ?? '') : ''}`.toLowerCase().includes(f.query)) continue;
      if (f.range && !(d.anchors ?? []).some((a) => a.start <= f.range!.end && a.end >= f.range!.start)) continue;
      if (f.noteType && d.type !== f.noteType) continue;
      if (f.besides && d.type === f.besides) continue;
      if (f.answered !== undefined && (d.type !== 'prayer' || !!d.answered_on !== f.answered)) continue;
      if (f.folder !== undefined && (folder(d.folder_id)?.id ?? null) !== f.folder) continue;
      if (f.since && r.updated_at < f.since) continue;
      if (f.before && d.created_at >= f.before) continue;
      if (kept.push({ r, d }) === (f.limit ?? 50)) break;
    }
    return kept.map(({ r, d: { anchors = [], created_at, body_md, folder_id, ...d } }) => ({
        id: r.id, ...(type === 'note' ? prayerTold(d, !!f.id) : d), ...inFolder(folder(folder_id)), ...(typeof d.research_id === 'string' ? { research_id: this.madeId('research', d.research_id) } : {}), ...(type === 'note' ? { refs: refsOf(anchors), anchors } : {}),
        ...(type === 'note' ? (f.id ? { body_md } : { excerpt: (body_md ?? '').slice(0, 280) }) : {}),
        source: { kind: 'user' }, created_at: new Date(created_at).toISOString(),
      }));
  }

  /** This version of a report and the ones it took the place of. */
  private versions(id: string): string[] {
    const seen: string[] = [];
    for (let at: string | null = id; at && !seen.includes(at); ) {
      seen.push(at);
      const row: { was: string | null } | undefined = this.sql.exec<{ was: string | null }>("SELECT json_extract(payload, '$.replaces') AS was FROM items WHERE kind = 'research' AND id = ?", at).toArray()[0];
      at = row?.was ?? null;
    }
    return seen;
  }

  /** What the user wrote or said about a report, oldest first. */
  comments(id: string): Array<Record<string, unknown>> {
    const on = new Set(this.versions(id).map(bareId));
    return this.sql
      .exec<StudyRow>("SELECT * FROM study WHERE type = 'note' AND json_extract(data, '$.research_id') IS NOT NULL ORDER BY updated_at")
      .toArray()
      .map((r) => ({ id: r.id, d: JSON.parse(r.data) as { research_id: string; quote?: string; body_md: string; spoken?: true; created_at: number } }))
      .filter(({ d }) => on.has(d.research_id))
      .sort((a, b) => a.d.created_at - b.d.created_at)
      .slice(0, 200)
      .map(({ id: note, d }) => ({ id: note, ...(d.quote ? { about: d.quote } : {}), text: d.body_md.slice(0, 4000), ...(d.spoken ? { spoken: true } : {}), created_at: new Date(d.created_at).toISOString() }));
  }

  /** Chapters read in the last `days` days, newest first, each once. */
  recentChapters(days: number): Array<{ ref: string; translation: string; read_at: string }> {
    const since = Date.now() - days * 86_400_000;
    const seen = new Set<string>();
    const out: Array<{ ref: string; translation: string; read_at: string }> = [];
    for (const r of this.sql.exec<StudyRow>("SELECT * FROM study WHERE type = 'read' AND updated_at >= ? ORDER BY updated_at DESC LIMIT 1000", since).toArray()) {
      const d = JSON.parse(r.data) as { translation: string; read_at: number };
      // "John 15:1" → "John 15"
      const ref = formatRange(r.v_start! + 1, r.v_start! + 1).replace(/:\d+$/, '');
      if (seen.has(ref)) continue;
      seen.add(ref);
      out.push({ ref, translation: d.translation, read_at: new Date(d.read_at).toISOString() });
      if (out.length === 60) break;
    }
    return out;
  }
}

/** Agents go by its name. */
export const inFolder = (f: SentFolder | null): { folder?: string } => (f ? { folder: f.name } : {});

/** A new layout, as it's kept. `of` marks the words it was made from. */
export interface LayoutPayload {
  note_id: string;
  of: string;
  title: string | null;
  body_md: string;
}

/** A plan, or more for one, in words. */
function planLines(p: Record<string, unknown>): string {
  const units = Array.isArray(p.units) ? (p.units as Plan['units']) : null;
  const pace = Math.max(1, Number(p.pace) || 1);
  const reads = p.plan_id ? [] : units ? Array.from({ length: planDays(units.length, pace) }, (_, i) => `Day ${i + 1}: ${portionName(unitsOn({ units, pace }, i + 1))}`) : [`${p.scope} · ${p.pace} a day`];
  const guide = isMore(p.guide) ? p.guide : null;
  const cleared = p.plan_id && guide ? [...(guide.after?.length === 0 ? ['Takes out what comes after every day'] : []), ...(guide.days ?? []).filter((d) => !d.title && !d.note && !d.after?.length).map((d) => `Takes out what’s with day ${d.day}`)] : [];
  return [...reads, ...(guide ? guideLines(guide) : []), ...cleared].join('\n');
}
const isMore = (x: unknown): x is Guide => typeof x === 'object' && x !== null;

const barely = (id: string | null) => id && bareId(id);
/** A widget as a phone keeps it: what it shows of theirs goes by the id the phone gave it. */
const designOf = (p: Record<string, unknown>): WidgetDesign => ({
  name: String(p.name),
  look: p.look as WidgetDesign['look'],
  blocks: (p.blocks as WidgetBlock[]).map((b) =>
    b.type === 'question' ? { ...b, question_id: barely(b.question_id) }
    : b.type === 'note' ? { ...b, note_id: barely(b.note_id) }
    : b.type === 'plan' ? { ...b, plan_id: barely(b.plan_id) }
    : b),
});
const withBareResearch = (a: QuestionAnswer): QuestionAnswer => ({ ...a, research_id: a.research_id ? bareId(a.research_id) : null });

/** A CIMD client id is a URL the agent's own domain serves, so its host is proven. A DCR id says nothing. */
export function domainOf(clientId: string | null): string | null {
  if (!clientId?.startsWith('https://')) return null;
  try {
    return new URL(clientId).hostname;
  } catch {
    return null;
  }
}
