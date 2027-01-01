/**
 * Who reads the Bible aloud, where each chapter's recording is, and when each
 * verse of it begins. The times are in ../timings, a file for each voice, and
 * whoever needs them loads them: the phone (apps/mobile/src/data/narration.ts),
 * and the server, for a card in a chat (apps/gateway/src/sound.ts).
 */
import type { TranslationId } from './packs.ts';

export type VoiceId = 'hays' | 'david';

export interface Voice {
  id: VoiceId;
  name: string;
  /** the same in a few words, for where a name alone could mislead */
  credit: string;
  /** the words being read, whichever translation is on the page */
  translation: TranslationId;
  /** something to know before choosing it */
  note?: string;
  /** where a chapter sits under the audio host */
  path: (book: number, chapter: number) => string;
  /** roughly how much room a minute takes, in MB */
  perMinute: number;
}

/** The recordings' home (apps/files). */
export const AUDIO_HOME = 'https://audio.biblecli.org';

/** Book names as the recordings spell them. */
const CODES = 'Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro Ecc Sng Isa Jer Lam Ezk Dan Hos Jol Amo Oba Jon Mic Nam Hab Zep Hag Zec Mal Mat Mrk Luk Jhn Act Rom 1Co 2Co Gal Eph Php Col 1Th 2Th 1Ti 2Ti Tts Phm Heb Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev'.split(' ');
const spot = (book: number, chapter: number) => `${String(book).padStart(2, '0')}_${CODES[book - 1]}_${String(chapter).padStart(3, '0')}`;

/** Recordings given to the public domain: bereanbible.com/audio and openbible.com/audio/kjv. Terms: berean.bible/terms.htm */
export const VOICES: Voice[] = [
  {
    id: 'hays',
    name: 'Barry Hays',
    credit: 'Barry Hays',
    translation: 'BSB',
    path: (b, c) => `hays/BSB_${spot(b, c)}_H.mp3`,
    perMinute: 0.83,
  },
  {
    id: 'david',
    name: 'David',
    credit: 'David, likely a computer',
    translation: 'KJV',
    // the publisher names no reader, and it sounds made rather than read: digital silence between the phrases
    note: 'David is most likely a computer’s voice. The publisher doesn’t say.',
    path: (b, c) => `david/KJV_${spot(b, c)}.mp3`,
    perMinute: 0.72,
  },
];

/** What a file of times holds: for each book, a line for each chapter. */
export type PackedTimes = Record<string, string[]>;
export interface ChapterTimes {
  /** seconds */
  duration: number;
  /** start of each verse in seconds; index 0 is verse 1, null where this translation has no such verse */
  starts: (number | null)[];
}

/** Tenths of a second: the length, then the wait from each verse to the next. */
export function unpackTimes(packed: string): ChapterTimes {
  const [length, ...steps] = packed.split(' ');
  let at = 0;
  return {
    duration: Number(length) / 10,
    starts: steps.map((s) => (s === '-' ? null : (at += Number(s)) / 10)),
  };
}
