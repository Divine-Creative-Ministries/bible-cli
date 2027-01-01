/** How the pages lead to each other, beside the page and in a room of their own. */
import { createContext, type ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDesk } from '../desk';
import { nameStop, type Range, type Stop } from './stops';

export interface Way {
  where: 'side' | 'room';
  go: (stop: Stop) => void;
  /** null on the first page, and in the room, which has its own way back */
  back: (() => void) | null;
  /** shows what a passage says, without leaving the page */
  see: (passage: Range) => void;
  /** opens it in the Bible */
  read: (start: number, end?: number) => void;
}
export const AroundWay = createContext<Way>({ where: 'side', go: () => {}, back: null, see: () => {}, read: () => {} });
export const useWay = () => useContext(AroundWay);
/** The page something is on. */
export const ThisStop = createContext<Stop>({ at: 'browse' });

/** Something a page reads before it can show itself. What was read for another page is never shown on this one. */
export function useGot<T>(key: string, load: () => Promise<T>): { got: T | undefined; trouble: string | null } {
  const { now, trouble } = useDesk(async () => ({ key, it: await load() }), [key]);
  return { got: now?.key === key ? now.it : undefined, trouble };
}
/** True once that long has gone by. */
export function useWaited(ms: number): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDone(true), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return done;
}
/** How wide something is, in whole pixels. 0 until it's been measured. */
export function useWide<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [wide, setWide] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWide(Math.round(el.clientWidth));
    const watch = new ResizeObserver(() => el.clientWidth && setWide(Math.round(el.clientWidth)));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return { ref, wide };
}
export const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Scrolls something back into view when it starts above it. */
export function bring(el: HTMLElement | null): void {
  const page = el?.closest<HTMLElement>('.b-page');
  if (!el || !page) return;
  const over = el.getBoundingClientRect().top - page.getBoundingClientRect().top;
  if (over < 0) page.scrollBy({ top: over - 8, behavior: isStill() ? 'auto' : 'smooth' });
}

/**
 * Pages lying on each other. Only the top one can be seen or reached, and one
 * under it is as it was left when it's the top one again: how far down it is,
 * and what was pressed on it.
 */
export function Layers({ all }: { all: ReadonlyArray<{ key: string; stop: Stop; el: ReactNode }> }) {
  const box = useRef<HTMLDivElement>(null);
  const top = all.at(-1)!.key;
  const was = useRef(top);
  const left = useRef(new Map<string, HTMLElement>());
  // before the page under it is out of reach, and takes the focus with it
  const now = typeof document === 'undefined' ? null : document.activeElement;
  const inside = useRef(false);
  if (was.current !== top) {
    inside.current = now instanceof HTMLElement && !!box.current?.contains(now);
    if (inside.current) left.current.set(was.current, now as HTMLElement);
  }
  useLayoutEffect(() => {
    if (was.current === top) return;
    was.current = top;
    // somebody picking verses beside it stays on the verses
    if (!inside.current) return;
    const back = left.current.get(top);
    if (back?.isConnected) back.focus({ preventScroll: true });
    else box.current?.querySelector<HTMLElement>(':scope > [data-top]')?.focus({ preventScroll: true });
  }, [top]);
  return (
    <div ref={box} className="b-layers">
      {all.map(({ key, stop, el }) => (
        <div key={key} className="b-layer" tabIndex={-1} data-top={key === top ? '' : undefined}>
          <ThisStop.Provider value={stop}>{el}</ThisStop.Provider>
        </div>
      ))}
    </div>
  );
}
/** Remembers what a page is called, once it's known. */
export function useTitle(title: string | undefined, told: () => void): void {
  const stop = useContext(ThisStop);
  useEffect(() => {
    if (!title) return;
    nameStop(stop, title);
    told();
  }, [title]);
}
