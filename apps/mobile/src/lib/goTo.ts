/** Going where a link leads: one that opened the app, or that an agent asks to have open. */
import { router, type Href } from 'expo-router';
import { splitVerseId } from '@divine-creative-ministries/bible-core';
import { readLink } from '@bible-cli/study';
import { appPage } from '@bible-cli/study/openLinks';
import { heldWord } from '@/components/reader/selection';
import { arrival, clearTheWay, openAt } from '@/components/reader/travel';
import { settings } from '@/data/settings';
import { listen, listening } from '@/listen/player';
import { closer } from './linkIn';

export interface Passage {
  /** "verse 0" is the chapter from its top, with nothing marked */
  start: number;
  end: number;
  /** what to have open over it, and for the interlinear, at which word */
  look?: string;
  word?: string;
  /** read it aloud from there */
  listen?: boolean;
}

/** What a passage has over it, or playing. */
function besides({ start, end, look, word, listen: aloud }: Passage): void {
  const { bookNum, chapter, verse } = splitVerseId(start);
  if (aloud) return listen(bookNum, chapter, verse || undefined);
  const next = closer(look, start, Math.min(end, start + 175), word);
  if (!next) return;
  // the page behind lights the word that's open, as it does when you open one from there
  if (next.pathname === '/word') heldWord.set({ verseId: start, start: 0, end: 0 });
  router.push(next);
}

/** To a passage, with the way back to where you were. */
export async function toPassage(p: Passage): Promise<void> {
  await openAt(p.start, { end: p.end });
  besides(p);
}

/** Where a link of ours leads, once it's been read. */
export type There = { passage: Passage } | { page: string };
export function thereOf(url: string): There | null {
  const page = appPage(url);
  if (page) return { page };
  const link = readLink(url);
  if (link?.to !== 'passage') return null;
  const start = link.verses[0] ?? link.book * 1e6 + link.chapter * 1000;
  return { passage: { start, end: link.verses.at(-1) ?? start, ...(link.look ? { look: link.look } : {}), ...(link.word ? { word: link.word } : {}), ...(link.listen ? { listen: true } : {}) } };
}
export async function goThere(there: There): Promise<void> {
  if ('passage' in there) return toPassage(there.passage);
  await clearTheWay();
  router.push(`/${there.page}` as Href);
}

/** It's what you're looking at already: the link that came with it was pressed, and that opened it. */
export function alreadyThere(there: There, path: string, id: string | undefined): boolean {
  if ('page' in there) return !!id && there.page.endsWith(id) && path !== '/';
  const { start, end, look, listen: aloud } = there.passage;
  const { bookNum, chapter, verse } = splitVerseId(start);
  const { position } = settings.get();
  const heard = listening.get();
  if (position.book !== bookNum || position.chapter !== chapter || (path === '/') === !!look) return false;
  if (aloud && (heard?.book !== bookNum || heard.chapter !== chapter || heard.status === 'paused')) return false;
  const at = arrival.get();
  return !!at && at.chapter === bookNum * 1000 + chapter && (verse ? at.start === start && at.end === end : at.y === 0);
}
