/** Everybody and everywhere in one list, for looking around without a passage in mind. */
import { called, plain, type Named } from './find.ts';
import type { Person, Place } from './kinds.ts';

/** A sort of person or place, to see only those. */
export interface Sort<T extends Named> {
  key: string;
  name: string;
  has: (x: T) => boolean;
}
const role = (...roles: string[]) => (p: Person) => !!p.role && roles.some((r) => p.role!.toLowerCase().includes(r));
/** By what a verse says they were. There's none for the judges, because Judges never says it of Gideon or Ehud, and a list without them would look wrong. */
export const PEOPLE_SORTS: ReadonlyArray<Sort<Person>> = [
  { key: 'rulers', name: 'Rulers', has: role('king', 'queen', 'pharaoh', 'governor', 'tetrarch', 'emperor') },
  { key: 'prophets', name: 'Prophets', has: role('prophet') },
  { key: 'priests', name: 'Priests', has: role('priest') },
  { key: 'apostles', name: 'Apostles', has: role('apostle') },
  { key: 'women', name: 'Women', has: (p) => p.sex === 'f' },
  { key: 'peoples', name: 'Peoples', has: (p) => p.sex === 'people' },
];
const kind = (...kinds: string[]) => (p: Place) => kinds.includes(p.kind);
export const PLACE_SORTS: ReadonlyArray<Sort<Place>> = [
  { key: 'towns', name: 'Cities and towns', has: kind('City or town') },
  { key: 'lands', name: 'Lands', has: kind('Region', 'Area', 'Island') },
  { key: 'mountains', name: 'Mountains', has: kind('Mountain', 'Mountains', 'Hill') },
  { key: 'waters', name: 'Rivers and seas', has: kind('River', 'Sea or lake', 'Spring', 'Well', 'Pool', 'Streambed') },
];

/** The ones named most come first, because they're the ones people know. */
const known = (a: Named, b: Named) => b.verses.length - a.verses.length || a.name.localeCompare(b.name);

/** How a name starts with what's typed: the name itself, another they go by, a later word of it ("Magdalene"), a spelling. 0 when it doesn't. */
function begins(x: Named, wanted: string): number {
  const starts = (n: string) => plain(n).startsWith(wanted);
  if (starts(x.name)) return 4;
  if (x.also.some(starts)) return 3;
  if (x.name.split(' ').slice(1).some(starts)) return 2;
  return x.what === 'person' && x.finds.some(starts) ? 1 : 0;
}

/** Everybody or everywhere, or only one sort of them, or the ones whose name starts with what's typed. */
export function listed<T extends Named>(all: readonly T[], sort?: Sort<T> | null, said = ''): T[] {
  const some = sort ? all.filter(sort.has) : all;
  const wanted = plain(said);
  // letters we have no names in find nobody, and not everybody
  if (!wanted) return said.trim() ? [] : [...some].sort(known);
  return some
    .map((x) => ({ x, fit: begins(x, wanted) }))
    .filter((f) => f.fit)
    .sort((a, b) => b.fit - a.fit || known(a.x, b.x))
    .map(({ x }) => x);
}

/** Names that are an everyday word first. Somebody who searches for one is after the word. */
const WORDS = new Set(['on', 'so', 'no', 'put', 'sin', 'sea', 'east', 'north', 'south', 'ram', 'iron', 'beautiful', 'river', 'straight', 'plain', 'lower', 'pavement', 'mortar', 'hollow']);

/** Everybody and everywhere that goes by a name. One who only has it as another name (Barnabas was a Joseph) isn't who's meant, unless nobody has it as their own. */
export async function namesakes(name: string): Promise<Named[]> {
  const all = await called(name);
  const own = all.filter((x) => isOwn(x, plain(name)));
  return own.length ? own : all;
}
const isOwn = (x: Named, wanted: string) => plain(x.name) === wanted || (x.what === 'person' && plain(x.name.split(' ')[0]!) === wanted);

/** Who or where a search is about. Nobody when it isn't a name, or is one that hardly anybody means by it. */
export const sought = async (said: string): Promise<Named[]> => (WORDS.has(said.trim().toLowerCase()) ? [] : namesakes(said));

/** "6 people called Mary", "2 places called Antioch", "2 people and places called Dan". */
export function calledWords(all: readonly Named[], said: string): string {
  const wanted = plain(said);
  const own = all.find((x) => isOwn(x, wanted));
  const name = !own ? said.trim().replace(/(^|\s)\p{Ll}/gu, (l) => l.toUpperCase()) : plain(own.name) === wanted ? own.name : own.name.split(' ')[0]!;
  const [people, places] = [all.some((x) => x.what === 'person'), all.some((x) => x.what === 'place')];
  const one = all.length === 1;
  return `${all.length} ${people && places ? 'people and places' : places ? (one ? 'place' : 'places') : one ? 'person' : 'people'} called ${name}`;
}
