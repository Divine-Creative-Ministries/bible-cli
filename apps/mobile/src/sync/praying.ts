/**
 * Reminders to pray. They're in the phone's own schedule and come round by
 * themselves, so they need no server, no connection and no visit to the app.
 * They stay on the phone they were set on: two devices would ring twice.
 */
import { AppState } from 'react-native';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { AndroidNotificationVisibility } from 'expo-notifications';
import { PUT_BACK_MS } from '@bible-cli/api-schema';
import { idFrom } from '@bible-cli/study/edits';
import { prayersIn } from '@bible-cli/study/prayerWords';
import { clearTheWay } from '@/components/reader/travel';
import { settings, updateSettings, useSettings } from '@/data/settings';
import { dayOf, getNote, listNotes, noteName, setPrayed, userDb } from '@/data/user';
import { ALL, daysSaid, dueFor, reminderBody, type Due, type Reminder } from '@/lib/prayerTimes';
import { soon } from '@/lib/steadily';
import { createStore, revisions } from '@/lib/store';
import { askToNotify, clock, DAYS, mayNotify } from './daylight';

const CHANNEL = 'prayers';
const PREFIX = 'pray-';
/** Expo allows no : or - in this one */
const KIND = 'prayer';
const PRAYED = 'prayed';
/** an iPhone keeps 64, and Light for today has its share */
const ROOM = 64 - DAYS;
const LATE_MS = 4 * 3_600_000;
export const PRAY_TITLE = 'Time to pray';

const others = (key: string) => {
  const { [key]: _, ...rest } = settings.get().reminders;
  return rest;
};

/**
 * Set it, or change it. `refused` is the phone's no to notifications, `full` is
 * more times than a phone keeps, and `failed` is a phone that didn't take it.
 */
export async function remindMe(key: string, reminder: Reminder): Promise<'on' | 'refused' | 'full' | 'failed'> {
  const had = settings.get().reminders[key];
  const { open } = prayersIn(await listNotes({ type: 'prayer' }));
  // the one you chose last is at the end, and the next one starts from its time
  const next = () => ({ ...others(key), [key]: reminder });
  // one for a prayer that was answered takes no room
  if (dueFor(next(), open.map((n) => n.id)).length > ROOM) return 'full';
  const yes = await askToNotify(CHANNEL, 'Reminders to pray', { lockscreenVisibility: AndroidNotificationVisibility.PRIVATE });
  // turned off while the phone was being asked: it stays off
  if (had && !settings.get().reminders[key]) return 'on';
  if (!yes && !had) return 'refused';
  updateSettings({ reminders: next() });
  try {
    await plan();
  } catch {
    if (settings.get().reminders[key] === reminder) updateSettings({ reminders: had ? { ...others(key), [key]: had } : others(key) });
    planLater();
    return 'failed';
  }
  // a change is kept all the same, and comes once the phone says yes
  return yes ? 'on' : 'refused';
}

/** This one stops, or all of them. */
export function stopReminding(key?: string): void {
  updateSettings({ reminders: key ? others(key) : {} });
  planLater();
}

/** "Every day at 7:00 AM". Null when there's none. */
export function useReminder(key: string): string | null {
  const r = useSettings((s) => s.reminders[key]);
  return r ? `${daysSaid(r.days)} at ${clock(r.time)}` : null;
}

/** Whether they come on the minute. Android may be up to an hour late until you let the app set exact times, and asks for that on a page of its own. */
export const onTheMinute = async (): Promise<boolean> => (await Notifications.getExactAlarmPermissionsAsync()).granted;
export const askForTheMinute = () => void Notifications.requestExactAlarmPermissionsAsync().catch(() => undefined);

/**
 * The same every time for the same notification, so what's in the schedule
 * already is left alone. `exact` is in it because Android has to be told again
 * when that changes: a yes doesn't move the ones it has, and a no drops them.
 */
const idOf = (d: Due, body: string, exact: boolean) => PREFIX + idFrom(`${d.time.replace(':', '')}${d.weekday ?? 'daily'}`, JSON.stringify([d.prayers, body, exact]));

/** One round at a time, and whoever asked for it can wait to hear how it went. */
let last: Promise<void> = Promise.resolve();
const plan = () => (last = last.catch(() => undefined).then(planNow));
/** Nobody's waiting, and the next round makes up for one that didn't go through. */
const planLater = () => void plan().catch(() => undefined);

async function planNow(): Promise<void> {
  await forgetGone();
  const { reminders } = settings.get();
  const had = (await Notifications.getAllScheduledNotificationsAsync()).map((n) => n.identifier).filter((id) => id.startsWith(PREFIX));
  if (!had.length && !Object.keys(reminders).length) return;
  const exact = await onTheMinute();
  const { open } = prayersIn(await listNotes({ type: 'prayer' }));
  const names = new Map(open.map((n) => [n.id, noteName(n) || 'A recorded prayer']));
  const want = new Map(
    // no more than there's room for, which only prayers put back on the list could go over
    dueFor(reminders, [...names.keys()]).slice(0, ROOM).map((d) => {
      const body = reminderBody(d.prayers.map((id) => names.get(id)!));
      return [idOf(d, body, exact), { ...d, body }];
    }),
  );
  await Promise.all(had.filter((id) => !want.has(id)).map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  const missing = [...want].filter(([id]) => !had.includes(id));
  if (!missing.length || !(await mayNotify())) return;
  // It opens the app, because an iPhone doesn't tell a closed app about a button that doesn't, and the mark would be lost
  await Notifications.setNotificationCategoryAsync(KIND, [{ identifier: PRAYED, buttonTitle: 'I prayed', options: { opensAppToForeground: true } }], { previewPlaceholder: PRAY_TITLE });
  for (const [identifier, { time, weekday, prayers, body }] of missing) {
    const [hour, minute] = time.split(':').map(Number) as [number, number];
    const at = { hour, minute, channelId: CHANNEL };
    const { DAILY, WEEKLY } = Notifications.SchedulableTriggerInputTypes;
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: { title: PRAY_TITLE, body, data: { praying: prayers }, ...(prayers.length ? { categoryIdentifier: KIND } : {}) },
      trigger: weekday === null ? { type: DAILY, ...at } : { type: WEEKLY, weekday: weekday + 1, ...at },
    });
  }
}

/** One for a prayer that can't be put back any more goes too. Until then it's kept, so putting the prayer back brings its reminder. */
async function forgetGone(): Promise<void> {
  const ids = Object.keys(settings.get().reminders).filter((k) => k !== ALL);
  if (!ids.length) return;
  const gone = await (await userDb()).getAllAsync<{ id: string }>(`SELECT id FROM notes WHERE deleted_at <= ? AND id IN (${ids.map(() => '?').join()})`, Date.now() - PUT_BACK_MS, ...ids);
  if (!gone.length) return;
  const { reminders } = settings.get();
  updateSettings({ reminders: Object.fromEntries(Object.entries(reminders).filter(([k]) => !gone.some((g) => g.id === k))) });
}

/** What a reminder you pressed was for, until the page is there to open it on. */
export const pressed = createStore<string[] | null>(null);

async function opened(r: Notifications.NotificationResponse | null): Promise<void> {
  const { praying } = (r?.notification.request.content.data ?? {}) as { praying?: unknown };
  if (!r || !Array.isArray(praying)) return;
  Notifications.clearLastNotificationResponse();
  // Android leaves one there when it was the button that was pressed
  void Notifications.dismissNotificationAsync(r.notification.request.identifier).catch(() => undefined);
  const still: string[] = [];
  for (const id of praying) {
    const note = typeof id === 'string' ? await getNote(id) : null;
    if (note?.type === 'prayer' && !note.answered_on) still.push(note.id);
  }
  // one that came late in the evening is for that day, though it's after midnight when you press it
  const at = r.notification.date;
  const day = dayOf(Date.now() - at < LATE_MS ? at : Date.now());
  if (r.actionIdentifier === PRAYED) for (const id of still) await setPrayed(id, day, true);
  pressed.set(still);
}

/** One prayer opens on its own page, and anything else on the list. */
export async function openPressed(prayers: readonly string[]): Promise<void> {
  pressed.set(null);
  await clearTheWay();
  router.navigate({ pathname: '/journal', params: { tab: 'prayers' } });
  if (prayers.length === 1) router.push({ pathname: '/note', params: { id: prayers[0]! } });
}

let started = false;
export function startPraying(): void {
  if (started) return;
  started = true;
  const open = (r: Notifications.NotificationResponse | null) => void opened(r).catch(() => undefined);
  open(Notifications.getLastNotificationResponse());
  Notifications.addNotificationResponseReceivedListener(open);
  planLater();
  AppState.addEventListener('change', (s) => s === 'active' && planLater());
  // one that was answered, deleted or given another name, here or on another device
  // told soon, because the app is often put away right after
  const later = soon(planLater, 300);
  let seen = revisions.get().notes;
  revisions.subscribe(() => {
    if (revisions.get().notes === seen) return;
    seen = revisions.get().notes;
    later();
  });
}
