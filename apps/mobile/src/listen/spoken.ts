/** Playing your own recordings back. */
import { createAudioPlayer, type AudioPlayer, type AudioStatus } from 'expo-audio';
import type { VoiceHere } from '@/data/user';
import { createStore } from '@/lib/store';
import { canHush, soundMode, takeFloor } from './floor';
import { soundFile } from './soundFile';

export interface Hearing {
  /** the recording */
  id: string;
  status: 'opening' | 'playing' | 'paused' | 'failed';
  time: number;
  duration: number;
}
/** The one that's open, playing or not. */
export const hearing = createStore<Hearing | null>(null);
const patch = (id: string, p: Partial<Hearing>) => hearing.set((h) => (h?.id === id ? { ...h, ...p } : h));

let player: AudioPlayer | null = null;

function onStatus(s: AudioStatus) {
  const h = hearing.get();
  if (!h || !player || h.status === 'opening' || h.status === 'failed') return;
  if (s.error) return patch(h.id, { status: 'failed' });
  if (s.didJustFinish) {
    // wound back, so pressing play hears it again
    void player.seekTo(0, 0, 0).catch(() => undefined);
    return patch(h.id, { status: 'paused', time: 0 });
  }
  if (!s.isLoaded) return;
  patch(h.id, { status: s.playing || s.isBuffering ? 'playing' : 'paused', time: s.currentTime, duration: s.duration || h.duration });
}

/** Plays it, or pauses it. `from` starts somewhere other than where it was. */
export async function playSpoken(v: VoiceHere, from?: number): Promise<void> {
  const h = hearing.get();
  if (h?.id === v.id && h.status !== 'failed' && player) {
    if (h.status === 'opening') return;
    if (from !== undefined) {
      patch(v.id, { time: from });
      await player.seekTo(from, 0, 0).catch(() => undefined);
      return;
    }
    if (h.status === 'playing') return player.pause();
    takeFloor('spoken');
    await soundMode('play');
    return player.play();
  }
  closeSpoken();
  takeFloor('spoken');
  hearing.set({ id: v.id, status: 'opening', time: from ?? 0, duration: v.seconds });
  try {
    const file = await soundFile(v);
    if (hearing.get()?.id !== v.id) return; // another one was pressed meanwhile
    if (!file) throw new Error('not here');
    await soundMode('play');
    player = createAudioPlayer({ uri: file.uri }, { updateInterval: 100 });
    player.addListener('playbackStatusUpdate', onStatus);
    if (from) await player.seekTo(from, 0, 0).catch(() => undefined);
    patch(v.id, { status: 'playing' });
    player.play();
  } catch {
    patch(v.id, { status: 'failed' });
  }
}

export function closeSpoken(): void {
  player?.pause();
  player?.release();
  player = null;
  hearing.set(null);
}
canHush('spoken', () => player?.pause());
