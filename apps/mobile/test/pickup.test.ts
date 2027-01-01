/// <reference types="node" />
/** Going on where you stopped: what the phone writes down, and what it holds out from your other devices. */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ said: [] as Array<(s: string) => void>, state: 'active' }));
const sound = vi.hoisted(() => ({
  tell: (_: object) => undefined as void,
  put: [] as string[],
  player: { play: () => undefined, pause: () => undefined, replace: (_: { uri: string }) => undefined as void, seekTo: async () => undefined, setPlaybackRate: () => undefined, setActiveForLockScreen: () => undefined, clearLockScreenControls: () => undefined, volume: 1, isLoaded: true },
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
  AccessibilityInfo: { announceForAccessibility: () => undefined },
  AppState: { addEventListener: (_: string, f: (s: string) => void) => app.said.push(f), get currentState() { return app.state; } },
}));
vi.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => ({ localUri: null }) }) } }));
vi.mock('expo-audio', () => ({
  createAudioPlayer: () => ({ ...sound.player, replace: ({ uri }: { uri: string }) => void sound.put.push(uri), addListener: (_: string, f: (s: object) => void) => void (sound.tell = f) }),
}));
vi.mock('@/data/packs', () => ({ isInstalled: () => true, openPack: async () => null }));
// Metro turns this into part of the bundle; here it reads the file, and a picture is only its name
const read = createRequire(fileURLToPath(new URL('../src/data/narration.ts', import.meta.url)));
read.extensions['.png'] = (m) => void (m.exports = 'a picture');
vi.stubGlobal('require', read);
vi.mock('@/data/keepAudio', () => ({ findKept: () => undefined, fetchSoon: async () => undefined, sourceOf: (...of: unknown[]) => of.join(' ') }));
vi.mock('@/listen/floor', () => ({ canHush: () => undefined, soundMode: async () => undefined, takeFloor: () => undefined }));

import { DEFAULT_SETTINGS, settings, updateSettings } from '@/data/settings';
import { clearHistory, HEARD_ID, keepHeard, lastHeard, lastPlace, placeElsewhere, placeId, userDb } from '@/data/user';
import { bump, revisions } from '@/lib/store';
import { close, listen, listening, pause, resume, seek, setVoice } from '@/listen/player';
import { readElsewhere, startPickingUp, stayHere } from '@/sync/pickup';

/** What another device wrote, as it arrives here. */
async function arrives(p: { book: number; chapter: number; verse: number; voice?: string; time?: number; shut?: 0 | 1 }, at = Date.now()) {
  await (await userDb()).runAsync(
    'INSERT OR REPLACE INTO places (id, book, chapter, verse, translation, voice, time, shut, seen, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,0,?,?)',
    p.voice ? HEARD_ID : placeId(p.book), p.book, p.chapter, p.verse, 'BSB', p.voice ?? null, p.time ?? null, p.shut ?? 0, at, at,
  );
  bump('places');
  await settle();
}
const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
  await new Promise((r) => setImmediate(r));
};
const leave = async () => {
  app.state = 'background';
  app.said.forEach((f) => f('background'));
  await settle();
  app.state = 'active';
};
const goTo = (book: number, chapter: number, verse?: number) => updateSettings({ position: { book, chapter }, place: verse ? (book * 1000 + chapter) * 1000 + verse : null });
const goes = (time: number, more = {}) => sound.tell({ isLoaded: true, playing: true, currentTime: time, duration: 390, ...more });

beforeEach(async () => {
  if (listening.get()) close();
  await settle();
  await (await userDb()).execAsync('DELETE FROM places; DELETE FROM reading_events');
  updateSettings({ ...DEFAULT_SETTINGS, onboarded: true });
  startPickingUp();
  await leave();
  await (await userDb()).execAsync('DELETE FROM places');
  readElsewhere.set(null);
  sound.put.length = 0;
});

describe('reading', () => {
  it('is written down once you’ve gone somewhere, and goes out when you look away', async () => {
    const before = revisions.get().places ?? 0;
    await leave();
    // where the app opened is no news
    expect(await lastPlace()).toBeNull();
    goTo(45, 8, 12);
    await leave();
    expect(await lastPlace()).toMatchObject({ book: 45, chapter: 8, verse: 12, translation: 'BSB' });
    expect(revisions.get().places).toBe(before + 1);
  });
  it('isn’t while your history is paused', async () => {
    updateSettings({ pauseHistory: true });
    goTo(45, 9);
    await leave();
    expect(await lastPlace()).toBeNull();
  });
  it('further on, on another device, is offered, and the page stays where it is', async () => {
    goTo(43, 3, 16);
    await leave();
    await arrives({ book: 45, chapter: 8, verse: 12 }, Date.now() + 5);
    expect(readElsewhere.get()).toMatchObject({ book: 45, chapter: 8, verse: 12 });
    expect(settings.get().position).toEqual({ book: 43, chapter: 3 });
    stayHere();
    await settle();
    expect(readElsewhere.get()).toBeNull();
    expect(await placeElsewhere()).toBeNull();
  });
  it('isn’t offered when that’s where you are, and turning the page is an answer', async () => {
    goTo(45, 8, 11);
    await arrives({ book: 45, chapter: 8, verse: 12 });
    expect(readElsewhere.get()).toBeNull();
    await arrives({ book: 1, chapter: 2, verse: 3 }, Date.now() + 5);
    expect(readElsewhere.get()).not.toBeNull();
    goTo(45, 8, 30);
    expect(readElsewhere.get()).not.toBeNull();
    goTo(45, 9);
    expect(readElsewhere.get()).toBeNull();
  });
});

describe('listening', () => {
  it('on another device is held out here, with no recording open until you go on', async () => {
    await arrives({ book: 43, chapter: 5, verse: 18, voice: 'hays', time: 137 });
    expect(listening.get()).toMatchObject({ book: 43, chapter: 5, verse: 18, time: 137, status: 'paused', resting: true });
    expect(settings.get().heard).toMatchObject({ book: 43, chapter: 5, time: 137, voice: 'hays' });
    expect(sound.put).toEqual([]);
    resume();
    expect(sound.put).toEqual(['hays 43 5']);
    expect(listening.get()).toMatchObject({ time: 137, status: 'waiting' });
    expect(listening.get()!.resting).toBeUndefined();
  });
  it('goes on from there in another voice, or from where you put it', async () => {
    await arrives({ book: 43, chapter: 5, verse: 18, voice: 'hays', time: 137 });
    setVoice('david');
    expect(listening.get()).toMatchObject({ voice: 'david', verse: 18, resting: true });
    seek(20);
    expect(listening.get()).toMatchObject({ time: 20, resting: true });
    expect(sound.put).toEqual([]);
    // nobody has gone on yet
    expect(await lastHeard()).toMatchObject({ voice: 'hays', time: 137, elsewhere: true });
  });
  it('put away on another device goes here too, and what’s playing is left alone', async () => {
    await arrives({ book: 43, chapter: 5, verse: 18, voice: 'hays', time: 137 });
    await arrives({ book: 43, chapter: 5, verse: 18, voice: 'hays', time: 137, shut: 1 }, Date.now() + 5);
    expect(listening.get()).toBeNull();
    listen(1, 1);
    await arrives({ book: 43, chapter: 5, verse: 18, voice: 'hays', time: 137 }, Date.now() + 10);
    expect(listening.get()).toMatchObject({ book: 1, chapter: 1, status: 'waiting' });
  });
  it('a week ago isn’t held out', async () => {
    await arrives({ book: 43, chapter: 5, verse: 18, voice: 'hays', time: 137 }, Date.now() - 8 * 86_400_000);
    expect(listening.get()).toBeNull();
  });
  it('here is told when you stop, and put away everywhere when you close it', async () => {
    listen(43, 5);
    goes(0);
    goes(40);
    await settle();
    expect(await lastHeard()).toMatchObject({ book: 43, chapter: 5, elsewhere: false });
    goes(41);
    pause();
    await settle();
    expect(await lastHeard()).toMatchObject({ time: 41, shut: false, translation: 'BSB' });
    // and nothing here is changed by its own word coming round
    expect(listening.get()).toMatchObject({ status: 'paused', time: 41 });
    expect(listening.get()!.resting).toBeUndefined();
    close();
    await settle();
    expect(await lastHeard()).toMatchObject({ time: 41, shut: true });
  });
  it('is closed once and for all, and that chapter goes on from the last moment', async () => {
    listen(43, 5);
    goes(0);
    goes(40);
    await settle();
    const seen: unknown[] = [];
    const off = listening.subscribe(() => seen.push(listening.get()));
    goes(52);
    close();
    await settle();
    off();
    // gone, and never held out again in between
    expect(seen.filter((l) => l && (l as { resting?: true }).resting)).toEqual([]);
    expect(listening.get()).toBeNull();
    expect(await lastHeard()).toMatchObject({ time: 52, shut: true });
    listen(43, 5);
    expect(listening.get()).toMatchObject({ time: 52 });
  });
  it('is forgotten with your history, wherever that was erased', async () => {
    listen(43, 5);
    goes(0);
    goes(40);
    close();
    await settle();
    expect(settings.get().heard).toMatchObject({ chapter: 5 });
    await new Promise((r) => setTimeout(r, 5));
    await clearHistory();
    bump('places');
    await settle();
    expect(settings.get().heard).toBeNull();
  });
  it('to the end of a chapter goes on with the next', async () => {
    listen(43, 5);
    goes(0);
    goes(389);
    goes(390, { didJustFinish: true });
    goes(0);
    await settle();
    expect(await lastHeard()).toMatchObject({ book: 43, chapter: 6 });
  });
  it('from before, written down late, never outdoes what you’ve listened to since', async () => {
    const now = Date.now();
    await arrives({ book: 43, chapter: 5, verse: 18, voice: 'hays', time: 137 }, now);
    expect(await keepHeard({ book: 1, chapter: 1, verse: 1, translation: 'BSB', voice: 'hays', time: 9 }, now - 1000)).toBe(false);
    expect(await lastHeard()).toMatchObject({ time: 137 });
    expect(await keepHeard({ book: 1, chapter: 1, verse: 1, translation: 'BSB', voice: 'hays', time: 9 }, now + 1000)).toBe(true);
    expect(await lastHeard()).toMatchObject({ time: 9, at: now + 1000 });
  });
});
