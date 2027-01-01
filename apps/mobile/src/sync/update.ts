/**
 * Is there a newer Bible CLI? Once a day the app reads one small file on our
 * site, the same one for everybody. The request says nothing about you or your
 * account. What it finds is offered the next time the app opens, never while
 * you're reading.
 */
import { AppState, Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import { settings, updateSettings, useSettings } from '@/data/settings';
import { createStore, useStore } from '@/lib/store';
import { readUpdate, type Update } from '@/lib/update';

const FILE = `${process.env.EXPO_PUBLIC_SITE_URL ?? 'https://biblecli.org'}/latest.json`;
const DAY = 86_400_000;
/** Gone this long and coming back counts as opening the app. */
const AWAY = 30 * 60_000;

const app = Constants.expoConfig;
export const MY_BUILD = Number(Platform.OS === 'ios' ? app?.ios?.buildNumber : app?.android?.versionCode) || 0;
export const MY_VERSION = `${app?.version ?? ''}${MY_BUILD ? ` (${MY_BUILD})` : ''}`;

const newer = (u: Update | null) => (u && MY_BUILD && u.build > MY_BUILD ? u : null);
/** the newer version, if there is one */
export const useUpdate = (): Update | null => useSettings((s) => newer(s.update));
/** what you have can't go on being used */
export const useTooOld = (): Update | null => useSettings((s) => (newer(s.update) && s.update!.oldest > MY_BUILD ? s.update : null));

/** The card is up. It goes when you start reading, and after Later it stays away until the next version. */
const card = createStore(false);
export const useUpdateCard = (): Update | null => {
  const u = useUpdate();
  const up = useStore(card);
  const later = useSettings((s) => s.updateLater);
  return up && u && u.build > later ? u : null;
};
export const putCardAway = (): void => {
  if (card.get()) card.set(false);
};
export const later = (u: Update): void => {
  updateSettings({ updateLater: u.build });
  putCardAway();
};

/** An app can't put a new version in place by itself: this goes to where the phone does that. */
export async function getUpdate(u: Update): Promise<boolean> {
  putCardAway();
  return Linking.openURL(u.get).then(
    () => true,
    () => false,
  );
}

/** Asks our site. Whatever goes wrong, the app goes on with what it knew. */
export async function lookForUpdate(): Promise<Update | null> {
  const stop = new AbortController();
  const t = setTimeout(() => stop.abort(), 10_000);
  try {
    const res = await fetch(FILE, { signal: stop.signal, credentials: 'omit', cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    const update = readUpdate(await res.json(), Platform.OS);
    updateSettings({ update, updateChecked: Date.now() });
    return newer(update);
  } finally {
    clearTimeout(t);
  }
}

let left = 0;
function opened(): void {
  card.set(true);
  const { updateChecked: at } = settings.get();
  const old = (settings.get().update?.oldest ?? 0) > MY_BUILD;
  // Not a second time today, unless this version can't go on: then it asks every time, in case that was a mistake.
  // A clock that was set back mustn't stop it for good.
  if (!old && Date.now() - at < DAY && at <= Date.now()) return;
  // what's found now waits for the next time, so nothing appears over a page you've started on
  if (!newer(settings.get().update)) card.set(false);
  void lookForUpdate().catch(() => undefined);
}
export function startUpdates(): void {
  opened();
  AppState.addEventListener('change', (now) => {
    if (now === 'background') left = Date.now();
    else if (now === 'active' && left && Date.now() - left > AWAY) {
      left = 0;
      opened();
    }
  });
}
