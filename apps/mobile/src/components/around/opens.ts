/** What "Around this passage" opens on, and what the way in says. */
import { journeyById } from '@bible-cli/facts';
import { findById } from '@bible-cli/finds';
import { CHAPTERS } from '@/data/bible';
import type { AroundIt } from '@/data/around';
import type { Stop } from './stops';

/** What the page was opened on: "43004007,43004008", or "43004000" for all of John 4. A link from outside the app can say anything. */
export function opensOn(v: string | undefined): Stop | null {
  const verses = [...new Set((v ?? '').split(',').map(Number))].sort((a, b) => a - b);
  const [first] = verses;
  if (!first || !verses.every((n) => Number.isInteger(n) && Math.floor(n / 1e6) === Math.floor(first / 1e6))) return null;
  const [book, chapter] = [Math.floor(first / 1e6), Math.floor(first / 1000) % 1000];
  if (!CHAPTERS.some((c) => c.book === book && c.chapter === chapter)) return null;
  return first % 1000 ? { at: 'verses', verses } : { at: 'chapter', book, chapter };
}

/** What it can be opened on, by the names in its link. */
export interface Opens {
  v?: string;
  who?: string;
  article?: string;
  journey?: string;
  stop?: string;
  find?: string;
  /** no passage at all: "all", or one of the pages that leads to */
  browse?: string;
  /** a name that several have */
  called?: string;
}
const BROWSE: Record<string, Stop> = { all: { at: 'browse' }, time: { at: 'time' }, people: { at: 'every', of: 'people' }, places: { at: 'every', of: 'places' }, finds: { at: 'finds' } };

/** What it was opened on: somebody or somewhere, from a name in the text, a journey, a find, everything there is to look around in, or else the passage itself. */
export const firstStop = ({ v, who, article, journey, stop, find, browse, called }: Opens): Stop | null =>
  browse ? (Object.hasOwn(BROWSE, browse) ? BROWSE[browse]! : BROWSE.all!) : called ? { at: 'called', name: called } : find ? (findById(find) ? { at: 'find', id: find, from: Number(v) || undefined } : null) : journey ? wayTo(journey, Number(stop) || 1) : who ? { at: 'named', id: who, from: Number(v) || undefined } : article ? { at: 'article', id: article } : opensOn(v);

/** A link counts the stops from 1. */
function wayTo(id: string, stop: number): Stop | null {
  const journey = journeyById(id);
  return journey ? { at: 'journey', id, stop: Math.min(Math.max(Math.round(stop), 1), journey.stops.length) - 1 } : null;
}

/** "3 notes · Sychar, Jacob and 2 more", for the way in. Empty when there's nothing. */
export function inShort({ notes, footnotes, places, people }: AroundIt): string {
  const count = notes.length + footnotes.length;
  const names = [...places, ...people].map((h) => h.it.name);
  const said = names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ');
  return [count ? `${count} ${count === 1 ? 'note' : 'notes'}` : '', said].filter(Boolean).join(' · ');
}
