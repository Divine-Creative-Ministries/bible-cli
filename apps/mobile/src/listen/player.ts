/**
 * The one player behind everything you can hear: the bar above the tabs, the
 * full screen, the lock screen and the line that follows along on the page.
 */
import { AccessibilityInfo, Platform } from 'react-native';
import { Asset } from 'expo-asset';
import { createAudioPlayer, type AudioPlayer, type AudioStatus } from 'expo-audio';
import { makeVerseId } from '@divine-creative-ministries/bible-core';
import { CHAPTERS, chapterIndex } from '@/data/bible';
import { putHeardAway, tellHeard } from '@/data/heardPlace';
import { fetchSoon, findKept, sourceOf } from '@/data/keepAudio';
import { chapterTimes, startOf, verseAt, voiceById, voiceFor, VOICES, type VoiceId } from '@/data/narration';
import { heardFor } from '@/data/readingTime';
import { settings, updateSettings } from '@/data/settings';
import { recordRead } from '@/data/user';
import { chapterBook, chapterName } from '@/lib/names';
import { createStore } from '@/lib/store';
import { canHush, soundMode, takeFloor } from './floor';

export type Sleep = { kind: 'chapter' } | { kind: 'at'; at: number };

export interface Listening {
  voice: VoiceId;
  book: number;
  chapter: number;
  /** `waiting` covers the first load and any wait for the network */
  status: 'waiting' | 'playing' | 'paused' | 'failed';
  time: number;
  duration: number;
  /** the verse being read; 0 while the chapter is announced */
  verse: number;
  sleep: Sleep | null;
  /** it's only held out to you: where you stopped, here or on another device. No recording is open until you go on */
  resting?: boolean;
}

/** Null when nothing is open to listen to. */
export const listening = createStore<Listening | null>(null);
const patch = (p: Partial<Listening>) => listening.set((l) => (l ? { ...l, ...p } : l));

export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

/**
 * A faster voice keeps its own pitch. `medium` is Apple's way for speech; `high` is its way for music, which
 * leaves a voice thin and robotic, and loud ones distorted. Android has one way, and it's made for speech.
 */
const setRate = (p: AudioPlayer, speed: number) => p.setPlaybackRate(speed, 'medium');

let player: AudioPlayer | null = null;
/** where to go once the recording is ready */
let pendingSeek: number | null = null;
/** on its way to another place until then, and where it says it is before it gets there is the old one */
let moving = 0;
/** a recording was just put on, and until then what comes in can still be about the one before it */
let changing = 0;
/** whether it should be playing, whatever the network is doing */
let wanted = false;
/** it ended where it was meant to, and is waiting at the start */
let over = false;
let art: string | undefined;
/** when your other devices last heard where you are */
let told = 0;
/** how much of this chapter has been heard, for the reading history */
let heard = 0;
let counted = false;
/** when the last word from the player came in, for the reading timer */
let lastWord = 0;

function ready(): AudioPlayer {
  if (player) return player;
  player = createAudioPlayer(null, { updateInterval: 200, keepAudioSessionActive: true });
  player.addListener('playbackStatusUpdate', onStatus);
  void Asset.fromModule(require('../../assets/art/listen.png'))
    .downloadAsync()
    .then((a) => {
      // a picture that comes with the app has a name on Android and no address, and its player closes the app over that
      art = a.localUri?.includes('://') ? a.localUri : undefined;
      nameIt();
    })
    .catch(() => undefined);
  return player;
}

function moveTo(p: AudioPlayer, to: number) {
  const until = Date.now() + 2000;
  moving = until;
  void p
    .seekTo(to, 0, 0)
    .catch(() => undefined)
    // unless someone has gone somewhere else since
    .then(() => moving === until && (moving = 0));
}

/** What the lock screen says. */
function nameIt() {
  const l = listening.get();
  if (!l || !player) return;
  const voice = voiceById(l.voice);
  player.setActiveForLockScreen(
    true,
    { title: chapterName(l.book, l.chapter), artist: voice.name, albumTitle: `${chapterBook(l.book)} · ${voice.translation}`, artworkUrl: art },
    { showSeekBackward: true, showSeekForward: true },
  );
}

function onStatus(s: AudioStatus) {
  const l = listening.get();
  // what's held out isn't what's in the player, if anything is
  if (!l || !player || l.resting) return;
  if (s.error) {
    wanted = false;
    return patch({ status: 'failed' });
  }
  // the last word from the recording before this one is about another chapter. This one starts at its start
  if (Date.now() < changing) {
    if (s.didJustFinish || !s.isLoaded || Math.abs(s.currentTime - (pendingSeek === null ? l.time : 0)) > 1) return;
    changing = 0;
  }
  if (s.didJustFinish) return finished(l);
  if (!s.isLoaded) {
    // Android's way of saying that it ran out of recording. Nothing is being said until the rest of it comes
    if (s.isBuffering && l.status === 'playing') patch({ status: 'waiting' });
    return;
  }
  if (pendingSeek !== null) {
    const to = pendingSeek;
    pendingSeek = null;
    return moveTo(player, to);
  }
  // nothing it says while it winds back is news; the lock screen can still start it again
  if (over && !s.playing) return;
  over = false;
  const times = chapterTimes(l.voice, l.book, l.chapter);
  const time = Date.now() < moving ? l.time : s.currentTime;
  // a call or another app can pause it, and the lock screen can start it again
  if (s.playing) wanted = true;
  else if (l.status === 'playing' && !s.isBuffering) wanted = false;
  const status = s.playing ? 'playing' : wanted ? 'waiting' : 'paused';
  // the lock screen can start it in the middle of something else
  if (s.playing && l.status !== 'playing') takeFloor('bible');
  const now = Date.now();
  if (s.playing) {
    // a jump ahead moves the recording and not the clock; a phone that dozed moves the clock and not the recording
    if (l.status === 'playing') heardFor(l.book, Math.min(now - lastWord, ((time - l.time) * 1000) / settings.get().speed));
    heard += Math.max(0, Math.min(1, time - l.time));
    if (!counted && heard > 8) {
      counted = true;
      if (!settings.get().pauseHistory) void recordRead(l.book, l.chapter, voiceById(l.voice).translation);
    }
  }
  lastWord = now;
  const verse = times ? verseAt(times, time) : 0;
  if (verse !== l.verse || status !== l.status) keepPlace({ ...l, time, verse }, status === 'paused' && l.status !== 'paused');
  listening.set({ ...l, time, duration: s.duration || times?.duration || l.duration, status, verse });
  if (l.sleep?.kind === 'at') drowse(l.sleep.at);
  const whole = s.duration || times?.duration;
  if (s.playing && whole && whole - time < 90) readyNext(l);
}

/** The last ten seconds of the sleep timer get quieter. */
function drowse(at: number) {
  if (!player) return;
  const left = at - Date.now();
  if (left <= 0) {
    pause();
    player.volume = 1;
    patch({ sleep: null });
  } else player.volume = Math.min(1, left / 10_000);
}

/** Who would read, going by your settings. */
export const voiceNow = () => voiceFor(settings.get().voice, settings.get().translation).id;

const next = (l: Listening, by: 1 | -1) => CHAPTERS[chapterIndex(l.book, l.chapter) + by];

let readied = '';
function readyNext(l: Listening) {
  const n = next(l, 1);
  const key = n ? `${l.voice} ${n.book} ${n.chapter}` : '';
  if (!n || l.sleep?.kind === 'chapter' || key === readied) return;
  readied = key;
  // if it doesn't come in time, or at all, the chapter streams instead
  void fetchSoon(l.voice, n.book, n.chapter, sourceOf(l.voice, l.book, l.chapter)).catch(() => undefined);
}

function finished(l: Listening) {
  const n = next(l, 1);
  if (!n || l.sleep?.kind === 'chapter') {
    wanted = false;
    over = true;
    keepPlace(null);
    // on another device you'd go on with the next one
    if (n) void tellHeard({ ...l, ...n, verse: 1, time: 0 });
    else void putHeardAway();
    // wound back, so pressing play hears it again
    void player?.seekTo(0, 0, 0).catch(() => undefined);
    const times = chapterTimes(l.voice, l.book, l.chapter);
    return patch({ status: 'paused', sleep: null, time: 0, verse: times ? verseAt(times, 0) : 0 });
  }
  open(l.voice, n.book, n.chapter, 0, true);
}

/** Where to pick it up next time. Your other devices hear of it when you stop, and otherwise once a minute, which is enough to go on from. */
function keepPlace(l: Listening | null, stopped = false) {
  if (l && (stopped || Date.now() - told > 60_000)) {
    told = Date.now();
    void tellHeard(l);
  }
  remember(l);
}
function remember(l: Listening | null) {
  updateSettings({ heard: l && { book: l.book, chapter: l.chapter, time: Math.round(l.time), voice: l.voice, at: Date.now() } });
  // a page that's following along is read to here too
  const page = settings.get().position;
  if (l?.verse && page.book === l.book && page.chapter === l.chapter) updateSettings({ place: makeVerseId(l.book, l.chapter, l.verse) });
}

function open(voice: VoiceId, book: number, chapter: number, at: number, play: boolean) {
  const p = ready();
  const was = listening.get();
  const times = chapterTimes(voice, book, chapter);
  const page = settings.get().position;
  heard = 0;
  counted = false;
  over = false;
  told = 0;
  wanted = play;
  listening.set({
    voice,
    book,
    chapter,
    status: play ? 'waiting' : 'paused',
    time: at,
    duration: times?.duration ?? 0,
    verse: times ? verseAt(times, at) : 0,
    sleep: was?.sleep ?? null,
  });
  // the page turns with the voice, for anyone reading along
  if (was && page.book === was.book && page.chapter === was.chapter && (was.book !== book || was.chapter !== chapter)) updateSettings({ position: { book, chapter }, place: null });
  pendingSeek = at > 0 ? at : null;
  moving = 0;
  changing = Date.now() + 2000;
  readied = '';
  p.volume = 1;
  p.replace({ uri: sourceOf(voice, book, chapter) });
  setRate(p, settings.get().speed);
  nameIt();
  if (play) start(p);
  else keepPlace(listening.get(), true);
}

/** Plays, once nothing else is. */
function start(p: AudioPlayer) {
  takeFloor('bible');
  void soundMode('play').then(() => wanted && p.play());
}

/** Listen to a chapter, from a verse if you name one, or from where you stopped. */
export function listen(book: number, chapter: number, verse?: number) {
  const l = listening.get();
  if (l && l.book === book && l.chapter === chapter && l.status !== 'failed') {
    if (verse) seekVerse(verse);
    return resume();
  }
  const place = settings.get().heard;
  const voice = voiceNow();
  const times = chapterTimes(voice, book, chapter);
  let again = 0;
  if (place && place.book === book && place.chapter === chapter && times) {
    // another voice gets to the same verse at another time
    const theirs = place.voice && place.voice !== voice ? chapterTimes(place.voice, book, chapter) : null;
    const at = theirs ? startOf(times, verseAt(theirs, place.time)) : place.time;
    if (at < times.duration - 4) again = at;
  }
  open(voice, book, chapter, verse && verse > 1 && times ? startOf(times, verse) : verse ? 0 : again, true);
  AccessibilityInfo.announceForAccessibility(`Playing ${chapterName(book, chapter)}`);
}

export function resume() {
  const l = listening.get();
  if (!l) return;
  // a recording that didn't load needs asking for again, not another press of play, and one that's only held out was never open
  if (l.status === 'failed' || l.resting) return open(l.voice, l.book, l.chapter, l.time, true);
  // a sleep timer that ran out while it was paused has done its job
  if (l.sleep?.kind === 'at' && l.sleep.at <= Date.now()) setSleep(null);
  wanted = true;
  over = false;
  patch({ status: 'waiting' });
  nameIt();
  start(ready());
}

export function pause() {
  const l = listening.get();
  if (!l || l.resting) return;
  wanted = false;
  player?.pause();
  patch({ status: 'paused' });
  keepPlace(l, true);
}

export const toggle = () => (['playing', 'waiting'].includes(listening.get()?.status ?? '') ? pause() : resume());

export function seek(time: number) {
  const l = listening.get();
  if (!l) return;
  const to = Math.max(0, Math.min(time, Math.max(0, l.duration - 0.5)));
  const times = chapterTimes(l.voice, l.book, l.chapter);
  patch({ time: to, verse: times ? verseAt(times, to) : 0 });
  if (l.resting) return;
  if (l.status === 'paused') keepPlace(listening.get(), true);
  if (pendingSeek !== null || !player?.isLoaded) pendingSeek = to;
  else moveTo(player, to);
}

export function seekVerse(verse: number) {
  const l = listening.get();
  const times = l && chapterTimes(l.voice, l.book, l.chapter);
  if (times) seek(verse <= 1 ? (times.starts[0] ?? 0) : startOf(times, verse));
}

/** A verse forward, or back to the start of this one, then the one before. Past either end it turns the chapter. */
export function skip(by: 1 | -1) {
  const l = listening.get();
  if (!l) return;
  const times = chapterTimes(l.voice, l.book, l.chapter);
  if (!times) return seek(l.time + by * 15);
  if (by === 1) {
    if (l.verse >= times.starts.length) return turnChapter(1);
    return seekVerse(l.verse + 1);
  }
  const intoIt = l.time - startOf(times, Math.max(1, l.verse));
  if (l.verse <= 1 && intoIt < 2) return turnChapter(-1);
  if (intoIt >= 2) return seekVerse(l.verse);
  let v = l.verse - 1;
  while (v > 1 && times.starts[v - 1] === null) v--;
  seekVerse(v);
}

export function turnChapter(by: 1 | -1) {
  const l = listening.get();
  const n = l && next(l, by);
  if (l && n) open(l.voice, n.book, n.chapter, 0, l.status !== 'paused');
}

export function setSpeed(speed: number) {
  updateSettings({ speed });
  if (player) setRate(player, speed);
}

/** Minutes from now, the end of the chapter, or not at all. */
export function setSleep(sleep: number | 'chapter' | null) {
  if (player) player.volume = 1;
  patch({ sleep: sleep === null ? null : sleep === 'chapter' ? { kind: 'chapter' } : { kind: 'at', at: Date.now() + sleep * 60_000 } });
}

/** Another voice picks up at the same verse. */
export function setVoice(voice: VoiceId) {
  updateSettings({ voice });
  const l = listening.get();
  if (!l || l.voice === voice) return;
  const times = chapterTimes(voice, l.book, l.chapter);
  const at = times && l.verse > 1 ? startOf(times, l.verse) : 0;
  if (l.resting) return hold({ ...l, voice, time: at });
  open(voice, l.book, l.chapter, at, l.status !== 'paused');
}

/** Has the player out at a moment, without a recording in it: for going on where you stopped. */
export function hold({ voice, book, chapter, time }: { voice: VoiceId; book: number; chapter: number; time: number }) {
  stop();
  const times = chapterTimes(voice, book, chapter);
  listening.set({ voice, book, chapter, status: 'paused', time, duration: times?.duration ?? 0, verse: times ? verseAt(times, time) : 0, sleep: null, resting: true });
}
function stop() {
  wanted = false;
  player?.pause();
  player?.clearLockScreenControls();
}
/** The player goes, here only: it was put away on another device, or it's too long ago. */
export function putAway() {
  stop();
  listening.set(null);
}

/** Put the player away, here and on your other devices. Listening to that chapter again still goes on from there. */
export function close() {
  const l = listening.get();
  const at = l && l.status !== 'failed' && !l.resting ? l : undefined;
  if (at) remember(at);
  void putHeardAway(at);
  putAway();
}

export function startListening() {
  if (Platform.OS === 'web') return;
  canHush('bible', () => ['playing', 'waiting'].includes(listening.get()?.status ?? '') && pause());
  findKept();
}
