/**
 * One thing at a time has the sound: the Bible being read, one of your own
 * recordings, or the microphone. Whoever starts asks the others to stop.
 */
import { setAudioModeAsync, type AudioMode } from 'expo-audio';

export type Who = 'bible' | 'spoken' | 'mic';
const hush = new Map<Who, () => unknown>();
/** How to stop this one when another starts. */
export const canHush = (who: Who, stop: () => unknown) => void hush.set(who, stop);
export function takeFloor(who: Who): void {
  for (const [w, stop] of hush) if (w !== who) stop();
}

const MODES = {
  /** heard with the ringer off, and with the phone locked */
  play: { playsInSilentMode: true, shouldPlayInBackground: true, allowsRecording: false, interruptionMode: 'doNotMix' },
  /** the microphone, and nothing else making a sound near it */
  record: { playsInSilentMode: true, shouldPlayInBackground: false, allowsRecording: true, interruptionMode: 'doNotMix' },
  /** a single word, over whatever music is on */
  word: { playsInSilentMode: true, shouldPlayInBackground: false, allowsRecording: false, interruptionMode: 'mixWithOthers' },
} satisfies Record<string, Partial<AudioMode>>;

let now: keyof typeof MODES | null = null;
export async function soundMode(mode: keyof typeof MODES): Promise<void> {
  if (now === mode) return;
  now = mode;
  try {
    await setAudioModeAsync(MODES[mode]);
  } catch (e) {
    now = null;
    // a phone that won't change its mode still plays, but it can't record
    if (mode === 'record') throw e;
  }
}
