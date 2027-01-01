/**
 * The microphone. One recording at a time, and it's never lost by accident:
 * leaving the page or the app stops it and keeps what's there. Only throwing it
 * away yourself doesn't.
 */
import { AccessibilityInfo, Alert, AppState, Linking, Platform } from 'react-native';
import { File } from 'expo-file-system';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { AudioModule, AudioQuality, IOSOutputFormat, requestRecordingPermissionsAsync, type AudioRecorder } from 'expo-audio';
import { runTimeSaid, shapeOf } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { stopSaying } from '@/lib/sayWord';
import { createStore } from '@/lib/store';
import { canHush, soundMode, takeFloor } from './floor';

/** Speech stays clear at this, and an hour of it is 14 MB. */
const HOW = {
  extension: '.m4a',
  sampleRate: 22_050,
  numberOfChannels: 1,
  bitRate: 32_000,
  isMeteringEnabled: true,
  ...(Platform.OS === 'ios' ? { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.HIGH } : { outputFormat: 'mpeg4', audioEncoder: 'aac' }),
};
/** Long enough for any prayer, and a phone left on the table still stops. */
export const MOST_SECONDS = 60 * 60;
export const TICK_MS = 100;
/** How many of the latest levels are shown: one for each page of the longer side of the fan. */
const TAIL = 39;

export interface Recorded {
  uri: string;
  seconds: number;
  shape: string;
  bytes: number;
}
type Keep = (r: Recorded) => Promise<unknown>;

export interface Taking {
  /** the place on the page that started it; only that one shows it */
  key: string;
  /** `stuck` is a finished recording that couldn't be kept yet, like on a full phone */
  status: 'starting' | 'on' | 'paused' | 'ending' | 'stuck';
  seconds: number;
  /** the latest levels, 0 to 1, the newest last */
  tail: number[];
}
export const taking = createStore<Taking | null>(null);
const patch = (p: Partial<Taking>) => taking.set((t) => (t ? { ...t, ...p } : t));

/** What's being recorded, behind the store. */
interface Session {
  recorder: AudioRecorder;
  keep: Keep;
  levels: number[];
  seconds: number;
  uri: string | null;
  timer: ReturnType<typeof setInterval>;
}
let session: Session | null = null;
let waiting: { r: Recorded; keep: Keep } | null = null;
let ending: Promise<void> | null = null;
/** counts starts, so one that was called off while the phone was still asking knows it */
let turn = 0;

const AWAKE = 'recording';

function refused(canAsk: boolean) {
  if (canAsk) return;
  Alert.alert('Bible CLI can’t use the microphone', 'It was turned off for this app. You can turn it on in your phone’s settings.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open settings', onPress: () => void Linking.openSettings() },
  ]);
}

/** Starts recording. `keep` is given the sound when it's over, however it ends. */
export async function startRecording(key: string, keep: Keep): Promise<void> {
  if (taking.get()) await finishRecording();
  if (taking.get()) return; // the last one is still stuck, and comes first
  const mine = ++turn;
  taking.set({ key, status: 'starting', seconds: 0, tail: [] });
  let recorder: AudioRecorder | null = null;
  try {
    const p = await requestRecordingPermissionsAsync();
    if (mine !== turn) return;
    if (!p.granted) {
      taking.set(null);
      return refused(p.canAskAgain);
    }
    takeFloor('mic');
    stopSaying();
    haptic.open(); // before the microphone opens: it would hear it
    await soundMode('record');
    recorder = new AudioModule.AudioRecorder(HOW as never);
    await recorder.prepareToRecordAsync();
    if (mine !== turn) {
      recorder.release();
      return void soundMode('play');
    }
    recorder.record();
    session = { recorder, keep, levels: [], seconds: 0, uri: recorder.getStatus().url ?? recorder.uri, timer: setInterval(tick, TICK_MS) };
    patch({ status: 'on' });
    void activateKeepAwakeAsync(AWAKE).catch(() => undefined);
  } catch {
    recorder?.release();
    void soundMode('play');
    if (mine !== turn) return;
    taking.set(null);
    Alert.alert('It couldn’t start recording', 'Something else may be using the microphone, like a call. Try again in a moment.');
  }
}

function tick() {
  if (!session || ending) return;
  const s = session.recorder.getStatus();
  const seconds = s.durationMillis / 1000;
  if (s.isRecording) {
    session.seconds = seconds;
    session.levels.push(s.metering ?? -160);
    const tail = session.levels.slice(-TAIL).map((x) => Math.max(0, Math.min(1, (x + 50) / 45)));
    taking.set((t) => t && { ...t, status: 'on', seconds, tail });
    if (seconds >= MOST_SECONDS) void finishRecording();
  } else if (taking.get()?.status === 'on') {
    // a call, or something else that took the microphone; it goes on by itself, or when you press
    patch({ status: 'paused' });
  }
}

export function pauseRecording(): void {
  if (!session || ending) return;
  session.recorder.pause();
  haptic.pick();
  patch({ status: 'paused' });
}
export function resumeRecording(): void {
  if (!session || ending) return;
  takeFloor('mic');
  haptic.pick();
  try {
    session.recorder.record();
    patch({ status: 'on' });
  } catch {
    // still in the call
  }
}

/** Puts the microphone away. */
function putAway(s: Session) {
  clearInterval(s.timer);
  s.recorder.release();
  session = null;
  void soundMode('play');
  void deactivateKeepAwake(AWAKE).catch(() => undefined);
}
const erase = (uri: string | null) => {
  try {
    if (uri) new File(uri).delete();
  } catch {
    // only in the cache, which the phone clears by itself
  }
};

/** Stops, and keeps it. Safe to call when nothing is being recorded. */
export function finishRecording(): Promise<void> {
  return (ending ??= finish().finally(() => (ending = null)));
}
async function finish(): Promise<void> {
  if (waiting) return void (await keepIt(waiting));
  const s = session;
  if (!s) {
    turn++; // called off before it began
    return taking.set(null);
  }
  patch({ status: 'ending' });
  clearInterval(s.timer);
  // iOS forgets how long it was once it stops
  const seconds = Math.max(s.seconds, s.recorder.getStatus().durationMillis / 1000);
  let stopped = true;
  try {
    await s.recorder.stop();
  } catch {
    stopped = false;
  }
  const uri = s.uri;
  putAway(s);
  const bytes = uri ? new File(uri).size : 0;
  // pressed twice by accident
  if (seconds < 0.8) {
    erase(uri);
    return taking.set(null);
  }
  if (!stopped || !uri || !bytes) {
    erase(uri);
    taking.set(null);
    return Alert.alert('That recording was lost', 'The phone stopped it before it could be kept.');
  }
  haptic.done();
  await keepIt({ r: { uri, seconds, shape: shapeOf(s.levels), bytes }, keep: s.keep });
}

async function keepIt(w: { r: Recorded; keep: Keep }): Promise<void> {
  waiting = w;
  patch({ status: 'ending', seconds: w.r.seconds });
  try {
    await w.keep(w.r);
  } catch {
    return patch({ status: 'stuck' });
  }
  waiting = null;
  erase(w.r.uri);
  taking.set(null);
  AccessibilityInfo.announceForAccessibility(`Recording kept, ${runTimeSaid(w.r.seconds)}`);
}

/** Stops, and throws it away. */
export async function dropRecording(): Promise<void> {
  if (ending) await ending;
  const s = session;
  turn++;
  if (s) {
    await s.recorder.stop().catch(() => undefined);
    putAway(s);
    erase(s.uri);
  }
  if (waiting) erase(waiting.r.uri);
  waiting = null;
  taking.set(null);
}

canHush('mic', () => {
  if (session) void finishRecording();
});
AppState.addEventListener('change', (to) => {
  if (to === 'background' && session) void finishRecording();
});
