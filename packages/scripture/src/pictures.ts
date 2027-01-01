/**
 * Which pictures a chapter has, and which to open on: a map when it goes from
 * place to place, a line through time when it's full of kings and prophets, a
 * family when they're one family, and its echoes when it names nobody and nowhere.
 */
import { aboutTheMen, forefather, type OnWay, type Person, type Place, type PlaceMap } from '@bible-cli/facts';
import { membersOf, treeOf } from '@bible-cli/facts/family';
import { standsOn, whenOf, type When } from '@bible-cli/facts/time';
import type { Here } from './here.ts';

export type Picture = 'map' | 'time' | 'family' | 'echoes';
export interface Pictures {
  /** in the order they stand side by side */
  has: Picture[];
  first: Picture | null;
  when: When | null;
  /** whose family it is */
  family: Person | null;
}

/** Chapters that are lists of who was whose child. */
const LISTS: Record<number, readonly number[]> = { 1: [10, 11, 36, 46], 8: [4], 13: [1, 2, 3, 4, 5, 6, 7, 8, 9], 40: [1] };
/** The one that leads to him, so he stands in the middle. */
const HIS = 40001;
const JESUS = 'Jesus@Isa.7.14';
/** From this many of them in one tree, there's a family to show. */
const FAMILY = 3;

/** The one whose tree has the most of the people a chapter names, and how many that is. */
function familyIn(book: number, chapter: number, people: readonly Here<Person>[], all: readonly Person[]): { of: Person; many: number } | null {
  const mine = aboutTheMen(book, chapter) ? people : people.filter((h) => !forefather(h.it));
  const named = new Set(mine.map((h) => h.it));
  let best: { of: Person; many: number; sum: number } | null = null;
  for (const { it, verses } of mine) {
    const tree = treeOf(it, all);
    if (!tree) continue;
    // their brothers and sisters stand under the tree and not in it
    const [inside, whole] = [{ ...tree, siblings: [] }, tree].map((t) => new Set(membersOf(t).filter((p) => named.has(p))).size) as [number, number];
    // and the one the chapter is about is a better place to stand than somebody it names once
    const sum = book * 1000 + chapter === HIS && it.id === JESUS ? Infinity : inside + whole / 10 + Math.min(verses.length, 12) / 2;
    if (!best || sum > best.sum) best = { of: it, many: inside, sum };
  }
  return best && best.many >= FAMILY ? best : null;
}

/** Poetry, prophets and letters, where little happens and much is said. Daniel and Jonah are stories. */
const SONGS = (book: number) => (book >= 18 && book <= 39 && book !== 27 && book !== 32) || book >= 45;

export function picturesOf({ book, chapter, people, places, journeys, map, echoes, all }: { book: number; chapter: number; people: readonly Here<Person>[]; places: readonly Here<Place>[]; journeys: readonly OnWay[]; map: PlaceMap | null; echoes: number; all: readonly Person[] }): Pictures {
  const when = whenOf(book, chapter);
  const family = familyIn(book, chapter, people, all);
  const has: Picture[] = [...(map ? (['map'] as const) : []), ...(when ? (['time'] as const) : []), ...(family ? (['family'] as const) : []), ...(echoes ? (['echoes'] as const) : [])];
  const seen = when ? people.filter((h) => standsOn(when, h.it.id)).length : 0;
  const mapped = map ? places.filter((h) => h.it.spots.length).length : 0;
  const order: Array<Picture | false | null | undefined> = [
    LISTS[book]?.includes(chapter) && 'family',
    // whoever is on the way, the way is what it tells
    journeys.some((j) => j.legs.length >= 2) && 'map',
    family && family.many >= 5 && family.many >= people.length / 2 && family.many > seen && 'family',
    seen >= 3 && 'time',
    // a psalm or a prophet names Zion without going there, and what it says is heard again
    SONGS(book) && echoes >= 3 && (mapped < 6 || echoes >= 6) && 'echoes',
    mapped >= 2 && 'map',
    echoes >= 3 && 'echoes',
    'map', 'time', 'family', 'echoes',
  ];
  return { has, first: order.find((p): p is Picture => !!p && has.includes(p)) ?? null, when, family: family?.of ?? null };
}
