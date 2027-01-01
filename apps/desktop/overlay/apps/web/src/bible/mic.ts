/**
 * The microphone, in a browser. One recording at a time, and it's never lost by
 * accident: leaving what it's for stops it and keeps what's there. Only throwing
 * it away yourself doesn't. It's the same kind of sound the phone makes, so every
 * device can play it, and it goes nowhere but into the study.
 */
import { shapeOf } from '@bible-cli/study/voices';
import { create } from 'zustand';
import { RECORDS } from '~/bible/place';
import { tell } from './state';

/** Named in full: without the second part, some browsers put another kind of sound in it, which an iPhone can't play. */
const KIND = 'audio/mp4;codecs=mp4a.40.2';
/** Speech stays clear at this, and an hour of it is 22 MB. */
const BITS = 48_000;
/** Long enough for any prayer, and one that's forgotten still stops. The phone has the same. */
export const MOST_SECONDS = 60 * 60;
export const TICK_MS = 100;
/** How many of the latest levels are shown: one for each page of the longer side of the fan. */
const TAIL = 39;

/** Some browsers, like Firefox, can't make a sound that phones play. There it isn't offered. */
export const canRecord = (): boolean => RECORDS && typeof MediaRecorder === 'function' && !!navigator.mediaDevices && MediaRecorder.isTypeSupported(KIND);

export interface Recorded {
  sound: Uint8Array;
  seconds: number;
  shape: string;
}
type Keep = (r: Recorded) => Promise<unknown>;

export interface Taking {
  /** the place on the page that started it; only that one shows it */
  key: number;
  /** `stuck` is a finished recording that couldn't be kept yet, like in a browser that's out of room */
  status: 'starting' | 'on' | 'paused' | 'ending' | 'stuck';
  seconds: number;
  /** the latest levels, 0 to 1, the newest last */
  tail: number[];
  /** its place on the page is gone */
  left?: boolean;
  /** shown over everything: it couldn't be kept, and has no place on the page or is in the way of another */
  over?: boolean;
}
export const useTaking = create<{ now: Taking | null }>(() => ({ now: null }));
export const taking = (): Taking | null => useTaking.getState().now;
const put = (now: Taking | null) => useTaking.setState({ now });
const patch = (p: Partial<Taking>) => useTaking.setState(({ now }) => ({ now: now && { ...now, ...p } }));

/** What's being recorded, behind the store. */
interface Session {
  recorder: MediaRecorder;
  stream: MediaStream;
  hearing: AudioContext;
  keep: Keep;
  got: Blob[];
  levels: number[];
  seconds: number;
  timer: ReturnType<typeof setInterval>;
  awake: Promise<WakeLockSentinel | null>;
}
let session: Session | null = null;
let waiting: { r: Recorded; keep: Keep } | null = null;
let ending: Promise<void> | null = null;
/** counts starts, so one that was called off while the browser was still asking knows it */
let turn = 0;

const letGo = (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop());
const why = (e: unknown): string =>
  ({
    NotAllowedError: 'The browser didn’t let Bible CLI use the microphone. You can allow it in its settings for this site.',
    NotFoundError: 'There’s no microphone here.',
  })[(e as { name?: string }).name ?? ''] ?? 'It couldn’t start recording. Something else may be using the microphone. Try again in a moment.';

let watched = false;
/** From the first recording on, for as long as the page is open. */
function watchPage(): void {
  if (watched) return;
  watched = true;
  // a browser asks before it closes a page that says this, and nothing else could save what's being said
  window.addEventListener('beforeunload', (e) => (session || waiting) && e.preventDefault());
  // a phone stops hearing for a page that isn't in front. At a computer, it's fine to look something up meanwhile
  document.addEventListener('visibilitychange', () => session && document.hidden && matchMedia('(pointer: coarse)').matches && void finishRecording());
}

/** Starts recording. `keep` is given the sound when it's over, however it ends. */
export async function startRecording(key: number, keep: Keep): Promise<void> {
  if (taking()) await finishRecording();
  if (taking()?.status === 'stuck') patch({ over: true }); // the last one comes first
  if (taking()) return;
  watchPage();
  const mine = ++turn;
  put({ key, status: 'starting', seconds: 0, tail: [] });
  let stream: MediaStream | null = null;
  let hearing: AudioContext | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
    if (mine !== turn) return letGo(stream);
    hearing = new AudioContext();
    const meter = hearing.createAnalyser();
    hearing.createMediaStreamSource(stream).connect(meter);
    const recorder = new MediaRecorder(stream, { mimeType: KIND, audioBitsPerSecond: BITS });
    const got: Blob[] = [];
    recorder.ondataavailable = (e) => void got.push(e.data);
    // a microphone that's unplugged ends it, and what was said until then is kept
    recorder.onstop = () => void finishRecording();
    recorder.start(1000);
    const heard = new Float32Array(meter.fftSize);
    let last = performance.now();
    const tick = () => {
      const s = session;
      if (!s || ending) return;
      const now = performance.now();
      if (recorder.state === 'recording') {
        s.seconds += (now - last) / 1000;
        meter.getFloatTimeDomainData(heard);
        s.levels.push(20 * Math.log10(Math.sqrt(heard.reduce((sum, x) => sum + x * x, 0) / heard.length)));
        patch({ status: 'on', seconds: s.seconds, tail: s.levels.slice(-TAIL).map((x) => Math.max(0, Math.min(1, (x + 50) / 45))) });
        if (s.seconds >= MOST_SECONDS) void finishRecording();
      }
      last = now;
    };
    const awake = navigator.wakeLock?.request('screen').catch(() => null) ?? Promise.resolve(null);
    session = { recorder, stream, hearing, keep, got, levels: [], seconds: 0, timer: setInterval(tick, TICK_MS), awake };
    patch({ status: 'on' });
  } catch (e) {
    if (stream) letGo(stream);
    void hearing?.close().catch(() => undefined);
    if (mine !== turn) return;
    put(null);
    throw new Error(why(e));
  }
}
export function pauseRecording(): void {
  if (!session || ending) return;
  session.recorder.pause();
  patch({ status: 'paused' });
}
export function resumeRecording(): void {
  if (!session || ending) return;
  session.recorder.resume();
  patch({ status: 'on' });
}

/** Stops it, and puts the microphone away. What it heard is in `got` then. */
async function putAway(s: Session): Promise<void> {
  session = null;
  clearInterval(s.timer);
  if (s.recorder.state !== 'inactive') {
    await new Promise<void>((ok) => {
      s.recorder.onstop = () => ok();
      s.recorder.stop();
    });
  }
  letGo(s.stream);
  void s.hearing.close().catch(() => undefined);
  void s.awake.then((a) => a?.release()).catch(() => undefined);
}

/** Stops, and keeps it. Safe to call when nothing is being recorded. */
export function finishRecording(): Promise<void> {
  return (ending ??= finish().finally(() => (ending = null)));
}
async function finish(): Promise<void> {
  if (waiting) return keepIt(waiting);
  const s = session;
  if (!s) {
    turn++; // called off before it began
    return put(null);
  }
  patch({ status: 'ending' });
  await putAway(s);
  // pressed twice by accident
  if (s.seconds < 0.8) return put(null);
  const sound = new Uint8Array(await new Blob(s.got).arrayBuffer());
  if (!sound.length) {
    put(null);
    return tell('That recording was lost. The browser stopped it before it could be kept.');
  }
  await keepIt({ r: { sound, seconds: s.seconds, shape: shapeOf(s.levels) }, keep: s.keep });
}
/** The place that shows it is going. What's there is kept, and if it can't be, it's shown on its own. */
export function leaveRecording(key: number): void {
  if (taking()?.key !== key) return;
  patch({ left: true });
  void finishRecording();
}
/** Puts one that's shown on its own out of sight. It comes back when you record again. */
export const putOff = (): void => patch({ over: false });
async function keepIt(w: { r: Recorded; keep: Keep }): Promise<void> {
  waiting = w;
  patch({ status: 'ending', seconds: w.r.seconds });
  try {
    await w.keep(w.r);
  } catch {
    return patch({ status: 'stuck', ...(taking()?.left ? { over: true } : null) });
  }
  waiting = null;
  put(null);
}

/** Stops, and throws it away. */
export async function dropRecording(): Promise<void> {
  if (ending) await ending;
  turn++;
  if (session) await putAway(session);
  waiting = null;
  put(null);
}
