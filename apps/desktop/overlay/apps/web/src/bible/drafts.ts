/**
 * Nothing you're writing is lost when its page goes. Something else can open
 * over it, and then it's saved. The whole window can go too, and a window that's
 * going has no time for that. So what you write is kept as you write it, and the
 * next window to open saves it.
 */
import type { DraftSaved } from '@bible-cli/study/drafts';
import { WAS_LEFT, Writing } from '@bible-cli/study/writing';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { desk } from './desk';
import { tell, type Where } from './state';

/** This window's, and the lock that's held for as long as it's open. What's under a name nobody holds was left. */
const mine = crypto.randomUUID();
const lockOf = (window: string) => `bible-cli writing ${window}`;
let holding = false;
function hold(): void {
  if (holding) return;
  holding = true;
  void navigator.locks?.request(lockOf(mine), () => new Promise(() => undefined)).catch(() => undefined);
}

let pages = 0;
/** For a page that's written on: tell it what's there after each change, and let go of it once that's saved. */
export function useWriting(): Writing {
  const [w] = useState(() => new Writing(`${mine}/${++pages}`, (key, draft) => (hold(), desk.keepDraft(key, draft))));
  useEffect(() => {
    const hidden = () => document.visibilityState === 'hidden' && w.now();
    window.addEventListener('pagehide', w.now);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', w.now);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [w]);
  return w;
}

/**
 * Something else can open over what you're writing: a link, or the Go menu.
 * What you wrote is kept then too, unless it's `finished`: saved, or deleted,
 * or put away on purpose.
 */
export function useKeptAnyway(keep: () => void): RefObject<boolean> {
  const finished = useRef(false);
  const now = useRef(keep);
  now.current = keep;
  useEffect(() => {
    // while it's being worked on, React puts everything up twice, and the first time isn't one that anybody saw
    let seen = false;
    queueMicrotask(() => void (seen = true));
    return () => {
      if (seen && !finished.current) now.current();
    };
  }, []);
  return finished;
}

const whereIs = (d: DraftSaved): Where => (d.kind === 'note' ? { room: 'journal', tab: d.type === 'prayer' ? 'prayers' : 'notes' } : d.kind === 'answered' ? { room: 'journal', tab: 'prayers' } : { room: 'questions', id: d.id });

/** Saves what was being written in windows that have gone, and says so. */
export async function keepWhatWasLeft(): Promise<void> {
  const saved: DraftSaved[] = [];
  for (const key of await desk.draftsLeft()) {
    const window = key.split('/')[0]!;
    if (window === mine) continue;
    const save = async (free: unknown) => {
      // it's open, and somebody may be writing in it
      if (!free) return;
      const is = await desk.saveDraft(key);
      if (is) saved.push(is);
    };
    // what couldn't be saved stays, for the next time
    await (navigator.locks ? navigator.locks.request(lockOf(window), { ifAvailable: true }, save) : save(true)).catch(() => undefined);
  }
  const last = saved.at(-1);
  if (last) tell(WAS_LEFT[last.kind], whereIs(last));
}
