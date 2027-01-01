/**
 * App ⇄ gateway client (contract: @bible-cli/api-schema sync.ts and app.ts).
 *
 * The phone is the key. Saving your study, or connecting your first agent, makes
 * a private account that says nothing about who you are, and this phone holds the
 * only way in. A login is one more way in, for whoever adds one (logins.ts).
 *
 * The device token (bcli_dev_…) lives in the OS keychain/keystore via
 * expo-secure-store — never in SQLite, never in exports, never sent to agents.
 */
import { AppState, Platform } from 'react-native';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import type { AccountCreated, AccountSettings, ConsentUpdate, DeviceStatus, KeyCopy, LinkAsk, LinkPoll, LinkStart, LoginResult } from '@bible-cli/api-schema';
import { createStore } from '@/lib/store';
import { CONSENT_TEXT_VERSION, settings, updateSettings } from '@/data/settings';
import { backAgain, kvGet, kvSet, leftStudy, newPair, settleStudy, ulid } from '@/data/user';

/** Dev: local `wrangler dev` (Android emulator reaches the host at 10.0.2.2). */
export const GATEWAY_URL =
  process.env.EXPO_PUBLIC_GATEWAY_URL ?? (!__DEV__ ? 'https://my.biblecli.org' : Platform.OS === 'android' ? 'http://10.0.2.2:8787' : 'http://localhost:8787');
/** The one address every AI app connects to. */
export const MCP_URL = `${GATEWAY_URL}/mcp`;

const TOKEN_KEY = 'bible-cli.device-token';
/** Accounts this phone has moved on from and couldn't tell yet. */
const LEAVING_KEY = 'bible-cli.leaving';

export type LinkState =
  | { status: 'unknown' }
  | { status: 'unlinked'; error?: string }
  | { status: 'linking'; code: string }
  /** `owner`: this phone can approve agents. `consent`: agents may read study data. `others`: devices besides this one that can run the account. `live`: the gateway can send live cards. `agreedTo`: the wording agreed to, on whichever device it was. `keepReports`: a report an agent shows is saved by itself. `logins`: how many ways in there are besides a device. `studyKey`: which key the saved study is locked with. `recoveryAt`: when a recovery code was made for it. `keyCopy`: whether logging in is all it takes to open it. All null until the gateway says. */
  | {
      status: 'linked';
      userDisplay: string;
      owner: boolean | null;
      consent: boolean | null;
      others: number | null;
      live: boolean | null;
      agreedTo: string | null;
      keepReports: boolean | null;
      logins: number | null;
      studyKey: string | null;
      recoveryAt: number | null;
      keyCopy: KeyCopy | null;
    };

const UNHEARD = { consent: null, others: null, live: null, agreedTo: null, keepReports: null, logins: null, studyKey: null, recoveryAt: null, keyCopy: null };

export const linkState = createStore<LinkState>({ status: 'unknown' });
/** Consent was withdrawn here and the gateway hasn't been told: until it is, agents can still read the copy it has. */
export const withdrawing = createStore(false);

let token: string | null = null;

export function deviceId(): string {
  let id = settings.get().deviceId;
  if (!id) {
    id = `dev_${ulid()}`;
    updateSettings({ deviceId: id });
  }
  return id;
}

export function deviceLabel(): string {
  return (Device.modelName ?? (Platform.OS === 'ios' ? 'iPhone' : 'Android phone')).slice(0, 40);
}

export class GatewayError extends Error {
  constructor(
    message: string,
    readonly status: number | null, // null = network/offline
    /** the gateway's own word for it, e.g. "wrong_number" */
    readonly code: string | null = null,
  ) {
    super(message);
  }
}

export const OFFLINE = 'Can’t reach Bible CLI right now. Check your connection.';
/** What to tell someone when a call fails. */
export const trouble = (e: unknown): string => (e instanceof GatewayError && e.status !== null ? e.message : OFFLINE);

/** how many codes are out for another device to let this phone in with */
let beingLetIn = 0;
export async function api<T>(method: string, path: string, body?: unknown, { auth = true, signal }: { auth?: boolean; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const used = auth ? token : null;
  if (auth) {
    if (!used) throw new GatewayError('This device is not linked', 401);
    headers.Authorization = `Bearer ${used}`;
  }
  let res: Response;
  try {
    res = await fetch(`${GATEWAY_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal });
  } catch (e) {
    throw new GatewayError(e instanceof Error ? e.message : 'Network error', null);
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string; error_description?: string; message?: string }) | null;
  if (!res.ok) {
    // only while it's still the one that was refused: this phone may have logged in again since it was sent
    // and not while it's being let in for the key: that ends the token it had, and the new one may still be on its way
    if (res.status === 401 && used && token === used && !beingLetIn) await forgetToken('signed out', 'This phone was signed out from another device. Your study is still on it.');
    // /app/v1 errors carry a human-readable `message`; OAuth-style ones `error_description`
    throw new GatewayError(data?.message ?? data?.error_description ?? data?.error ?? `HTTP ${res.status}`, res.status, data?.error ?? null);
  }
  return data as T;
}

/** How this phone came to be off its account. `erased`: there's no account any more. */
export type Parting = 'erased' | 'left' | 'signed out';

async function forgetToken(how: Parting, reason?: string) {
  const name = settings.get().linkedAs;
  token = null;
  updateSettings({ linkedAs: null });
  withdrawing.set(false);
  await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => undefined);
  linkState.set({ status: 'unlinked', error: reason });
  // waited for, so nothing they clear away belongs to an account joined straight after
  await Promise.all([...onUnlinked].map((f) => f(how, name)));
}

async function keepToken(t: string, userDisplay: string, owner: boolean | null) {
  token = t;
  await SecureStore.setItemAsync(TOKEN_KEY, t, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
  updateSettings({ linkedAs: userDisplay });
  linkState.set({ status: 'linked', userDisplay, owner, ...UNHEARD });
  await syncConsent();
  onLinked.forEach((f) => f());
}

/**
 * Somebody else may be logging in than whoever used this phone before. What was
 * in another account is put away before this one is on it (packages/study,
 * aside.ts), and so is their yes to agents: that one was for their own study.
 */
async function changeHands(name: string): Promise<void> {
  for (const f of onComing) await f();
  if (await settleStudy({ name, key_id: null })) await noYesYet();
}
const noYesYet = async () => {
  updateSettings({ consent: null, heard: null });
  await kvSet('consentGrantPending', false);
};
/**
 * Somebody logged out here, and the account this phone is on now was made on it
 * since. What they left is theirs, so it's put away before anything here goes
 * up, or an agent may read it. True when something was.
 */
export async function leaveOutWhatWasLeft(): Promise<boolean> {
  const { linkedAs } = settings.get();
  if (!token || !linkedAs || !(await leftStudy())) return false;
  await changeHands(linkedAs);
  return true;
}

/** When the account was last asked how things stand. */
let heardAt = 0;
/** Reads this phone's standing and the consent on record. */
export async function refreshStatus(): Promise<void> {
  // a no that hasn't reached the gateway is still a no here, whatever is on record there
  if (await kvGet<boolean>('consentWithdrawPending')) await syncConsent();
  const asked = token;
  const s = await api<DeviceStatus>('GET', '/app/v1/status');
  const consent = s.consent && !(await kvGet<boolean>('consentWithdrawPending'));
  // it's about an account this phone has moved on from
  if (token !== asked) return refreshStatus();
  heardAt = Date.now();
  updateSettings({ linkedAs: s.user_display });
  await backAgain({ name: s.user_display, key_id: s.study_key ?? null });
  linkState.set({ status: 'linked', userDisplay: s.user_display, owner: s.owner, consent, others: s.other_phones, live: s.live, agreedTo: consent ? (s.consent_text ?? 'earlier') : null, keepReports: s.keep_reports ?? null, logins: s.logins ?? null, studyKey: s.study_key ?? null, recoveryAt: s.recovery_at ?? null, keyCopy: s.key_copy ?? null });
  onStatus.forEach((f) => f(s));
  // withdrawn somewhere else: this phone stops sending too
  if (!s.consent && settings.get().consent?.granted && !(await kvGet<boolean>('consentGrantPending'))) updateSettings({ consent: null });
}

let making: Promise<void> | null = null;
/** The private account agents connect to. Made the first time it's needed, and never asks who you are. */
export function ensureAccount(): Promise<void> {
  if (token) return Promise.resolve();
  making ??= (async () => {
    // straight after launch the saved token may not have been read yet
    if (linkState.get().status === 'unknown') token = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
    if (token) return;
    cancelLink();
    const a = await api<AccountCreated>('POST', '/app/v1/account', { device_id: deviceId(), device_label: deviceLabel() }, { auth: false });
    // a new account starts at no, so a yes given here, perhaps to an earlier account, is told to this one. Not that of somebody who logged out here: it was for their own study
    if (await leftStudy()) await noYesYet();
    else if (settings.get().consent?.granted) await kvSet('consentGrantPending', true);
    await keepToken(a.device_token, a.user_display, true);
  })().finally(() => (making = null));
  return making;
}

/** Everything the gateway holds is erased, and every agent and every phone is signed out. What's on this phone stays. */
export async function deleteAccount(): Promise<void> {
  await api('DELETE', '/app/v1/account');
  await forgetToken('erased');
}

/**
 * A login let this phone in. The account it was on before is left behind, or
 * erased when this phone was the only way into it: nobody could ever open it
 * again, and its agents would go on reading it.
 */
export async function comeIn(r: Extract<LoginResult, { status: 'in' }>, before: 'erase' | 'leave'): Promise<void> {
  cancelLink();
  if (token) {
    await moveOn(token, before);
    await forgetToken(before === 'erase' ? 'erased' : 'left');
    void finishLeaving();
  }
  await changeHands(r.user_display);
  if (r.made && settings.get().consent?.granted) await kvSet('consentGrantPending', true);
  await keepToken(r.device_token, r.user_display, true);
}

type Left = Array<{ token: string; before: 'erase' | 'leave' }>;
const stillLeaving = async (): Promise<Left> => JSON.parse((await SecureStore.getItemAsync(LEAVING_KEY).catch(() => null)) ?? '[]') as Left;
const moveOn = async (from: string, before: 'erase' | 'leave') => SecureStore.setItemAsync(LEAVING_KEY, JSON.stringify([...(await stillLeaving()), { token: from, before }]), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
/** Tells the accounts this phone has moved on from. Whatever can't be told now is told the next time the app opens. */
async function finishLeaving(): Promise<void> {
  const told = new Set<string>();
  for (const l of await stillLeaving()) {
    try {
      const res = await fetch(`${GATEWAY_URL}/app/v1/${l.before === 'erase' ? 'account' : 'unlink'}`, { method: l.before === 'erase' ? 'DELETE' : 'POST', headers: { Authorization: `Bearer ${l.token}` } });
      // a no is an answer too: that account is gone, or this phone already is from it
      if (res.status < 500 && res.status !== 429) told.add(l.token);
    } catch {
      // offline
    }
  }
  if (!told.size) return;
  const rest = (await stillLeaving()).filter((l) => !told.has(l.token));
  await (rest.length ? SecureStore.setItemAsync(LEAVING_KEY, JSON.stringify(rest), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }) : SecureStore.deleteItemAsync(LEAVING_KEY));
}

/** Load the stored token and confirm it with the gateway (offline → stay "linked" optimistically). */
export async function initLink(): Promise<void> {
  void finishLeaving().catch(() => undefined);
  token = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
  if (!token) return linkState.set({ status: 'unlinked' });
  const cached = settings.get().linkedAs;
  linkState.set({ status: 'linked', userDisplay: cached ?? 'your account', owner: null, ...UNHEARD });
  try {
    await syncConsent();
    await refreshStatus();
  } catch (e) {
    if (e instanceof GatewayError && e.status === null) return; // offline: keep linked state
  }
}

/** `study`: the key to it came too. */
type Asked = { is: 'in'; study: boolean } | { is: 'over'; why: string };
const RAN_OUT = 'The code expired. Try again.';

/**
 * Asks to be let in by another device: a code for this one to show, and what
 * comes of it. The study key comes back locked for the pair made here.
 */
async function askToBeLetIn(stopped: () => boolean): Promise<{ code: string; answer: Promise<Asked | null> }> {
  const pair = newPair();
  const ask: LinkAsk = { device_id: deviceId(), device_label: deviceLabel(), kind: 'phone', public_key: pair.public };
  const start = await api<LinkStart>('POST', '/app/v1/link/start', ask, { auth: false });
  const deadline = Date.now() + start.expires_in * 1000;
  const wait = async (): Promise<Asked | null> => {
    for (;;) {
      await new Promise((done) => setTimeout(done, start.interval * 1000));
      if (stopped()) return null;
      if (Date.now() > deadline) return { is: 'over', why: RAN_OUT };
      const r = await api<LinkPoll>('POST', '/app/v1/link/poll', { code: start.code, poll_token: start.poll_token }, { auth: false }).catch(() => null);
      if (r?.status === 'approved') {
        // on the same account that token has already stopped working, and on another one it's no longer wanted
        if (token) await moveOn(token, 'leave').then(() => void finishLeaving());
        const { linkedAs, keepCopy } = settings.get();
        if (token && linkedAs !== r.user_display) {
          await forgetToken('left');
          updateSettings({ keepCopy });
        }
        if (!token) await changeHands(r.user_display);
        await keepToken(r.device_token, r.user_display, null);
        const study = !!r.sealed_key && (await Promise.all([...onKey].map((f) => f(r.sealed_key!, pair.secret)))).some(Boolean);
        await refreshStatus().catch(() => undefined);
        return { is: 'in', study };
      }
      if (r?.status === 'denied' || r?.status === 'expired') return { is: 'over', why: r.status === 'denied' ? 'Linking was cancelled.' : RAN_OUT };
    }
  };
  beingLetIn++;
  return { code: start.code, answer: wait().finally(() => beingLetIn--) };
}

let linking = 0;
/** Joining an account from another device: show a code, wait until that device has entered it. */
export async function startLink(): Promise<void> {
  const mine = ++linking;
  const over = () => mine !== linking || linkState.get().status !== 'linking';
  try {
    const { code, answer } = await askToBeLetIn(over);
    if (mine !== linking) return;
    linkState.set({ status: 'linking', code });
    const a = await answer;
    if (a?.is === 'over' && !over()) linkState.set({ status: 'unlinked', error: a.why });
  } catch (e) {
    if (mine === linking) linkState.set({ status: 'unlinked', error: trouble(e) });
  }
}

/** This phone is on the account, by a login, and wants the key to the study from another device on it. That's the same code, and it stays on the account meanwhile. */
export function askForKey(): { code: Promise<string>; answer: Promise<Asked | null>; stop: () => void } {
  let stopped = false;
  const asking = askToBeLetIn(() => stopped);
  return { code: asking.then((a) => a.code), answer: asking.then((a) => a.answer), stop: () => void (stopped = true) };
}

export function cancelLink() {
  linking++;
  if (linkState.get().status === 'linking') linkState.set({ status: 'unlinked' });
}

export async function unlink(): Promise<void> {
  try {
    await api('POST', '/app/v1/unlink', {});
  } catch {
    /* offline: still forget locally; the server token can be revoked from the web later */
  }
  await forgetToken('left');
}

/**
 * Consent is chosen here and then told to the gateway, which refuses study data
 * to every agent without it. Only a phone that owns the account can give it; any
 * other needs the web page, because its link code could have been phished. A
 * phone where nothing was chosen sends nothing, so it can't overwrite a choice
 * made elsewhere.
 */
export async function syncConsent(): Promise<void> {
  if (!token) return;
  const c = settings.get().consent;
  const withdraw = await kvGet<boolean>('consentWithdrawPending');
  const grant = !withdraw && !!c?.granted && (await kvGet<boolean>('consentGrantPending'));
  if (!withdraw) withdrawing.set(false);
  if (!withdraw && !grant) return;
  // usually it's told at once, and then there's nothing to say about it
  const slow = withdraw ? setTimeout(() => withdrawing.set(true), 800) : undefined;
  const key = withdraw ? 'consentWithdrawPending' : 'consentGrantPending';
  const told = token;
  try {
    await api('PUT', '/app/v1/consent', { granted: !withdraw, text_version: c?.textVersion ?? 'withdrawn', at: withdraw ? Date.now() : (c?.at ?? Date.now()) } satisfies ConsentUpdate);
    // the account this phone is on now has still to hear it
    if (token !== told) return;
    await kvSet(key, false);
    withdrawing.set(false);
    linkState.set((s) => (s.status === 'linked' ? { ...s, consent: !withdraw, agreedTo: withdraw ? null : (c?.textVersion ?? null) } : s));
    onConsent.forEach((f) => f());
  } catch (e) {
    // not this phone's to give; offline, a yes waits for the next launch or link
    if (grant && e instanceof GatewayError && e.status === 403) await kvSet(key, false);
    if (withdraw && token) {
      withdrawing.set(true);
      again();
    }
  } finally {
    clearTimeout(slow);
  }
}

let retry: ReturnType<typeof setTimeout> | null = null;
/** A no is worth more than one try. */
function again(): void {
  if (retry) clearTimeout(retry);
  retry = setTimeout(() => {
    retry = null;
    if (AppState.currentState === 'active') void refreshStatus().catch(() => undefined);
  }, 15_000);
}
/** Long enough that going back and forth between two apps isn't asking each time. */
const STALE_MS = 60_000;
// Back in front, with something to tell, or an account that couldn't be read at launch. Or it's a while since: somebody
// may have logged in on another device, and it's this phone that has the key they're waiting for.
AppState.addEventListener('change', (s) => {
  const link = linkState.get();
  if (s === 'active' && link.status === 'linked' && (withdrawing.get() || link.owner === null || Date.now() - heardAt > STALE_MS)) void refreshStatus().catch(() => undefined);
});

/** Yes to agents reading study data. Before any account exists it's only written down here. True when a study somebody else left here was put away for it. */
export async function giveConsent(): Promise<boolean> {
  const away = await leaveOutWhatWasLeft();
  updateSettings({ consent: { granted: true, at: Date.now(), textVersion: CONSENT_TEXT_VERSION } });
  await kvSet('consentWithdrawPending', false);
  await kvSet('consentGrantPending', true);
  await syncConsent();
  return away;
}

/** "Not now". Takes back a yes given a moment ago; with none to take back, it's nobody else's business. */
export async function declineConsent(): Promise<void> {
  if (settings.get().consent?.granted && token) return withdrawConsent();
  updateSettings({ consent: null });
  await kvSet('consentGrantPending', false);
}

/** The user withdrew consent in the app: remember it until the gateway has it. */
export async function withdrawConsent(): Promise<void> {
  updateSettings({ consent: null });
  // nothing more is sent from this moment, whether or not the gateway can be told yet
  linkState.set((s) => (s.status === 'linked' ? { ...s, consent: false, agreedTo: null } : s));
  await kvSet('consentGrantPending', false);
  await kvSet('consentWithdrawPending', true);
  await syncConsent();
}

/** Whether a report an agent shows you is saved by itself. One setting for the whole account. */
export async function setKeepReports(on: boolean): Promise<void> {
  const say = (keepReports: boolean) => linkState.set((s) => (s.status === 'linked' ? { ...s, keepReports } : s));
  say(on);
  try {
    await api('PUT', '/app/v1/settings', { keep_reports: on } satisfies AccountSettings);
  } catch (e) {
    say(!on);
    throw e;
  }
}

const onLinked = new Set<() => void>();
export function whenLinked(f: () => void): () => void {
  onLinked.add(f);
  return () => onLinked.delete(f);
}

const onKey = new Set<(sealed: string, secret: string) => Promise<boolean>>();
/** The device that let this one in sent the key to your study, locked for this one. `f` says whether it could be opened. */
export const whenGivenKey = (f: (sealed: string, secret: string) => Promise<boolean>) => void onKey.add(f);

const onStatus = new Set<(s: DeviceStatus) => void>();
export const whenStatus = (f: (s: DeviceStatus) => void) => void onStatus.add(f);

const onUnlinked = new Set<(how: Parting, name: string | null) => void | Promise<void>>();
/** This phone let go of its account, so anything remembered about it is stale. `name`: what it went by. */
export const whenUnlinked = (f: (how: Parting, name: string | null) => void | Promise<void>) => void onUnlinked.add(f);
const onComing = new Set<() => Promise<void>>();
/** This phone is about to be on an account that somebody logged in to, or was let in to from another device. */
export const whenComingIn = (f: () => Promise<void>) => void onComing.add(f);
const onConsent = new Set<() => void>();
export const whenConsentChanges = (f: () => void) => void onConsent.add(f);

export const isLinked = () => token !== null;
/** For the one part of the app that calls the gateway without this file: modules/live-card, which runs when no JavaScript does. */
export const deviceToken = () => token;
