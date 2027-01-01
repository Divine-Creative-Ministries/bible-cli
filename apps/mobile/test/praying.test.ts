/** Reminders to pray against a stand-in for the phone's own schedule. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotificationRequestInput, NotificationResponse } from 'expo-notifications';

const phone = vi.hoisted(() => ({
  yes: true,
  schedule: new Map<string, unknown>(),
  kinds: [] as string[],
  last: null as unknown,
  heard: null as null | ((r: unknown) => void),
  went: [] as unknown[],
  cleared: [] as string[],
  broken: false,
  exact: true,
  /** what happens while the phone asks you */
  asking: null as null | (() => void),
}));
vi.mock('react-native', () => ({ Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default }, AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('expo-router', () => ({ router: { navigate: (to: unknown) => phone.went.push(to), push: (to: unknown) => phone.went.push(to) } }));
vi.mock('@/components/reader/travel', () => ({ clearTheWay: async () => undefined, openAt: async () => undefined }));
vi.mock('@/data/daily', () => ({ dailyVerse: async () => ({ start: 0, end: 0, text: '' }) }));
vi.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  AndroidNotificationVisibility: { PRIVATE: 2 },
  SchedulableTriggerInputTypes: { DATE: 'date', DAILY: 'daily', WEEKLY: 'weekly' },
  getPermissionsAsync: async () => ({ granted: phone.yes }),
  requestPermissionsAsync: async () => (phone.asking?.(), { granted: phone.yes }),
  getExactAlarmPermissionsAsync: async () => ({ granted: phone.exact }),
  getAllScheduledNotificationsAsync: async () => [...phone.schedule.keys()].map((identifier) => ({ identifier })),
  cancelScheduledNotificationAsync: async (id: string) => void phone.schedule.delete(id),
  scheduleNotificationAsync: async (r: NotificationRequestInput) => {
    if (phone.broken) throw new Error('the phone won’t');
    phone.schedule.set(r.identifier!, r);
  },
  setNotificationCategoryAsync: async (id: string) => void phone.kinds.push(id),
  getLastNotificationResponse: () => phone.last,
  dismissNotificationAsync: async (id: string) => void phone.cleared.push(id),
  clearLastNotificationResponse: () => void (phone.last = null),
  addNotificationResponseReceivedListener: (f: (r: unknown) => void) => void (phone.heard = f),
}));

import { settings, updateSettings } from '@/data/settings';
import { dayOf, deleteNote, getNote, listNotes, putBackDeleted, saveNote, setAnswered, userDb } from '@/data/user';
import { ALL, WEEK } from '@/lib/prayerTimes';
import { openPressed, pressed, remindMe, startPraying, stopReminding } from '@/sync/praying';

/** The list has the newest first, so no two are made in the same millisecond. */
const pray = async (title: string) => {
  await new Promise((r) => setTimeout(r, 3));
  return saveNote({ title, body_md: 'Words nobody else should see.', type: 'prayer', anchors: [], agent_visible: true });
};
const every = (time: string) => ({ time, days: WEEK });
const set = () => [...phone.schedule.values()] as NotificationRequestInput[];
const says = () => set().map((r) => r.content.body).sort();
/** Until the phone has been told. */
const told = (what: () => void) => vi.waitFor(what, { timeout: 3000, interval: 10 });
const press = (r: NotificationRequestInput, actionIdentifier = 'open', date = Date.now()) => ({ actionIdentifier, notification: { date, request: { identifier: r.identifier, content: r.content } } }) as unknown as NotificationResponse;

startPraying();
beforeEach(async () => {
  stopReminding();
  await told(() => expect(set()).toHaveLength(0));
  await (await userDb()).execAsync('DELETE FROM notes; DELETE FROM prayed;');
  phone.yes = true;
  phone.broken = false;
  phone.exact = true;
  phone.asking = null;
  phone.went = [];
  pressed.set(null);
});

describe('reminders to pray', () => {
  it('go in the phone’s own schedule, and name the prayer but not its words', async () => {
    const id = await pray('Mom');
    expect(await remindMe(id, { time: '07:05', days: [0, 6] })).toBe('on');
    await told(() => expect(set()).toHaveLength(2));
    expect(set().map((r) => r.trigger)).toEqual([
      { type: 'weekly', weekday: 1, hour: 7, minute: 5, channelId: 'prayers' },
      { type: 'weekly', weekday: 7, hour: 7, minute: 5, channelId: 'prayers' },
    ]);
    expect(set()[0]!.content).toEqual({ title: 'Time to pray', body: 'Mom', data: { praying: [id] }, categoryIdentifier: 'prayer' });
    expect(phone.kinds).toContain('prayer');
  });

  it('for praying at all names nobody', async () => {
    await pray('Mom');
    await remindMe(ALL, every('21:00'));
    await told(() => expect(set()).toHaveLength(1));
    expect(set()[0]).toMatchObject({ content: { body: 'Your list is here when you’re ready.', data: { praying: [] } }, trigger: { type: 'daily', hour: 21, minute: 0 } });
    // with nobody named there's nothing to mark, and with somebody there is
    expect(set()[0]!.content.categoryIdentifier).toBeUndefined();
    const id = (await listNotes({ type: 'prayer' }))[0]!.id;
    await remindMe(id, every('21:00'));
    await told(() => expect(says()).toEqual(['Mom']));
    expect(set()[0]!.content.categoryIdentifier).toBe('prayer');
  });

  it('stops when it’s answered or deleted, and is back when that’s undone', async () => {
    const [mom, job] = [await pray('Mom'), await pray('A new job')];
    await remindMe(mom, every('07:00'));
    await remindMe(job, every('07:00'));
    await told(() => expect(says()).toEqual(['A new job and Mom']));
    await setAnswered(mom, { on: '2026-12-30', how: null });
    await told(() => expect(says()).toEqual(['A new job']));
    await setAnswered(mom, null);
    await told(() => expect(says()).toEqual(['A new job and Mom']));
    await deleteNote(job);
    await told(() => expect(says()).toEqual(['Mom']));
    await putBackDeleted('note', job);
    await told(() => expect(says()).toEqual(['A new job and Mom']));
  });

  it('is forgotten once the prayer can’t be put back', async () => {
    const id = await pray('Mom');
    await remindMe(id, every('07:00'));
    await deleteNote(id);
    await told(() => expect(set()).toHaveLength(0));
    expect(settings.get().reminders).toHaveProperty(id);
    await (await userDb()).runAsync('UPDATE notes SET deleted_at = ? WHERE id = ?', Date.now() - 31 * 86_400_000, id);
    await remindMe(ALL, every('08:00'));
    await told(() => expect(Object.keys(settings.get().reminders)).toEqual([ALL]));
  });

  it('is changed in place, and leaves Light for today alone', async () => {
    phone.schedule.set('daylight-2026-12-31', { identifier: 'daylight-2026-12-31', content: { body: 'light' } });
    const id = await pray('Mom');
    await remindMe(id, every('07:00'));
    await remindMe(id, every('07:30'));
    await told(() => expect(set().map((r) => (r.trigger as { minute?: number } | undefined)?.minute)).toEqual([undefined, 30]));
    stopReminding(id);
    await told(() => expect(says()).toEqual(['light']));
    phone.schedule.clear();
  });

  it('keeps the one you chose last at the end, for the next one to start from', async () => {
    const [mom, job] = [await pray('Mom'), await pray('A new job')];
    for (const [id, time] of [[mom, '07:00'], [job, '08:00'], [mom, '09:00']] as const) await remindMe(id, every(time));
    expect(Object.values(settings.get().reminders).at(-1)).toEqual(every('09:00'));
  });

  it('isn’t turned on when the phone says no, or when there’s no room left', async () => {
    const id = await pray('Mom');
    phone.yes = false;
    expect(await remindMe(id, every('07:00'))).toBe('refused');
    expect(settings.get().reminders).toEqual({});
    phone.yes = true;
    // 34 places: four prayers on six days each at times of their own, and ten more every day
    const ids: string[] = [];
    for (let i = 0; i < 14; i++) ids.push(await pray(`Prayer ${i}`));
    updateSettings({ reminders: Object.fromEntries(ids.map((p, i) => [p, i < 4 ? { time: `0${i}:00`, days: [1, 2, 3, 4, 5, 6] } : every(`1${i - 4}:00`)])) });
    expect(await remindMe(id, every('20:00'))).toBe('full');
    expect(settings.get().reminders).not.toHaveProperty(id);
    // at a time that's there already it takes no more room, and neither does one for a prayer that was answered
    expect(await remindMe(id, every('10:00'))).toBe('on');
    await setAnswered(ids[0]!, { on: '2026-12-30', how: null });
    expect(await remindMe(id, every('20:00'))).toBe('on');
  });

  it('keeps a change made while notifications are off, for when they’re on again', async () => {
    const id = await pray('Mom');
    await remindMe(id, every('07:00'));
    phone.yes = false;
    expect(await remindMe(id, every('09:00'))).toBe('refused');
    expect(settings.get().reminders[id]).toEqual(every('09:00'));
    expect(set()).toEqual([]);
    phone.yes = true;
    await remindMe(id, every('09:00'));
    expect(set().map((r) => r.trigger)).toMatchObject([{ hour: 9 }]);
  });

  it('is told to Android again once it may set exact times', async () => {
    const id = await pray('Mom');
    phone.exact = false;
    await remindMe(id, every('07:00'));
    const [late] = [...phone.schedule.keys()];
    await remindMe(id, every('07:00'));
    expect([...phone.schedule.keys()]).toEqual([late]);
    phone.exact = true;
    await remindMe(id, every('07:00'));
    expect(phone.schedule.size).toBe(1);
    expect([...phone.schedule.keys()]).not.toEqual([late]);
  });

  it('says so when the phone doesn’t take it, and goes back to what it was', async () => {
    const id = await pray('Mom');
    phone.broken = true;
    expect(await remindMe(id, every('07:00'))).toBe('failed');
    expect(settings.get().reminders).toEqual({});
    phone.broken = false;
    expect(await remindMe(id, every('07:00'))).toBe('on');
    phone.broken = true;
    expect(await remindMe(id, every('09:00'))).toBe('failed');
    expect(settings.get().reminders[id]).toEqual(every('07:00'));
  });

  it('stays off when it’s turned off while a change is still being made', async () => {
    const id = await pray('Mom');
    await remindMe(id, every('07:00'));
    phone.asking = () => stopReminding(id);
    await remindMe(id, every('09:00'));
    expect(settings.get().reminders).toEqual({});
    await told(() => expect(set()).toEqual([]));
  });
});

describe('pressing one', () => {
  it('opens the prayer, and marks it only when you said you prayed', async () => {
    const id = await pray('Mom');
    await remindMe(id, every('07:00'));
    await told(() => expect(set()).toHaveLength(1));
    phone.heard!(press(set()[0]!));
    await told(() => expect(pressed.get()).toEqual([id]));
    expect((await getNote(id))!.prayed).toEqual([]);
    await openPressed(pressed.get()!);
    expect(phone.went).toEqual([{ pathname: '/journal', params: { tab: 'prayers' } }, { pathname: '/note', params: { id } }]);
    expect(pressed.get()).toBeNull();

    phone.cleared = [];
    phone.heard!(press(set()[0]!, 'prayed'));
    await told(() => expect(pressed.get()).toEqual([id]));
    expect((await getNote(id))!.prayed).toEqual([dayOf(Date.now())]);
    expect(phone.cleared).toEqual([set()[0]!.identifier]);
  });

  it('marks the evening it came for, though it’s pressed after midnight', async () => {
    const id = await pray('Mom');
    await remindMe(id, every('23:30'));
    vi.useFakeTimers({ now: new Date(2026, 11, 31, 0, 10), toFake: ['Date'] });
    try {
      phone.heard!(press(set()[0]!, 'prayed', new Date(2026, 11, 30, 23, 30).getTime()));
      await told(() => expect(pressed.get()).toEqual([id]));
      expect((await getNote(id))!.prayed).toEqual(['2026-12-30']);
      // one that has been there since yesterday morning is for the day you press it
      pressed.set(null);
      phone.heard!(press(set()[0]!, 'prayed', new Date(2026, 11, 30, 7, 0).getTime()));
      await told(() => expect(pressed.get()).toEqual([id]));
      expect((await getNote(id))!.prayed).toEqual(['2026-12-30', '2026-12-31']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks nothing on a prayer that has been answered or deleted since, and opens the list', async () => {
    const [mom, job] = [await pray('Mom'), await pray('A new job')];
    const old = { content: { data: { praying: [mom, job, 7, 'nobody'] } } } as unknown as NotificationRequestInput;
    await setAnswered(mom, { on: '2026-12-30', how: null });
    await deleteNote(job);
    phone.heard!(press(old, 'prayed'));
    await told(() => expect(pressed.get()).toEqual([]));
    expect((await getNote(mom))!.prayed).toEqual([]);
    expect(await (await userDb()).getAllAsync('SELECT * FROM prayed')).toEqual([]);
    await openPressed([]);
    expect(phone.went).toEqual([{ pathname: '/journal', params: { tab: 'prayers' } }]);
  });

  it('leaves Light for today’s to Light for today', async () => {
    phone.heard!({ actionIdentifier: 'open', notification: { request: { content: { data: { start: 43_001_001, end: 43_001_001 } } } } });
    await new Promise((r) => setTimeout(r, 30));
    expect(pressed.get()).toBeNull();
  });
});
