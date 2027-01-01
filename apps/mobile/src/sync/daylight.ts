/**
 * Light for today, as a notification. The next month is written into the
 * phone's own schedule, so it arrives with no server and no connection.
 */
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, type NotificationChannelInput } from 'expo-notifications';
import { dailyVerse } from '@/data/daily';
import { settings, updateSettings } from '@/data/settings';
import { kvGet, kvSet } from '@/data/user';
import { passageName } from '@/lib/names';
import { openAt } from '@/components/reader/travel';

const CHANNEL = 'daylight';
const PREFIX = 'daylight-';
/** iOS keeps the next 64 at most, and reminders to pray need some of them */
export const DAYS = 30;
/** plan again once this few days are left */
const LOW = 20;

interface Planned {
  /** the time and version they were written for */
  key: string;
  until: number;
}

const stamp = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** "08:00" on a given day, by the phone's own clock */
export function momentOf(day: Date, time: string): Date {
  const [h, m] = time.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
}

/** "8:00 AM" or "08:00", whichever this phone uses */
export const clock = (time: string): string => momentOf(new Date(), time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export async function mayNotify(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

/** Asks to send notifications, the first time. False when the phone says no. `name` is what Android's settings call this kind. */
export async function askToNotify(channel: string, name: string, more?: Partial<NotificationChannelInput>): Promise<boolean> {
  // Android only asks once there's a channel to ask about
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(channel, { name, importance: AndroidImportance.DEFAULT, ...more });
  return (await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } })).granted;
}

/** Turn it on. False when the phone says no. */
export async function turnOnDaylight(time: string): Promise<boolean> {
  if (!(await askToNotify(CHANNEL, 'Light for today'))) return false;
  updateSettings({ daylight: time });
  await plan();
  return true;
}

export async function turnOffDaylight(): Promise<void> {
  updateSettings({ daylight: null });
  await plan();
}

const clear = async () => {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(all.filter((n) => n.identifier.startsWith(PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
};

let running: Promise<void> = Promise.resolve();
const plan = () => (running = running.then(planNow, planNow));

async function planNow(): Promise<void> {
  const { daylight: time, translation } = settings.get();
  const planned = await kvGet<Planned>('daylightPlanned');
  if (!time) {
    if (!planned) return;
    await clear();
    return kvSet('daylightPlanned', null);
  }
  const key = `${time} ${translation}`;
  const now = Date.now();
  if (planned?.key === key && planned.until - now > LOW * 86_400_000) return;
  if (!(await mayNotify())) return;
  await clear();
  const today = new Date();
  let until = 0;
  for (let i = 0; i < DAYS; i++) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const date = momentOf(day, time);
    if (date.getTime() <= now + 5000) continue;
    const { start, end, text } = await dailyVerse(translation, day);
    const ref = passageName(start, end);
    await Notifications.scheduleNotificationAsync({
      identifier: PREFIX + stamp(day),
      content: { title: 'Light for today', body: `${text} ${ref}`, data: { start, end } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL },
    });
    until = date.getTime();
  }
  await kvSet('daylightPlanned', { key, until } satisfies Planned);
}

function opened(r: Notifications.NotificationResponse | null) {
  const { start, end } = (r?.notification.request.content.data ?? {}) as { start?: number; end?: number };
  if (!start) return;
  Notifications.clearLastNotificationResponse();
  openAt(start, { end });
}

let started = false;
export function startDaylight(): void {
  if (started) return;
  started = true;
  Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }) });
  opened(Notifications.getLastNotificationResponse());
  Notifications.addNotificationResponseReceivedListener(opened);
  const quietly = () => void plan().catch(() => undefined);
  quietly();
  AppState.addEventListener('change', (s) => s === 'active' && quietly());
  let version = settings.get().translation;
  settings.subscribe(() => {
    if (settings.get().translation === version) return;
    version = settings.get().translation;
    quietly();
  });
}
