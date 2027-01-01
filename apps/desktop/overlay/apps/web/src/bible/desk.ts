/** The window's side of apps/desktop/main/desk.ts: the study, the Bible and the account, asked for by name. */
import type { Desk, Heard } from '@bible-cli/desk';
import { useCallback, useEffect, useRef, useState } from 'react';

type Answer = { ok: unknown } | { no: string; code: string | null };
declare global {
  interface Window {
    bible?: { ask(name: string, args: unknown[]): Promise<Answer>; news(f: (n: Heard) => void): () => void };
  }
}

/** What some of the answers are made of. */
type Said<K extends keyof Desk> = Awaited<ReturnType<Desk[K]>>;
export type VerseWords = Said<'verseWords'>;
export type WordsUnder = Said<'wordsUnder'>;
export type WordFound = Said<'word'>;
export type Sense = WordFound['senses'][number];
export type Way = WordFound['put']['ways'][number];
export type LookUp = Said<'lookUp'>;
export type LexPiece = NonNullable<WordFound['study']>['means'][number];
export type Place = Said<'places'>['places'][number];
export type Match = Said<'find'>[number];
export type CrossRef = Said<'links'>[number];
export type SavedReport = NonNullable<Said<'report'>>;
export type BoardQuestion = NonNullable<Said<'question'>>;
/** a reading plan, with what goes with it and what you've written along the way */
export type OpenPlan = NonNullable<Said<'plan'>>;
export type PlanGuide = NonNullable<OpenPlan['guide']>;
export type Acct = Said<'account'>;
export type MyProfile = Said<'profile'>;
export type Recording = Said<'voices'>[number];
/** a folder, and how many notes are in it */
export type FolderHere = Said<'folders'>[number];
/** something that can still be put back */
export type Deleted = Said<'deleted'>[number];

export class Trouble extends Error {
  readonly code: string | null;
  constructor(says: string, code: string | null) {
    super(says);
    this.code = code;
  }
}
type Asked = { [K in keyof Desk]: (...a: Parameters<Desk[K]>) => Promise<Awaited<ReturnType<Desk[K]>>> };
export const desk = new Proxy({} as Asked, {
  get: (_, name: string) => async (...args: unknown[]) => {
    if (!window.bible) throw new Trouble('This only works in the Bible CLI app.', 'no_app');
    const answer = await window.bible.ask(name, args);
    if ('no' in answer) throw new Trouble(answer.no, answer.code);
    return answer.ok;
  },
});

export type Topic = Extract<Heard, { kind: 'changed' }>['topics'] extends infer T ? (T extends readonly (infer X)[] ? X : never) : never;
export type { Heard };
const hears = new Set<(n: Heard) => void>();
let listening = false;
/**
 * It starts listening with the first page that wants to hear, not when this file
 * is loaded. In a browser what's behind the window is set up by a file of our
 * own, and once the app is built this one can run before it.
 */
export function onNews(f: (n: Heard) => void): () => void {
  if (!listening && window.bible) {
    listening = true;
    window.bible.news((n) => hears.forEach((h) => h(n)));
  }
  hears.add(f);
  return () => void hears.delete(f);
}
export const says = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Something from the study, kept up to date: it's asked for again whenever one
 * of its topics changes, here or on another device. What was there stays until
 * the new one has come, so nothing blinks.
 */
export function useDesk<T>(ask: () => Promise<T>, deps: readonly unknown[], topics: readonly (Topic | 'account')[] = []): { now: T | undefined; trouble: string | null; again: () => void } {
  const [now, setNow] = useState<T>();
  const [trouble, setTrouble] = useState<string | null>(null);
  const latest = useRef(ask);
  latest.current = ask;
  const turn = useRef(0);
  const again = useCallback(() => {
    const mine = ++turn.current;
    latest.current().then(
      (x) => {
        if (mine !== turn.current) return;
        setNow(() => x);
        setTrouble(null);
      },
      (e) => mine === turn.current && setTrouble(says(e)),
    );
  }, []);
  useEffect(() => {
    again();
    return () => void turn.current++;
    // `ask` is a new function each time; `deps` say when it means something else
  }, deps);
  const about = topics.join();
  useEffect(() => {
    const mine = about.split(',');
    return onNews((n) => {
      if (n.kind === 'changed' ? n.topics === 'any' || n.topics.some((t) => mine.includes(t)) : n.kind === 'account' && mine.includes('account')) again();
    });
  }, [about, again]);
  return { now, trouble, again };
}
