/**
 * What you're writing outlives the app. iOS closes one you've left whenever it
 * needs the room, without a word, and a page that was open goes with it. So it's
 * kept as you write, and the next time the app starts it's saved. Cancel still
 * lets go of it.
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { draftsLeft, keepDraft, saveDraft, Writing, type Draft, type DraftSaved } from '@/data/user';
import { createStore } from './store';

let pages = 0;
/** For a page that's written on. `d` is what's there and isn't saved, or null. */
export function useWriting(d: Draft | null): Writing {
  const [w] = useState(() => new Writing(`phone/${Date.now()}-${++pages}`, keepDraft));
  const is = JSON.stringify(d);
  useEffect(() => {
    if (d) w.keep(d);
    else w.drop();
    // `is` says when it's another one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [is, w]);
  useEffect(() => {
    const away = AppState.addEventListener('change', (to) => to !== 'active' && w.now());
    return () => {
      away.remove();
      w.drop();
    };
  }, [w]);
  return w;
}

/** The last one that was saved as the app started, until you've been told. */
export const wasLeft = createStore<DraftSaved | null>(null);
export async function keepWhatWasLeft(): Promise<void> {
  for (const key of await draftsLeft()) {
    // what couldn't be saved stays, for the next time
    const saved = await saveDraft(key).catch(() => null);
    if (saved) wasLeft.set(saved);
  }
}
