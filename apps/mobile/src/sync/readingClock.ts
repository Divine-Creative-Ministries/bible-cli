/** Runs the reading timer: a book counts while its page is open and you're with it. */
import { AppState, Platform } from 'react-native';
import { writeTime } from '@/data/readingTime';
import { settings } from '@/data/settings';
import { BEAT, clock } from '@/lib/clock';
import { createStore } from '@/lib/store';
import { listening } from '@/listen/player';

/** The page itself, and the sheets that open over it with its words still in view. */
const PAGES = ['/', '/word', '/compare'];
const path = createStore('');
let tab = '/';

/** Where in the app you are. A sheet counts only when it opened over the page. */
export function wentTo(next: string) {
  if (!PAGES.includes(next) || next === '/') tab = next;
  path.set(next);
}

function reading(): number | null {
  const { pauseHistory, position, onboarded } = settings.get();
  if (pauseHistory || !onboarded || AppState.currentState !== 'active') return null;
  if (tab !== '/' || !PAGES.includes(path.get())) return null;
  // while a recording plays, the time is counted as heard
  if (listening.get()?.status === 'playing') return null;
  return position.book;
}

const look = () => clock.look(Date.now(), reading());

/** Any touch, anywhere in the app. */
export const touched = () => clock.touch(Date.now());

let started = false;
export function startReadingClock(): void {
  if (started || Platform.OS === 'web') return;
  started = true;
  let beat: ReturnType<typeof setInterval> | undefined;
  let beats = 0;
  const run = (on: boolean) => {
    clearInterval(beat);
    beat = undefined;
    if (on)
      beat = setInterval(() => {
        look();
        if (++beats % 6 === 0) void writeTime();
      }, BEAT);
  };
  let { position, place } = settings.get();
  settings.subscribe(() => {
    const s = settings.get();
    // turning or scrolling the page is reading, with or without a finger (VoiceOver scrolls for you)
    if (s.position !== position || s.place !== place) clock.touch(Date.now());
    ({ position, place } = s);
    look();
  });
  path.subscribe(look);
  let played = false;
  listening.subscribe(() => {
    look();
    const plays = listening.get()?.status === 'playing';
    // it may have stopped with the phone locked, and then nothing else writes it down
    if (played && !plays) void writeTime();
    played = plays;
  });
  AppState.addEventListener('change', (state) => {
    look();
    run(state === 'active');
    if (state !== 'active') void writeTime();
  });
  touched();
  look();
  run(AppState.currentState === 'active');
}
