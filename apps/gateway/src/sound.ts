/**
 * Listening to a passage in a chat: which recording it's in, and where in it
 * each verse is. The page plays it itself, from audio.biblecli.org (apps/files).
 */
import type { Anchor, ChapterSound } from '@bible-cli/api-schema';
import { AUDIO_HOME, unpackTimes, VOICES, type PackedTimes, type VoiceId } from '@bible-cli/scripture/voices';
import david from '@bible-cli/scripture/timings/david.json';
import hays from '@bible-cli/scripture/timings/hays.json';
import type { Env } from './env.ts';

const TIMES: Record<VoiceId, PackedTimes> = { hays, david };
/** the wait before the next verse that isn't played with the last one */
const BREATH = 0.1;

/** Where the recordings are. On this computer it can be a copy of apps/files. */
export const audioHome = (env: Env): string => env.AUDIO_ORIGIN ?? AUDIO_HOME;

/** A reading that can be several chapters, each read out after the one before. Nothing unless somebody has read them all. */
export function soundsOf(translation: string, { start, end }: Anchor, home: string): { sounds?: ChapterSound[] } {
  const [first, last] = [Math.floor(start / 1000), Math.floor(end / 1000)];
  const sounds = Array.from({ length: last - first + 1 }, (_, i) => first + i).map((c) => {
    const { sound } = soundOf(translation, Math.floor(c / 1000), c % 1000, VERSES, home);
    const read = VERSES.filter((v) => c * 1000 + v >= start && c * 1000 + v <= end);
    // a whole chapter starts with its name, and nobody needs to know where its verses are
    return sound?.at.every(([v]) => read.includes(v)) ? { ...sound, at: [] } : soundOf(translation, Math.floor(c / 1000), c % 1000, read, home).sound;
  });
  return sounds.every((s) => !!s) ? { sounds } : {};
}
/** as many as the longest chapter has */
const VERSES = Array.from({ length: 176 }, (_, i) => i + 1);

/** Nothing when nobody has read these very words. Someone reading along would hear others. */
export function soundOf(translation: string, book: number, chapter: number, verses: readonly number[], home: string): { sound?: ChapterSound } {
  const voice = VOICES.find((v) => v.translation === translation);
  const packed = voice && TIMES[voice.id][book]?.[chapter - 1];
  if (!packed) return {};
  const { duration, starts } = unpackTimes(packed);
  const at = starts.flatMap((s, i): ChapterSound['at'] => (s !== null && verses.includes(i + 1) ? [[i + 1, s]] : []));
  const last = at.at(-1)?.[0];
  if (!last) return {};
  const next = starts.slice(last).find((s) => s !== null);
  return { sound: { url: `${home}/${voice.path(book, chapter)}`, by: voice.credit, at, end: next ? Math.round((next - BREATH) * 10) / 10 : duration } };
}
