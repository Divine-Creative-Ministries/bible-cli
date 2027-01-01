/**
 * The pages of "Around this passage". One opens over another, a place over its
 * passage and an article over the place, and Back takes the top one off.
 */
import { createContext, useContext, useEffect, useState } from 'react';
import { packStates } from '@/data/packs';
import { useStore } from '@/lib/store';

export interface Range {
  start: number;
  end: number;
}
export type Stop =
  /** a whole chapter */
  | { at: 'chapter'; book: number; chapter: number }
  /** the verses that were picked, or a passage something led to */
  | { at: 'verses'; verses: readonly number[] | Range }
  /** a person or a place, and the verse it was met in */
  | { at: 'named'; id: string; from?: number }
  /** a journey on its map, at one of its stops, counted from 0 */
  | { at: 'journey'; id: string; stop?: number }
  /** something dug up, and the verse it was met in */
  | { at: 'find'; id: string; from?: number }
  | { at: 'essay' | 'article'; id: string }
  /** looking around without a passage: the ways in, all of time, everybody or everywhere, those of one name, and the finds */
  | { at: 'browse' | 'time' | 'finds' }
  | { at: 'every'; of: 'people' | 'places' }
  | { at: 'called'; name: string }
  | { at: 'book'; book: number };

export interface Way {
  go: (stop: Stop) => void;
  /** null on the first page */
  back: (() => void) | null;
  /** shows what a passage says, without leaving the page */
  see: (passage: Range) => void;
}
export const AroundWay = createContext<Way>({ go: () => {}, back: null, see: () => {} });
export const useWay = () => useContext(AroundWay);

/** Something a page reads before it can show itself. It's read again if the notes finish installing while it's open. */
export function useLoaded<T>(key: string, load: () => Promise<T>): { got: T | null; failed: boolean } {
  const pack = useStore(packStates, (s) => s.helps.status);
  const [state, setState] = useState<{ got: T | null; failed: boolean }>({ got: null, failed: false });
  useEffect(() => {
    let live = true;
    load().then(
      (got) => live && setState({ got, failed: false }),
      () => live && setState({ got: null, failed: true }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pack]);
  return state;
}
