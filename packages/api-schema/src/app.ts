/**
 * The app's own API on the gateway: a private account that belongs to a phone,
 * approving agents, seeing what they did, sending passages and keeping the
 * phone and its agents in step.
 *
 *   POST   /app/v1/account        {device_id, device_label}   → AccountCreated  (no auth)
 *   DELETE /app/v1/account                                    → {ok}   everything we hold is erased
 *
 *   GET    /app/v1/connect?code=  → ConnectRequest            an agent asking to connect
 *   POST   /app/v1/connect        ConnectDecision             → {ok}
 *
 *   GET    /app/v1/agents                                     → {agents: ConnectedAgent[]}
 *   POST   /app/v1/agents         AgentAsk                    → AgentMade   lets in the agents on this computer, without a browser
 *   PATCH  /app/v1/agents/:id     AgentPatch                  → {agent}
 *   DELETE /app/v1/agents/:id                                 → {ok}   signs the agent out
 *
 *   GET    /app/v1/feed?after=&wait=                          → Feed   (waits up to `wait` seconds for news)
 *   POST   /app/v1/opening        OpenAnswer                  → OpenAnswered   what a device does with what an agent asked to open
 *   GET    /app/v1/pending                                    → {items: PendingItem[]}
 *   POST   /app/v1/items/:id      {action}                    → {ok}
 *   POST   /app/v1/shares         ShareCreate                 → {share: Share}
 *   GET    /app/v1/shares/:id                                 → {share: Share}
 *   POST   /app/v1/study          StudyPush                   → {ok, stored}
 *   PUT    /app/v1/settings       AccountSettings             → {ok}   what holds for the whole account
 *   PUT    /app/v1/live           LiveTokens                  → {ok}   where to send live cards (iPhone)
 *   DELETE /app/v1/live                                       → {ok}
 *
 * The activity log holds tool names, a status and a count. It never holds what
 * an agent asked for or what it was given.
 */
import type { AgentMode, Anchor, DataAccess, Plan, Question, Note, Research, Source } from './records.ts';
import type { StudyEdit } from './edits.ts';
import type { AgentGuide } from './guide.ts';
import type { ReportBlock } from './report.ts';
import type { Widget, WidgetDesign } from './widget.ts';

export interface AccountCreated {
  device_token: string;
  device_id: string;
  user_display: string;
}

/** An agent waiting to be let in, as the approval screen shows it. */
export interface ConnectRequest {
  code: string;
  status: 'pending' | 'approved' | 'denied' | 'finished';
  /** the name the agent gave for itself; not proof of who it is */
  client_name: string;
  /** set only when the agent proved it speaks for this domain */
  client_domain: string | null;
  /** where access will be sent */
  redirect_host: string;
  /** true when that's a program on the computer that asked */
  loopback: boolean;
  /** "Chrome on Mac · Dallas, US" */
  started_from: string | null;
  /** The page shows one of these. Tapping it is how you approve, so a request someone else started can't be. */
  numbers: number[];
  expires_at: number;
}

export interface ConnectDecision {
  code: string;
  decision: 'approve' | 'deny';
  mode?: AgentMode;
  data_access?: Partial<Record<AccessKey, boolean>>;
  /** needed to approve */
  number?: number;
}

export type AccessKey = Exclude<keyof DataAccess, 'history_window_days'>;
export const ACCESS_KEYS: readonly AccessKey[] = ['current_reading', 'history', 'highlights', 'notes', 'research', 'plans', 'questions', 'shares', 'edits', 'open'];

export interface ConnectedAgent {
  id: string;
  kind: 'oauth' | 'token';
  name: string;
  /** the domain an agent proved it speaks for, when it did */
  domain: string | null;
  mode: AgentMode;
  data_access: DataAccess;
  daily_limit: number | null;
  saves_today: number;
  pending: number;
  created_at: number;
  last_used_at: number | null;
}

export interface AgentPatch {
  name?: string;
  mode?: AgentMode;
  data_access?: Partial<Record<AccessKey, boolean>>;
}

/** The terminal and the desktop app run agents themselves, so they ask for a key to give them. */
export interface AgentAsk {
  name: string;
  mode?: AgentMode;
}
export interface AgentMade {
  agent: ConnectedAgent;
  /** for `Authorization: Bearer` on /mcp. Said once, and only its hash is kept */
  token: string;
}

/** `answered`: it asked for a yes, and has had a yes or a no. A device that kept the line from before works that out with answered() in steps.ts. */
export type ActivityStatus = 'ok' | 'error' | 'consent_needed' | 'access_off' | 'saved' | 'pending_approval' | 'answered' | 'invalid' | 'denied';

export interface ActivityEvent {
  seq: number;
  ts: number;
  agent_id: string;
  tool: string;
  status: ActivityStatus;
  count: number | null;
}

/** Something an agent made or changed, ready to go in the journal on this phone. `at` is when an agent deleted it, when it was one that did. */
export type Change =
  | { rev: number; type: 'note'; id: string; gone: boolean; at?: number; note?: AgentNote }
  | { rev: number; type: 'research'; id: string; gone: boolean; at?: number; research?: AgentResearch }
  | { rev: number; type: 'plan'; id: string; gone: boolean; at?: number; plan?: AgentPlan }
  | { rev: number; type: 'widget'; id: string; gone: boolean; widget?: AgentWidget }
  /** what goes with a plan, by the plan's id: apart from it, because the plan may be one you made */
  | { rev: number; type: 'guide'; id: string; gone: boolean; guide?: AgentGuide }
  | { rev: number; type: 'question'; id: string; gone: boolean; at?: number; question?: Omit<Question, 'deleted_at'> }
  /** a new layout for a note that's there already. `id` is the layout's own; the note is `layout.note_id` */
  | { rev: number; type: 'layout'; id: string; gone: boolean; layout?: NoteLayout }
  /** any other change to what's there already. `id` is the change's own */
  | { rev: number; type: 'edit'; id: string; gone: boolean; edit?: StudyEdit };

type Made = 'id' | 'source' | 'created_at';
/** Set when it's been changed since it was made: this is how it is now, and when that was. */
type Since = { updated_at?: number };
/** `folder` is where the agent put it. It's made on the device when it isn't there yet. The last three are there for a prayer that has been prayed or answered since. */
export type AgentNote = Pick<Note, Made | 'title' | 'body_md' | 'type' | 'anchors' | 'folder' | 'prayed' | 'answered_on' | 'answer'> & Since;
export type AgentResearch = Pick<Research, Made | 'title' | 'summary' | 'body_md' | 'anchors' | 'tags' | 'method' | 'conversation_url' | 'question_id' | 'blocks' | 'replaces'>;
/** `units` only when the agent chose each day's reading. Otherwise they follow from the scope. */
export type AgentPlan = Pick<Plan, Made | 'name' | 'scope' | 'pace' | 'start_date'> & Partial<Pick<Plan, 'units' | 'cursor'>> & Since;
export type AgentWidget = Pick<Widget, Made | 'name' | 'look' | 'blocks' | 'replaces'>;
/** The same words, laid out differently. It goes in only if the note still says what the agent read: `of` is textMark() of that. */
export interface NoteLayout {
  note_id: string;
  of: string;
  /** only for a note that had none */
  title: string | null;
  body_md: string;
  source: Source;
  created_at: number;
}

/** A short mark for a text, the same everywhere, to tell whether two devices have the same words. It isn't for keeping secrets. */
export function textMark(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${text.length.toString(36)}-${(b >>> 0).toString(36)}${(a >>> 0).toString(36)}`;
}

export interface Feed {
  /** newest first */
  activity: ActivityEvent[];
  /** pass this back as `after` */
  seq: number;
  changes: Change[];
  /** pass this back as `changes_after`; more may be waiting when there are 100 */
  rev: number;
  pending: number;
  /** which lines of the log (`seq`) are saves still waiting for a yes */
  waiting: number[];
  /** the newest change to the study from another device; ask for it when it's past what you have */
  sync: number;
  /** What an agent asks to have open, only for a device that said it can (`open=`, with the id of the one it has heard of). Null when there's nothing, or not any more. */
  open?: OpenAsk | null;
}

/** An agent asks the app to go somewhere (open_in_app). Only the newest one is kept, for ten minutes, and the first device to go takes it. */
export interface OpenAsk {
  /** "opn_…" */
  id: string;
  /** who asks */
  agent: string;
  /** "John 15:1–11", or what a note or a plan is called */
  name: string;
  /** one of our links, read the way any link to the app is */
  url: string;
  /** The app may go by itself: this agent doesn't have to ask first, and it only just asked. Otherwise it says who wants to open what, and waits for a tap. */
  go: boolean;
}
/** What a device does with one, said before it does it: it goes by `itself`, it has `asked` them, or they `tapped` Open. */
export interface OpenAnswer {
  id: string;
  how: 'itself' | 'asked' | 'tapped';
}
export interface OpenAnswered {
  ok: true;
  /** it's this device's to open. Not when another has it, and not by itself once that's a while ago */
  yours: boolean;
  /** it's still asked for, so they can be asked */
  still: boolean;
}

/** What holds for the whole account, whichever device or agent it is. */
export interface AccountSettings {
  /** a report goes into the journal when an agent shows it, instead of when you ask for it to be kept */
  keep_reports: boolean;
}

/** Apple's addresses for this phone: one starts a live card on it, the other updates the card that's showing. */
export interface LiveTokens {
  start_token?: string;
  update_token?: string;
}

export interface PendingItem {
  id: string;
  kind: 'research' | 'note' | 'plan' | 'widget' | 'question' | 'question_move' | 'question_answer' | 'edit';
  agent_id: string;
  agent_name: string;
  reason: 'mode' | 'daily_limit' | null;
  title: string;
  /** the text it would save, for reading before you decide */
  body: string | null;
  /** a report's parts, when it is one */
  blocks?: ReportBlock[];
  /** a widget's design, when it is one */
  widget?: WidgetDesign;
  refs: string[];
  /** the folder a note would go in */
  folder?: string;
  created_at: number;
}

export type ItemAction = 'approve' | 'reject';

export const MAX_SHARE_QUESTION = 2000;
export interface ShareCreate {
  /** passages, by reference: the agent reads the text with the Scripture tools */
  anchors: Anchor[];
  translation: string;
  question?: string | null;
  /** a line about the sender's own highlight, only when they chose to include it */
  note?: string | null;
  /** a question on the board this came from */
  question_id?: string | null;
  /** the agent it's meant for; any connected agent can pick it up when null */
  agent_id?: string | null;
}

export interface Share {
  id: string;
  anchors: Anchor[];
  refs: string[];
  translation: string;
  question: string | null;
  note: string | null;
  question_id: string | null;
  agent_id: string | null;
  created_at: number;
  picked_up_at: number | null;
  picked_up_by: { agent_id: string; name: string } | null;
  /** what that agent did after picking it up, oldest first */
  steps: ActivityEvent[];
  /** what it saved in that time */
  saved: Array<{ id: string; kind: PendingItem['kind']; title: string; status: 'saved' | 'pending_approval' }>;
}
/** How long after a pickup an agent's work still counts as an answer to what was sent. */
export const SHARE_WINDOW_MS = 45 * 60 * 1000;

/** Study data goes up only with consent, and hidden notes never do. Without consent, only records with no `data` are taken. */
/** `research` is only ever hidden, shown again or deleted: what an agent saved is already on the server. Of a `widget` or a `guide`, only that one an agent made was deleted. */
export const STUDY_TYPES = ['highlight', 'note', 'question', 'plan', 'read', 'legend', 'research', 'widget', 'guide', 'folders'] as const;
export type StudyType = (typeof STUDY_TYPES)[number];
export interface StudyRecord {
  type: StudyType;
  id: string;
  updated_at: number;
  /** null takes the record down again: hidden from agents, or deleted */
  data: Record<string, unknown> | null;
  /** with null data: it's deleted, not just hidden */
  deleted?: boolean;
  /** and it can't be put back: nothing of it is kept anywhere */
  erased?: boolean;
}
export interface StudyPush {
  records: StudyRecord[];
}
export const MAX_STUDY_BATCH = 100;
