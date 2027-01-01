/**
 * Keeps the gateway's copy of your study in step, so agents answer from what
 * you actually marked and wrote. Nothing you wrote goes up unless you agreed to
 * it, this phone has an account, and an agent is connected to read it. What an
 * agent saved and you've since hidden or deleted is always taken down.
 */
import { AppState } from 'react-native';
import type { StudyRecord } from '@bible-cli/api-schema';
import { batches, collectStudy, collectTakedowns, kvGet, kvSet, sentUpTo } from '@/data/user';
import { revisions } from '@/lib/store';
import { agentsStore } from './agents';
import { agreed } from './devices';
import { api, GatewayError, isLinked, whenConsentChanges, whenLinked, whenUnlinked } from './gateway';

const TOPICS = ['highlights', 'legend', 'notes', 'questions', 'plans', 'history', 'research', 'widgets'];
const SETTLE_MS = 4000;

let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;

async function send(records: StudyRecord[]): Promise<void> {
  try {
    await api('POST', '/app/v1/study', { records });
  } catch (e) {
    if (!(e instanceof GatewayError) || e.status !== 400) throw e;
    // one record it won't take must not hold up the rest
    if (records.length === 1) return;
    for (const r of records) await send([r]);
  }
}

async function push(all: boolean): Promise<void> {
  const now = Date.now();
  const mark = all ? 'studySince' : 'takedownsSince';
  const last = (await kvGet<number | null>(mark)) ?? null;
  // a clock that was set back would otherwise hide every edit until it caught up
  const since = last !== null && last > now ? 0 : last;
  const records = await (all ? collectStudy(since, now) : collectTakedowns(since ?? 0));
  for (const b of batches(records)) await send(b);
  await sentUpTo(mark, last, now);
}

/** Sends what changed. `first` skips the check for a connected agent, for the moment you're approving one. */
export async function pushStudy({ first = false } = {}): Promise<void> {
  if (!isLinked()) return;
  const all = agreed() && (first || !!agentsStore.get().agents?.length);
  if (running) {
    again = true;
    return running;
  }
  running = push(all)
    .catch(() => undefined) // offline or refused: the mark hasn't moved, so the next try sends the same things
    .finally(() => {
      running = null;
      if (again) {
        again = false;
        schedule();
      }
    });
  return running;
}

function schedule(ms = SETTLE_MS) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void pushStudy(), ms);
}

/** Sends everything again: after a backup is restored, records can arrive with old dates. */
export async function resendStudy(): Promise<void> {
  if ((await kvGet<number | null>('studySince')) != null) await kvSet('studySince', 0);
  schedule();
}

let started = false;
export function startStudy(): void {
  if (started) return;
  started = true;
  let seen = '';
  const key = () => TOPICS.map((t) => revisions.get()[t] ?? 0).join();
  seen = key();
  revisions.subscribe(() => {
    const k = key();
    if (k === seen) return;
    seen = k;
    schedule();
  });
  let had = 0;
  agentsStore.subscribe(() => {
    const n = agentsStore.get().agents?.length ?? 0;
    if (n > had) schedule(300);
    had = n;
  });
  AppState.addEventListener('change', (s) => {
    if (s === 'active') schedule(1500);
  });
  // a new account, or consent given again, starts with nothing up there
  const afresh = () => void kvSet('studySince', null).then(() => schedule(300));
  whenLinked(afresh);
  whenUnlinked(() => void kvSet('studySince', null));
  whenConsentChanges(afresh);
  schedule(1500);
}
