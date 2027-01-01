/**
 * The live card on an iPhone's lock screen while an agent works: which one, its
 * latest step, and how many it has taken.
 *
 * A run is a stretch of work with no long pause in it. We never hear that an
 * agent has finished, only that it's gone quiet, so a run is over after
 * QUIET_MS. One lookup isn't worth a card: it starts at the second step, or at
 * once when something is saved or waits for an OK.
 *
 * Steps come in through `step`, which only writes down what's new and sets the
 * alarm. The alarm does the sending, so a slow answer from Apple never holds up
 * an agent, and twenty quick steps become a few updates.
 *
 * What's sent passes through Apple: the agent's name, a step like "Searched by
 * grammar", and counts. Never what was asked for, or found.
 */
import { AGENT_CARD, agentApp, agentInitials, didWhat, saves, type AgentCard, type LiveTokens } from '@bible-cli/api-schema';
import { push, pushReady } from './apns.ts';
import type { Env } from './env.ts';

export const QUIET_MS = 150_000;
/** Between one update and the next. */
export const GAP_MS = 3_000;
/** How long a finished card stays when it has something to tell you. */
const LINGER_MS = 5 * 60_000;

export const LIVE_SCHEMA = `
CREATE TABLE IF NOT EXISTS live (
  device_id TEXT PRIMARY KEY,         -- a phone that wants live cards
  start_token TEXT,                   -- Apple's address for starting a card on it
  update_token TEXT,                  -- Apple's address for the card that's on it now
  sandbox INTEGER NOT NULL DEFAULT 0, -- a test build
  card TEXT,                          -- the run its card is about
  sent INTEGER NOT NULL DEFAULT 0     -- how much of that run it has been told (Run.rev)
);
`;

/** What one agent has done in a run. */
interface Work {
  name: string;
  steps: number;
  /** its latest step, in words */
  says: string;
  /** Run.rev at that step, so the latest is the highest */
  rev: number;
}

export interface Run {
  id: string;
  agents: Record<string, Work>;
  /** the last thing saved, and who saved it */
  saved: { agent: string; says: string } | null;
  /** what waits for an OK, by its id in `items` */
  asked: Array<{ item: string; agent: string; says: string }>;
  lastAt: number;
  sentAt: number;
  /** goes up with every change */
  rev: number;
  over: boolean;
}

export interface Phone {
  device_id: string;
  start_token: string | null;
  update_token: string | null;
  sandbox: number;
  card: string | null;
  sent: number;
  [k: string]: SqlStorageValue;
}

export interface Step {
  agent: string;
  name: string;
  tool: string;
  status: string;
  count: number | null;
  /** what it asked to save, when that waits for an OK */
  item?: string | undefined;
  at: number;
}

export function step(run: Run | null, e: Step): Run {
  const event = { tool: e.tool, status: e.status as never, count: e.count };
  const did = didWhat(event);
  const on = run && !run.over && e.at - run.lastAt < QUIET_MS ? run : null;
  const pending = e.status === 'pending_approval';
  const rev = (on?.rev ?? 0) + 1;
  const work: Work = {
    name: e.name.slice(0, 40),
    steps: (on?.agents[e.agent]?.steps ?? 0) + 1,
    // why it stopped says more than what it tried
    says: did.stopped && did.more ? did.more : did.says,
    rev,
  };
  return {
    id: on?.id ?? String(e.at),
    agents: { ...on?.agents, [e.agent]: work },
    saved: saves(event) && !pending ? { agent: e.agent, says: did.says } : (on?.saved ?? null),
    asked: [...(on?.asked ?? []), ...(pending && e.item ? [{ item: e.item, agent: e.agent, says: did.says }] : [])],
    lastAt: e.at,
    sentAt: on?.sentAt ?? 0,
    rev,
    over: false,
  };
}

const NOT_SAVED = 'Not saved';
/** One of the things it asked to save was decided. The rest still wait. */
export function decided(run: Run, item: string, saved: boolean): Run {
  const ask = run.asked.find((a) => a.item === item);
  if (!ask) return run;
  const work = run.agents[ask.agent]!;
  // only while that's still the latest thing it did
  const says = saved ? (work.says === NOT_SAVED ? ask.says : work.says) : work.says === ask.says ? NOT_SAVED : work.says;
  return {
    ...run,
    asked: run.asked.filter((a) => a !== ask),
    saved: saved ? { agent: ask.agent, says: ask.says } : run.saved,
    agents: { ...run.agents, [ask.agent]: { ...work, says } },
    rev: run.rev + 1,
  };
}

/** An agent was disconnected: the run goes on without it, or is over. */
export function without(run: Run, agent: string): Run {
  const { [agent]: gone, ...others } = run.agents;
  if (!gone) return run;
  const last = !Object.keys(others).length;
  return {
    ...run,
    agents: last ? run.agents : others,
    saved: run.saved?.agent === agent ? null : run.saved,
    asked: run.asked.filter((a) => a.agent !== agent),
    rev: run.rev + 1,
    over: run.over || last,
  };
}

export const quiet = (run: Run, now: number): boolean => run.over || now - run.lastAt >= QUIET_MS;

/** One card for all of them: whoever waits for you, or else whoever took the latest step. Once it's quiet, whoever saved something. */
export function cardOf(run: Run, now: number): AgentCard {
  const done = quiet(run, now);
  const ask = run.asked.at(-1);
  const saved = done ? run.saved : null;
  const latest = Object.values(run.agents).reduce((a, b) => (b.rev > a.rev ? b : a));
  const work = run.agents[(ask ?? saved)?.agent ?? ''] ?? latest;
  return {
    name: work.name,
    app: agentApp(work.name),
    initials: agentInitials(work.name),
    says: ask ? 'Waiting for your OK' : (saved?.says ?? work.says),
    steps: work.steps,
    state: ask ? 'waiting' : done ? 'done' : 'working',
  };
}

export type Send = { phone: Phone; event: 'start' | 'update' | 'end' };

/** What each phone should be told now. */
export function due(run: Run, phones: readonly Phone[], now: number): Send[] {
  const over = quiet(run, now);
  const worth = Object.values(run.agents).reduce((n, a) => n + a.steps, 0) > 1 || !!run.saved || run.asked.length > 0;
  return phones.flatMap((phone): Send[] => {
    const mine = phone.card === run.id;
    const out: Send[] = [];
    // a card with nothing going on behind it, or left over from an earlier run
    if (phone.update_token && (over || !mine)) out.push({ phone, event: 'end' });
    if (over) return out;
    if (!mine && worth && phone.start_token) out.push({ phone, event: 'start' });
    if (mine && phone.update_token && phone.sent < run.rev) out.push({ phone, event: 'update' });
    return out;
  });
}

/** When to look again: soon if there's something to send, or else when it will have gone quiet. */
export function nextLook(run: Run, phones: readonly Phone[], now: number): number | null {
  if (due(run, phones, now).length) return Math.max(now, run.sentAt + GAP_MS);
  return quiet(run, now) || !phones.length ? null : run.lastAt + QUIET_MS;
}

export function payload(run: Run, event: Send['event'], now: number): object {
  const s = (ms: number) => Math.floor(ms / 1000);
  const card = cardOf(run, now);
  const lingers = !!run.saved || run.asked.length > 0;
  return {
    aps: {
      timestamp: s(now),
      event,
      'content-state': { name: AGENT_CARD, props: JSON.stringify(card) },
      ...(event === 'end'
        ? { 'dismissal-date': s(quiet(run, now) && lingers ? now + LINGER_MS : now - 1000) }
        : { 'stale-date': s(run.lastAt + QUIET_MS + 60_000) }),
      ...(event === 'start' && {
        'attributes-type': 'LiveActivityAttributes',
        attributes: { url: 'biblecli://agents' },
        'input-push-token': 1,
        alert: { title: `${card.name} is at work`, body: card.says },
      }),
    },
  };
}

const APNS_TOKEN = /^[0-9a-f]{32,400}$/i;
/** The body of PUT /app/v1/live, or null when it isn't one. */
export function validateLive(body: unknown): LiveTokens | null {
  if (!body || typeof body !== 'object') return null;
  const { start_token, update_token } = body as Record<string, unknown>;
  const good = (t: unknown): t is string | undefined => t === undefined || (typeof t === 'string' && APNS_TOKEN.test(t));
  if (!good(start_token) || !good(update_token) || (!start_token && !update_token)) return null;
  return { ...(start_token && { start_token }), ...(update_token && { update_token }) };
}

export class Live {
  constructor(
    private sql: SqlStorage,
    private env: Env,
    private setAlarm: (at: number) => void,
  ) {}

  private phones = (): Phone[] => this.sql.exec<Phone>('SELECT * FROM live').toArray();

  private get run(): Run | null {
    const row = this.sql.exec<{ value: string }>("SELECT value FROM settings WHERE key = 'live_run'").toArray()[0];
    return row ? (JSON.parse(row.value) as Run) : null;
  }
  private set run(run: Run) {
    this.sql.exec("INSERT INTO settings (key, value) VALUES ('live_run', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(run));
  }

  private look(run: Run): void {
    const at = nextLook(run, this.phones(), Date.now());
    if (at !== null) this.setAlarm(at);
  }

  /** When it next has something to do, if it does. */
  next(): number | null {
    const run = pushReady(this.env) ? this.run : null;
    return run && nextLook(run, this.phones(), Date.now());
  }

  /** An agent did something. */
  step(e: Omit<Step, 'name' | 'at'>): void {
    if (!pushReady(this.env) || !this.phones().length) return;
    const name = this.sql.exec<{ display_name: string }>('SELECT display_name FROM agents WHERE id = ?', e.agent).toArray()[0]?.display_name;
    if (!name) return;
    const run = step(this.run, { ...e, name, at: Date.now() });
    this.run = run;
    this.look(run);
  }

  private became(next: Run, run: Run): void {
    if (next === run) return;
    this.run = next;
    this.look(next);
  }

  /** Something that waited for an OK may have been decided, or be gone. `items` knows. */
  settle(): void {
    const run = this.run;
    if (!run || quiet(run, Date.now())) return;
    const next = run.asked.reduce((r, { item }) => {
      const status = this.sql.exec<{ status: string }>('SELECT status FROM items WHERE id = ?', item).toArray()[0]?.status;
      return status === 'pending_approval' ? r : decided(r, item, !!status);
    }, run);
    this.became(next, run);
  }

  /** The agent was disconnected. */
  stop(agent: string): void {
    const run = this.run;
    if (run && !run.over) this.became(without(run, agent), run);
  }

  /** A phone wants cards, or its card has an address now. */
  register(deviceId: string, t: LiveTokens): void {
    if (!pushReady(this.env)) return;
    this.sql.exec(
      `INSERT INTO live (device_id, start_token, update_token) VALUES (?, ?, ?)
       ON CONFLICT(device_id) DO UPDATE SET start_token = COALESCE(excluded.start_token, start_token), update_token = COALESCE(excluded.update_token, update_token)`,
      deviceId, t.start_token ?? null, t.update_token ?? null,
    );
    // the card may have been opened a few steps ago
    const run = this.run;
    if (run && t.update_token) this.look(run);
  }

  forget(deviceId: string): void {
    this.sql.exec('DELETE FROM live WHERE device_id = ?', deviceId);
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    let run = this.run;
    if (!run || !pushReady(this.env)) return;
    const sends = due(run, this.phones(), now);
    // Written down before anything is sent: a step can come in while Apple is answering.
    run = { ...run, over: quiet(run, now), sentAt: sends.length ? now : run.sentAt };
    this.run = run;
    for (const { phone, event } of sends) {
      if (event === 'end') this.sql.exec('UPDATE live SET update_token = NULL, card = NULL WHERE device_id = ?', phone.device_id);
      else if (event === 'start') this.sql.exec('UPDATE live SET card = ?, sent = ? WHERE device_id = ?', run.id, run.rev, phone.device_id);
      else this.sql.exec('UPDATE live SET sent = ? WHERE device_id = ?', run.rev, phone.device_id);
    }
    this.look(run);
    await Promise.all(sends.map((s) => this.send(run, s, now)));
  }

  private async send(run: Run, { phone, event }: Send, now: number): Promise<void> {
    const column = event === 'start' ? 'start_token' : 'update_token';
    const to = phone[column]!;
    const r = await push(this.env, { to, sandbox: phone.sandbox === 1, priority: event === 'update' && !run.asked.length ? 5 : 10, body: payload(run, event, now) }, now);
    if (r.ok) {
      if (r.sandbox !== (phone.sandbox === 1)) this.sql.exec('UPDATE live SET sandbox = ? WHERE device_id = ?', r.sandbox ? 1 : 0, phone.device_id);
      return;
    }
    console.warn(`live card ${event}: ${r.reason}`);
    if (r.gone) this.sql.exec(`UPDATE live SET ${column} = NULL WHERE device_id = ? AND ${column} = ?`, phone.device_id, to);
    // it never opened, so the next step may try again
    if (event === 'start') this.sql.exec('UPDATE live SET card = NULL WHERE device_id = ? AND card = ? AND update_token IS NULL', phone.device_id, run.id);
  }
}
