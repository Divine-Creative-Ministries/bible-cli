/**
 * Who or where a name in a verse is. Acts 1:13 has three men called James, but
 * each has a number of his own in the Greek, so it's the word that says which,
 * and only then its English.
 */
import { everyone, everyPlace } from './data.ts';
import type { Person, Place } from './kinds.ts';
import type { Named } from './find.ts';
import { forefather } from './words.ts';

/** A word as it stands in a verse. */
export interface Said {
  /** the title of a psalm is its verse 0, and shown with its verse 1 */
  verses: readonly number[];
  /** "G2385H", or '' when only the English is known */
  strongs: string;
  /** the code of its form: "N-NSM-P", "Npl". It says whether a name is somebody's or a place's */
  form: string;
  /** its English there */
  eng: string;
  /** the verse, and where that English is in it, which tells the Sea of Galilee from Galilee */
  text: string;
  spans: ReadonlyArray<{ start: number; end: number }>;
}
export interface Meant {
  /** more than one when the verse can't tell them apart either */
  all: Named[];
  /** the tribe that came from him, and not the man */
  tribe: boolean;
}

type Kind = 'person' | 'place' | 'people' | 'title' | null;
function kindOf(form: string): Kind {
  const greek = /^N-\w+-(\w+)$/.exec(form)?.[1];
  if (greek) return greek.endsWith('G') ? 'people' : greek === 'P' ? 'person' : greek === 'L' ? 'place' : greek === 'T' ? 'title' : null;
  return /^Np[mf]/.test(form) ? 'person' : /^Npl/.test(form) ? 'place' : /^Ng/.test(form) ? 'people' : /^N(?:pt|t)/.test(form) ? 'title' : null;
}

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/æ/g, 'ae').replace(/[^a-z0-9]/g, '');
/** The names in some English: "Then Jacob’s" has "jacob". */
const namesIn = (s: string) => new Set([...s.matchAll(/\p{Lu}[\p{L}\p{M}’'-]*/gu)].map((m) => plain(m[0].replace(/[’']s?$/, ''))));

/** Some of the words have a letter that tells two of a number apart, and some of the lists leave it out. */
const same = (a: string, b: string) => a === b || (a.slice(0, 5) === b.slice(0, 5) && (a.length === 5 || b.length === 5));

/** Whether a name is written over some of the English: "Sea" only means a place where it's the Sea of Galilee. */
function over(said: Said, name: string): boolean {
  for (let at = said.text.indexOf(name); at >= 0; at = said.text.indexOf(name, at + 1)) if (said.spans.some((s) => s.start < at + name.length && s.end > at)) return true;
  return false;
}
const twoWords = (p: Person) => p.name.includes(' ');

/** Several with the one number: the verse writes out who one of them is, or its English is only the name of one. */
function apart(said: Said, people: Person[]): Person[] {
  if (people.length < 2) return people;
  const whole = people.filter((p) => twoWords(p) && over(said, p.name));
  if (whole.length) return whole;
  const names = namesIn(said.eng);
  const rest = people.filter((p) => !(twoWords(p) && said.text.includes(p.name)));
  const called = rest.filter((p) => names.has(plain(p.name)));
  return called.length ? called : rest.length ? rest : people;
}

function peopleOf(said: Said, all: readonly Person[], kind: Kind): Person[] {
  const here = all.filter((p) => p.verses.some((v) => said.verses.includes(v)));
  const numbered = said.strongs ? here.filter((p) => p.words.some((w) => same(w, said.strongs))) : [];
  const exact = numbered.filter((p) => p.words.includes(said.strongs));
  if (numbered.length) return apart(said, exact.length ? exact : numbered);
  // "Magdalene" is the name of a town, in a name that's hers
  const whole = here.filter((p) => twoWords(p) && over(said, p.name));
  if (whole.length && kind) return whole;
  // a title's English is a word like "King", and a common word's is anything
  if (said.strongs && kind !== 'person' && kind !== 'place') return [];
  const names = namesIn(said.eng);
  return apart(said, here.filter((p) => [p.name, ...p.name.split(' '), ...p.also, ...p.finds].some((n) => names.has(plain(n)))));
}

/** The places a verse names that some of its English is about, the ones it fits best. */
function placesOf(said: Said, all: readonly Place[], kind: Kind): Place[] {
  const names = namesIn(said.eng);
  if (!names.size) return [];
  const fit = (p: Place): number => {
    let best = 0;
    for (const n of [p.name, ...p.also]) {
      // two can go by a name, and it's the one it's the first name of
      const first = n === p.name ? 0.5 : 0;
      if (over(said, n)) best = Math.max(best, 100 + n.length + first);
      if (kind !== 'place' && said.strongs) continue;
      if (names.has(plain(n))) best = Math.max(best, 100 + first);
      else if ([...namesIn(n)].some((w) => names.has(w))) best = Math.max(best, 1);
    }
    return best;
  };
  const fits = all.filter((p) => p.verses.some((v) => said.verses.includes(v))).map((p) => ({ p, by: fit(p) })).filter((f) => f.by);
  const most = Math.max(...fits.map((f) => f.by));
  return fits.filter((f) => f.by === most).map((f) => f.p);
}

/** Chapters where Jacob's sons are the men themselves. After them, their names are mostly the tribes'. */
const FAMILY_LISTS: Record<number, readonly number[]> = { 13: [1, 2, 3, 4, 5, 6, 7, 8, 9], 40: [1], 42: [3] };
export const aboutTheMen = (book: number, chapter: number) => book === 1 || (book === 2 && chapter < 7) || !!FAMILY_LISTS[book]?.includes(chapter);

export async function meant(said: Said): Promise<Meant> {
  const kind = kindOf(said.form);
  const [everybody, everywhere] = await Promise.all([everyone(), everyPlace()]);
  const people = peopleOf(said, everybody, kind);
  const [verse] = said.verses as [number];
  const places = kind === 'title' ? [] : placesOf(said, everywhere, kind);
  const man = people[0] ?? (kind === 'place' || kind === 'people' ? everybody.find((p) => forefather(p) && p.words.some((w) => w.slice(0, 5) === said.strongs.slice(0, 5))) : undefined);
  const tribal = !!man && people.length < 2 && forefather(man) && man.name !== 'Joseph' && !aboutTheMen(Math.floor(verse / 1e6), Math.floor(verse / 1000) % 1000);
  if (kind === 'place' && places.length) return { all: places, tribe: false };
  if (tribal) return { all: [man], tribe: true };
  if (people.length) return { all: people, tribe: false };
  return { all: places, tribe: false };
}
