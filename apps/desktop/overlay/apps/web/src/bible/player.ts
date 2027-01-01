/**
 * Reading aloud: the recordings the phone and the watch play, with every word
 * lit as it's heard. One chapter goes on into the next until you stop it, and
 * where you stop goes along to your other devices, so any of them can go on.
 */
import { spokenLines, wordStarts, type Said } from '@bible-cli/scripture/spoken';
import { AUDIO_HOME, VOICES, type VoiceId } from '@bible-cli/scripture/voices';
import { chapterName } from '@bible-cli/scripture/names';
import { byBookNum, BOOKS } from '@divine-creative-ministries/bible-core';
import { create } from 'zustand';
import david from '@bible-cli/times/david.words?url';
import hays from '@bible-cli/times/hays.words?url';
import { FACE } from '~/bible/place';
import { dayOf } from './art';
import { desk } from './desk';
import { finishRecording, taking, useTaking } from './mic';
import { chapterBeside, turn, useRoom, type Spot } from './state';

export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
export interface Player {
  /** the chapter that's on. Null when nothing is */
  at: Spot | null;
  voice: VoiceId;
  state: 'still' | 'waiting' | 'on' | 'failed';
  /** the page with the words on it is open */
  open: boolean;
  speed: number;
  /** it's only held out to you: where you stopped, here or on another device. Nothing is fetched until you go on */
  rest: { time: number; verse: number } | null;
}
export const usePlayer = create<Player>(() => ({ at: null, voice: 'hays', state: 'still', open: false, speed: 1, rest: null }));
const get = usePlayer.getState;
const set = usePlayer.setState;
/** Something is on, or paused. What's only held out to you isn't. */
export const playing = (): boolean => !!get().at && !get().rest;
export const voiceOf = (id: VoiceId) => VOICES.find((v) => v.id === id)!;

const sound = new Audio();
sound.preload = 'auto';
export const now = (): number => get().rest?.time ?? sound.currentTime;
export const length = (): number => (Number.isFinite(sound.duration) ? sound.duration : 0);
sound.addEventListener('playing', () => set({ state: 'on' }));
// one or the other: the microphone would hear it
sound.addEventListener('play', () => taking() && void finishRecording());
useTaking.subscribe(({ now }) => now?.status === 'starting' && sound.pause());
sound.addEventListener('waiting', () => get().state === 'on' && set({ state: 'waiting' }));
sound.addEventListener('pause', () => {
  if (get().state !== 'failed') set({ state: 'still' });
  // at its end it goes on into the next one, which is where you are then
  if (!sound.ended) keep();
});
sound.addEventListener('error', () => sound.getAttribute('src') && set({ state: 'failed' }));
sound.addEventListener('ended', () => {
  const { at } = get();
  const next = at && chapterBeside(at, 1);
  if (next) play(next);
  else stop();
});

/** Plays a chapter, from its start unless you say where. The page goes along when it was on the same one. */
export function play(at: Spot, voice = get().voice, from = 0): void {
  const was = get().at;
  const page = useRoom.getState().spot;
  const beside = !!was && was.book === page.book && was.chapter === page.chapter;
  const next = was && chapterBeside(was, 1);
  if (beside && next?.book === at.book && next.chapter === at.chapter) turn(1);
  put(at, voice, from);
  set({ state: 'waiting' });
  start();
  keep();
}
/** Has it ready at a moment, without playing it. */
function put(at: Spot, voice: VoiceId, from: number): void {
  set({ at, voice, state: 'still', rest: null });
  sound.src = `${AUDIO_HOME}/${voiceOf(voice).path(at.book, at.chapter)}`;
  sound.playbackRate = sound.defaultPlaybackRate = get().speed;
  if (from) sound.currentTime = from;
  told(at, voice);
}
function start(): void {
  // stopping it before it got going isn't trouble
  sound.play().catch((e: Error) => e.name !== 'AbortError' && set({ state: 'failed' }));
}
/** The voice you chose. It's asked for before it's needed: a browser only lets a click start a sound, and not a while after it. */
let chosen: VoiceId | undefined;
export const knowVoice = (): Promise<void> =>
  desk.setting('voice').then(
    (kept) => void (chosen = VOICES.find((v) => v.id === kept)?.id),
    () => undefined,
  );
/** Opens the page with the words, and plays what's on the Bible's page unless something is on already. A chapter you stopped in the middle of goes on from there. */
export function listen(): void {
  const { at, rest } = get();
  set({ open: true });
  if (at && !rest) return;
  const { spot, translation } = useRoom.getState();
  if (last && last.book === spot.book && last.chapter === spot.chapter) return play(spot, last.voice, last.time);
  // the one you chose, or whoever reads the translation that's on the page
  play(spot, chosen ?? VOICES.find((v) => v.translation === translation)?.id ?? 'hays');
}
/** The page with the words of what's on, or of where you stopped. */
export function openPage(): void {
  const { at, voice, rest } = get();
  if (at && rest) put(at, voice, rest.time);
  set({ open: true });
}
export function toggle(): void {
  const { at, voice, rest } = get();
  if (!at) return listen();
  if (rest) return play(at, voice, rest.time);
  if (get().state === 'on' || get().state === 'waiting') return sound.pause();
  if (get().state === 'failed') sound.load();
  set({ state: 'waiting' });
  start();
}
export function seek(to: number): void {
  sound.currentTime = Math.max(0, Math.min(length() || to, to));
  if (!sound.paused) return;
  // nothing is going to stop, so this is where you are. Once, when you've let go of it
  clearTimeout(moved);
  moved = setTimeout(keep, 400);
}
export const skip = (by: number): void => seek(now() + by);
export function another(by: 1 | -1): void {
  const { at } = get();
  if (!at) return;
  // back to the start of this one first, the way any player does
  if (by < 0 && now() > 5) return seek(0);
  const to = chapterBeside(at, by);
  if (to) play(to);
}
export function setSpeed(speed: number): void {
  sound.playbackRate = sound.defaultPlaybackRate = speed;
  set({ speed });
}
export function setVoice(voice: VoiceId): void {
  chosen = voice;
  void desk.keepSetting('voice', voice).catch(() => undefined);
  const { at } = get();
  if (!at || voice === get().voice) return;
  const [was, time, on] = [get().voice, now(), get().state === 'on' || get().state === 'waiting'];
  sound.pause();
  // the other one gets to the same verse at another moment
  void verseAt(was, at, time)
    .then((verse) => (verse > 1 ? momentOf(voice, at, verse) : 0))
    .catch(() => 0)
    .then((from) => {
      if (get().at !== at) return;
      if (on) play(at, voice, from);
      else put(at, voice, from);
    });
}
/** Puts it away, here and on your other devices. Listening to that chapter again still goes on from there. */
export function stop(): void {
  if (!sound.ended && get().state !== 'failed') keep();
  if (last) last = { ...last, shut: true };
  // before anything looks at what's written down
  inTurn(() => desk.shutHeard());
  hush();
}
function hush(): void {
  clearTimeout(moved);
  moved = undefined;
  set({ at: null, open: false, state: 'still', rest: null });
  sound.pause();
  sound.removeAttribute('src');
  sound.load();
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
}

// -------------------------------------------------- picking up where you stopped

/** Longer ago than this, it isn't held out to you any more. Listening to that chapter still goes on from there. */
const HOLD_MS = 7 * 24 * 60 * 60_000;
/** The last moment you were listening to, on any of your devices. */
let last: { book: number; chapter: number; time: number; voice: VoiceId; shut: boolean } | null = null;
let keptAt = 0;
/** You've moved to another moment while it was still, and that isn't written down yet. */
let moved: ReturnType<typeof setTimeout> | undefined;
/** One after the other: a moment that's late mustn't bring back what you've put away since. */
let writing: Promise<unknown> = Promise.resolve();
let writes = 0;
function inTurn(work: () => Promise<unknown>): void {
  writes++;
  writing = writing.then(work).catch(() => undefined);
}

/** Writes down where you are, for your other devices. */
export function keep(): void {
  clearTimeout(moved);
  moved = undefined;
  const { at, voice, rest } = get();
  if (!at || rest) return;
  const time = sound.currentTime;
  keptAt = Date.now();
  last = { ...at, time, voice, shut: false };
  const verse = verseAt(voice, at, time).catch(() => 1);
  inTurn(async () => desk.keepHeard({ ...at, verse: await verse, translation: voiceOf(voice).translation, voice, time }));
}
/** Nobody may be looking for a while: where you are goes to your other devices now. */
export function leaving(): void {
  if (get().state === 'on' || moved) keep();
  void writing.then(() => desk.leaving()).catch(() => undefined);
}
/** Holds out where you stopped, when that was on another device or before this window was opened. What's playing is left alone. */
export async function pickUp(): Promise<void> {
  await writing;
  const was = writes;
  const heard = await desk.lastHeard();
  // you did something here meanwhile, so that's an old answer
  if (was !== writes) return pickUp();
  const { at, state, open, rest } = get();
  const voice = VOICES.find((v) => v.id === heard?.voice)?.id;
  const elsewhere = !!heard?.elsewhere;
  // it's on here, or you stopped here last
  if (at && !rest && (state === 'on' || state === 'waiting' || !elsewhere)) return;
  last = heard && voice ? { book: heard.book, chapter: heard.chapter, time: heard.time, voice, shut: heard.shut } : null;
  // the page with the words isn't taken away while it's open
  if (!heard || !voice || heard.shut || Date.now() - heard.at > HOLD_MS) return at && !open ? hush() : undefined;
  const to = { book: heard.book, chapter: heard.chapter };
  // it goes along to where you've got to since
  if (at && open) return put(to, voice, heard.time);
  if (at && !rest) hush();
  set({ at: to, voice, state: 'still', rest: { time: heard.time, verse: heard.verse } });
}

/** The computer's or the phone's own buttons for what's playing. */
function told({ book, chapter }: Spot, voice: VoiceId): void {
  if (!('mediaSession' in navigator)) return;
  const m = navigator.mediaSession;
  m.metadata = new MediaMetadata({ title: chapterName(book, chapter), artist: voiceOf(voice).credit, album: 'Bible CLI', artwork: [{ src: FACE, sizes: '512x512', type: 'image/png' }] });
  const on = (what: MediaSessionAction, f: (d: MediaSessionActionDetails) => void) => {
    try {
      m.setActionHandler(what, f);
    } catch {
      // this browser hasn't got that button
    }
  };
  on('play', () => start());
  on('pause', () => sound.pause());
  on('seekbackward', () => skip(-15));
  on('seekforward', () => skip(15));
  on('previoustrack', () => another(-1));
  on('nexttrack', () => another(1));
  on('seekto', (d) => d.seekTime !== undefined && seek(d.seekTime));
}

// ---------------------------------------------------------------- the words

const files = new Map<VoiceId, Promise<Uint8Array>>();
function timesOf(voice: VoiceId): Promise<Uint8Array> {
  let f = files.get(voice);
  if (!f) {
    f = fetch({ hays, david }[voice]).then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    });
    f.catch(() => files.delete(voice));
    files.set(voice, f);
  }
  return f;
}
const before = new Map<number, number>();
let sum = 0;
for (const b of BOOKS) before.set(b.bookNum, sum), (sum += b.chapters);

export interface ChapterWords {
  verses: Said[];
  /** when each word starts. Empty when that isn't known, and then it's only a page to read */
  starts: number[];
}
export async function chapterWords(voice: VoiceId, { book, chapter }: Spot, most: number): Promise<ChapterWords> {
  const [page, file] = await Promise.all([desk.chapter(voiceOf(voice).translation, book, chapter), timesOf(voice).catch(() => null)]);
  const verses = spokenLines(page.verses, most);
  const last = verses.at(-1)?.lines.at(-1);
  const starts = file && byBookNum.has(book) ? wordStarts(file, before.get(book)! + chapter - 1) : [];
  return { verses, starts: last && starts.length === last.from + last.ends.length ? starts : [] };
}

/** The words of the last chapter that was asked about, for finding a verse by its moment. */
let known: { key: string; words: Promise<ChapterWords> } | null = null;
function wordsOf(voice: VoiceId, at: Spot): Promise<ChapterWords> {
  const key = `${voice} ${at.book} ${at.chapter}`;
  if (known?.key === key) return known.words;
  const mine = (known = { key, words: chapterWords(voice, at, 40) });
  // what didn't come is asked for again the next time
  const forget = () => void (known === mine && (known = null));
  mine.words.then((w) => w.starts.length || forget(), forget);
  return mine.words;
}
/** The verse that's being read at a moment. */
async function verseAt(voice: VoiceId, at: Spot, time: number): Promise<number> {
  const { verses, starts } = await wordsOf(voice, at);
  const on = verses.findLast((v) => v.lines.length && (starts[v.lines[0]!.from] ?? Infinity) <= time + 0.2);
  return Math.max(1, on?.verse ?? 1);
}
async function momentOf(voice: VoiceId, at: Spot, verse: number): Promise<number> {
  const { verses, starts } = await wordsOf(voice, at);
  return starts[verses.find((v) => v.verse >= verse)?.lines[0]?.from ?? -1] ?? 0;
}

// -------------------------------------------------------- what counts as heard

let heard = 0;
let counted = '';
let beat = 0;
setInterval(() => {
  const { at, state, voice } = get();
  if (!at || state !== 'on') return void (beat = 0);
  const t = Date.now();
  if (beat) heard += Math.min(2, (t - beat) / 1000);
  beat = t;
  // once a minute is enough for another device to go on from
  if (t - keptAt > 60_000) keep();
  const key = `${voice} ${at.book} ${at.chapter}`;
  if (heard >= 15) {
    const s = Math.round(heard);
    heard = 0;
    void desk.spent([{ day: dayOf(), book: at.book, read_s: 0, heard_s: s }]).catch(() => undefined);
    // the same as on the phone: a chapter you've stayed with is one you've been through
    if (counted !== key) (counted = key), void desk.read(at.book, at.chapter, voiceOf(voice).translation).catch(() => undefined);
  }
}, 1000);
