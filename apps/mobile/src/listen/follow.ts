/**
 * The voice's place in the chapter, on the screen's own clock. The player says
 * where it is five times a second, which is too seldom to light a word on time,
 * so in between this counts on from the last it heard.
 */
import { useCallback, useEffect, useState } from 'react';
import { useAnimatedReaction, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { settings } from '@/data/settings';
import { listening } from './player';
import { lastBegun } from './words';

/** A word lights up just before it's heard, so the eye gets there with the ear. */
const LEAD = 0.08;
/** The player's word can be this far behind and still be the same place, told late. */
const LATE = 0.3;

interface Beat {
  /** where the voice was, in seconds, and when that was */
  time: number;
  at: number;
  /** seconds of the recording to a second. 0 while it's still */
  rate: number;
}
const placeAt = (b: Beat, at: number) => {
  'worklet';
  return b.time + ((at - b.at) / 1000) * b.rate;
};

const beatNow = (): Beat => {
  const l = listening.get();
  return { time: (l?.time ?? 0) + LEAD, at: Date.now(), rate: l?.status === 'playing' ? settings.get().speed : 0 };
};

/** The line being said, going by when each one starts, and the clock its words light up by. */
export function useFollow(starts: number[]): { line: number; now: SharedValue<number> } {
  const [first] = useState(beatNow);
  const beat = useSharedValue(first);
  const now = useSharedValue(first.time);
  const [line, setLine] = useState(() => lastBegun(starts, first.time));

  const step = useCallback(() => {
    'worklet';
    const to = placeAt(beat.value, Date.now());
    // a word that's lit stays lit: a little behind means wait, and a lot means someone went back
    if (to > now.value || now.value - to > LATE) now.value = to;
  }, [beat, now]);
  const frames = useFrameCallback(step, false);
  useAnimatedReaction(() => beat.value, step, [step]);
  useAnimatedReaction(
    () => lastBegun(starts, now.value),
    (at, was) => {
      if (at !== was) scheduleOnRN(setLine, at);
    },
    [starts],
  );

  useEffect(() => {
    let last = beatNow();
    let told = listening.get()?.time;
    let jumped = 0;
    const hear = () => {
      const next = beatNow();
      const time = listening.get()?.time;
      if (time === told && next.rate === last.rate) return;
      told = time;
      const off = next.time - placeAt(last, next.at);
      if (Math.abs(off) > LATE) jumped = next.at;
      // word that got here late looks like a voice that fell behind, so it only counts a little. After a jump the
      // voice really is behind, by as long as it took to get there
      if (next.rate && next.rate === last.rate && off < 0 && off > -LATE && next.at - jumped > 1000) next.time -= off * 0.8;
      last = next;
      beat.set(next);
      frames.setActive(next.rate > 0);
    };
    beat.set(last);
    frames.setActive(last.rate > 0);
    return listening.subscribe(hear) as () => void;
  }, [beat, frames]);
  return { line, now };
}
