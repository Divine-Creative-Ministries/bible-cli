/**
 * Who and where a passage names, and the journeys it tells of. It only needs
 * packages/facts, so a page can show this before it has the study notes.
 */
import { everyone, everyPlace, journeysIn, onItsMap, type OnWay, type Person, type Place } from '@bible-cli/facts';
import type { Passage } from '@bible-cli/study-notes';

/** Somebody or somewhere the passage names. */
export interface Here<T> {
  it: T;
  /** the verses here that say so */
  verses: number[];
}
export interface HereIn {
  places: Here<Place>[];
  people: Here<Person>[];
  /** the journeys it tells of, and how much of each */
  journeys: OnWay[];
  /** the places for a map of it: the ones it names, and then where its journeys stop without naming it here */
  mapped: Here<Place>[];
}

/** The ones a passage names, whoever it's most about first. */
function namedIn<T extends { verses: number[] }>(all: readonly T[], wanted: ReadonlySet<number> | Passage): Here<T>[] {
  const has = 'start' in wanted ? (v: number) => v >= wanted.start && v <= wanted.end : (v: number) => wanted.has(v);
  return all
    .map((it) => ({ it, verses: it.verses.filter(has) }))
    .filter((h) => h.verses.length)
    .sort((a, b) => b.verses.length - a.verses.length || a.verses[0]! - b.verses[0]!);
}

/** From the first of some picked verses to the last, with whatever is between them. */
export const within = (asked: Passage | readonly number[]): Passage => ('start' in asked ? asked : { start: Math.min(...asked), end: Math.max(...asked) });

/** `asked` is a whole passage, or the verses that were picked, which can have others between them. They're all in one book. */
export async function hereIn(asked: Passage | readonly number[]): Promise<HereIn> {
  const wanted = 'start' in asked ? asked : new Set(asked);
  const range = within(asked);
  const [places, people] = await Promise.all([everyPlace(), everyone()]);
  const named = namedIn(places, wanted);
  // verses with others between them are still one stretch of the way
  const journeys = journeysIn(range.start, range.end);
  const stops = journeys.flatMap((on) => onItsMap(on).map((i) => on.journey.stops[i]!)).filter((s, i, all) => !named.some((h) => h.it.slug === s.place) && all.findIndex((t) => t.place === s.place) === i);
  return { places: named, people: namedIn(people, wanted), journeys, mapped: [...named, ...stops.map((s): Here<Place> => ({ it: places.find((p) => p.slug === s.place)!, verses: [s.verse] }))] };
}
