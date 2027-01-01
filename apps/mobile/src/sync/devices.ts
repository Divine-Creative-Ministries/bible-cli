/**
 * Your study on each of your devices. Every record is locked here before the
 * gateway passes it on. The key lives in the phone's keychain, and leaves it
 * once per device you add, locked for that one. Whoever has a login can lose
 * every device and still come back, so the gateway keeps the key for them too,
 * and gives it to a phone they've logged in on. Someone who'd rather it didn't
 * has it in the phone's own backup (iCloud Keychain, or Google's), and in a
 * recovery code if they make one.
 *
 * On unless you've said not to (settings.keepCopy), so adding a device is all it
 * takes to have everything on it. What agents may read is separate (study.ts).
 */
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { LinkRequest, OwnDevice, RecoveryBox, StudyKey, StudyKeyPush, SyncPage, SyncPush } from '@bible-cli/api-schema';
import { CONSENT_TEXT_VERSION, opensByLogin, prayersStartHidden, STILL_LOCKED } from '@bible-cli/study';
import { collectSync, forgetSync, handOver, keyId, kvGet, kvSet, leftStudy, lockWithCode, newKey, newRecoveryCode, openWithCode, studyLeft, syncNow, takeOver } from '@/data/user';
import { saySaving, settings, updateSettings, useSettings } from '@/data/settings';
import { createStore, revisions, useStore } from '@/lib/store';
import KeyBackup from '../../modules/key-backup';
import { api, askForKey, deleteAccount, deviceToken, ensureAccount, GatewayError, isLinked, leaveOutWhatWasLeft, linkState, refreshStatus, whenComingIn, whenGivenKey, unlink, whenStatus, whenUnlinked, type LinkState } from './gateway';

export interface SyncState {
  on: boolean;
  /** when this phone last had everything */
  at: number | null;
  /** `other_key`: your other devices share a key this phone wasn't given. `full`: there's no more room up there. */
  trouble: 'offline' | 'other_key' | 'full' | null;
}
const OFF: SyncState = { on: false, at: null, trouble: null };
export const studySync = createStore<SyncState>(OFF);

const KEY = 'bible-cli.study-key';
const SETTLE_MS = 3000;
const TOPICS = ['highlights', 'legend', 'notes', 'questions', 'plans', 'history', 'research', 'widgets', 'places', 'profile'];

/** Which key this phone has. Null when it has none, or hasn't looked yet. */
const keyHere = createStore<string | null>(null);
async function theKey(): Promise<string | null> {
  const key = await SecureStore.getItemAsync(KEY).catch(() => null);
  const id = key && keyId(key);
  if (keyHere.get() !== id) keyHere.set(id);
  return key;
}
/** For what's locked for your devices besides the study itself. Null when nothing is saved to the account. */
export const studyKey = () => theKey();
async function keepKey(key: string): Promise<void> {
  await SecureStore.setItemAsync(KEY, key, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
  if (keyHere.get() !== keyId(key)) keyBackup.set(null);
  keyHere.set(keyId(key));
}
async function dropKey(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
  keyHere.set(null);
  keyBackup.set(null);
}

/**
 * The key to the study in the account this phone logged out of. What was written
 * is still here to be read, so it gives nothing away, and logging in to the same
 * account opens the study by itself.
 */
const LEFT = 'bible-cli.left-key';
export const forgetLeft = (): Promise<void> => SecureStore.deleteItemAsync(LEFT).catch(() => undefined);
/** Takes this phone off the account because you said so. What you've written stays on it. */
export async function logOut(): Promise<void> {
  const key = isLocked() ? null : await theKey();
  await unlink();
  if (key) await SecureStore.setItemAsync(LEFT, key, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
}

export type KeyBackedUp = 'away' | 'here' | 'failed' | null;
/** Whether the key is where your next phone can find it. `here`: it has no screen lock, so there's nowhere safe to put it. `failed`: it couldn't be put there just now, or can't be on this phone. Null when it hasn't been put anywhere. */
export const keyBackup = createStore<KeyBackedUp>(null);
export const canBackUpKey = !!KeyBackup;

async function turned(on: boolean) {
  studySync.set((s) => (on ? { ...s, on } : OFF));
  await kvSet('syncOn', on);
}

let running: Promise<void> | null = null;
let again = false;

/** `start`: begin a copy when there's none. `byItself`: only because that's the default. */
async function run({ start = false, byItself = false } = {}): Promise<void> {
  const from = deviceToken();
  const key = await theKey();
  if (!key) return;
  /** This phone may have logged in to another account meanwhile. Nothing goes from one to the other, and what the old one says isn't about this one. */
  const same = () => {
    if (deviceToken() !== from) throw new GatewayError('This phone is on another account now', null);
  };
  const send = async (push: SyncPush): Promise<SyncPage> => {
    same();
    const page = await api<SyncPage>('POST', '/app/v1/sync', push);
    same();
    return page;
  };
  try {
    await syncNow(key, send, { start, byItself });
    same();
    studySync.set({ on: true, at: Date.now(), trouble: null });
  } catch (e) {
    if (deviceToken() !== from) throw e;
    const code = e instanceof GatewayError ? e.code : null;
    // turned off from another device
    if (code === 'sync_off') {
      saySaving(false);
      linkState.set((s) => (s.status === 'linked' ? { ...s, studyKey: null, recoveryAt: null } : s));
      await turned(false);
    } else studySync.set((s) => ({ ...s, trouble: code === 'other_key' || code === 'full' ? code : 'offline' }));
    // started again on another device. Which key it has now says whether this phone can find that one
    if (code === 'other_key') void refreshStatus().catch(() => undefined);
    throw e;
  }
}

/** Takes what changed on your other devices and sends what changed here. Never throws: whatever didn't go waits here for next time. */
export function syncStudy(): Promise<void> {
  if (!studySync.get().on || !isLinked()) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = run()
    .catch(() => undefined)
    .finally(() => {
      running = null;
      if (again) {
        again = false;
        schedule();
      }
    });
  return running;
}

/** All of the study saved in this account, here on this phone. Throws when it couldn't come. One that's locked here couldn't: a recovery code may still open it. */
export async function takeStudy(): Promise<void> {
  const link = linkState.get();
  if (link.status !== 'linked' || !link.studyKey) return;
  const locked = new GatewayError(STILL_LOCKED, 409, 'other_key');
  if (!(await openStudy())) throw locked;
  await running;
  const all = run();
  running = all.catch(() => undefined).finally(() => (running = null));
  await all.catch((e) => {
    const code = e instanceof GatewayError ? e.code : null;
    if (code === 'other_key') throw locked;
    // it takes before it sends, so with no room up there it's all here. Turned off, there's nothing up there
    if (code !== 'full' && code !== 'sync_off') throw e;
  });
}

/** How far this phone has read, for asking whether there's more. Null when there's no use in asking. */
export async function syncedTo(): Promise<number | null> {
  const { on, trouble } = studySync.get();
  return on && !trouble ? ((await kvGet<{ rev: number } | null>('syncAt'))?.rev ?? 0) : null;
}

let timer: ReturnType<typeof setTimeout> | null = null;
function schedule(ms = SETTLE_MS) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void syncStudy();
  }, ms);
}

// --------------------------------------------------- a study that's locked

const lockedOut = (link: LinkState, here: string | null) => link.status === 'linked' && link.studyKey !== null && link.studyKey !== here;
/** This phone is on the account, and hasn't got the key to the study saved there. */
export const isLocked = () => lockedOut(linkState.get(), keyHere.get());
export function useLocked(): boolean {
  const link = useStore(linkState);
  return lockedOut(link, useStore(keyHere));
}

/** This phone has the key now, so what's saved comes down and what's here goes up. */
async function takeKey(key: string): Promise<void> {
  await running;
  if (keyHere.get() !== keyId(key)) await forgetSync();
  await keepKey(key);
  await turned(true);
  saySaving(true);
  schedule(0);
  void backUpKey();
}

/** Looks for the key wherever this phone can find it without asking you. True when the study is open. */
export async function openStudy(): Promise<boolean> {
  const link = linkState.get();
  const here = await theKey();
  if (link.status !== 'linked' || !link.studyKey) return true;
  if (here && keyId(here) === link.studyKey) {
    if (!studySync.get().on) await takeKey(here);
    return true;
  }
  const left = await SecureStore.getItemAsync(LEFT).catch(() => null);
  const backed = left && keyId(left) === link.studyKey ? left : await KeyBackup?.find(link.studyKey).catch(() => null);
  const kept = backed && keyId(backed) === link.studyKey ? backed : await keyForLogin(link.studyKey);
  if (!kept) return false;
  await takeKey(kept);
  await forgetLeft();
  return true;
}

// ------------------------------------------------ logging in is all it takes

/** The gateway's copy of the key, for a phone that was logged in on. Null when there's none for this one. */
async function keyForLogin(wanted: string): Promise<string | null> {
  const link = linkState.get();
  if (link.status !== 'linked' || link.keyCopy !== 'here') return null;
  const from = deviceToken();
  const there = await api<StudyKey>('GET', '/app/v1/study-key').catch(() => null);
  // this phone may be on another account by now, or the study started again with a new key
  return there && deviceToken() === from && keyId(there.key) === wanted ? there.key : null;
}

/** You said the gateway may keep the key, and it hasn't got it yet. Whatever can't be sent now goes the next time the account is asked. */
async function sendKey(): Promise<void> {
  const link = linkState.get();
  const from = deviceToken();
  const key = await theKey();
  if (!key || link.status !== 'linked' || link.keyCopy !== 'send' || !link.logins || link.studyKey !== keyId(key) || deviceToken() !== from) return;
  await api('PUT', '/app/v1/study-key', { key, by_itself: true } satisfies StudyKeyPush);
  if (deviceToken() === from) linkState.set((s) => (s.status === 'linked' && s.studyKey === keyId(key) && s.keyCopy === 'send' ? { ...s, keyCopy: 'login' } : s));
}

/** Your answer to whether logging in opens your study. With a no, the gateway erases its copy of the key, and only your devices have it. */
export async function openByLogin(on: boolean): Promise<void> {
  if (on) {
    await starting;
    const key = isLocked() ? null : await theKey();
    if (!key) throw new GatewayError('Your study has to be saved to your account first.', 409, 'sync_off');
    await api('PUT', '/app/v1/study-key', { key } satisfies StudyKeyPush);
  } else await api('DELETE', '/app/v1/study-key');
  linkState.set((s) => (s.status === 'linked' ? { ...s, keyCopy: on ? 'login' : 'mine' } : s));
  // it's done, whether or not the account can be asked about it now
  await refreshStatus().catch(() => undefined);
}

/** From another device that's on this account: it's shown a code, as when you add one. */
export const openFromDevice = askForKey;

/** With the code you wrote down. False when it isn't the one. */
export async function openWithRecovery(typed: string): Promise<boolean> {
  const box = await api<RecoveryBox>('GET', '/app/v1/recovery');
  const key = openWithCode(box.box, typed);
  if (!key || keyId(key) !== box.key_id) return false;
  await takeKey(key);
  return true;
}

/** Nobody can open it any more, so it's erased, and what's on this phone starts a new one. False when that couldn't start yet: it's tried again each time the app opens. Throws, with nothing erased, when it couldn't be. */
export async function startAgain(): Promise<boolean> {
  await api('DELETE', '/app/v1/sync?again=1');
  linkState.set((s) => (s.status === 'linked' ? { ...s, studyKey: null, recoveryAt: null } : s));
  await dropKey();
  await forgetSync();
  saySaving(true);
  return turnOnSync().then(() => true, () => false);
}

// ------------------------------------------------- getting back in later

/** On by itself for whoever has a login that doesn't open the study. Without a login the key is no use on another phone: there'd be no way into the account. */
export async function backUpKey(): Promise<void> {
  const link = linkState.get();
  const key = await theKey();
  if (!KeyBackup || !key || keyBackup.get() === 'away' || !settings.get().backUpKey || link.status !== 'linked' || !link.logins || link.studyKey !== keyId(key) || opensByLogin(link.keyCopy)) return;
  keyBackup.set(await KeyBackup.keep(keyId(key), key).then((away) => (away ? 'away' : 'here'), () => 'failed' as const));
}

export async function setKeyBackup(on: boolean): Promise<void> {
  updateSettings({ backUpKey: on });
  if (on) return backUpKey();
  const id = keyHere.get();
  if (id) await KeyBackup?.forget(id);
  keyBackup.set(null);
}

/** A recovery code to show, and what makes it count. Until then an earlier one still works, so closing the page changes nothing. */
export async function makeRecoveryCode(): Promise<{ code: string; keep: () => Promise<void> }> {
  // straight after logging in, the first save may still be on its way up
  await starting;
  const key = await theKey();
  if (!key) throw new GatewayError('Your study has to be saved to your account first.', 409, 'sync_off');
  const code = newRecoveryCode();
  return {
    code,
    keep: async () => {
      const { made_at } = await api<{ made_at: number }>('PUT', '/app/v1/recovery', { key_id: keyId(key), box: lockWithCode(key, code) } satisfies RecoveryBox);
      linkState.set((s) => (s.status === 'linked' ? { ...s, recoveryAt: made_at } : s));
    },
  };
}

// ---------------------------------------------------------- on and off

/** Starts keeping a copy in your account. Throws when it couldn't. `byItself`: nobody asked for it just now, so a no from another of your devices stands. */
export async function turnOnSync(byItself = false): Promise<void> {
  await ensureAccount();
  await leaveOutWhatWasLeft();
  const link = linkState.get();
  if (link.status === 'linked' && link.logins === null) await refreshStatus();
  // never a new key where there's a study already: it could only open an empty one
  if (!(await openStudy())) throw new GatewayError('This phone doesn’t have the key to your study yet.', 409, 'other_key');
  const had = await theKey();
  if (!had) await keepKey(newKey());
  await running;
  const first = run({ start: true, byItself });
  running = first.catch(() => undefined).finally(() => (running = null));
  try {
    await first;
  } catch (e) {
    // the copy up there is locked with a key this phone doesn't have, or there isn't to be one: a key made just now is no use
    if (!had && e instanceof GatewayError && (e.code === 'other_key' || e.code === 'sync_off')) await dropKey();
    studySync.set((s) => (s.on ? s : OFF));
    throw e;
  }
  await turned(true);
  const id = keyHere.get();
  const now = linkState.get();
  linkState.set((s) => (s.status === 'linked' ? { ...s, studyKey: id } : s));
  // there's a study to keep the key of now, so whether the gateway does is asked again
  if (now.status === 'linked' && now.logins && now.studyKey !== id) await refreshStatus().catch(() => undefined);
  void backUpKey();
}

/** Erases the gateway's copy, and stops on every device. What's on each of them stays. */
async function turnOffSync(): Promise<void> {
  await api('DELETE', '/app/v1/sync');
  linkState.set((s) => (s.status === 'linked' ? { ...s, studyKey: null, recoveryAt: null } : s));
  await turned(false);
  await forgetSync();
}

let starting: Promise<void> | null = null;
/** Saving is the default, so it starts by itself. With no connection it starts the next time the app is opened with one. */
export function keepStudy(): Promise<void> {
  const { onboarded, keepCopy } = settings.get();
  const { status } = linkState.get();
  // a code on the screen is this phone joining another account: it doesn't need one of its own
  if (!onboarded || !keepCopy || studySync.get().on || status === 'unknown' || status === 'linking') return Promise.resolve();
  starting ??= leftStudy()
    // what somebody left here isn't put away, or saved for anybody else, only because that's the default
    .then((left) => (left ? undefined : turnOnSync(true).then(() => (settings.get().keepCopy ? undefined : turnOffSync()))))
    .catch((e) => {
      // Locked, and it's tried again each time the app opens: the key may still be on its way from iCloud.
      // An older gateway can't say so, and there it's an account whose devices didn't hand the key over.
      if (e instanceof GatewayError && e.code === 'other_key' && !isLocked()) updateSettings({ keepCopy: false });
    })
    .finally(() => (starting = null));
  return starting;
}

/** Save my study to my account: the switch. Throws, and changes nothing, when the gateway couldn't be told. */
export async function setKeepCopy(on: boolean): Promise<void> {
  if (on) await turnOnSync();
  // not started yet, so there's nothing up there to erase
  else if (studySync.get().on) await turnOffSync();
  saySaving(on);
}

/** Someone from before saving was the default, who hasn't said either way: they're told before it starts. */
export async function notYetTold(): Promise<boolean> {
  if (!settings.get().onboarded || settings.get().keepCopy !== null) return false;
  const chose = studySync.get().on || (await kvGet<boolean>('syncOn'));
  if (chose === undefined || chose === null) return true;
  saySaving(chose);
  return false;
}

/** Nobody could open this account again without this phone. With another device or a login on it, somebody still can. */
export const onlyWayIn = (link: LinkState) => link.status === 'linked' && link.owner === true && link.others === 0 && !link.logins;

export const listDevices = async (): Promise<OwnDevice[]> => (await api<{ devices: OwnDevice[] }>('GET', '/app/v1/devices')).devices;
export const signOutDevice = (id: string) => api('DELETE', `/app/v1/devices/${id}`);

/** What's showing this code. Makes an account first when there's none: a computer can be what starts it. */
export async function whoIsAsking(code: string): Promise<LinkRequest> {
  const made = linkState.get().status === 'unlinked';
  await ensureAccount();
  try {
    return await api<LinkRequest>('GET', `/app/v1/link?code=${encodeURIComponent(code)}`);
  } catch (e) {
    // a mistyped code doesn't leave this phone on an account it wasn't going to have
    if (made && !settings.get().keepCopy && e instanceof GatewayError && e.status === 404) await deleteAccount().catch(() => undefined);
    throw e;
  }
}

export async function letIn(code: string, who: LinkRequest, study: boolean): Promise<void> {
  let sealed_key: string | undefined;
  if (study && who.public_key) {
    // the study first, so it's there when the new one asks
    await setKeepCopy(true);
    sealed_key = handOver((await theKey())!, who.public_key);
  }
  await api('POST', '/app/v1/link/approve', { code, ...(sealed_key ? { sealed_key } : {}) });
  linkState.set((s) => (s.status === 'linked' ? { ...s, others: (s.others ?? 0) + 1 } : s));
}

const agreedOn = (here: boolean, link: LinkState, synced: boolean) => here || (synced && link.status === 'linked' && link.consent === true);
/** Agents may read this study: you said so here, or on another device that has the same one. */
export const agreed = () => agreedOn(!!settings.get().consent?.granted, linkState.get(), studySync.get().on);
export function useAgreed(): boolean {
  const here = useSettings((s) => !!s.consent?.granted);
  const link = useStore(linkState);
  return agreedOn(here, link, useStore(studySync, (s) => s.on));
}

/** The wordings you've agreed to: here, and on another device for the whole account. */
const agreedTo = (here: string | null, link: LinkState) => [here, link.status === 'linked' && link.consent ? link.agreedTo : null].filter((x) => x !== null);
const agreedHere = (s: { consent: { granted: boolean; textVersion: string } | null }) => (s.consent?.granted ? s.consent.textVersion : null);

/** New prayers start hidden for someone who only agreed to wording that said so. */
const startHidden = (all: string[]) => all.length > 0 && all.every(prayersStartHidden);
export const prayersHidden = (): boolean => startHidden(agreedTo(agreedHere(settings.get()), linkState.get()));
export const usePrayersHidden = (): boolean => startHidden(agreedTo(useSettings(agreedHere), useStore(linkState)));
/** You've agreed, but to wording that has changed since. */
export const useNewWording = (): boolean => useAgreedBefore() !== null;

/** The earlier wording that was, or null when they've agreed to this one or to nothing. */
export function useAgreedBefore(): string | null {
  const all = agreedTo(useSettings(agreedHere), useStore(linkState));
  return all.includes(CONSENT_TEXT_VERSION) ? null : (all[0] ?? null);
}

let started = false;
/** Before the account is read, so a sign-out found then isn't missed. */
export function startSync(): void {
  if (started) return;
  started = true;
  whenGivenKey(async (sealed, secret) => {
    try {
      await takeKey(takeOver(sealed, secret));
      return true;
    } catch {
      // not a key this phone can open: it's in, without the study, and the switch says so
      return false;
    }
  });
  whenComingIn(async () => {
    // nothing that's on its way may land in a study it isn't from
    await running;
    // it left before whose study it was got written down
    const left = (await leftStudy()) ? null : await SecureStore.getItemAsync(LEFT).catch(() => null);
    if (left) await studyLeft({ name: null, key_id: keyId(left) });
  });
  whenUnlinked(async (how, name) => {
    const here = await theKey();
    // the account goes on without this phone, so what's here is that one's
    if (how !== 'erased') await studyLeft({ name, key_id: here && keyId(here) });
    // whoever let go of the account, here or from another device, wasn't asking for a new one
    updateSettings({ keepCopy: false });
    // what the key opened is gone. After only leaving, another of your phones may still count on the backup
    if (here && how === 'erased') await KeyBackup?.forget(keyId(here)).catch(() => undefined);
    await dropKey();
    await forgetLeft();
    await turned(false);
    await forgetSync();
  });
  const at = () => TOPICS.map((t) => revisions.get()[t] ?? 0).join();
  let seen = at();
  revisions.subscribe(() => {
    if (at() === seen) return;
    seen = at();
    // what just arrived from another device needn't go back
    if (studySync.get().on) void theKey().then(async (key) => key && (await collectSync(key, 1)).length && schedule(AppState.currentState === 'active' ? SETTLE_MS : 0));
  });
  AppState.addEventListener('change', (s) => {
    // you may be going on with it on another device, and a phone in a pocket isn't given long
    if (s !== 'active') return timer ? schedule(0) : undefined;
    schedule(500);
    void keepStudy();
  });
  // a code was put away or ran out. Soon, in case it's only making room for a new one
  let was = linkState.get().status;
  linkState.subscribe(() => {
    const { status } = linkState.get();
    if (was === 'linking' && status === 'unlinked') setTimeout(() => void keepStudy(), 3000);
    was = status;
  });
  // It's one switch for all of them, so turned on again on another device, it's on here too. The same goes
  // for an app that was removed and put back, which finds its key where it left it. A phone that said no
  // and never had that key doesn't go looking for it.
  whenStatus((s) => {
    void (async () => {
      if (s.study_key === undefined) {
        // an older gateway doesn't say which key it is
        const key = s.sync && !studySync.get().on ? await theKey() : null;
        if (key) await takeKey(key);
      } else if (s.study_key && (!studySync.get().on || isLocked())) {
        const key = settings.get().savingOff ? await theKey() : null;
        if (!settings.get().savingOff || (key && keyId(key) === s.study_key)) await openStudy();
      }
      await sendKey();
      await backUpKey();
    })().catch(() => undefined);
  });
  void theKey();
  void kvGet<boolean>('syncOn').then((on) => {
    if (on) studySync.set((s) => ({ ...s, on }));
    schedule(500);
  });
}
