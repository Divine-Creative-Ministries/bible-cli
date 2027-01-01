/**
 * Per-user Durable Object (SQLite storage). Holds the user's agents (OAuth +
 * token), PAT hashes, the onboarding consent history, items agents saved
 * through the gateway, the Questions board, linked app devices (token hashes)
 * with each one's live reading context, and an activity log of tool
 * names + counts (never content). Single-threaded per user, so the daily-limit count and the insert
 * that follows it cannot race.
 *
 * The phone's side of it (approvals, sent passages, the copy of the study data
 * agents may read, and the feed of what agents did) lives in companion.ts.
 */
import { DurableObject } from 'cloudflare:workers';
import { formatRange } from '@divine-creative-ministries/bible-core';
import {
  DEFAULT_DATA_ACCESS,
  DEFAULT_DAILY_LIMIT,
  textMark,
  WIDGET_LIMITS,
  type AccessKey,
  type AccountSettings,
  type AgentMode,
  type AgentPatch,
  kindsShown,
  ownHue,
  type Anchor,
  type ConnectedAgent,
  type CurrentReading,
  type DataAccess,
  type DeviceKind,
  type OpenAnswer,
  type OpenAnswered,
  type DeviceStatus,
  type Feed,
  type Guide,
  type ItemAction,
  type KeyCopy,
  type LiveTokens,
  type Login,
  type LoginWay,
  type OwnDevice,
  type OwnSharedLinks,
  type PendingItem,
  type QuestionAnswer,
  type QuestionStatus,
  type ReadingContextAck,
  type RecoveryBox,
  type Share,
  type Source,
  type SyncPage,
  type SyncPush,
  type WidgetDesign,
  type WidgetLook,
  type WidgetPlan,
} from '@bible-cli/api-schema';
import type { Env } from './env.ts';
import { pushReady } from './apns.ts';
import { mayChange, modelMayRead } from '@bible-cli/study/consent';
import { noteName } from '@bible-cli/study/noteWords';
import { planStands } from '@bible-cli/study/plans';
import { FIND_KINDS, Finder, type Findable, type FindKind, type Hit } from './find.ts';
import { Companion, COMPANION_SCHEMA, inFolder, type AgentRow, type LayoutPayload, type QuestionRow, type SentPassage } from './companion.ts';
import { DeviceInputError } from './device.ts';
import type { ChangeNow, EditAsk } from './edits.ts';
import { daysIn, planShown, unitsIn } from './guide.ts';
import { Live, LIVE_SCHEMA } from './live.ts';
import { ANSWER_MS, GAP_MS, Opening, type Goes, type OpenWhat } from './opening.ts';
import { WIDGETS_FULL } from './widget.ts';
import { prayerTold } from './prayer.ts';
import { buildCurrentReading, effectiveSeenAt, validateReadingContext, type StoredReading } from './reading.ts';
import { SHARED_SCHEMA, SharedList, type SharedRefusal } from './shared-list.ts';
import { STUDIED_SCHEMA, type Studied } from './studied.ts';
import type { CleanShare, CleanStudy } from './study.ts';
import { NO_KEY_HERE, type KeptKey } from './study-key.ts';
import { MAX_BYTES, SYNC_SCHEMA, SyncCopy, type SyncRefusal } from './sync.ts';
import { localDay, ulid } from './util.ts';
import { MAX_NOTE, validateWrite, ValidationError, wordsChanged, type NoteLayoutAsk, type QuestionListFilter, type QuestionWrite, type WriteKind } from './validate.ts';

export interface AgentContext {
  agentId: string;
  kind: 'oauth' | 'token';
  displayName: string;
  mode: AgentMode;
  dataAccess: DataAccess;
  /** null = limit turned off for this agent */
  dailyLimit: number | null;
  consent: boolean;
  /** they've agreed to wording that says agents can change what's there */
  mayChange: boolean;
  /** the account has as much in it as one may have */
  full: boolean;
}

/** What came of open_in_app. `waiting`: the app isn't open, or didn't say. */
type Came = { status: 'opened' | 'asked'; on: 'phone' | 'computer' } | { status: 'waiting' };
export type OpenOutcome = (Came & { url: string; name: string }) | { status: 'denied' | 'missing'; message: string };

export interface WriteOutcome {
  status: 'saved' | 'pending_approval';
  reason?: 'mode' | 'daily_limit';
  id: string;
  kind: WriteKind;
}

/** A report an agent is showing, as the research it becomes. */
export interface ReportDraft {
  title: string;
  payload: Record<string, unknown>;
  anchors: Anchor[];
  refs: string[];
}
/** A second report by the same name from the same agent, this soon, is a new version of the first. */
const SAME_WORK_MS = 12 * 3_600_000;

/** A question as agents see it (refs rendered as canonical strings, times as ISO). */
export interface QuestionView {
  id: string;
  text: string;
  status: QuestionStatus;
  refs: string[];
  anchors: Anchor[];
  source: Source;
  researching_by: Source | null;
  answered: boolean;
  position: number;
  created_at: string;
  updated_at: string;
  /** list_questions: first 280 chars of the answer (answered questions only) */
  answer_excerpt?: string;
  /** get_question: the full answer */
  answer?: {
    body_md: string;
    refs: string[];
    anchors: Anchor[];
    sources: string[];
    answered_by: Source;
    answered_at: string;
    research_id: string | null;
  } | null;
  /** get_question: notes linked to the question (note.question_id); none until sync */
  notes?: unknown[];
}

/** A change an agent made, or one that waits. Without an id when there was nothing to change. */
export type EditOutcome =
  | (WriteOutcome & { kind: 'edit'; title: string; lines: string[]; touches: string[] })
  | { status: 'unchanged'; message: string }
  | { status: 'denied' | 'invalid'; message: string };

export type QuestionWriteOutcome =
  | (WriteOutcome & { question_id: string; question?: QuestionView; research_id?: string | null; unchanged?: true })
  | { status: 'denied' | 'error'; message: string };

interface ItemRow {
  id: string;
  kind: WriteKind;
  agent_id: string;
  agent_name: string;
  status: string;
  created_at: number;
  title: string;
  payload: string;
  anchors: string;
  refs: string;
  [k: string]: SqlStorageValue;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                 -- oauth | token
  display_name TEXT NOT NULL,
  client_id TEXT,                     -- OAuth client id (DCR id or CIMD URL)
  mode TEXT NOT NULL,                 -- full | approval | read_only
  data_access TEXT NOT NULL,          -- JSON DataAccess
  daily_limit INTEGER,                -- NULL = off
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  revoked_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS agents_client ON agents(client_id) WHERE client_id IS NOT NULL AND revoked_at IS NULL;
CREATE TABLE IF NOT EXISTS tokens (
  hash TEXT PRIMARY KEY,              -- SHA-256 hex of the PAT; the token itself is never stored
  agent_id TEXT NOT NULL,
  last4 TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,                 -- NULL = never
  revoked_at INTEGER
);
CREATE TABLE IF NOT EXISTS consent (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  granted INTEGER NOT NULL,           -- 1 granted, 0 withdrawn
  source TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                 -- research | note | note_format | plan | plan_add | widget | question | question_move | question_answer | edit
  agent_id TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  status TEXT NOT NULL,               -- saved | pending_approval | hidden | deleted (kept for 30 days, to be put back)
  reason TEXT,
  local_day TEXT NOT NULL,            -- YYYY-MM-DD in the user's time zone (daily limit)
  created_at INTEGER NOT NULL,
  title TEXT NOT NULL,
  payload TEXT NOT NULL,
  anchors TEXT NOT NULL,
  refs TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS items_day ON items(agent_id, local_day, status);
CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,                -- qst_<ulid>
  text TEXT NOT NULL,                 -- never edited by agents
  status TEXT NOT NULL,               -- inbox | researching | answered
  anchors TEXT NOT NULL,              -- JSON Anchor[] (optional verse tags)
  refs TEXT NOT NULL,                 -- JSON canonical ref strings for anchors
  position REAL NOT NULL,             -- order within its column (lower first)
  source TEXT NOT NULL,               -- JSON Source: who asked
  researching_by TEXT,                -- JSON Source | NULL
  answer TEXT,                        -- JSON QuestionAnswer | NULL
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS questions_board ON questions(status, position, created_at) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,            -- stable per app install (client-chosen)
  label TEXT NOT NULL,                -- user-visible, e.g. "iPhone"; the only device detail agents see
  token_hash TEXT NOT NULL UNIQUE,    -- SHA-256 hex of the bcli_dev_ token; the token itself is never stored
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER,
  revoked_at INTEGER,
  sharing INTEGER,                    -- NULL never shared, 1 sharing, 0 turned off
  seq_floor INTEGER NOT NULL DEFAULT 0 -- highest seq seen (survives DELETE, so stale retries can't resurrect)
);
CREATE UNIQUE INDEX IF NOT EXISTS devices_active ON devices(device_id) WHERE revoked_at IS NULL;
CREATE TABLE IF NOT EXISTS logins (
  id TEXT PRIMARY KEY,                -- lgn_<ulid>
  way TEXT NOT NULL,                  -- apple | google | email | passkey
  who TEXT NOT NULL UNIQUE,           -- the login's own Durable Object (login-book.ts)
  name TEXT,                          -- the address it goes by, or the device a passkey was made on
  added_at INTEGER NOT NULL,
  used_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reading_context (
  device_id TEXT PRIMARY KEY,         -- one row per active device
  book INTEGER NOT NULL,
  chapter INTEGER NOT NULL,
  translation TEXT NOT NULL,
  selected TEXT NOT NULL,             -- JSON Anchor[] within the chapter
  app_state TEXT NOT NULL,            -- foreground | background
  opened_at INTEGER NOT NULL,         -- client clock, ms
  seen_at INTEGER NOT NULL,           -- client clock, ms
  seq INTEGER NOT NULL,
  received_at INTEGER NOT NULL        -- server clock, ms
);
CREATE TABLE IF NOT EXISTS activity (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  agent_id TEXT NOT NULL,
  tool TEXT NOT NULL,
  status TEXT NOT NULL,               -- ok | error | consent_needed | access_off | saved | pending_approval | invalid | denied
  count INTEGER,                      -- results returned / items written; never content
  item TEXT                           -- the save, so the log can say when it's been answered
);
`;

const SYNC_REFUSED: Record<SyncRefusal, string> = {
  sync_off: 'Your devices aren’t being kept in step. Turn it on from one of them.',
  other_key: 'This device can’t open what your other devices keep. Sign it out, then add it again from one of them.',
  full: 'There’s no room for more.',
};

interface DeviceRow {
  id: number;
  device_id: string;
  label: string;
  token_hash: string;
  created_at: number;
  last_seen_at: number | null;
  revoked_at: number | null;
  sharing: number | null;
  seq_floor: number;
  owner: number;
  kind: DeviceKind;
  /** somebody logged in on it, so it may be given the key to the study */
  by_login: number;
  /** another device let it in and left the study off it */
  left_out: number;
  [k: string]: SqlStorageValue;
}

/** Until somebody logs in on it, which says it's theirs to have. */
const isLeftOut = (dev: DeviceRow): boolean => dev.left_out === 1 && dev.by_login !== 1;

interface LoginRow {
  id: string;
  way: LoginWay;
  who: string;
  name: string | null;
  added_at: number;
  used_at: number;
  [k: string]: SqlStorageValue;
}

interface ReadingRow {
  device_id: string;
  book: number;
  chapter: number;
  translation: string;
  selected: string;
  app_state: string;
  opened_at: number;
  seen_at: number;
  seq: number;
  received_at: number;
  label: string;
  [k: string]: SqlStorageValue;
}

/** Outcome of a device-token call; the worker maps it to an HTTP status. */
export type DeviceResult<T> =
  | { kind: 'ok'; body: T }
  | { kind: 'unauthorized' }
  | { kind: 'invalid'; message: string }
  | { kind: 'forbidden'; message: string; error?: string }
  | { kind: 'missing'; message: string };

const ID_PREFIX: Record<WriteKind, string> = {
  research: 'rsc', note: 'nte', note_format: 'nfm', plan: 'pln', plan_add: 'pla', widget: 'wgt', question: 'qst', question_move: 'qmv', question_answer: 'qan', edit: 'edt',
};
const newItemId = (kind: WriteKind, now: number) => `${ID_PREFIX[kind]}_${ulid(now)}`;

const ITEM_KIND_FOR_TOOL: Record<string, WriteKind> = {
  search_notes: 'note', get_note: 'note',
  search_research: 'research', get_research: 'research',
  list_plans: 'plan',
};

/** Longest a feed request waits for something to happen. */
/** More than anyone uses; it only stops a device that's gone wrong from filling the account. */
const MAX_AGENTS = 100;
const MAX_LOGINS = 20;
const MAX_WAIT_MS = 25_000;

export class UserStore extends DurableObject<Env> {
  private sql: SqlStorage;
  private companion: Companion;
  private live: Live;
  private copy: SyncCopy;
  private shared: SharedList;
  private finder: Finder;
  /** feed requests waiting for something to happen */
  private waiting = new Set<() => void>();
  private opening: Opening;
  /** of those, the ones from a device that can be asked to open something. Nothing is told for sure by one: a phone that was just locked still has its request out */
  private there = new Map<() => void, Goes>();
  /** agents waiting to hear what came of open_in_app */
  private asking = new Map<string, (a: Came) => void>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.companion = new Companion(this.sql, (f) => ctx.storage.transactionSync(f), () => localDay(Date.now(), this.timeZone()), () => this.mayChange(), () => this.isConsentGranted());
    this.copy = new SyncCopy(this.sql, (f) => ctx.storage.transactionSync(f));
    this.shared = new SharedList(this.sql);
    this.live = new Live(this.sql, env, (at) => this.arm(at));
    this.opening = new Opening(this.sql);
    this.finder = new Finder(this.sql, (f) => ctx.storage.transactionSync(f), env.AI, (kind, id) => this.findable(kind, id), () => this.isConsentGranted(), () => modelMayRead(this.agreedTo()));
    this.prepare();
    this.arm();
  }

  /** There's one alarm for all of it: the live card, clearing what's been kept long enough, and reading what's new so it can be found. Whichever is sooner. */
  private arm(live = this.live.next()): void {
    const at = Math.min(live ?? Infinity, this.companion.nextTidy() ?? Infinity, this.opening.next() ?? Infinity, this.finder.next() ?? Infinity);
    if (Number.isFinite(at)) void this.ctx.storage.setAlarm(at);
  }

  async alarm(): Promise<void> {
    this.companion.tidy();
    this.opening.tidy();
    this.arm(null);
    // the card first: someone is watching it
    await this.live.alarm();
    await this.finder.catchUp();
    this.arm();
  }

  private prepare(): void {
    this.sql.exec(SCHEMA);
    // The page you're on used to be kept before you'd agreed to anything.
    if (!this.isConsentGranted()) this.sql.exec('DELETE FROM reading_context');
    this.sql.exec(COMPANION_SCHEMA);
    this.sql.exec(LIVE_SCHEMA);
    this.sql.exec(SYNC_SCHEMA);
    this.sql.exec(SHARED_SCHEMA);
    this.sql.exec(STUDIED_SCHEMA);
    this.finder.prepare();
    // Migration: the phone that opened the account, and any it let in, can approve agents and give consent.
    if (!this.sql.exec<{ name: string }>('PRAGMA table_info(devices)').toArray().some((c) => c.name === 'owner')) {
      this.sql.exec('ALTER TABLE devices ADD COLUMN owner INTEGER NOT NULL DEFAULT 0');
    }
    // Migration: computers can be one of someone's devices too.
    if (!this.sql.exec<{ name: string }>('PRAGMA table_info(devices)').toArray().some((c) => c.name === 'kind')) {
      this.sql.exec("ALTER TABLE devices ADD COLUMN kind TEXT NOT NULL DEFAULT 'phone'");
    }
    // Migration: a device somebody logged in on is given the key to the study. Which of the earlier ones were isn't known, so those log in once more.
    for (const c of ['by_login', 'left_out']) {
      if (!this.sql.exec<{ name: string }>('PRAGMA table_info(devices)').toArray().some((x) => x.name === c)) this.sql.exec(`ALTER TABLE devices ADD COLUMN ${c} INTEGER NOT NULL DEFAULT 0`);
    }
    // Migration: a line of the log knows which save it was.
    if (!this.sql.exec<{ name: string }>('PRAGMA table_info(activity)').toArray().some((c) => c.name === 'item')) {
      this.sql.exec('ALTER TABLE activity ADD COLUMN item TEXT');
    }
    // Migration: research filed by answer_question rides on that one save, so
    // it must not count toward the daily limit a second time.
    const cols = this.sql.exec<{ name: string }>('PRAGMA table_info(items)').toArray();
    if (!cols.some((c) => c.name === 'counts_toward_limit')) {
      this.sql.exec('ALTER TABLE items ADD COLUMN counts_toward_limit INTEGER NOT NULL DEFAULT 1');
    }
    // Migration: changes agents make to what's there (edits.ts). When it was last changed, and when it was deleted while it can still be put back.
    for (const col of ['edited_at', 'gone_at']) if (!cols.some((c) => c.name === col)) this.sql.exec(`ALTER TABLE items ADD COLUMN ${col} INTEGER`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS items_edits ON items(edited_at) WHERE kind = 'edit'");
    this.sql.exec('CREATE INDEX IF NOT EXISTS items_gone ON items(gone_at) WHERE gone_at IS NOT NULL');
    // Migration: DataAccess gained flags (current_reading); store the defaults on
    // existing agent rows so the stored record matches what toContext() applies.
    // Decided 2026-11-06: existing agents get current_reading switched
    // ON automatically (default-on, no opt-in). Flags already stored are kept.
    for (const row of this.sql.exec<{ id: string; data_access: string }>('SELECT id, data_access FROM agents').toArray()) {
      const stored = JSON.parse(row.data_access) as Partial<DataAccess>;
      const missing = (Object.keys(DEFAULT_DATA_ACCESS) as Array<keyof DataAccess>).filter((k) => !(k in stored));
      if (missing.length > 0) {
        this.sql.exec('UPDATE agents SET data_access = ? WHERE id = ?', JSON.stringify({ ...DEFAULT_DATA_ACCESS, ...stored }), row.id);
      }
    }
  }

  // ---------------------------------------------------------------- agents

  private toContext(row: AgentRow): AgentContext {
    return {
      agentId: row.id,
      kind: row.kind,
      displayName: row.display_name,
      mode: row.mode,
      dataAccess: { ...DEFAULT_DATA_ACCESS, ...(JSON.parse(row.data_access) as Partial<DataAccess>), history_window_days: DEFAULT_DATA_ACCESS.history_window_days },
      dailyLimit: row.daily_limit,
      consent: this.isConsentGranted(),
      mayChange: this.mayChange(),
      full: this.isFull(),
    };
  }

  private isFull(): boolean {
    return this.sql.databaseSize > MAX_BYTES;
  }

  private activeAgent(agentId: string): AgentRow | null {
    const row = this.sql.exec<AgentRow>('SELECT * FROM agents WHERE id = ? AND revoked_at IS NULL', agentId).toArray()[0];
    return row ?? null;
  }

  /** Resolve an OAuth token's agent. Revoked agents resolve to null (→ 401). */
  getAgentContext(agentId: string): AgentContext | null {
    const row = this.activeAgent(agentId);
    if (!row) return null;
    this.sql.exec('UPDATE agents SET last_used_at = ? WHERE id = ?', Date.now(), agentId);
    return this.toContext(row);
  }

  /** Resolve a PAT by hash: unknown, revoked or expired → null (same 401 contract). */
  resolvePat(hash: string): AgentContext | null {
    const now = Date.now();
    const tok = this.sql
      .exec<{ agent_id: string; expires_at: number | null; revoked_at: number | null }>(
        'SELECT agent_id, expires_at, revoked_at FROM tokens WHERE hash = ?',
        hash,
      )
      .toArray()[0];
    if (!tok || tok.revoked_at !== null) return null;
    if (tok.expires_at !== null && tok.expires_at <= now) return null;
    return this.getAgentContext(tok.agent_id);
  }

  /** Create (or re-authorize) the agent for an OAuth client. One active agent per client. */
  upsertOAuthAgent(input: { clientId: string; displayName: string; mode: AgentMode; dataAccess?: Partial<Record<AccessKey, boolean>> }): string {
    const now = Date.now();
    const existing = this.sql
      .exec<{ id: string }>('SELECT id FROM agents WHERE client_id = ? AND revoked_at IS NULL', input.clientId)
      .toArray()[0];
    if (existing) {
      this.sql.exec('UPDATE agents SET mode = ?, display_name = ? WHERE id = ?', input.mode, input.displayName, existing.id);
      if (input.dataAccess) this.companion.patchAgent(existing.id, { data_access: input.dataAccess });
      this.wake();
      return existing.id;
    }
    const id = `agt_${ulid(now)}`;
    this.sql.exec(
      `INSERT INTO agents (id, kind, display_name, client_id, mode, data_access, daily_limit, created_at)
       VALUES (?, 'oauth', ?, ?, ?, ?, ?, ?)`,
      id, input.displayName, input.clientId, input.mode, JSON.stringify({ ...DEFAULT_DATA_ACCESS, ...input.dataAccess }), DEFAULT_DAILY_LIMIT, now,
    );
    this.wake();
    return id;
  }

  createTokenAgent(input: {
    name: string;
    mode: AgentMode;
    hash: string;
    last4: string;
    expiresAt: number | null;
    dailyLimit?: number | null;
  }): { agentId: string; createdAt: number } {
    const now = Date.now();
    const agentId = `agt_${ulid(now)}`;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        `INSERT INTO agents (id, kind, display_name, client_id, mode, data_access, daily_limit, created_at)
         VALUES (?, 'token', ?, NULL, ?, ?, ?, ?)`,
        agentId, input.name, input.mode, JSON.stringify(DEFAULT_DATA_ACCESS),
        input.dailyLimit === undefined ? DEFAULT_DAILY_LIMIT : input.dailyLimit, now,
      );
      this.sql.exec(
        'INSERT INTO tokens (hash, agent_id, last4, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
        input.hash, agentId, input.last4, now, input.expiresAt,
      );
    });
    return { agentId, createdAt: now };
  }

  /** Revoke a token agent by agent id or token last4. Returns the hashes so the KV index can be cleaned. */
  revokeToken(key: string): { revoked: Array<{ agentId: string; last4: string }>; hashes: string[]; ambiguous?: boolean } {
    const rows = this.sql
      .exec<{ hash: string; agent_id: string; last4: string }>(
        'SELECT hash, agent_id, last4 FROM tokens WHERE revoked_at IS NULL AND (agent_id = ? OR last4 = ?)',
        key, key,
      )
      .toArray();
    if (rows.length > 1 && !rows.every((r) => r.agent_id === key)) return { revoked: [], hashes: [], ambiguous: true };
    const now = Date.now();
    for (const r of rows) {
      this.sql.exec('UPDATE tokens SET revoked_at = ? WHERE hash = ?', now, r.hash);
      this.sql.exec('UPDATE agents SET revoked_at = ? WHERE id = ?', now, r.agent_id);
    }
    return { revoked: rows.map((r) => ({ agentId: r.agent_id, last4: r.last4 })), hashes: rows.map((r) => r.hash) };
  }

  listAgents(): Array<Record<string, unknown>> {
    return this.sql
      .exec<AgentRow & { last4: string | null; expires_at: number | null }>(
        `SELECT a.*, t.last4, t.expires_at FROM agents a LEFT JOIN tokens t ON t.agent_id = a.id ORDER BY a.created_at`,
      )
      .toArray()
      .map((r) => ({
        id: r.id, kind: r.kind, display_name: r.display_name, mode: r.mode, daily_limit: r.daily_limit,
        last4: r.last4, expires_at: r.expires_at, created_at: r.created_at, last_used_at: r.last_used_at,
        revoked_at: r.revoked_at,
      }));
  }

  /** DEV ONLY (M0): flip an agent's data-access flags (the app's per-agent toggles arrive with sync). */
  devSetDataAccess(agentId: string, patch: Partial<Record<keyof DataAccess, boolean>>): DataAccess | null {
    const row = this.activeAgent(agentId);
    if (!row) return null;
    const next: DataAccess = { ...DEFAULT_DATA_ACCESS, ...(JSON.parse(row.data_access) as Partial<DataAccess>) };
    for (const [k, v] of Object.entries(patch)) {
      if (k in DEFAULT_DATA_ACCESS && k !== 'history_window_days' && typeof v === 'boolean') (next as unknown as Record<string, unknown>)[k] = v;
    }
    this.sql.exec('UPDATE agents SET data_access = ? WHERE id = ?', JSON.stringify(next), agentId);
    return next;
  }

  // --------------------------------------------------------------- devices

  /**
   * Register a linked device's token (hash only). One active token per
   * device_id: relinking the same install revokes the previous token and
   * clears that device's reading context.
   */
  registerDevice(input: { deviceId: string; label: string; tokenHash: string; owner?: boolean; kind?: DeviceKind; byLogin?: boolean; leftOut?: boolean }): void {
    const now = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('UPDATE devices SET revoked_at = ? WHERE device_id = ? AND revoked_at IS NULL', now, input.deviceId);
      this.sql.exec('DELETE FROM reading_context WHERE device_id = ?', input.deviceId);
      this.live.forget(input.deviceId);
      this.sql.exec(
        'INSERT INTO devices (device_id, label, token_hash, created_at, last_seen_at, owner, kind, by_login, left_out) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        input.deviceId, input.label, input.tokenHash, now, now, input.owner ? 1 : 0, input.kind ?? 'phone', input.byLogin ? 1 : 0, input.leftOut && this.copy.keyId() ? 1 : 0,
      );
    });
  }

  /** The active device for a token hash (touching last_seen_at), or null → 401. */
  private deviceByHash(hash: string, now: number): DeviceRow | null {
    const row = this.sql.exec<DeviceRow>('SELECT * FROM devices WHERE token_hash = ? AND revoked_at IS NULL', hash).toArray()[0];
    if (!row) return null;
    this.sql.exec('UPDATE devices SET last_seen_at = ? WHERE id = ?', now, row.id);
    return row;
  }

  /** `wrapsWith`: which secret study keys are wrapped with now, or null when none are kept (study-key.ts). */
  deviceStatus(hash: string, userDisplay: string, wrapsWith: string | null = null): DeviceResult<DeviceStatus> {
    const dev = this.deviceByHash(hash, Date.now());
    if (!dev) return { kind: 'unauthorized' };
    const ctx = this.sql
      .exec<{ received_at: number }>('SELECT received_at FROM reading_context WHERE device_id = ?', dev.device_id)
      .toArray()[0];
    return {
      kind: 'ok',
      body: {
        user_display: this.display(userDisplay),
        device_id: dev.device_id,
        device_label: dev.label,
        sharing: dev.sharing === 1,
        last_received_at: ctx?.received_at ?? null,
        owner: dev.owner === 1,
        consent: this.isConsentGranted(),
        consent_text: this.agreedTo(),
        live: pushReady(this.env),
        other_phones: this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM devices WHERE owner = 1 AND revoked_at IS NULL AND id != ?', dev.id).one().n,
        sync: this.copy.on(),
        study_key: this.copy.keyId(),
        logins: this.loginRows().length,
        recovery_at: this.recovery()?.made_at ?? null,
        keep_reports: this.keepsReports(),
        ...(wrapsWith ? { key_copy: this.keyCopy(dev, wrapsWith) } : {}),
      },
    };
  }

  /**
   * PUT /app/v1/reading-context. Authenticated, validated and applied in one
   * DO turn: device_id must be the token's device, and an update whose seq
   * isn't newer than anything seen from this device is acknowledged but ignored.
   * So is every page until you've agreed that agents may read your study: no
   * agent could be given it, so it isn't kept.
   */
  putReadingContext(hash: string, raw: unknown): DeviceResult<ReadingContextAck> {
    const now = Date.now();
    const dev = this.deviceByHash(hash, now);
    if (!dev) return { kind: 'unauthorized' };
    let v;
    try {
      v = validateReadingContext(raw, now);
    } catch (err) {
      if (err instanceof DeviceInputError) return { kind: 'invalid', message: err.message };
      throw err;
    }
    if (v.deviceId !== dev.device_id) {
      return { kind: 'forbidden', message: `'device_id' doesn't match the device this token was issued to.` };
    }
    if (v.seq <= dev.seq_floor || !this.isConsentGranted()) return { kind: 'ok', body: { ok: true, accepted: false, received_at: now } };
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        `INSERT INTO reading_context (device_id, book, chapter, translation, selected, app_state, opened_at, seen_at, seq, received_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET book = excluded.book, chapter = excluded.chapter, translation = excluded.translation,
           selected = excluded.selected, app_state = excluded.app_state, opened_at = excluded.opened_at,
           seen_at = excluded.seen_at, seq = excluded.seq, received_at = excluded.received_at`,
        dev.device_id, v.book, v.chapter, v.translation, JSON.stringify(v.selected), v.appState, v.openedAt, v.seenAt, v.seq, now,
      );
      this.sql.exec('UPDATE devices SET sharing = 1, seq_floor = ?, label = ? WHERE id = ?', v.seq, v.deviceLabel, dev.id);
    });
    return { kind: 'ok', body: { ok: true, accepted: true, received_at: now } };
  }

  /**
   * DELETE /app/v1/reading-context: sharing turned off. An optional `seq`
   * (gateway extension) raises the floor so an in-flight older PUT can't
   * switch sharing back on after this.
   */
  clearReadingContext(hash: string, seq: number | null): DeviceResult<{ ok: true }> {
    const dev = this.deviceByHash(hash, Date.now());
    if (!dev) return { kind: 'unauthorized' };
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM reading_context WHERE device_id = ?', dev.device_id);
      this.sql.exec('UPDATE devices SET sharing = 0, seq_floor = MAX(seq_floor, ?) WHERE id = ?', seq ?? 0, dev.id);
    });
    return { kind: 'ok', body: { ok: true } };
  }

  /** POST /app/v1/unlink: revoke this device's token and forget its reading context. */
  unlinkDevice(hash: string): DeviceResult<{ ok: true }> {
    return this.asDevice(hash, (dev) => this.signOut(dev));
  }

  private signOut(dev: DeviceRow): DeviceResult<{ ok: true }> {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('UPDATE devices SET revoked_at = ? WHERE id = ?', Date.now(), dev.id);
      this.sql.exec('DELETE FROM reading_context WHERE device_id = ?', dev.device_id);
      this.live.forget(dev.device_id);
    });
    // if it's waiting for news, it finds out now
    this.wake();
    return { kind: 'ok', body: { ok: true } };
  }

  ownDevices(hash: string): DeviceResult<{ devices: OwnDevice[] }> {
    return this.asDevice(hash, (me) => ({
      kind: 'ok',
      body: {
        devices: this.sql
          .exec<DeviceRow>('SELECT * FROM devices WHERE revoked_at IS NULL ORDER BY id')
          .toArray()
          .map((d) => ({ device_id: d.device_id, label: d.label, kind: d.kind, last_seen_at: d.last_seen_at, this_one: d.id === me.id })),
      },
    }));
  }

  /** Sign out a device you no longer have. */
  removeDevice(hash: string, deviceId: string): DeviceResult<{ ok: true }> {
    return this.asOwner(hash, () => {
      const dev = this.sql.exec<DeviceRow>('SELECT * FROM devices WHERE device_id = ? AND revoked_at IS NULL', deviceId).toArray()[0];
      return dev ? this.signOut(dev) : { kind: 'missing', message: 'That device was already signed out.' };
    });
  }

  /** POST /app/v1/sync: what changed on this device for what changed on the others. */
  sync(hash: string, push: SyncPush): DeviceResult<SyncPage> {
    return this.asDevice(hash, (dev) => {
      // anyone let in with only a code on a web page isn't given the whole study
      if (dev.owner !== 1) return { kind: 'forbidden', message: 'Add this device from one that already has your study.' };
      const page = this.copy.exchange(dev.device_id, push);
      if (typeof page === 'string') return { kind: 'forbidden', error: page, message: SYNC_REFUSED[page] };
      if (push.records.length) this.wake();
      return { kind: 'ok', body: page };
    });
  }

  clearSync(hash: string, again: boolean): DeviceResult<{ ok: true }> {
    return this.asOwner(hash, () => {
      this.copy.clear(again);
      // the key and the code opened that copy and nothing else
      this.setting('study_key', null);
      this.dropRecovery();
      this.wake();
      return { kind: 'ok', body: { ok: true } };
    });
  }

  // ---------------------------------------------------------------- logins

  private loginRows(): LoginRow[] {
    return this.sql.exec<LoginRow>('SELECT * FROM logins ORDER BY added_at, id').toArray();
  }
  private shown(r: LoginRow): Login {
    return { id: r.id, way: r.way, name: r.name, added_at: r.added_at, used_at: r.used_at };
  }

  /** What the account goes by: the first address on it, or the name that says nothing. */
  display(fallback: string): string {
    return this.loginRows().find((l) => l.name && l.way !== 'passkey')?.name ?? fallback;
  }

  /**
   * A login that opens this account was added, or used. LoginBook decides that it
   * does; this is so the person can see it. `toldOfKey`: the page they logged in
   * on said we keep the key to the study. That settles it for an account's first
   * login. One that had a login before was told we couldn't, so it's asked.
   */
  keepLogin(l: { way: LoginWay; who: string; name: string | null }, toldOfKey = false): Login {
    const now = Date.now();
    if (toldOfKey && !this.loginRows().length && this.setting('key_copy') === null) this.setting('key_copy', '1');
    this.sql.exec(
      `INSERT INTO logins (id, way, who, name, added_at, used_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(who) DO UPDATE SET used_at = excluded.used_at, name = COALESCE(excluded.name, name)`,
      `lgn_${ulid(now)}`, l.way, l.who, l.name, now, now,
    );
    return this.shown(this.sql.exec<LoginRow>('SELECT * FROM logins WHERE who = ?', l.who).one());
  }

  logins(hash: string): DeviceResult<{ logins: Login[] }> {
    return this.asOwner(hash, () => ({ kind: 'ok', body: { logins: this.loginRows().map((l) => this.shown(l)) } }));
  }

  /** Who's asking to add a login, and what's on the account already. */
  adding(hash: string): DeviceResult<{ label: string; passkeys: string[]; leftOut: boolean }> {
    return this.asOwner(hash, (dev) => {
      const all = this.loginRows();
      if (all.length >= MAX_LOGINS) return { kind: 'invalid', message: 'There are too many logins on this account. Remove one first.' };
      return { kind: 'ok', body: { label: dev.label, passkeys: all.filter((l) => l.way === 'passkey').map((l) => l.who), leftOut: isLeftOut(dev) } };
    });
  }

  /** The login's Durable Object, to end it there before its line goes from here. */
  loginToEnd(hash: string, id: string): DeviceResult<{ who: string }> {
    return this.asOwner(hash, () => {
      const l = this.sql.exec<LoginRow>('SELECT * FROM logins WHERE id = ?', id).toArray()[0];
      return l ? { kind: 'ok', body: { who: l.who } } : { kind: 'missing', message: 'That login was already removed.' };
    });
  }
  dropLogin(id: string): void {
    this.sql.exec('DELETE FROM logins WHERE id = ?', id);
    // with no login left there's nobody to give the key to
    if (!this.loginRows().length) this.setting('study_key', null);
  }

  /** Still one of this account's logins? A page someone is signed in on stops working when its login is removed. */
  hasLogin(id: string): boolean {
    return this.loginRows().some((l) => l.id === id);
  }
  /** What the account page shows, for someone signed in there with one of these logins. */
  atAGlance(loginId: string): { logins: Login[]; devices: number; agents: number } | null {
    const logins = this.loginRows().map((l) => this.shown(l));
    if (!logins.some((l) => l.id === loginId)) return null;
    return { logins, devices: this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM devices WHERE revoked_at IS NULL').one().n, agents: this.companion.agents().length };
  }

  // ------------------------------------------ the key, so a login is all it takes

  private setting(key: string, value?: string | null): string | null {
    if (value === undefined) return this.sql.exec<{ value: string }>('SELECT value FROM settings WHERE key = ?', key).toArray()[0]?.value ?? null;
    if (value === null) this.sql.exec('DELETE FROM settings WHERE key = ?', key);
    else this.sql.exec('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
    return value;
  }
  /** The copy that's kept, if it's of the key the study is locked with now. */
  private keyKept(): KeptKey | null {
    const kept = this.setting('study_key');
    const k = kept ? (JSON.parse(kept) as KeptKey) : null;
    return k && k.key_id === this.copy.keyId() ? k : null;
  }
  private keyCopy(dev: DeviceRow, wrapsWith: string): KeyCopy {
    const said = this.setting('key_copy');
    if (said === '0') return 'mine';
    if (this.keyKept()?.by === wrapsWith) return dev.by_login === 1 ? 'here' : 'login';
    return said === '1' ? 'send' : 'ask';
  }
  /** Was the study left off this device? What it lets in, and the logins it would add, are left out as well. */
  leftOut(hash: string): boolean {
    const dev = this.deviceByHash(hash, Date.now());
    return !dev || isLeftOut(dev);
  }
  /** Somebody logged in on this device again, on the account it was on already. */
  cameByLogin(hash: string): void {
    this.sql.exec('UPDATE devices SET by_login = 1 WHERE token_hash = ? AND revoked_at IS NULL', hash);
  }
  /**
   * For a device that came in with a login. One that another device let in was
   * given the key then, or its owner chose to leave the study off it, and that
   * stands until they log in on it themselves.
   */
  keptKey(hash: string): DeviceResult<KeptKey> {
    return this.asOwner(hash, (dev) => {
      const kept = this.setting('key_copy') === '0' ? null : this.keyKept();
      if (!kept) return { kind: 'missing', message: NO_KEY_HERE };
      return dev.by_login === 1 ? { kind: 'ok', body: kept } : { kind: 'forbidden', error: 'log_in', message: 'Log in on this device, and your study opens.' };
    });
  }
  /** `byItself`: a device sent it because that had been said. It never turns a no around, or answers for somebody who hasn't been asked. */
  keepKey(hash: string, kept: KeptKey, byItself: boolean): DeviceResult<{ ok: true }> {
    return this.asOwner(hash, () => {
      if (this.copy.keyId() !== kept.key_id) return { kind: 'forbidden', error: this.copy.on() ? 'other_key' : 'sync_off', message: SYNC_REFUSED[this.copy.on() ? 'other_key' : 'sync_off'] };
      if (!this.loginRows().length) return { kind: 'forbidden', error: 'no_login', message: 'There’s no login on this account yet, so there’s nobody to keep the key for.' };
      if (byItself && this.setting('key_copy') !== '1') return { kind: 'forbidden', error: 'not_asked', message: 'The key is only kept once its owner has said so.' };
      this.setting('key_copy', '1');
      this.setting('study_key', JSON.stringify(kept));
      this.wake();
      return { kind: 'ok', body: { ok: true } };
    });
  }
  /** It's erased, and none is taken again until somebody says so. */
  eraseKey(hash: string): DeviceResult<{ ok: true }> {
    return this.asOwner(hash, () => {
      this.setting('study_key', null);
      this.setting('key_copy', '0');
      this.wake();
      return { kind: 'ok', body: { ok: true } };
    });
  }

  /** The study key, locked with a code only the person has. It has to be the key their copy is locked with now. */
  putRecovery(hash: string, box: { key_id: string; box: string }): DeviceResult<{ ok: true; made_at: number }> {
    return this.asOwner(hash, () => {
      if (this.copy.keyId() !== box.key_id) return { kind: 'forbidden', error: this.copy.on() ? 'other_key' : 'sync_off', message: SYNC_REFUSED[this.copy.on() ? 'other_key' : 'sync_off'] };
      const kept: RecoveryBox = { ...box, made_at: Date.now() };
      this.sql.exec("INSERT INTO settings (key, value) VALUES ('recovery', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(kept));
      return { kind: 'ok', body: { ok: true, made_at: kept.made_at! } };
    });
  }
  private recovery(): RecoveryBox | null {
    const row = this.sql.exec<{ value: string }>("SELECT value FROM settings WHERE key = 'recovery'").toArray()[0];
    return row ? (JSON.parse(row.value) as RecoveryBox) : null;
  }
  getRecovery(hash: string): DeviceResult<RecoveryBox> {
    return this.asOwner(hash, () => {
      const box = this.recovery();
      return box ? { kind: 'ok', body: box } : { kind: 'missing', message: 'This account has no recovery code.' };
    });
  }
  clearRecovery(hash: string): DeviceResult<{ ok: true }> {
    return this.asOwner(hash, () => {
      this.dropRecovery();
      return { kind: 'ok', body: { ok: true } };
    });
  }
  private dropRecovery(): void {
    this.sql.exec("DELETE FROM settings WHERE key = 'recovery'");
  }

  /** DEV ONLY (M0): unlink every device and forget all reading context (smoke-test hygiene). */
  devUnlinkAllDevices(): number {
    const now = Date.now();
    const n = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM devices WHERE revoked_at IS NULL').one().n;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('UPDATE devices SET revoked_at = ? WHERE revoked_at IS NULL', now);
      this.sql.exec('DELETE FROM reading_context');
      this.sql.exec('DELETE FROM live');
    });
    return n;
  }

  /** get_current_reading: the most recently seen context across the user's active devices. */
  currentReading(): CurrentReading {
    const now = Date.now();
    const rows = this.sql
      .exec<ReadingRow>(
        `SELECT r.*, d.label FROM reading_context r
         JOIN devices d ON d.device_id = r.device_id AND d.revoked_at IS NULL AND d.sharing = 1`,
      )
      .toArray();
    const stored: StoredReading[] = rows.map((r) => ({
      deviceLabel: r.label,
      book: r.book,
      chapter: r.chapter,
      translation: r.translation as StoredReading['translation'],
      selected: JSON.parse(r.selected) as Anchor[],
      appState: r.app_state as StoredReading['appState'],
      openedAt: r.opened_at,
      seenAt: r.seen_at,
      receivedAt: r.received_at,
    }));
    stored.sort((a, b) => effectiveSeenAt(b) - effectiveSeenAt(a));
    const anyOff =
      this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM devices WHERE revoked_at IS NULL AND sharing = 0').one().n > 0;
    return buildCurrentReading(stored[0] ?? null, anyOff, now);
  }

  // ----------------------------------------------------- the phone's side

  /** Run something as one of the user's own devices. */
  private asDevice<T>(hash: string, f: (dev: DeviceRow) => DeviceResult<T>): DeviceResult<T> {
    const dev = this.deviceByHash(hash, Date.now());
    return dev ? f(dev) : { kind: 'unauthorized' };
  }
  /** The same, for things only the account's own phone may do: letting agents and devices in, and what they can reach. */
  private asOwner<T>(hash: string, f: (dev: DeviceRow) => DeviceResult<T>): DeviceResult<T> {
    return this.asDevice(hash, (dev) => (dev.owner === 1 ? f(dev) : { kind: 'forbidden', message: 'Only the phone this account belongs to can do that.' }));
  }

  /** Is this one of the account's own phones? Checked before it approves anything. */
  ownerCheck(hash: string): DeviceResult<{ ok: true }> {
    return this.asOwner(hash, () => ({ kind: 'ok', body: { ok: true } }));
  }

  /** PUT /app/v1/settings: what holds for the whole account. */
  putSettings(hash: string, s: AccountSettings): DeviceResult<{ ok: true }> {
    return this.asOwner(hash, () => {
      this.setKeepReports(s.keep_reports);
      return { kind: 'ok', body: { ok: true } };
    });
  }
  setKeepReports(on: boolean): void {
    this.sql.exec("INSERT INTO settings (key, value) VALUES ('keep_reports', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", on ? '1' : '0');
  }
  /** On, unless they turned it off. */
  private keepsReports(): boolean {
    return this.sql.exec<{ value: string }>("SELECT value FROM settings WHERE key = 'keep_reports'").toArray()[0]?.value !== '0';
  }

  connectedAgents(hash: string): DeviceResult<{ agents: ConnectedAgent[] }> {
    return this.asDevice(hash, () => ({ kind: 'ok', body: { agents: this.companion.agents() } }));
  }

  /** The agents on one of the owner's own computers, let in by that computer. */
  addAgent(hash: string, input: { name: string; mode: AgentMode; hash: string; last4: string }): DeviceResult<{ agent: ConnectedAgent }> {
    return this.asOwner(hash, () => {
      if (this.companion.agents().length >= MAX_AGENTS) return { kind: 'invalid', message: 'There are too many agents connected. Disconnect one first.' };
      const { agentId } = this.createTokenAgent({ ...input, expiresAt: null });
      this.wake();
      return { kind: 'ok', body: { agent: this.companion.agents().find((a) => a.id === agentId)! } };
    });
  }

  patchAgent(hash: string, id: string, patch: AgentPatch): DeviceResult<{ agent: ConnectedAgent }> {
    return this.asOwner(hash, () => {
      const agent = this.companion.patchAgent(id, patch);
      return agent ? { kind: 'ok', body: { agent } } : { kind: 'missing', message: 'That agent isn’t connected any more.' };
    });
  }

  /** Any of the user's devices can shut an agent out; the worker then clears its tokens from KV. */
  revokeAgent(hash: string, id: string): DeviceResult<{ ok: true; hashes: string[] }> {
    return this.asDevice(hash, () => {
      const gone = this.companion.revokeAgent(id);
      if (!gone) return { kind: 'missing', message: 'That agent isn’t connected any more.' };
      this.live.stop(id);
      this.opening.drop(id);
      this.wake();
      return { kind: 'ok', body: { ok: true, hashes: gone.hashes } };
    });
  }

  /** PUT /app/v1/live: where to send live cards for this phone. */
  putLive(hash: string, tokens: LiveTokens): DeviceResult<{ ok: true }> {
    return this.asDevice(hash, (dev) => {
      this.live.register(dev.device_id, tokens);
      return { kind: 'ok', body: { ok: true } };
    });
  }
  clearLive(hash: string): DeviceResult<{ ok: true }> {
    return this.asDevice(hash, (dev) => {
      this.live.forget(dev.device_id);
      return { kind: 'ok', body: { ok: true } };
    });
  }

  /** What agents have done since last time. With nothing new it can wait a little, so the app sees things as they happen. */
  async feed(hash: string, q: { after: number; changesAfter: number; syncAfter: number | null; waitMs: number; open?: string | null }): Promise<DeviceResult<Feed>> {
    let kind = 'phone' as DeviceKind;
    // what it has heard of already. Null for one from before it could open anything
    const known = q.open ?? null;
    const read = () =>
      this.asDevice<Feed>(hash, (dev) => {
        kind = dev.kind;
        const changes = this.companion.changes(q.changesAfter, 100, dev.created_at);
        return {
          kind: 'ok',
          body: {
            activity: this.companion.activity(q.after, 100),
            seq: this.companion.lastSeq(),
            changes,
            rev: changes.at(-1)?.rev ?? Math.max(q.changesAfter, this.companion.lastRev()),
            pending: this.companion.pendingCount(),
            waiting: this.companion.waiting(),
            sync: this.copy.newest(dev.device_id),
            ...(known === null ? {} : { open: this.opening.now(dev.kind) }),
          },
        };
      });
    const now = read();
    if (now.kind !== 'ok' || q.waitMs <= 0 || now.body.activity.length || now.body.changes.length || (q.syncAfter !== null && now.body.sync > q.syncAfter) || (known !== null && (now.body.open?.id ?? '') !== known)) return now;
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.waiting.delete(done);
        this.there.delete(done);
        resolve();
      };
      const timer = setTimeout(done, Math.min(q.waitMs, MAX_WAIT_MS));
      this.waiting.add(done);
      if (known !== null && kind !== 'terminal') this.there.set(done, kind);
    });
    // the device may have been unlinked while it waited
    return read();
  }

  /**
   * open_in_app: asks the device they have in front of them to go somewhere,
   * and gives it a moment to say what came of it. When nothing answers, it's
   * kept for a while in case they open the app.
   */
  async openInApp(agentId: string, { to, on }: OpenWhat, home: string): Promise<OpenOutcome> {
    const agent = this.activeAgent(agentId);
    if (!agent) return { status: 'denied', message: 'This agent has been disconnected.' };
    if (agent.mode === 'read_only') return { status: 'denied', message: 'read_only' };
    const what = 'id' in to ? this.thing(agent, to.id) : to;
    if (!what) {
      this.logActivity(agentId, 'open_in_app', 'invalid');
      return { status: 'missing', message: `There's nothing with that id that you can open. Something still waiting for the user's OK can't be opened yet.` };
    }
    const now = Date.now();
    const id = `opn_${ulid(now)}`;
    const url = 'kind' in what ? `${home}/app/${what.kind}/${what.id}` : what.url;
    const aloud = 'aloud' in what && what.aloud;
    const there = [...this.there.values()];
    // the phone in their hand, before a window that may only be open somewhere
    const first: Goes | null = on ?? (aloud || there.includes('phone') ? 'phone' : (there[0] ?? null));
    this.opening.keep({ id, by: agentId, agent: agent.display_name, name: what.name, url, free: agent.mode === 'full', on: first, at: now });
    this.arm();
    const answer = new Promise<Came>((resolve) => this.asking.set(id, resolve));
    // this wakes whoever is waiting for news
    this.logActivity(agentId, 'open_in_app', 'ok', 1);
    const wait = (ms: number) => Promise.race([answer, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
    try {
      let came = await wait(first && there.includes(first) ? ANSWER_MS : GAP_MS);
      if (!came && first && !on && !aloud) {
        const others = [...this.there.values()].some((k) => k !== first);
        this.opening.forAny(id);
        this.wake();
        if (others) came = await wait(ANSWER_MS);
      }
      return { ...(came ?? { status: 'waiting' }), url, name: what.name };
    } finally {
      this.asking.delete(id);
    }
  }

  /** One of their things by its id, for an agent that may read that kind, or made this one. */
  private thing(agent: AgentRow, id: string): { kind: 'note' | 'research' | 'plan' | 'question' | 'widget'; id: string; name: string } | null {
    const { dataAccess, consent } = this.toContext(agent);
    const item = this.sql.exec<ItemRow>("SELECT * FROM items WHERE kind IN ('note', 'research', 'plan', 'widget') AND status = 'saved' AND id = ?", id).toArray()[0];
    if (item) {
      const kind = item.kind as 'note' | 'research' | 'plan' | 'widget';
      const may = kind !== 'widget' && consent && dataAccess[({ note: 'notes', research: 'research', plan: 'plans' } as const)[kind]];
      return may || item.agent_id === agent.id ? { kind, id, name: item.title } : null;
    }
    const q = this.companion.question(id);
    if (q) {
      const by = JSON.parse(q.source) as Source;
      return (consent && dataAccess.questions) || (by.kind === 'agent' && by.agent_id === agent.id) ? { kind: 'question', id, name: q.text } : null;
    }
    if (!consent) return null;
    const [note] = dataAccess.notes ? this.companion.own('note', { id }) : [];
    if (note) return { kind: 'note', id, name: noteName({ title: note.title as string | null, body_md: String(note.body_md) }) };
    const [plan] = dataAccess.plans ? this.companion.own('plan', { id }) : [];
    return plan ? { kind: 'plan', id, name: String(plan.name) } : null;
  }

  /** POST /app/v1/opening. The first device to go takes it, and the others hear that it's gone. */
  answerOpening(hash: string, id: string, how: OpenAnswer['how']): DeviceResult<OpenAnswered> {
    return this.asDevice(hash, (dev) => {
      const now = this.opening.now(dev.kind);
      const still = now?.id === id;
      const yours = still && (how !== 'itself' || now.go);
      if (yours) {
        this.asking.get(id)?.({ status: how === 'asked' ? 'asked' : 'opened', on: dev.kind === 'phone' ? 'phone' : 'computer' });
        if (how !== 'asked') {
          this.opening.done();
          this.wake();
        }
      }
      return { kind: 'ok', body: { ok: true, yours, still } };
    });
  }

  pendingItems(hash: string): DeviceResult<{ items: PendingItem[] }> {
    return this.asDevice(hash, () => ({ kind: 'ok', body: { items: this.companion.pending() } }));
  }

  actOnItem(hash: string, id: string, action: ItemAction): DeviceResult<{ ok: true }> {
    return this.asDevice(hash, () => {
      const r = this.companion.act(id, action);
      this.live.settle();
      this.arm();
      if (r === 'ok') {
        this.wake();
        return { kind: 'ok', body: { ok: true } };
      }
      if (r === 'missing') return { kind: 'missing', message: 'That isn’t here any more.' };
      return {
        kind: 'invalid',
        message: { not_pending: 'That was already decided.', question_gone: 'That question was deleted, so there’s nothing to change.', plan_gone: 'That plan was deleted, so there’s nothing to add to.', note_changed: 'You’ve changed that note since, so its new layout was let go. Ask again if you still want one.', changed_since: 'That isn’t how it was when this was asked for, so nothing was changed. Ask again if you still want it.' }[r],
      };
    });
  }

  createShare(hash: string, input: CleanShare): DeviceResult<{ share: Share }> {
    return this.asDevice(hash, () => {
      if (this.isFull()) return { kind: 'forbidden', error: 'full', message: SYNC_REFUSED.full };
      const share = this.companion.share(input);
      this.arm();
      return share ? { kind: 'ok', body: { share } } : { kind: 'missing', message: 'That agent isn’t connected any more.' };
    });
  }

  shareStatus(hash: string, id: string): DeviceResult<{ share: Share }> {
    return this.asDevice(hash, () => {
      const share = this.companion.getShare(id);
      return share ? { kind: 'ok', body: { share } } : { kind: 'missing', message: 'That isn’t here any more.' };
    });
  }

  /** The user's own study data, for agents to read. Refused without consent, so nothing arrives by accident; taking something down never needs it. */
  putStudy(hash: string, records: CleanStudy[]): DeviceResult<{ ok: true; stored: number }> {
    return this.asDevice(hash, () => {
      if (!this.isConsentGranted() && !records.every((r) => !r.data)) return { kind: 'forbidden', message: 'Study data can only be stored once you’ve agreed to share it with agents.' };
      // what's taken down makes room, so that always goes through
      if (this.isFull() && records.some((r) => r.data)) return { kind: 'forbidden', error: 'full', message: SYNC_REFUSED.full };
      const stored = this.companion.putStudy(records);
      this.live.settle(); // a deleted question takes what was asked about it along
      this.arm();
      return { kind: 'ok', body: { ok: true, stored } };
    });
  }

  // Links shared from this account (shared-links.ts has the pages). Only its own devices make them:
  // one let in with a code on a web page can't publish anything.

  sharedLinks(hash: string): DeviceResult<OwnSharedLinks> {
    return this.asOwner(hash, () => ({ kind: 'ok', body: { links: this.shared.all() } }));
  }
  private listed(refused: SharedRefusal | null): DeviceResult<{ ok: true }> {
    if (refused === 'missing') return { kind: 'missing', message: 'That isn’t shared any more.' };
    if (refused === 'full') return { kind: 'forbidden', error: 'full', message: 'You’ve shared as much as an account can hold. Stop sharing something you don’t need any more, then try again.' };
    return { kind: 'ok', body: { ok: true } };
  }
  addSharedLink(hash: string, id: string, size: number, label: string | null): DeviceResult<{ ok: true }> {
    return this.asOwner(hash, () => this.listed(this.shared.add(id, size, label)));
  }
  renewSharedLink(hash: string, id: string, size: number, label: string | null): DeviceResult<{ ok: true }> {
    return this.asOwner(hash, () => this.listed(this.shared.renew(id, size, label)));
  }
  ownsSharedLink(hash: string, id: string): DeviceResult<{ ok: true }> {
    return this.asOwner(hash, () => this.listed(this.shared.has(id) ? null : 'missing'));
  }
  dropSharedLink(hash: string, id: string): DeviceResult<{ ok: true }> {
    return this.asOwner(hash, () => {
      this.shared.drop(id);
      return { kind: 'ok', body: { ok: true } };
    });
  }

  /** What has to be ended elsewhere before the account goes: its logins and the pages it shared, by their Durable Objects. */
  toErase(by: { hash: string } | { loginId: string }): DeviceResult<{ logins: string[]; shared: string[] }> {
    if ('hash' in by) {
      const allowed = this.ownerCheck(by.hash);
      if (allowed.kind !== 'ok') return allowed;
    } else if (!this.atAGlance(by.loginId)) return { kind: 'unauthorized' };
    return { kind: 'ok', body: { logins: this.loginRows().map((l) => l.who), shared: this.shared.all().map((l) => l.id) } };
  }

  /** Forget this account completely, once toErase has said who may. Its tokens stop working at once. */
  async erase(): Promise<{ hashes: string[]; shared: string[] }> {
    const hashes = this.sql.exec<{ hash: string }>('SELECT hash FROM tokens').toArray().map((r) => r.hash);
    const shared = this.shared.all().map((l) => l.id);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.prepare();
    this.wake();
    return { hashes, shared };
  }

  // What agents read of it, called by the worker once consent and access are checked.

  pickUp(agentId: string, want: { id: string } | { limit: number }): SentPassage[] {
    const sent = this.companion.pickUp(agentId, want);
    this.wake();
    return sent;
  }
  highlights(f: Parameters<Companion['highlights']>[0]) {
    return { highlights: this.companion.highlights(f), color_legend: this.companion.legend() };
  }
  ownNotes(f: Parameters<Companion['own']>[1]) {
    return this.companion.own('note', f);
  }
  /** The user's folders for notes, each with how many are in it. */
  folders() {
    return this.companion.folders.counted();
  }
  legend() {
    return this.companion.legend();
  }
  /** The colors to pick from, each by its name. */
  colors() {
    return kindsShown(this.companion.legend()).map((l) => ({ key: l.key, label: l.label, ...ownHue(l) }));
  }
  changeOf(agentId: string, id: string): ChangeNow | null {
    return this.companion.edits.shown(agentId, id);
  }
  comments(id: string) {
    return this.companion.comments(this.companion.madeId('research', id));
  }
  /** The user's own plans and the ones agents made, newest first. By id, one in full. */
  plans(id?: string): Array<Record<string, unknown>> {
    return [...this.companion.own('plan', id ? { id } : {}), ...this.readItems('list_plans', id ? { id } : {})]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 50)
      .map((p) => planShown(p, this.companion.guide(String(p.id))?.guide ?? null, id !== undefined));
  }
  /** A plan to add to. Without leave to read the user's plans, an agent knows only of the ones it made. */
  planFor(agentId: string, asked: string, mayRead: boolean): { id: string; name: string; days: number; guide: Guide | null; waiting: boolean } | null {
    const id = this.companion.madeId('plan', asked);
    const made = this.sql.exec<ItemRow>("SELECT * FROM items WHERE kind = 'plan' AND status != 'deleted' AND id = ?", id).toArray()[0];
    if (made ? !mayRead && made.agent_id !== agentId : !mayRead) return null;
    const p = made ? (JSON.parse(made.payload) as Record<string, unknown>) : this.companion.own('plan', { id })[0];
    return p ? { id, name: String(p.name), days: daysIn(p), guide: this.companion.guide(id)?.guide ?? null, waiting: made?.status === 'pending_approval' } : null;
  }
  recentChapters(days: number) {
    return this.companion.recentChapters(days);
  }

  // --------------------------------------------------------------- consent

  isConsentGranted(): boolean {
    const row = this.sql.exec<{ granted: number }>('SELECT granted FROM consent ORDER BY seq DESC LIMIT 1').toArray()[0];
    return row?.granted === 1;
  }

  /** Whether that covers agents changing what's there, and not only reading it. */
  mayChange(): boolean {
    return mayChange(this.agreedTo());
  }

  /** The wording that was agreed to. It's kept with where it was said: "app:v5-2026-12", "link_page:v5-2026-12". */
  private agreedTo(): string | null {
    const row = this.sql.exec<{ granted: number; source: string }>('SELECT granted, source FROM consent ORDER BY seq DESC LIMIT 1').toArray()[0];
    return row?.granted === 1 ? row.source.split(':')[1] || 'earlier' : null;
  }

  /** Consent synced from a linked device (authenticated by its token hash). */
  setConsentFromDevice(hash: string, granted: boolean, textVersion: string): DeviceResult<{ ok: true; granted: boolean }> {
    const dev = this.deviceByHash(hash, Date.now());
    if (!dev) return { kind: 'unauthorized' };
    if (granted && dev.owner !== 1) {
      return { kind: 'forbidden', error: 'confirm_on_web', message: 'Granting consent must be confirmed on the phone this account belongs to, or while signed in: link the device again and tick the consent box.' };
    }
    this.setConsent(granted, `app:${textVersion}`);
    return { kind: 'ok', body: { ok: true, granted } };
  }

  setConsent(granted: boolean, source: string): { granted: boolean } {
    this.sql.exec('INSERT INTO consent (granted, source, ts) VALUES (?, ?, ?)', granted ? 1 : 0, source, Date.now());
    // Without consent we don't keep the user's own words or where they're reading, only what agents made and what the user sent.
    if (!granted) {
      this.companion.clearStudy();
      this.sql.exec('DELETE FROM reading_context');
      // it may say what a note of theirs is called
      this.opening.done();
    }
    return { granted };
  }

  private timeZone(): string {
    return this.sql.exec<{ value: string }>("SELECT value FROM settings WHERE key = 'tz'").toArray()[0]?.value ?? 'UTC';
  }

  setTimeZone(tz: string): void {
    this.sql.exec("INSERT INTO settings (key, value) VALUES ('tz', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", tz);
  }

  // -------------------------------------------------------------- activity

  logActivity(agentId: string, tool: string, status: string, count: number | null = null, item?: string): void {
    this.sql.exec('INSERT INTO activity (ts, agent_id, tool, status, count, item) VALUES (?, ?, ?, ?, ?, ?)', Date.now(), agentId, tool, status, count, item ?? null);
    if (this.companion.lastSeq() % 200 === 0) this.companion.prune();
    // turning a page in the chat is the user's doing, so it doesn't put "Claude is working" on their lock screen
    if (tool !== 'turn_page') this.live.step({ agent: agentId, tool, status, count, item });
    this.wake();
  }

  /** A Scripture tool or a book that answered: a line of the log, and for a week, which chapters came whole, so that a study can say so. */
  logScripture(agentId: string, tool: string, came: Anchor[]): void {
    this.companion.studied.add(agentId, tool, came, Date.now());
    this.logActivity(agentId, tool, 'ok');
    this.arm();
  }

  /** What this agent really read and checked for a study that stands on these passages (studied.ts). */
  studied(agentId: string, anchors: Anchor[]): Studied {
    return this.companion.studied.on(agentId, anchors, Date.now());
  }

  private wake(): void {
    for (const ready of this.waiting) ready();
    this.waiting.clear();
  }

  recentActivity(limit = 50): Array<Record<string, unknown>> {
    return this.sql
      .exec('SELECT ts, agent_id, tool, status, count FROM activity ORDER BY seq DESC LIMIT ?', limit)
      .toArray();
  }

  // ------------------------------------------------------------ write path

  /**
   * Mode + daily limit + store, atomically. Read-only agents never get here
   * (the worker rejects them first), but it is re-checked for safety.
   */
  write(agentId: string, input: { kind: WriteKind; tool: string; title: string; anchors: Anchor[]; refs: string[]; payload: unknown }):
    | WriteOutcome
    | { status: 'denied'; message: string } {
    const agent = this.activeAgent(agentId);
    if (!agent) return { status: 'denied', message: 'This agent has been disconnected.' };
    if (agent.mode === 'read_only') return { status: 'denied', message: 'read_only' };

    const now = Date.now();
    const { status, reason, day } = this.gate(agent, now);
    const id = newItemId(input.kind, now);
    this.insertItem({ id, kind: input.kind, agent, status, reason, day, now, title: input.title, payload: input.payload, anchors: input.anchors, refs: input.refs });
    this.arm();
    if (status === 'saved' && input.kind === 'note') this.companion.folders.file(id, now);
    if (status === 'saved' && (input.kind === 'note' || input.kind === 'research' || input.kind === 'plan' || input.kind === 'widget')) this.companion.changed(input.kind, id);
    if (status === 'saved' && (input.kind === 'plan' || input.kind === 'plan_add')) {
      const p = input.payload as { guide?: unknown; plan_id?: string };
      if (p.guide) this.companion.keepGuide(id, p.plan_id ?? id, now);
    }
    this.logActivity(agentId, input.tool, status, 1, id);
    return reason ? { status, reason, id, kind: input.kind } : { status, id, kind: input.kind };
  }

  /** Is there a widget by this id that an agent made here? A new version has to be a version of something. */
  hasWidget(id: string): boolean {
    return this.sql.exec("SELECT id FROM items WHERE kind = 'widget' AND id = ?", id).toArray().length > 0;
  }

  /** How many widgets agents have made here, not counting the ones a newer version stands in for. */
  widgetCount(): number {
    const live = "kind = 'widget' AND status IN ('saved', 'pending_approval')";
    return this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM items WHERE ${live} AND id NOT IN (SELECT json_extract(payload, '$.replaces') FROM items WHERE ${live} AND json_extract(payload, '$.replaces') IS NOT NULL)`).one().n;
  }

  /** The day it is where the user is, as YYYY-MM-DD. */
  today(): string {
    return localDay(Date.now(), this.timeZone());
  }

  /** Is there a note or a plan by this id, that this agent may know of? */
  knows(agentId: string, kind: 'note' | 'plan', id: string): boolean {
    const agent = this.activeAgent(agentId);
    return !!agent && this.thing(agent, this.companion.madeId(kind, id))?.kind === kind;
  }

  /** Where a plan of theirs stands. For null, the one the phone would take: the newest they haven't finished. */
  planStands(id: string | null): WidgetPlan | null {
    const at = id && this.companion.madeId('plan', id);
    const all = [...this.companion.own('plan', at ? { id: at } : {}), ...this.readItems('list_plans', at ? { id: at } : {})]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .flatMap((p) => {
        const units = unitsIn(p);
        return units ? [planStands({ id: String(p.id), name: String(p.name), units, pace: Number(p.pace) || 1, cursor: Number(p.cursor) || 0 })] : [];
      });
    return (id ? all[0] : all.find((p) => p.next)) ?? null;
  }

  /** show_widget: a design is kept for a week without being theirs, so that adding it is one short call. */
  keepWidget(agentId: string, d: ReportDraft): { draft_id: string } {
    const draft_id = this.companion.keepDraft({ agent: agentId, ...d, payload: { ...d.payload, widget: true } });
    this.arm();
    return { draft_id };
  }

  /** save_widget with a draft, in the color they picked while they looked at it. Adding the same one twice gives back the first. */
  addWidget(agentId: string, id: string, look: WidgetLook | null): (WriteOutcome & { design: WidgetDesign }) | { status: 'denied' | 'missing' | 'full'; message: string } {
    const agent = this.activeAgent(agentId);
    if (!agent) return { status: 'denied', message: 'This agent has been disconnected.' };
    if (agent.mode === 'read_only') return { status: 'denied', message: 'read_only' };
    const d = this.companion.draft(agentId, id);
    const { widget, replaces, ...payload } = JSON.parse(d?.payload ?? '{}') as WidgetDesign & { widget?: true; replaces: string | null };
    if (!d || !widget) return { status: 'missing', message: 'That widget is gone: one that’s only been shown is kept for a week. Show it again with show_widget, then use the new draft_id.' };
    const already = d.item_id && this.sql.exec<{ id: string; status: string; payload: string }>("SELECT id, status, payload FROM items WHERE status != 'deleted' AND id = ?", d.item_id).toArray()[0];
    if (already) {
      const { name, look: worn, blocks } = JSON.parse(already.payload) as WidgetDesign;
      return { status: already.status === 'pending_approval' ? 'pending_approval' : 'saved', id: already.id, kind: 'widget', design: { name, look: worn, blocks } };
    }
    const design: WidgetDesign = { ...payload, look: look ?? payload.look };
    const stands = replaces && this.hasWidget(replaces) ? replaces : null;
    if (!stands && this.widgetCount() >= WIDGET_LIMITS.widgets) return { status: 'full', message: WIDGETS_FULL };
    const out = this.write(agentId, { kind: 'widget', tool: 'save_widget', title: d.title, anchors: JSON.parse(d.anchors) as Anchor[], refs: JSON.parse(d.refs) as string[], payload: { ...design, replaces: stands } });
    if (out.status === 'denied') return out;
    this.companion.draftSaved(id, out.id);
    return { ...out, design };
  }

  /**
   * show_report: it goes in the journal as it's shown. When they've turned that
   * off it's kept for a week, so that saving it later is one short call.
   */
  keepReport(agentId: string, d: ReportDraft): { draft_id: string } | WriteOutcome | { status: 'denied'; message: string } {
    if (!this.keepsReports()) {
      const draft_id = this.companion.keepDraft({ agent: agentId, ...d });
      this.arm();
      return { draft_id };
    }
    // the same report shown again is the same report. A new one by the same name, soon after, is its next version
    const mine = this.sql
      .exec<{ id: string; status: 'saved' | 'pending_approval'; created_at: number; same: number }>(
        `SELECT id, status, created_at, json_extract(payload, '$.blocks') = json_extract(?, '$.blocks') AS same FROM items
          WHERE kind = 'research' AND agent_id = ? AND title = ? AND status IN ('saved', 'pending_approval') AND json_extract(payload, '$.blocks') IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT 1`,
        JSON.stringify(d.payload), agentId, d.title,
      )
      .toArray()[0];
    if (mine?.same) return { status: mine.status, id: mine.id, kind: 'research' };
    const payload = this.stillThere(d.payload);
    if (mine && !payload.replaces && mine.status === 'saved' && mine.created_at > Date.now() - SAME_WORK_MS) payload.replaces = mine.id;
    return this.write(agentId, { kind: 'research', tool: 'show_report', title: d.title, anchors: d.anchors, refs: d.refs, payload });
  }

  /** What a report points at may have been deleted since the agent saw it. */
  private stillThere(payload: Record<string, unknown>): Record<string, unknown> {
    const here = (sql: string, x: unknown) => typeof x === 'string' && this.sql.exec(sql, x).toArray().length > 0;
    return {
      ...payload,
      replaces: here("SELECT id FROM items WHERE kind = 'research' AND status IN ('saved', 'hidden') AND id = ?", payload.replaces) ? payload.replaces : null,
      question_id: here('SELECT id FROM questions WHERE deleted_at IS NULL AND id = ?', payload.question_id) ? payload.question_id : null,
    };
  }

  /** format_note: a new layout for a note, with the words checked against what it says now. */
  layOutNote(agentId: string, ask: NoteLayoutAsk): (WriteOutcome & { note_id: string; title: string }) | { status: 'denied' | 'invalid'; message: string } {
    const note = this.companion.readableNote(ask.id);
    const no = (message: string) => {
      this.logActivity(agentId, 'format_note', 'invalid');
      return { status: 'invalid' as const, message };
    };
    if (!note) return no(`No note with id "${ask.id}" that you may read. Find it with search_notes or search_my_study.`);
    if (note.body_md.length > MAX_NOTE) return no(`That note is ${note.body_md.length.toLocaleString('en-US')} characters, and ${MAX_NOTE.toLocaleString('en-US')} is the most that can be laid out at once. Offer to save a shorter version as a new note.`);
    if (note.body_md.trim() === ask.body_md) return no('That is how it’s laid out already.');
    const wrong = wordsChanged(note.body_md, ask.body_md);
    if (wrong) return no(wrong);
    const title = noteName({ title: note.title || ask.title, body_md: note.body_md });
    const payload: LayoutPayload = { note_id: note.id, of: textMark(note.body_md), title: note.title ? null : ask.title, body_md: ask.body_md };
    const out = this.write(agentId, { kind: 'note_format', tool: 'format_note', title: `A new layout for “${title}”`, anchors: [], refs: [], payload });
    if (out.status === 'denied') return out;
    if (out.status === 'saved') this.companion.layOut(out.id);
    return { ...out, note_id: note.id, title };
  }

  /**
   * highlight, name_color, mark_report, update_plan, edit_note, edit_folder,
   * edit_question, delete_items and undo_change: a change to what's there already (edits.ts).
   */
  edit(agentId: string, tool: string, ask: EditAsk, yours = false): EditOutcome {
    const agent = this.activeAgent(agentId);
    if (!agent) return { status: 'denied', message: 'This agent has been disconnected.' };
    if (agent.mode === 'read_only') return { status: 'denied', message: 'read_only' };
    const { dataAccess } = this.toContext(agent);
    const r = this.companion.edits.ready(agentId, ask, (what) => dataAccess[what]);
    if ('no' in r) {
      this.logActivity(agentId, tool, r.same ? 'saved' : 'invalid', r.same ? 0 : null);
      return { status: r.same ? 'unchanged' : 'invalid', message: r.no };
    }
    const now = Date.now();
    const { status, reason, day } = this.gate(agent, now);
    const id = newItemId('edit', now);
    const { title, anchors, ...payload } = r;
    this.ctx.storage.transactionSync(() => {
      this.insertItem({ id, kind: 'edit', agent, status, reason, day, now, title, payload: yours ? { ...payload, yours } : payload, anchors, refs: anchors.map((a) => formatRange(a.start, a.end)) });
      if (status === 'saved' && !this.companion.edits.make(id)) throw new Error('a change that was ready came to nothing');
    });
    this.arm();
    this.logActivity(agentId, tool, status, 1, id);
    return { status, ...(reason ? { reason } : {}), id, kind: 'edit', title: status === 'saved' ? title : r.asks, lines: r.lines, touches: r.touches };
  }

  /** save_report. Saving the same one twice gives back the first. */
  saveDraft(agentId: string, id: string): (WriteOutcome & { title: string; refs: string[] }) | { status: 'denied' | 'missing'; message: string } {
    const agent = this.activeAgent(agentId);
    if (!agent) return { status: 'denied', message: 'This agent has been disconnected.' };
    if (agent.mode === 'read_only') return { status: 'denied', message: 'read_only' };
    const d = this.companion.draft(agentId, id);
    if (!d || (JSON.parse(d.payload) as { widget?: true }).widget) return { status: 'missing', message: 'That draft is gone: they are kept for a week. Show the report again with show_report, then save the new draft_id.' };
    const said = { title: d.title, refs: JSON.parse(d.refs) as string[] };
    const already = d.item_id && this.sql.exec<{ id: string; status: string }>("SELECT id, status FROM items WHERE status != 'deleted' AND id = ?", d.item_id).toArray()[0];
    if (already) return { status: already.status === 'pending_approval' ? 'pending_approval' : 'saved', id: already.id, kind: 'research', ...said };
    const payload = this.stillThere(JSON.parse(d.payload) as Record<string, unknown>);
    const out = this.write(agentId, { kind: 'research', tool: 'save_report', title: d.title, anchors: JSON.parse(d.anchors) as Anchor[], refs: said.refs, payload });
    if (out.status !== 'denied') this.companion.draftSaved(id, out.id);
    return out.status === 'denied' ? out : { ...out, ...said };
  }

  /** Mode + daily limit: does a write by this agent apply now, or wait in Pending approvals? */
  private gate(agent: AgentRow, now: number): { status: WriteOutcome['status']; reason?: WriteOutcome['reason']; day: string } {
    const day = localDay(now, this.timeZone());
    if (agent.mode === 'approval') return { status: 'pending_approval', reason: 'mode', day };
    if (agent.daily_limit !== null) {
      const used = this.sql
        .exec<{ n: number }>(
          "SELECT COUNT(*) AS n FROM items WHERE agent_id = ? AND local_day = ? AND status IN ('saved', 'hidden') AND counts_toward_limit = 1",
          agent.id, day,
        )
        .one().n;
      if (used >= agent.daily_limit) return { status: 'pending_approval', reason: 'daily_limit', day };
    }
    return { status: 'saved', day };
  }

  private insertItem(i: {
    id: string; kind: WriteKind; agent: AgentRow; status: string; reason?: string; day: string; now: number;
    title: string; payload: unknown; anchors: Anchor[]; refs: string[]; countsTowardLimit?: boolean;
  }): void {
    this.sql.exec(
      `INSERT INTO items (id, kind, agent_id, agent_name, status, reason, local_day, created_at, title, payload, anchors, refs, counts_toward_limit)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      i.id, i.kind, i.agent.id, i.agent.display_name, i.status, i.reason ?? null, i.day, i.now, i.title,
      JSON.stringify(i.payload), JSON.stringify(i.anchors), JSON.stringify(i.refs), i.countsTowardLimit === false ? 0 : 1,
    );
  }

  // -------------------------------------------------------- questions board

  /**
   * create_question / move_question / answer_question. Same machinery as
   * write(): approval mode and the daily limit park the operation as a pending
   * item (kind question | question_move | question_answer) and leave the board
   * untouched; otherwise it's applied and a saved ledger item counts it once.
   */
  questionWrite(agentId: string, op: QuestionWrite): QuestionWriteOutcome {
    const agent = this.activeAgent(agentId);
    if (!agent) return { status: 'denied', message: 'This agent has been disconnected.' };
    if (agent.mode === 'read_only') return { status: 'denied', message: 'read_only' };
    const me: Source = { kind: 'agent', agent_id: agent.id, display_name: agent.display_name };
    const now = Date.now();

    if (op.tool === 'create_question') {
      const { status, reason, day } = this.gate(agent, now);
      const id = newItemId('question', now);
      this.ctx.storage.transactionSync(() => {
        this.insertItem({
          id, kind: 'question', agent, status, reason, day, now, title: op.text.slice(0, 120),
          payload: { text: op.text }, anchors: op.anchors, refs: op.refs,
        });
        if (status === 'saved') this.companion.askQuestion({ id, text: op.text, anchors: op.anchors, refs: op.refs, by: me, now });
      });
      this.logActivity(agentId, op.tool, status, 1, id);
      const out = { status, ...(reason ? { reason } : {}), id, kind: 'question' as const, question_id: id };
      return status === 'saved' ? { ...out, question: this.viewQuestion(this.companion.question(id)!, 'full') } : out;
    }

    const q = this.companion.question(op.id);
    if (!q) {
      this.logActivity(agentId, op.tool, 'invalid');
      return { status: 'error', message: `No question with id "${op.id}" on the user's board. Use list_questions to find question ids.` };
    }
    const researchingBy = q.researching_by ? (JSON.parse(q.researching_by) as Source) : null;

    if (op.tool === 'move_question') {
      const unchanged =
        q.status === op.status &&
        (op.status !== 'researching' || (researchingBy?.kind === 'agent' && researchingBy.agent_id === agent.id));
      if (unchanged) {
        // Idempotent: nothing to change, so nothing to approve and nothing counted.
        this.logActivity(agentId, op.tool, 'saved', 0);
        return { status: 'saved', id: q.id, kind: 'question_move', question_id: q.id, unchanged: true, question: this.viewQuestion(q, 'full') };
      }
      const { status, reason, day } = this.gate(agent, now);
      const id = newItemId('question_move', now);
      this.ctx.storage.transactionSync(() => {
        this.insertItem({
          id, kind: 'question_move', agent, status, reason, day, now, title: q.text.slice(0, 120),
          payload: { question_id: q.id, from: q.status, to: op.status }, anchors: JSON.parse(q.anchors) as Anchor[], refs: JSON.parse(q.refs) as string[],
        });
        if (status === 'saved') this.companion.moveQuestion(q.id, op.status, me, now);
      });
      this.logActivity(agentId, op.tool, status, 1, id);
      const out = { status, ...(reason ? { reason } : {}), id, kind: 'question_move' as const, question_id: q.id };
      return status === 'saved' ? { ...out, question: this.viewQuestion(this.companion.question(q.id)!, 'full') } : out;
    }

    // answer_question
    if (q.status === 'answered') {
      this.logActivity(agentId, op.tool, 'invalid');
      const prev = q.answer ? (JSON.parse(q.answer) as QuestionAnswer) : null;
      const by = prev?.answered_by.kind === 'agent' ? prev.answered_by.display_name : 'the user';
      return {
        status: 'error',
        message:
          `This question is already answered (by ${by}). Don't replace an answer unless the user asks: ` +
          `if they want a new answer, move_question it back to "researching" first, then answer_question.`,
      };
    }
    // Validate the research write-up before anything is gated or stored.
    let research: ReturnType<typeof validateWrite> | null = null;
    if (op.saveAsResearch) {
      const anchors = op.anchors.length > 0 ? op.anchors : (JSON.parse(q.anchors) as Anchor[]);
      const title = q.text.length > 120 ? `${q.text.slice(0, 119)}…` : q.text;
      try {
        research = validateWrite('save_research', {
          title, body_md: op.answer, refs: anchors.map((a) => formatRange(a.start, a.end)),
        });
      } catch (err) {
        if (err instanceof ValidationError) {
          this.logActivity(agentId, op.tool, 'invalid');
          return { status: 'error', message: err.message };
        }
        throw err;
      }
      const method = op.sources.join('\n').slice(0, 5_000);
      research.payload = { ...research.payload, method: method || null, question_id: q.id };
    }

    const { status, reason, day } = this.gate(agent, now);
    const id = newItemId('question_answer', now);
    const researchId = research && status === 'saved' ? newItemId('research', now) : null;
    this.ctx.storage.transactionSync(() => {
      this.insertItem({
        id, kind: 'question_answer', agent, status, reason, day, now, title: q.text.slice(0, 120),
        payload: { question_id: q.id, answer: op.answer, sources: op.sources, save_as_research: op.saveAsResearch },
        anchors: op.anchors, refs: op.refs,
      });
      if (status !== 'saved') return;
      if (research && researchId) {
        // Filed through the save_research shape, but it rides on this one save.
        this.insertItem({
          id: researchId, kind: 'research', agent, status: 'saved', day, now, title: research.title,
          payload: research.payload, anchors: research.anchors, refs: research.refs, countsTowardLimit: false,
        });
        this.companion.changed('research', researchId);
      }
      const answer: QuestionAnswer = {
        body_md: op.answer, refs: op.anchors, sources: op.sources, answered_by: me, answered_at: now, research_id: researchId,
      };
      this.companion.answerQuestion(q.id, answer, now);
    });
    this.logActivity(agentId, op.tool, status, researchId ? 2 : 1, id);
    const out = { status, ...(reason ? { reason } : {}), id, kind: 'question_answer' as const, question_id: q.id };
    return status === 'saved'
      ? { ...out, research_id: researchId, question: this.viewQuestion(this.companion.question(q.id)!, 'full') }
      : out;
  }

  /** DEV ONLY (M0): a user-authored question, standing in for app sync (M2). */
  devInsertUserQuestion(input: { text: string; anchors: Anchor[]; refs: string[]; status: QuestionStatus }): QuestionView {
    const now = Date.now();
    const id = newItemId('question', now);
    this.sql.exec(
      `INSERT INTO questions (id, text, status, anchors, refs, position, source, researching_by, answer, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
      id, input.text, input.status, JSON.stringify(input.anchors), JSON.stringify(input.refs),
      this.companion.nextPosition(input.status), JSON.stringify({ kind: 'user' } satisfies Source), now, now,
    );
    return this.viewQuestion(this.companion.question(id)!, 'full');
  }

  listQuestions(filter: QuestionListFilter): QuestionView[] {
    const placeholders = filter.statuses.map(() => '?').join(', ');
    const rows = this.sql
      .exec<QuestionRow>(
        `SELECT * FROM questions WHERE deleted_at IS NULL AND status IN (${placeholders})
         ORDER BY CASE status WHEN 'inbox' THEN 0 WHEN 'researching' THEN 1 ELSE 2 END, position, created_at
         LIMIT 1000`,
        ...filter.statuses,
      )
      .toArray();
    const anchor = filter.anchor;
    return rows
      .filter((r) => !anchor || (JSON.parse(r.anchors) as Anchor[]).some((a) => a.start <= anchor.end && a.end >= anchor.start))
      .slice(0, filter.limit)
      .map((r) => this.viewQuestion(r, 'summary'));
  }

  getQuestion(id: string): QuestionView | null {
    const row = this.companion.question(id);
    return row ? this.viewQuestion(row, 'full') : null;
  }

  private viewQuestion(r: QuestionRow, shape: 'summary' | 'full'): QuestionView {
    const answer = r.answer ? (JSON.parse(r.answer) as QuestionAnswer) : null;
    const view: QuestionView = {
      id: r.id,
      text: r.text,
      status: r.status,
      refs: JSON.parse(r.refs) as string[],
      anchors: JSON.parse(r.anchors) as Anchor[],
      source: JSON.parse(r.source) as Source,
      researching_by: r.researching_by ? (JSON.parse(r.researching_by) as Source) : null,
      answered: r.status === 'answered' && answer !== null,
      position: r.position,
      created_at: new Date(r.created_at).toISOString(),
      updated_at: new Date(r.updated_at).toISOString(),
    };
    if (shape === 'summary') {
      if (view.answered && answer) view.answer_excerpt = answer.body_md.slice(0, 280);
      return view;
    }
    view.answer = answer && {
      body_md: answer.body_md,
      refs: answer.refs.map((a) => formatRange(a.start, a.end)),
      anchors: answer.refs,
      sources: answer.sources,
      answered_by: answer.answered_by,
      answered_at: new Date(answer.answered_at).toISOString(),
      research_id: answer.research_id,
    };
    view.notes = [];
    return view;
  }

  // ------------------------------------------------------------- read path

  /**
   * Items agents saved through the gateway (status saved), filtered like the
   * read tools' arguments. User-authored items arrive with sync (M2).
   */
  readItems(tool: string, args: Record<string, unknown>): Array<Record<string, unknown>> {
    const kind = ITEM_KIND_FOR_TOOL[tool];
    if (!kind) return [];
    // a note says which plan or report it goes with the way the phone does
    const id = typeof args.id !== 'string' ? null : kind === 'note' || kind === 'plan' || kind === 'research' ? this.companion.madeId(kind, args.id) : args.id;
    // get_* looks the id up directly; search_* goes through all of them, newest first
    const rows = id
      ? this.sql.exec<ItemRow>("SELECT * FROM items WHERE kind = ? AND status = 'saved' AND id = ?", kind, id)
      : this.sql.exec<ItemRow>("SELECT * FROM items WHERE kind = ? AND status = 'saved' ORDER BY created_at DESC", kind);
    const query = typeof args.query === 'string' ? args.query.toLowerCase() : null;
    const agentArg = typeof args.agent === 'string' ? args.agent : null;
    const agent = agentArg?.toLowerCase() ?? null;
    const since = typeof args.since === 'string' ? Date.parse(args.since) : NaN;
    const refRange = args.refRange as Anchor | undefined;
    // an earlier version is still there by id, but a search finds the newest
    const old = new Set(id || kind !== 'research' ? [] : this.superseded());
    const before = typeof args.before === 'string' ? Date.parse(args.before) : NaN;
    const noteType = kind === 'note' && !id && typeof args.type === 'string' ? args.type : null;
    const besides = kind === 'note' && !id && typeof args.besides === 'string' ? args.besides : null;
    const answered = kind === 'note' && !id && typeof args.answered === 'boolean' ? args.answered : null;
    /** by its id, or null for the notes in none */
    const wanted = kind === 'note' && !id && args.folder !== undefined ? (args.folder as string | null) : undefined;
    const folder = kind === 'note' ? this.companion.folders.finder() : () => null;
    const most = typeof args.most === 'number' ? args.most : 50;
    const fits = (r: ItemRow) => {
      if (id) return true;
      if (old.has(r.id)) return false;
      const p = JSON.parse(r.payload) as { yours?: true; type?: string; folder_id?: string | null; title?: string | null; body_md?: string; summary?: string | null; method?: string | null; tags?: string[]; answered_on?: string | null; answer?: string | null };
      // what somebody would read in it, and none of what we keep beside that
      if (query && ![r.title, p.title, p.body_md, p.summary, p.method, ...(p.tags ?? []), p.type === 'prayer' ? p.answer : null].join('\n').toLowerCase().includes(query)) return false;
      if (agent && ((!r.agent_name.toLowerCase().includes(agent) && r.agent_id !== agentArg) || p.yours)) return false;
      if (!Number.isNaN(since) && r.created_at < since) return false;
      if (!Number.isNaN(before) && r.created_at >= before) return false;
      if (noteType && p.type !== noteType) return false;
      if (besides && p.type === besides) return false;
      if (answered !== null && (p.type !== 'prayer' || !!p.answered_on !== answered)) return false;
      if (wanted !== undefined && (folder(p.folder_id)?.id ?? null) !== wanted) return false;
      if (refRange) {
        const anchors = JSON.parse(r.anchors) as Anchor[];
        if (!anchors.some((a) => a.start <= refRange.end && a.end >= refRange.start)) return false;
      }
      return true;
    };
    const kept: ItemRow[] = [];
    for (const r of rows) if (fits(r) && kept.push(r) === most) break;
    return kept
      .map((r) => {
        const { yours, folder_id, folder_name: _name, ...payload } = JSON.parse(r.payload) as Record<string, unknown>;
        const full = id !== null; // get_* returns the body; search_* returns a summary
        const base = {
          id: r.id,
          title: r.title,
          refs: JSON.parse(r.refs) as string[],
          anchors: JSON.parse(r.anchors) as Anchor[],
          source: yours ? { kind: 'user', via: r.agent_name } : { kind: 'agent', agent_id: r.agent_id, display_name: r.agent_name },
          created_at: new Date(r.created_at).toISOString(),
          ...inFolder(folder(folder_id)),
        };
        if (kind === 'plan') return { ...base, cursor: 0, ...payload };
        const told = kind === 'note' ? prayerTold(payload, full) : payload;
        if (full) return { ...base, ...told };
        const { body_md, blocks, marks: _, ...rest } = told as { body_md?: string; blocks?: unknown; marks?: unknown };
        return { ...base, ...rest, ...(blocks ? { report: true } : {}), excerpt: typeof body_md === 'string' ? body_md.slice(0, 280) : null };
      });
  }

  /** Research a newer version stands in for. */
  private superseded(): string[] {
    return this.sql
      .exec<{ was: string }>("SELECT json_extract(payload, '$.replaces') AS was FROM items WHERE kind = 'research' AND status IN ('saved', 'hidden') AND json_extract(payload, '$.replaces') IS NOT NULL")
      .toArray()
      .map((r) => r.was);
  }

  /** What one thing says, for finding it. Null when it's hidden, waiting for a yes, or gone. */
  private findable(kind: FindKind, id: string): Findable | null {
    if (kind === 'question') {
      const q = this.companion.question(id);
      return q && { title: q.text, body: q.answer ? (JSON.parse(q.answer) as QuestionAnswer).body_md : '' };
    }
    const mine = kind === 'note' ? this.sql.exec<{ data: string }>("SELECT data FROM study WHERE type = 'note' AND id = ?", id).toArray()[0] : undefined;
    const made = mine ? undefined : this.sql.exec<{ payload: string }>("SELECT payload FROM items WHERE kind = ? AND status = 'saved' AND id = ?", kind, id).toArray()[0];
    const d = JSON.parse(mine?.data ?? made?.payload ?? 'null') as { title?: string | null; body_md?: string; summary?: string | null; type?: string; answer?: string | null } | null;
    return d && { title: d.title ?? '', body: [d.summary, d.body_md, d.type === 'prayer' ? d.answer : null].filter(Boolean).join('\n\n') };
  }

  /** search_my_study: what fits best, by meaning and by word, of the kinds this agent may read. */
  async searchStudy(f: { query: string; kinds: FindKind[]; range?: Anchor; since?: number; limit: number }): Promise<{ results: Array<Record<string, unknown>>; byMeaning: boolean }> {
    const { hits, byMeaning } = await this.finder.find(f.query, f.kinds.length ? f.kinds : FIND_KINDS);
    this.arm();
    const old = new Set(this.superseded());
    const results: Array<Record<string, unknown>> = [];
    for (const hit of hits) {
      if (hit.kind === 'research' && old.has(hit.id)) continue;
      const it = this.foundView(hit);
      if (!it) continue;
      if (f.since && Date.parse(it.created_at) < f.since) continue;
      if (f.range && !it.anchors.some((a) => a.start <= f.range!.end && a.end >= f.range!.start)) continue;
      const { anchors: _, ...shown } = it;
      results.push({ ...shown, excerpt: hit.excerpt, matched: hit.by });
      if (results.length === f.limit) break;
    }
    return { results, byMeaning };
  }

  /** One thing a search found, as a line in a list. */
  private foundView({ kind, id }: Hit): ({ anchors: Anchor[]; created_at: string } & Record<string, unknown>) | null {
    if (kind === 'question') {
      const q = this.getQuestion(id);
      return q && { kind, id, title: q.text, status: q.status, refs: q.refs, anchors: q.anchors, source: q.source, created_at: q.created_at, read_with: 'get_question' };
    }
    const [it] = (kind === 'note' ? [...this.companion.own('note', { id }), ...this.readItems('get_note', { id })] : this.readItems('get_research', { id })) as Array<Record<string, unknown> & { anchors: Anchor[]; created_at: string }>;
    if (!it) return null;
    return {
      kind, id: String(it.id), title: it.title ?? null, ...(kind === 'note' ? { type: it.type, ...(it.folder ? { folder: it.folder } : {}), ...(it.spoken ? { spoken: true } : {}), ...(it.type === 'prayer' ? { answered_on: it.answered_on } : {}) } : it.blocks ? { report: true } : {}),
      refs: it.refs, anchors: it.anchors, source: it.source, created_at: it.created_at, read_with: kind === 'note' ? 'get_note' : 'get_research',
    };
  }
}
