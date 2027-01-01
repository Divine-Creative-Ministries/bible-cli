/**
 * Going on where you stopped, on any of your devices. The verse you'd read to
 * and the moment you were listening to are part of your study, so they travel
 * the way the rest of it does (devices.ts). This writes down where you are
 * here, and holds out where you've got to somewhere else. The page never jumps
 * by itself: it's yours until you say.
 */
import { AppState } from 'react-native';
import { VOICES } from '@bible-cli/scripture/voices';
import type { HeardAt, PlaceAt } from '@bible-cli/study';
import { tellHeard } from '@/data/heardPlace';
import { chapterTimes, verseAt } from '@/data/narration';
import { settings, updateSettings } from '@/data/settings';
import { heardErased, keepPlace, lastHeard, placeElsewhere, seePlace } from '@/data/user';
import { bump, createStore, revisions } from '@/lib/store';
import { hold, listening, putAway } from '@/listen/player';

/** Longer ago than this, a recording isn't held out to you any more. Listening to that chapter still goes on from there. */
const HOLD_MS = 7 * 24 * 60 * 60_000;
/** On a page for this long, you're reading it. */
const SETTLE_MS = 4000;
/** Your other devices needn't hear of every few verses. */
const BETWEEN_MS = 25_000;

/** Where you've read to since on another device, until you go there, say no, or turn to another chapter. */
export const readElsewhere = createStore<PlaceAt | null>(null);
export function stayHere(): void {
  if (!readElsewhere.get()) return;
  readElsewhere.set(null);
  void seePlace().catch(() => undefined);
}

const here = () => {
  const { position, place } = settings.get();
  const { book, chapter } = position;
  return { book, chapter, verse: place && Math.floor(place / 1000) === book * 1000 + chapter ? Math.max(1, place % 1000) : 1 };
};

async function look(): Promise<void> {
  const [there, heard] = await Promise.all([placeElsewhere(), lastHeard()]);
  if (there) {
    const at = here();
    // about where you are already
    if (there.book === at.book && there.chapter === at.chapter && Math.abs(there.verse - at.verse) < 4) await seePlace();
    else readElsewhere.set(there);
  }
  // your history was erased, here or on another device, and this phone's own note of it goes too
  if (!heard && (settings.get().heard?.at ?? Infinity) <= (await heardErased())) updateSettings({ heard: null });
  holdOut(heard);
}

/** What's playing is left alone, and so is what you've paused here, until you've listened on somewhere else. */
function holdOut(heard: HeardAt | null): void {
  const l = listening.get();
  if (l && !l.resting && (l.status === 'playing' || l.status === 'waiting' || !heard?.elsewhere)) return;
  const voice = VOICES.find((v) => v.id === heard?.voice)?.id;
  if (heard && voice && heard.at > (settings.get().heard?.at ?? 0)) updateSettings({ heard: { book: heard.book, chapter: heard.chapter, time: heard.time, voice, at: heard.at } });
  if (!heard || !voice || heard.shut || Date.now() - heard.at > HOLD_MS) {
    if (l) putAway();
    return;
  }
  if (l?.resting && l.voice === voice && l.book === heard.book && l.chapter === heard.chapter && l.time === heard.time) return;
  hold({ voice, book: heard.book, chapter: heard.chapter, time: heard.time });
}

/** The app can be closed in the middle of a recording, and this phone knows where that was better than the record does. */
async function catchUp(): Promise<void> {
  const { heard } = settings.get();
  if (!heard?.at || !heard.voice) return;
  const times = chapterTimes(heard.voice, heard.book, heard.chapter);
  await tellHeard({ voice: heard.voice, book: heard.book, chapter: heard.chapter, time: heard.time, verse: times ? verseAt(times, heard.time) : 1 }, heard.at);
}

let told = 0;
let telling: ReturnType<typeof setTimeout> | undefined;
/** What's new goes out with the rest of your study: now and then while you read, and at once when you look away. */
function tell(now: boolean): void {
  if (telling && !now) return;
  clearTimeout(telling);
  const go = () => {
    telling = undefined;
    told = Date.now();
    bump('places');
  };
  if (now) go();
  else telling = setTimeout(go, Math.max(0, told + BETWEEN_MS - Date.now()));
}

let started = false;
export function startPickingUp(): void {
  if (started) return;
  started = true;
  let settling: ReturnType<typeof setTimeout> | undefined;
  const write = async () => {
    settling = undefined;
    const { pauseHistory, onboarded, translation } = settings.get();
    if (pauseHistory || !onboarded) return;
    if (await keepPlace({ ...here(), translation }).catch(() => false)) tell(AppState.currentState !== 'active');
  };
  // where the app opens is where you were, and that's no news. Only going somewhere is
  let was = here();
  settings.subscribe(() => {
    const at = here();
    const turned = at.book !== was.book || at.chapter !== was.chapter;
    if (!turned && at.verse === was.verse) return;
    was = at;
    if (turned) stayHere();
    // a page that goes along with the voice is somewhere you're listening
    const l = listening.get();
    if (l && (l.status === 'playing' || l.status === 'waiting') && l.book === at.book && l.chapter === at.chapter) return;
    clearTimeout(settling);
    settling = setTimeout(() => void write(), SETTLE_MS);
  });
  AppState.addEventListener('change', (s) => {
    if (s === 'active') return;
    if (settling) {
      clearTimeout(settling);
      void write();
    } else if (telling) tell(true);
  });
  let seen = revisions.get().places;
  revisions.subscribe(() => {
    if (seen === (seen = revisions.get().places)) return;
    void look().catch(() => undefined);
  });
  void catchUp()
    .then(look)
    .catch(() => undefined);
}
