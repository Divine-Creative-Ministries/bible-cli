/** Finding who or what a name is, and telling the ones of the same name apart. */
import { everyone, everyPlace } from './data.ts';
import type { Kin, Person, Place } from './kinds.ts';
import { personLine, placeLine, sureOf, wayOf } from './words.ts';

export type Named = Person | Place;

export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/æ/g, 'ae').replace(/^the /, '').replace(/[^a-z0-9]/g, '');

/** How well a name fits: its own, another it goes by, the first of two ("Mary" for Mary Magdalene), what a place is called today, a spelling. */
function fits(x: Named, wanted: string): number {
  if (plain(x.name) === wanted) return 1;
  if (x.also.some((n) => plain(n) === wanted)) return 0.5;
  if (x.what === 'person' && plain(x.name.split(' ')[0]!) === wanted) return 0.45;
  if (x.what === 'person' && x.finds.some((n) => plain(n) === wanted)) return 0.05;
  if (x.what === 'place' && sureOf(x.spots[0]) === 3 && !x.spots[0]!.how && x.spots[0]!.same === null && plain(x.spots[0]!.name) === wanted) return 0.05;
  return 0;
}

interface Range {
  start: number;
  end: number;
}

/** What people say that no verse has word for word. */
const SAID: Record<string, string> = {
  herodthegreat: 'Herod@Mat.2.1', herodantipas: 'Herod@Mat.14.1', herodagrippa: 'Herod@Act.12.1', herodagrippai: 'Herod@Act.12.1', herodagrippaii: 'Agrippa@Act.25.13', simonmagus: 'Simon@Act.8.9', simonthesorcerer: 'Simon@Act.8.9', urofthechaldeans: 'a6cf75c',
};
const TITLE = /^(?:the )?(?:king|queen|prophet|apostle|saint|st\.?|emperor|governor|judge|high priest|priest|patriarch|garden of|city of|town of|village of|land of|island of|region of|province of|river)\s+/i;
/** What somebody is to the one after "of", and what that one is to them. */
const KIN: Record<string, readonly Kin[]> = {
  son: ['father', 'mother', 'stepfather'], daughter: ['father', 'mother'], mother: ['son', 'daughter', 'child'], father: ['son', 'daughter', 'child', 'stepson'], brother: ['brother', 'sister'], sister: ['brother', 'sister'], wife: ['husband'], husband: ['wife'],
};

function rank(all: readonly Named[], name: string, at?: Range | null): Named[] {
  const wanted = plain(name);
  if (!wanted) return [];
  const here = (x: Named) => !!at && x.verses.some((v) => v >= at.start && v <= at.end);
  return all
    .map((x) => ({ x, fit: fits(x, wanted) }))
    .filter((f) => f.fit)
    .map(({ x, fit }) => ({ x, by: (here(x) ? 1e6 : 0) + fit * x.verses.length }))
    .sort((a, b) => b.by - a.by)
    .map(({ x }) => x);
}

/**
 * Everyone and every place of a name, the likeliest first: whoever the passage
 * names, when there is one, and then the one with the most verses. "James son of
 * Zebedee", "Joseph of Arimathea" and "Simon Peter" find the one they mean, and
 * a name with something in it that nothing here explains finds nobody.
 */
export async function called(name: string, at?: Range | null): Promise<Named[]> {
  const people = await everyone();
  const all: Named[] = [...people, ...(await everyPlace())];
  const said = name.trim().replace(/\s+/g, ' ').replace(/^(?:the )?mt\.? /i, 'Mount ');
  const known = SAID[said.toLowerCase().replace(/[^a-z]/g, '')];
  if (known) return all.filter((x) => x.id === known);
  const exact = rank(all, said, at);
  if (exact.length) return exact;
  const short = said.replace(TITLE, '');
  if (short !== said) return called(short, at);

  const kin = /^(.+?),? (?:the )?(son|daughter|mother|father|brother|sister|wife|husband) of (.+)$/i.exec(said);
  if (kin) {
    const other = plain(kin[3]!.replace(TITLE, ''));
    return rank(people, kin[1]!, at).filter((x) => x.what === 'person' && x.family.some((t) => KIN[kin[2]!.toLowerCase()]!.includes(t.kin) && fits(people[t.who]!, other)));
  }
  const from = /^(.+?) (?:of|from|in) (.+)$/i.exec(said);
  if (from) {
    // the one who's named together with it, in a verse or else in a chapter, or the place of that name that's there
    const there = rank(all, from[2]!).flatMap((x) => x.verses);
    const verses = new Set(there);
    const chapters = new Set(there.map((v) => Math.floor(v / 1000)));
    const shared = (x: Named) => x.verses.reduce((n, v) => n + (verses.has(v) ? 1000 : chapters.has(Math.floor(v / 1000)) ? 1 : 0), 0);
    const which = (x: Named) => x.what === 'place' && !!x.which && plain(x.which.replace(/^(?:in|of) /, '')) === plain(from[2]!);
    // the share of their verses, or the best known one of the name would always win
    return rank(all, from[1]!, at).map((x) => ({ x, by: which(x) ? 1e9 : shared(x) / x.verses.length })).filter((f) => f.by).sort((a, b) => b.by - a.by).map(({ x }) => x);
  }
  // two names of one person, in either order
  const [one, two, more] = said.split(' ');
  return two && !more ? rank(people, two, at).filter((x) => fits(x, plain(one!))) : [];
}

/** How many letters you'd change to get from one to the other, or more than `most`. */
function apart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]!;
}
/** The same name of a place, written another way: "Nineve", "Beth-lehem". People's aren't so simple: Sarai became Sarah. */
export function respelled(a: string, b: string): boolean {
  const [one, two] = [a, b].map((n) => plain(n.replace(/^(?:mount|river) | river$/gi, '')));
  const most = Math.min(one!.length, two!.length) > 6 ? 2 : Math.min(one!.length, two!.length) > 3 ? 1 : 0;
  return apart(one!, two!, most) <= most;
}
/** Who else it may have been, for a name that found nobody: "Philip the deacon" may be any Philip, and "Bethlehm" is spelled wrong. */
export async function nearly(name: string): Promise<Named[]> {
  const all: Named[] = [...(await everyone()), ...(await everyPlace())];
  const said = name.trim().replace(TITLE, '');
  const first = rank(all, said.split(' ')[0]!);
  if (first.length) return first;
  const wanted = plain(said);
  if (wanted.length < 4) return [];
  const most = wanted.length > 6 ? 2 : 1;
  return all
    .map((x) => ({ x, off: apart(plain(x.name), wanted, most) }))
    .filter((f) => f.off <= most)
    .sort((a, b) => a.off - b.off || b.x.verses.length - a.x.verses.length)
    .map(({ x }) => x);
}

export async function byId(id: string): Promise<Named | null> {
  // the Scripture tools write "Barnabas@Act.4.36-Col", with the last book that has him
  const key = id.replace(/(@[^-]+)-.*$/, '$1').replace(/ /g, '_');
  return (await everyone()).find((p) => p.id === key) ?? (await everyPlace()).find((p) => p.id === key) ?? null;
}

const upper = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** other names worth showing. The rest are spellings */
const ALSO = 4;
/** Other names, without the ones that are only spelled another way. */
export function alsoOf(x: Named): string[] {
  const kept: string[] = [];
  // "the River" is how some verses mean the Euphrates, and no name for it
  for (const n of x.also) if (x.what === 'person' || (n !== 'River' && ![x.name, ...kept].some((k) => respelled(k, n)))) kept.push(upper(n));
  return kept.slice(0, ALSO);
}
/** What tells somebody or somewhere from the others of the name: "Sister of Martha", "City or town in Judah, 6 miles (9 km) south of Jerusalem". */
export function lineOf(x: Named, all: readonly Person[]): string | null {
  if (x.what === 'person') {
    const line = personLine(x, all);
    return line && upper(line);
  }
  const way = wayOf(x);
  return `${placeLine(x)}${way ? `, ${way.replace(/^In or/, 'in or')}` : ''}`;
}
