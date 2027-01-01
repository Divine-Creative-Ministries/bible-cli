/**
 * Your connected agents: who they are, what they may do, what they did, and
 * what they saved. The gateway's log holds tool names and counts, never what
 * was asked or answered, so that's all there is to show.
 *
 * While the app is in front and there's an agent or another device to hear from,
 * one request waits at the gateway for news (`useAgentFeed`). Otherwise the app
 * catches up when it comes to the front and every couple of minutes after that.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { answered, type ActivityEvent, type AgentPatch, type ConnectDecision, type ConnectedAgent, type ConnectRequest, type Feed, type ItemAction, type OpenAnswer, type OpenAnswered, type OpenAsk, type PendingItem } from '@bible-cli/api-schema';
import { feedPlace, kvSet, takeChanges, type Arrival } from '@/data/user';
import { createStore, useStore } from '@/lib/store';
import { studySync, syncedTo, syncStudy } from './devices';
import { api, GatewayError, isLinked, whenLinked, whenUnlinked } from './gateway';

export interface AgentsState {
  /** null until the gateway has answered once */
  agents: ConnectedAgent[] | null;
  /** newest first */
  activity: ActivityEvent[];
  /** saves waiting for a yes */
  pending: number;
  /** the log has been read at least once, so an empty one means nothing has happened */
  caughtUp: boolean;
  /** the last try couldn't reach the gateway */
  offline: boolean;
}
const EMPTY: AgentsState = { agents: null, activity: [], pending: 0, caughtUp: false, offline: false };
export const agentsStore = createStore<AgentsState>(EMPTY);
const patch = (p: Partial<AgentsState>) => agentsStore.set((s) => ({ ...s, ...p }));

/** Something an agent just saved, shown for a few seconds wherever you are in the app. */
export const news = createStore<Arrival | null>(null);
/** What an agent asks to have open, until it is or it's too late (components/Opening.tsx). */
export const asked = createStore<OpenAsk | null>(null);
/** the last one the gateway told of */
let heardOf = '';
/** What this phone does with it. */
export const answerOpening = (id: string, how: OpenAnswer['how']) => api<OpenAnswered>('POST', '/app/v1/opening', { id, how } satisfies OpenAnswer);

/** older than this and it's part of the journal, not news */
const NEWS_MS = 10 * 60_000;
const ACTIVITY_KEPT = 300;
const EVERY_MS = 120_000;

let seq = 0;

export async function loadAgents(): Promise<void> {
  if (!isLinked()) return;
  const { agents } = await api<{ agents: ConnectedAgent[] }>('GET', '/app/v1/agents');
  patch({ agents, offline: false });
}

let pulling: Promise<void> | null = null;
let stop: AbortController | null = null;

/** One round of the feed. `wait` is how long the gateway may hold it for news, in seconds. */
async function pull(wait: number): Promise<void> {
  let rev = await feedPlace();
  for (;;) {
    const synced = await syncedTo();
    const f = await api<Feed>('GET', `/app/v1/feed?after=${seq}&changes_after=${rev}${synced === null ? '' : `&sync_after=${synced}`}${AppState.currentState === 'active' ? `&open=${heardOf}` : ''}&wait=${wait}`, undefined, { signal: stop?.signal });
    const others = synced !== null && f.sync > synced;
    const made = await takeChanges(f.changes, others ? syncStudy : null);
    if (others) await syncStudy();
    rev = f.rev;
    await kvSet('feedAt', rev);
    seq = Math.max(seq, f.seq);
    if (f.open !== undefined && (f.open?.id ?? '') !== heardOf && AppState.currentState === 'active') {
      heardOf = f.open?.id ?? '';
      asked.set(f.open);
    }
    const known = agentsStore.get();
    const activity = f.activity.length ? [...f.activity, ...known.activity.filter((a) => !f.activity.some((b) => b.seq === a.seq))].slice(0, ACTIVITY_KEPT) : known.activity;
    patch({ activity: answered(activity, f.waiting), pending: f.pending, offline: false });
    const latest = made.filter((n) => Date.now() - n.at < NEWS_MS).pop();
    // it's for someone looking at the app: a phone in a pocket shouldn't buzz
    if (latest && AppState.currentState === 'active') news.set(latest);
    // last used, saves today, or an agent that just finished signing in
    if (f.activity.length || !known.agents) await loadAgents();
    if (f.changes.length < 100) return patch({ caughtUp: true });
    wait = 0;
  }
}

function round(wait: number): Promise<void> {
  if (!isLinked()) return Promise.resolve();
  pulling ??= (() => {
    stop = new AbortController();
    return pull(wait)
      .catch((e) => {
        if (stop?.signal.aborted) return;
        patch({ offline: !(e instanceof GatewayError) || e.status === null || e.status >= 500 });
        throw e;
      })
      .finally(() => (pulling = null));
  })();
  return pulling;
}

/** Whatever happened since last time. Never throws: with no connection, what's here stays. */
export async function catchUp(): Promise<void> {
  // a request that's waiting for news would answer too late to be useful now
  if (pulling && watching) return;
  await round(0).catch(() => undefined);
}

/** Whatever agents have saved, here on this phone. Throws when it couldn't be asked for. */
export async function takeSaves(): Promise<void> {
  // held open for news, it has had everything up to now
  if (pulling && watching && agentsStore.get().caughtUp) return;
  await round(0);
  if (!agentsStore.get().caughtUp) throw new GatewayError('Not everything has come down yet', null);
}

let watching = 0;
let looping = false;
async function loop() {
  if (looping) return;
  looping = true;
  let fails = 0;
  let first = true;
  while (watching > 0 && isLinked() && AppState.currentState === 'active') {
    try {
      await round(first ? 0 : 25);
      first = false;
      fails = 0;
    } catch {
      await new Promise((r) => setTimeout(r, Math.min(30, 3 * 2 ** fails++) * 1000));
    }
  }
  looping = false;
}

/** Keeps agent activity live while a screen that shows it is in front, even when there's no agent yet. */
export function useAgentFeed(active = true): void {
  useEffect(() => {
    if (!active) return;
    watching++;
    void loop();
    return () => {
      watching--;
      if (!watching) stop?.abort();
    };
  }, [active]);
}

/** The same for the whole app, when an agent or another device of yours could change your study, or ask to have something open. */
export function useStudyFeed(): void {
  const agents = useStore(agentsStore, (s) => !!s.agents?.length);
  const others = useStore(studySync, (s) => s.on);
  useAgentFeed(agents || others);
}

let started = false;
export function startAgents(): void {
  if (started) return;
  started = true;
  const forgetAsked = () => {
    heardOf = '';
    asked.set(null);
  };
  const fresh = () => {
    seq = 0;
    agentsStore.set(EMPTY);
    forgetAsked();
  };
  const load = () => void loadAgents().catch(() => patch({ offline: true })).then(catchUp);
  whenUnlinked(() => {
    fresh();
    void kvSet('feedAt', 0);
    void kvSet('recentShares', []);
  });
  whenLinked(() => {
    fresh();
    void kvSet('feedAt', 0).then(load);
  });
  AppState.addEventListener('change', (s) => {
    if (s === 'background') {
      // what it's waiting to hear would come too late, and whether the app may still go somewhere by itself is asked again when you're back
      stop?.abort();
      forgetAsked();
    }
    if (s !== 'active') return;
    void catchUp();
    if (watching) void loop();
  });
  setInterval(() => {
    // with no agent and no other device there's nothing to hear about
    if (AppState.currentState === 'active' && (agentsStore.get().agents?.length || studySync.get().on)) void catchUp();
  }, EVERY_MS);
  if (isLinked()) load();
}

// ------------------------------------------------------------------- changing them

export async function patchAgent(id: string, p: AgentPatch): Promise<void> {
  const before = agentsStore.get().agents;
  const swap = (a: ConnectedAgent) => patch({ agents: agentsStore.get().agents?.map((x) => (x.id === id ? a : x)) ?? null });
  const mine = before?.find((a) => a.id === id);
  // the switch moves under the thumb, and moves back if the gateway says no
  if (mine) swap({ ...mine, ...p, data_access: { ...mine.data_access, ...p.data_access } });
  try {
    swap((await api<{ agent: ConnectedAgent }>('PATCH', `/app/v1/agents/${id}`, p)).agent);
  } catch (e) {
    if (mine) swap(mine);
    throw e;
  }
}

export async function disconnectAgent(id: string): Promise<void> {
  await api('DELETE', `/app/v1/agents/${id}`);
  patch({ agents: agentsStore.get().agents?.filter((a) => a.id !== id) ?? null });
}

export const agentCalled = (id: string | null | undefined): ConnectedAgent | null => agentsStore.get().agents?.find((a) => a.id === id) ?? null;

// ------------------------------------------------------------- letting one in

export { tidyCode } from '@bible-cli/study';
export const loadRequest = (code: string) => api<ConnectRequest>('GET', `/app/v1/connect?code=${encodeURIComponent(code)}`);
export const decide = (d: ConnectDecision) => api('POST', '/app/v1/connect', d);

const FINISH_MS = 2 * 60_000;
/** After your yes, the browser it was asked from still has to finish. Looks until the agent is really in, so what it saves first is heard about too. */
export async function awaitAgent(): Promise<void> {
  const had = new Set(agentsStore.get().agents?.map((a) => a.id));
  for (const until = Date.now() + FINISH_MS; Date.now() < until; await new Promise((r) => setTimeout(r, 3000))) {
    await loadAgents().catch(() => undefined);
    if (agentsStore.get().agents?.some((a) => !had.has(a.id))) return void catchUp();
  }
}

// ------------------------------------------------------------- saves that wait for you

export const loadPending = async () => (await api<{ items: PendingItem[] }>('GET', '/app/v1/pending')).items;
export async function act(id: string, action: ItemAction): Promise<void> {
  await api('POST', `/app/v1/items/${id}`, { action });
  patch({ pending: Math.max(0, agentsStore.get().pending - 1) });
  void catchUp();
}
