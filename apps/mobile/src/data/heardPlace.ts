/**
 * The moment you were listening to, for your other devices to go on from. It's
 * one record in your study, written over each time, and like the rest of your
 * history nothing is written while that's paused.
 */
import { VOICES, type VoiceId } from '@bible-cli/scripture/voices';
import { bump } from '@/lib/store';
import { settings } from './settings';
import { keepHeard, shutHeard } from './user';

export interface Moment {
  voice: VoiceId;
  book: number;
  chapter: number;
  /** 0 while the chapter is announced */
  verse: number;
  /** seconds into the recording */
  time: number;
}

let last: Promise<unknown> = Promise.resolve();
/** One after the other, so an earlier moment is never written over a later one. */
const inTurn = (work: () => Promise<boolean>): Promise<void> => {
  const done = last.then(work).then(
    (news) => void (news && bump('places')),
    () => undefined, // it's written again within the minute
  );
  last = done;
  return done;
};

const asKept = ({ voice, book, chapter, verse, time }: Moment) => ({ voice, book, chapter, verse: Math.max(1, verse), time, translation: VOICES.find((v) => v.id === voice)!.translation });
/** `at`: when that was, if it wasn't just now. */
export function tellHeard(moment: Moment, at?: number): Promise<void> {
  if (settings.get().pauseHistory) return Promise.resolve();
  return inTurn(() => keepHeard(asKept(moment), at));
}
/** You put the player away, so none of your devices holds it out to you. `at` is the moment it was at, for when you listen to that chapter again. */
export function putHeardAway(at?: Moment): Promise<void> {
  const keeps = at && !settings.get().pauseHistory;
  return inTurn(async () => {
    const kept = keeps && (await keepHeard(asKept(at)));
    // told once, when it's all written: in between it would be held out again
    return (await shutHeard()) || !!kept;
  });
}
