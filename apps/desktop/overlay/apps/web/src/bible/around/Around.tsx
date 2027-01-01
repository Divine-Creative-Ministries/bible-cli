/** Where the pages around a passage are shown: beside the page, and in a room of their own. */
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { covers } from '~/bible/place';
import { backAround, go as goTo, goAround, idOf, lookAround, openAt, openChapter, readBeside, showSide, useRoom, type Where } from '../state';
import { BrowsePage, CalledPage, EveryPage, FindsPage, TimePage } from './Browse';
import { FindPage } from './Find';
import { JourneyPage } from './Journey';
import { NamedPage } from './Named';
import { ChapterAround, VersesAround } from './Passage';
import { Peek } from './Peek';
import { ArticlePage, BookPage, EssayPage } from './Reading';
import type { Range, Stop } from './stops';
import { AroundWay, Layers, type Way } from './way';
import './around.css';

function pageOf(stop: Stop): ReactNode {
  switch (stop.at) {
    case 'chapter':
      return <ChapterAround book={stop.book} chapter={stop.chapter} />;
    case 'verses':
      return <VersesAround verses={stop.verses} />;
    case 'named':
      return <NamedPage id={stop.id} from={stop.from} />;
    case 'journey':
      return <JourneyPage id={stop.id} first={stop.stop} />;
    case 'find':
      return <FindPage id={stop.id} />;
    case 'essay':
      return <EssayPage id={stop.id} />;
    case 'article':
      return <ArticlePage id={stop.id} />;
    case 'book':
      return <BookPage book={stop.book} />;
    case 'time':
      return <TimePage />;
    case 'finds':
      return <FindsPage />;
    case 'every':
      return <EveryPage of={stop.of} />;
    case 'called':
      return <CalledPage name={stop.name} />;
    case 'browse':
      return <BrowsePage />;
  }
}

/** As many of the pages under the top one as are kept the way they were left. */
const KEPT = 8;

/** What a passage says, laid over the page that led to it until you go on. */
function usePeek(top: string) {
  const [peek, setPeek] = useState<{ at: Range; on: string } | null>(null);
  // and it doesn't come back with the page
  if (peek && peek.on !== top) setPeek(null);
  const close = useCallback(() => setPeek(null), []);
  const see = useCallback((p: Range) => setPeek({ at: { start: p.start, end: p.end }, on: top }), [top]);
  return { see, peek: peek?.on === top ? <Peek key={`${peek.at.start}-${peek.at.end}`} at={peek.at} close={close} /> : null };
}

/** Beside the page: around the verses that are picked or the chapter that's open, and what that led to. */
export function AroundSide() {
  const { book, chapter } = useRoom((s) => s.spot);
  const picked = useRoom((s) => s.picked);
  const around = useRoom((s) => s.around);
  const base = useMemo((): Stop => (picked.length ? { at: 'verses', verses: picked } : { at: 'chapter', book, chapter }), [picked, book, chapter]);
  const under = picked.length ? picked.join() : String(idOf(book, chapter, 0));
  const all = [{ key: under, stop: base, el: pageOf(base) }, ...around.map((stop, i) => ({ key: `${i} ${JSON.stringify(stop)}`, stop, el: pageOf(stop) }))];
  const { see, peek } = usePeek(all.at(-1)!.key);
  const deep = around.length > 0;
  const way = useMemo(
    (): Way => ({
      where: 'side',
      go: goAround,
      back: deep ? backAround : null,
      see,
      read: covers() ? openAt : readBeside,
    }),
    [deep, see],
  );
  return (
    <AroundWay.Provider value={way}>
      <Layers all={all.length > KEPT ? [all[0]!, ...all.slice(1 - KEPT)] : all} />
      {peek}
    </AroundWay.Provider>
  );
}

/** Each time a page was opened is its own. */
const numbers = new WeakMap<Where, number>();
let last = 0;
const numberOf = (w: Where): number => {
  if (!numbers.has(w)) numbers.set(w, ++last);
  return numbers.get(w)!;
};

/** In a room of their own, each with an address. The room's way back leads from one to the one before. */
export function BrowseRoom() {
  const where = useRoom((s) => s.where);
  const past = useRoom((s) => s.past);
  const on = numberOf(where);
  const { see, peek } = usePeek(String(on));
  const way = useMemo(
    (): Way => ({
      where: 'room',
      go: (stop) => {
        // a passage is at home in the Bible, with this beside it
        if (stop.at === 'chapter') (openChapter(stop.book, stop.chapter), showSide('around'));
        else if (stop.at === 'verses') 'start' in stop.verses ? lookAround(stop.verses.start, stop.verses.end) : lookAround(stop.verses[0]!, stop.verses.at(-1)!);
        else goTo({ room: 'browse', stop });
      },
      back: null,
      see,
      read: openAt,
    }),
    [see],
  );
  const under: Where[] = [];
  for (let i = past.length - 1; i >= 0 && past[i]!.where.room === 'browse' && under.length < KEPT - 1; i--) under.unshift(past[i]!.where);
  const all = [...under, where].flatMap((w) => (w.room === 'browse' ? [{ key: String(numberOf(w)), stop: w.stop, el: pageOf(w.stop) }] : []));
  if (!all.length) return null;
  return (
    <AroundWay.Provider value={way}>
      <Layers all={all} />
      {peek}
    </AroundWay.Provider>
  );
}
