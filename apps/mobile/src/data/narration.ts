/**
 * The Bible read aloud: which voice, and the moment every verse begins. Who they
 * are and where each chapter is, is in packages/scripture (voices.ts), with the
 * times. Those come with the app; the recordings stream, or all of them stay on
 * the phone (see keepAudio).
 */
import { AUDIO_HOME, unpackTimes, VOICES, type ChapterTimes, type PackedTimes, type Voice, type VoiceId } from '@bible-cli/scripture/voices';
import { CHAPTERS } from './bible';
import type { TranslationId } from './packs';

export { unpackTimes, VOICES, type ChapterTimes, type Voice, type VoiceId };

/** Read when a voice is first needed: they're a good part of what the app would otherwise load to start. */
const TIMES: Record<VoiceId, () => PackedTimes> = {
  hays: () => require('@bible-cli/scripture/timings/hays.json') as PackedTimes,
  david: () => require('@bible-cli/scripture/timings/david.json') as PackedTimes,
};
export const voiceById = (id: VoiceId): Voice => VOICES.find((v) => v.id === id) ?? VOICES[0]!;
/** One that reads the words on the page when there is one, so the ear and the eye agree. The voice you chose decides the rest. */
export const voiceFor = (chosen: VoiceId | null, translation: TranslationId): Voice => {
  const mine = VOICES.find((v) => v.id === chosen);
  return mine?.translation === translation ? mine : (VOICES.find((v) => v.translation === translation) ?? mine ?? VOICES[0]!);
};

/** The recordings' home (apps/files). */
export const AUDIO_BASE_URL = (process.env.EXPO_PUBLIC_AUDIO_BASE_URL ?? AUDIO_HOME).replace(/\/$/, '');

/** Where a chapter's recording is on the internet. */
export const chapterUrl = (voice: VoiceId, book: number, chapter: number): string => `${AUDIO_BASE_URL}/${voiceById(voice).path(book, chapter)}`;

const known = new Map<string, ChapterTimes | null>();

export function chapterTimes(voice: VoiceId, book: number, chapter: number): ChapterTimes | null {
  const key = `${voice}:${book}:${chapter}`;
  let found = known.get(key);
  if (found === undefined) {
    const packed = TIMES[voiceById(voice).id]()[book]?.[chapter - 1];
    found = packed ? unpackTimes(packed) : null;
    known.set(key, found);
  }
  return found;
}

/** A verse lights up just before its first word, so the eye gets there with the ear. */
const LEAD = 0.18;

/** The verse being read at a moment; 0 while the chapter is still being announced. */
export function verseAt(times: ChapterTimes, seconds: number): number {
  let verse = 0;
  for (let i = 0; i < times.starts.length; i++) {
    const start = times.starts[i];
    if (start === null || start === undefined) continue;
    if (start > seconds + LEAD) break;
    verse = i + 1;
  }
  return verse;
}

/** When a verse starts, or the next one that is read. */
export function startOf(times: ChapterTimes, verse: number): number {
  for (let i = Math.max(0, verse - 1); i < times.starts.length; i++) {
    const start = times.starts[i];
    if (start !== null && start !== undefined) return start;
  }
  return times.duration;
}

/** How long a whole book takes to hear, in minutes. */
export function bookMinutes(voice: VoiceId, book: number): number {
  let seconds = 0;
  for (const c of CHAPTERS) if (c.book === book) seconds += chapterTimes(voice, book, c.chapter)?.duration ?? 0;
  return seconds / 60;
}
