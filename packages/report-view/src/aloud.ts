/**
 * Listening to a passage in the chat. The page plays our own recordings, one at
 * a time, and only ever after somebody presses play. A chat can keep a page from
 * playing anything, and then the app can.
 */
import type { CardPassage, ChapterSound } from '@bible-cli/api-schema';

/** A recording, or part of one, and when in it each verse starts. */
export interface Stretch {
  src: string;
  at: Array<[verse: number, second: number]>;
  /** seconds */
  length: number;
}
/** Something there is to listen to. */
export interface Hearable {
  name: string;
  by: string;
  /** one after the other, when it runs on into the next chapter */
  parts: Stretch[];
}
/** What's being read out: which of the page's passages, and how that's going. */
export interface Aloud {
  which: number;
  how: 'wait' | 'on' | 'held';
  /** which of its chapters, and the verse in it. 0 while the chapter is announced */
  part: number;
  verse: number;
  /** from 0 to 1 */
  done: number;
}

/** the wait before the next verse that isn't played with the last one */
const BREATH = 0.1;
/** A verse is shown just before its first word, so the eye gets there with the ear. */
const LEAD = 0.18;
/** nothing after this long, and it isn't coming */
const PATIENCE = 15_000;

/** The whole of a chapter, with its name read out first, or the verses from one to another. */
export function stretch({ url, at, end }: ChapterSound, verses?: readonly number[]): Stretch {
  if (!verses) return { src: `${url}?from=0`, at, length: end };
  const mine = at.filter(([v]) => verses.includes(v));
  const from = mine[0]?.[1] ?? 0;
  const next = at.find(([v]) => v > (mine.at(-1)?.[0] ?? 0));
  const to = next ? next[1] - BREATH : end;
  return { src: `${url}?from=${from.toFixed(1)}&to=${to.toFixed(1)}`, at: mine.map(([v, s]) => [v, s - from]), length: to - from };
}
/** A passage on a card. Null when nobody reads its translation. */
export function passageSound(p: CardPassage): Hearable | null {
  const sounds = p.chapters.flatMap((c) => c.sound ?? []);
  return sounds.length && sounds.length === p.chapters.length ? { name: p.ref, by: sounds[0]!.by, parts: sounds.map((s) => stretch(s, s.at.map(([v]) => v))) } : null;
}
export const verseAt = ({ at }: Stretch, seconds: number): number => at.filter(([, s]) => s <= seconds + LEAD).at(-1)?.[0] ?? 0;

export interface Player {
  now(): Aloud | null;
  /** Starts one, or holds it and goes on with it when it's the one that's on. Call it right in the tap: a chat plays nothing otherwise. */
  press(which: number, parts: readonly Stretch[]): void;
  stop(): void;
}

/** `changed` when it starts, stops or waits, `moved` as it goes along, and `failed` when it didn't play. `never`: this chat doesn't let it. */
export function player(tell: { changed(): void; moved(): void; failed(never: boolean): void }, make: () => HTMLAudioElement = () => new Audio()): Player {
  let audio: HTMLAudioElement | null = null;
  let parts: readonly Stretch[] = [];
  let now: Aloud | null = null;
  let refused = false;
  let fails = 0;
  let ticking: ReturnType<typeof setInterval> | undefined;
  let waiting: ReturnType<typeof setTimeout> | undefined;

  const be = (how: Aloud['how']) => {
    if (!now) return;
    clearTimeout(waiting);
    if (how === 'wait') waiting = setTimeout(fail, PATIENCE);
    clearInterval(ticking);
    if (how === 'on') ticking = setInterval(tick, 100);
    if (now.how === how) return;
    now.how = how;
    tell.changed();
  };
  const tick = () => {
    const part = now && parts[now.part];
    if (!now || !part || !audio) return;
    const before = parts.slice(0, now.part).reduce((n, p) => n + p.length, 0);
    now.verse = verseAt(part, audio.currentTime);
    now.done = Math.min(1, (before + audio.currentTime) / parts.reduce((n, p) => n + p.length, 0));
    tell.moved();
  };
  const stop = () => {
    clearTimeout(waiting);
    clearInterval(ticking);
    if (!now) return;
    now = null;
    audio?.pause();
    tell.changed();
  };
  const fail = () => {
    if (!now) return;
    stop();
    // one that won't play twice in a row won't the third time
    fails++;
    tell.failed(refused || fails > 1);
  };
  const go = () => {
    const mine = now;
    be('wait');
    audio!.play().catch((err: unknown) => {
      if (now !== mine || (err as Error).name === 'AbortError') return;
      refused ||= (err as Error).name === 'NotAllowedError';
      fail();
    });
  };
  const load = (part: number) => {
    now!.part = part;
    now!.verse = 0;
    audio!.src = parts[part]!.src;
    go();
  };
  const ready = () => {
    if (audio) return;
    audio = make();
    audio.addEventListener('playing', () => {
      fails = 0;
      be('on');
      tick();
    });
    audio.addEventListener('waiting', () => be('wait'));
    // from the lock screen, or by a call. The end of one is a pause too
    audio.addEventListener('pause', () => audio!.ended || be('held'));
    audio.addEventListener('ended', () => now && (now.part + 1 < parts.length ? load(now.part + 1) : stop()));
    audio.addEventListener('error', fail);
    if (typeof document !== 'undefined') document.addEventListener('securitypolicyviolation', (ev) => (refused ||= ev.effectiveDirective === 'media-src'));
  };
  return {
    now: () => now,
    stop,
    press(which, next) {
      ready();
      if (now?.which === which) return now.how === 'held' ? go() : audio!.pause();
      parts = next;
      now = { which, how: 'held', part: 0, verse: 0, done: 0 };
      load(0);
    },
  };
}
