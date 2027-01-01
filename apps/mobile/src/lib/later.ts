import { createStore } from './store';

/** Where a link was going when it opened an app that's still being set up. It goes there once that's done. */
const waiting = createStore<{ go: () => void } | null>(null);
export const later = {
  /** Kept inside an object: a store that's handed a function runs it. */
  set: (go: () => void) => waiting.set({ go }),
  waiting,
};
/** True when there was somewhere to go. */
export function goOn(): boolean {
  const next = waiting.get();
  waiting.set(null);
  next?.go();
  return !!next;
}
