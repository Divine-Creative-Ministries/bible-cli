import { useSyncExternalStore } from 'react';

/** Minimal observable store (no dependency). */
export function createStore<T>(initial: T) {
  let state = initial;
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set(next: T | ((s: T) => T)) {
      state = typeof next === 'function' ? (next as (s: T) => T)(state) : next;
      subs.forEach((f) => f());
    },
    subscribe(f: () => void) {
      subs.add(f);
      return () => subs.delete(f);
    },
  };
}

export type Store<T> = ReturnType<typeof createStore<T>>;

export function useStore<T>(store: Store<T>): T;
export function useStore<T, S>(store: Store<T>, select: (s: T) => S): S;
export function useStore<T, S>(store: Store<T>, select?: (s: T) => S) {
  return useSyncExternalStore(store.subscribe, () => (select ? select(store.get()) : store.get()));
}

/** Change counter per topic so queries can re-run when data changes. */
export const revisions = createStore<Record<string, number>>({});
export function bump(topic: string) {
  revisions.set((r) => ({ ...r, [topic]: (r[topic] ?? 0) + 1 }));
}
export function useRevision(topic: string): number {
  return useStore(revisions, (r) => r[topic] ?? 0);
}
