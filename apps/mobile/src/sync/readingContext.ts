/**
 * Live reading context → the user's agents (via the gateway).
 *
 * Shares references only: book, chapter, translation, selected verses, and
 * whether the app is in front. Never verse text, notes or highlights.
 *
 * - Nothing is sent until you've agreed that agents may read your study. A yes
 *   sends the page you're on at once; taking it back stops it, and the gateway
 *   clears what it has.
 * - Navigation/selection changes are debounced (1.2 s) into one update.
 * - While in the foreground a heartbeat refreshes `seen_at` so agents can tell
 *   live from stale. Going to the background sends app_state:'background'.
 * - Offline: the latest state is kept and retried with backoff, and flushed
 *   on foreground / when linking completes. Only the newest state is ever
 *   sent (`seq` strictly increases; the server ignores older ones).
 * - Sharing off: DELETE clears this device's context on the server.
 */
import { AppState, type AppStateStatus } from 'react-native';
import { MAX_SELECTED_VERSES, READING_HEARTBEAT_S, type Anchor, type ReadingContextAck, type ReadingContextUpdate } from '@bible-cli/api-schema';
import { selection } from '@/components/reader/selection';
import { settings, updateSettings } from '@/data/settings';
import { kvGet, kvSet } from '@/data/user';
import { saidYes } from '@/lib/seen';
import { runs } from '@/lib/share';
import { createStore } from '@/lib/store';
import { api, deviceId, deviceLabel, GatewayError, isLinked, linkState, whenConsentChanges, whenLinked } from './gateway';

export type ShareStatus =
  | { state: 'unlinked' } // not linked to an account: nothing leaves the device
  | { state: 'off' } // linked, user turned sharing off
  | { state: 'waiting' } // sharing is on, but you haven't agreed that agents may read your study: nothing leaves the device
  | { state: 'sending' }
  | { state: 'synced'; at: number; ref: string }
  | { state: 'offline'; since: number } // will retry
  | { state: 'error'; message: string };

export const shareStatus = createStore<ShareStatus>({ state: 'unlinked' });

let started = false;
let seq = 0;
let openedAt = Date.now();
let lastKey = '';
let appState: 'foreground' | 'background' = 'foreground';
let debounce: ReturnType<typeof setTimeout> | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let backoff = 0;
let inFlight = false;
let dirty = false;

const BACKOFF_S = [5, 15, 30, 60, 120];

function pageKey(): string {
  const s = settings.get();
  return `${s.position.book}:${s.position.chapter}:${s.translation}`;
}

/** Selected verses of the current chapter as anchors (capped). */
function selectedAnchors(): Anchor[] {
  const { book, chapter } = settings.get().position;
  const lo = book * 1e6 + chapter * 1e3;
  const ids = selection
    .get()
    .verses.filter((v) => v >= lo && v <= lo + 999) // verse 0 = Psalm title
    .slice(0, MAX_SELECTED_VERSES);
  return runs(ids).map(([start, end]) => ({ start, end }));
}

function buildUpdate(): ReadingContextUpdate {
  const s = settings.get();
  const now = Date.now();
  seq = Math.max(seq + 1, now); // strictly increasing, survives restarts (persisted)
  return {
    device_id: deviceId(),
    device_label: deviceLabel(),
    book: s.position.book,
    chapter: s.position.chapter,
    translation: s.translation,
    selected: selectedAnchors(),
    app_state: appState,
    opened_at: openedAt,
    seen_at: now,
    seq,
  };
}

const agreed = () => saidYes(linkState.get(), !!settings.get().consent?.granted);
const canShare = () => isLinked() && settings.get().shareReading && agreed();

function refreshIdleState() {
  const idle = !isLinked() ? 'unlinked' : !settings.get().shareReading ? 'off' : !agreed() ? 'waiting' : null;
  if (idle && shareStatus.get().state !== idle) shareStatus.set({ state: idle });
}

let could = false;
/** Linking, sharing or your yes may have changed: say so, and send the page if it may go now. */
function look() {
  const starts = canShare() && !could;
  could = canShare(); // before sending, which can change a setting and come back here
  refreshIdleState();
  if (starts) void send();
}

async function send(): Promise<void> {
  if (!canShare()) return refreshIdleState();
  if (inFlight) {
    dirty = true; // send again with the newest state when this one returns
    return;
  }
  inFlight = true;
  dirty = false;
  if (retry) clearTimeout(retry);
  const update = buildUpdate();
  void kvSet('readingSeq', seq);
  const cur = shareStatus.get();
  if (cur.state !== 'offline') shareStatus.set({ state: 'sending' });
  try {
    await api<ReadingContextAck>('PUT', '/app/v1/reading-context', update);
    backoff = 0;
    // it may have been turned off, or your yes taken back, while this was on its way
    if (canShare()) shareStatus.set({ state: 'synced', at: Date.now(), ref: `${update.book}:${update.chapter}` });
    else refreshIdleState();
  } catch (e) {
    if (!canShare() || (e instanceof GatewayError && e.status === 401)) {
      refreshIdleState();
    } else if (e instanceof GatewayError && (e.status === null || e.status >= 500)) {
      shareStatus.set({ state: 'offline', since: cur.state === 'offline' ? cur.since : Date.now() });
      const wait = BACKOFF_S[Math.min(backoff++, BACKOFF_S.length - 1)]!;
      retry = setTimeout(() => void send(), wait * 1000);
    } else {
      shareStatus.set({ state: 'error', message: (e as Error).message });
    }
  } finally {
    inFlight = false;
    if (dirty) void send();
  }
}

function schedule(delayMs = 1200) {
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => void send(), delayMs);
}

function startHeartbeat() {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = setInterval(() => {
    if (appState === 'foreground' && canShare()) void send();
  }, READING_HEARTBEAT_S * 1000);
}

/** Turn sharing on/off for this device. Off clears what the server holds. */
export async function setSharing(on: boolean): Promise<void> {
  updateSettings({ shareReading: on });
  if (on || !isLinked()) return look();
  if (debounce) clearTimeout(debounce);
  if (retry) clearTimeout(retry);
  shareStatus.set({ state: 'off' });
  // newest seq: a slower in-flight PUT (older seq) can't turn sharing back on
  seq = Math.max(seq + 1, Date.now());
  void kvSet('readingSeq', seq);
  try {
    await api('DELETE', '/app/v1/reading-context', { seq });
  } catch {
    // offline: remember to clear, and keep retrying while the app is open —
    // agents must not keep seeing a passage after the user turned sharing off
    void kvSet('readingClearPending', true);
    scheduleClearRetry(0);
  }
}

let clearRetry: ReturnType<typeof setTimeout> | null = null;
function scheduleClearRetry(attempt: number) {
  if (clearRetry) clearTimeout(clearRetry);
  const wait = BACKOFF_S[Math.min(attempt, BACKOFF_S.length - 1)]!;
  clearRetry = setTimeout(async () => {
    if (settings.get().shareReading) return; // turned back on meanwhile
    await flushPendingClear();
    if (await kvGet<boolean>('readingClearPending')) scheduleClearRetry(attempt + 1);
  }, wait * 1000);
}

async function flushPendingClear() {
  if (!isLinked() || settings.get().shareReading) return;
  if (!(await kvGet<boolean>('readingClearPending'))) return;
  try {
    seq = Math.max(seq + 1, Date.now());
    void kvSet('readingSeq', seq);
    await api('DELETE', '/app/v1/reading-context', { seq });
    void kvSet('readingClearPending', false);
  } catch {
    /* still offline */
  }
}

/** Start publishing. Call once after settings + link state are loaded. */
export async function startReadingContext(): Promise<void> {
  if (started) return;
  started = true;
  seq = (await kvGet<number>('readingSeq')) ?? 0;
  lastKey = pageKey();
  look();

  // navigation / translation / sharing toggles
  settings.subscribe(() => {
    look();
    const key = pageKey();
    if (key !== lastKey) {
      lastKey = key;
      openedAt = Date.now();
      schedule();
    }
  });
  // verse selection (debounced: tapping several verses sends once)
  let lastSel = '';
  selection.subscribe(() => {
    const sel = selection.get().verses.join(',');
    if (sel !== lastSel) {
      lastSel = sel;
      schedule(1500);
    }
  });
  AppState.addEventListener('change', (s: AppStateStatus) => {
    const next = s === 'active' ? 'foreground' : 'background';
    if (next === appState) return;
    appState = next;
    if (next === 'foreground') {
      void flushPendingClear();
      schedule(300);
      startHeartbeat();
    } else {
      if (heartbeat) clearInterval(heartbeat);
      void send(); // tell agents the user left the app
    }
  });
  linkState.subscribe(look);
  whenLinked(() => void send());
  // a page sent before the gateway had heard your yes wasn't kept
  whenConsentChanges(() => void send());
  startHeartbeat();
  void flushPendingClear();
}

/** For the UI: "John 15" style label of what is currently being shared. */
export function currentShareSummary(): { book: number; chapter: number; translation: string; selected: number } {
  const s = settings.get();
  return { book: s.position.book, chapter: s.position.chapter, translation: s.translation, selected: selectedAnchors().reduce((n, a) => n + (a.end - a.start + 1), 0) };
}
