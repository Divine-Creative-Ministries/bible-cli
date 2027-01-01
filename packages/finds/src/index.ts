/**
 * Finds: things dug up that a passage has to do with, each with a photo. The list
 * is in list.ts. The photos are in photos/, and small square ones
 * for a row in small/, both by the find's id.
 */
import { LICENSES, type Find } from './kinds.ts';
import { FINDS } from './list.ts';

export { LICENSES, type Find, type License, type Photo } from './kinds.ts';
export { FINDS } from './list.ts';

const BY_ID = new Map(FINDS.map((f) => [f.id, f]));
export const findById = (id: string): Find | undefined => BY_ID.get(id);

/** From the oldest to the newest */
export const inTime = (all: readonly Find[]): Find[] => [...all].sort((a, b) => a.year - b.year);

/** The last year of each time. The Chronicle of 597, when the first people were taken to Babylon, opens the second to last. */
const TIMES: ReadonlyArray<readonly [name: string, until: number]> = [['Before the kings', -1051], ['In the days of the kings', -598], ['Babylon and the exile', -400], ['Jesus and the apostles', Infinity]];
/** All of them, the oldest first, under the time they're from. */
export const FIND_TIMES: ReadonlyArray<{ name: string; finds: readonly Find[] }> = TIMES.map(([name, until], i) => ({ name, finds: inTime(FINDS).filter((f) => f.year <= until && f.year > (TIMES[i - 1]?.[1] ?? -Infinity)) }));

/** The first of these verses it has to do with */
export function metIn(find: Find, start: number, end: number): number | undefined {
  const met = find.verses.filter(([a, z]) => a <= end && z >= start).map(([a]) => Math.max(a, start));
  return met.length ? Math.min(...met) : undefined;
}
/** The finds these verses have to do with, in the order of the verses */
export const findsIn = (start: number, end: number): Find[] =>
  FINDS.flatMap((f) => {
    const at = metIn(f, start, end);
    return at ? [{ at, f }] : [];
  })
    .sort((a, b) => a.at - b.at || a.f.year - b.f.year)
    .map(({ f }) => f);

/** The finds that have to do with somebody, by their id in packages/facts */
export const findsOf = (person: string): Find[] => inTime(FINDS.filter((f) => f.people.includes(person)));

/** The finds that were made in a place or tell of it, by its id in packages/facts */
export const findsAt = (place: string): Find[] => inTime(FINDS.filter((f) => f.places.includes(place)));

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const SMALL = new Set(['the', 'a', 'an', 'of', 'at', 'in', 'on', 'and']);
const wordsOf = (s: string) => plain(s).split(' ').filter((w) => w && !SMALL.has(w));

/** "scroll" and "scrolls", "crucified" and "crucifixion" */
const alike = (a: string, b: string) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a))) || (a.length > 7 && b.length > 7 && a.slice(0, 6) === b.slice(0, 6));

/** The finds somebody may mean by a few words, the likeliest first: "pilate stone", "dead sea scroll", "cyrus" */
export function findsNamed(said: string, most = 8): Find[] {
  const asked = wordsOf(said);
  if (!asked.length) return [];
  const scored: [number, Find][] = [];
  for (const f of FINDS) {
    const name = [...wordsOf(f.name), ...wordsOf(f.id)], what = wordsOf(f.what), rest = wordsOf(`${f.about} ${f.means} ${f.found}`);
    let score = 0;
    for (const w of asked) {
      const by = (all: string[]) => all.some((x) => alike(x, w));
      const n = by(name) ? 6 : by(what) ? 3 : by(rest) ? 2 : 0;
      if (!n) { score = 0; break; }
      score += n;
    }
    if (score) scored.push([score, f]);
  }
  return scored.sort((a, b) => b[0] - a[0] || a[1].year - b[1].year).slice(0, most).map(([, f]) => f);
}

/** Who took a photo and under what terms, as it has to be said beside it */
export const photoLine = ({ photo: { by, license } }: Pick<Find, 'photo'>): string => `Photo: ${by === 'Unknown' ? 'photographer unknown' : by}, ${license === 'Public domain' ? 'public domain' : license}`;
export const licenseAt = ({ photo }: Pick<Find, 'photo'>): string | null => LICENSES[photo.license];

/** Where the words and the photos come from, for the foot of a page */
export const FINDS_CREDIT = 'Claude wrote these words from the Tyndale Open Bible Dictionary (Tyndale House Publishers, CC BY-SA 4.0) and Wikipedia (CC BY-SA 4.0). Photos from Wikimedia Commons, cropped and made smaller. Each names who took it.';
