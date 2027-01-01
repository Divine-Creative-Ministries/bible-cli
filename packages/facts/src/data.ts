/**
 * The data as tools/make.py wrote it, opened the first time somebody asks. It's
 * more than a megabyte, so a server that's never asked about a place never reads it.
 */
import type { At, Base, Outline, Person, Place, Spot, Tie } from './kinds.ts';

interface PersonRow {
  id: string; n: string; as?: string[]; x?: string[]; s?: 1 | 2; r?: string; t?: string; v: number[]; w?: string[];
  f?: Array<[who: number, what: string, verse: number, maybe?: 1]>;
}
interface SpotRow { at: [number, number]; sure?: number; n?: string; c?: string; how?: Spot['how']; km?: number; same?: number; by?: string; by_id?: number; rough?: true }
interface PlaceRow { id: string; slug: string; n: string; as?: string[]; k: string; in?: string; says?: string; v: number[]; at?: SpotRow[]; many?: number; shape?: string; now?: string[] }

const summed = (steps: readonly number[]) => {
  let at = 0;
  return steps.map((n) => (at += n));
};
/** Read once, and kept. */
const once = <T>(read: () => Promise<T>) => {
  let kept: Promise<T> | undefined;
  return () => (kept ??= read());
};

export const everyone = once(async (): Promise<Person[]> => {
  const rows = (await import('../data/people.json')).default as unknown as PersonRow[];
  return rows.map((r) => ({
    what: 'person', id: r.id, name: r.n, also: r.as ?? [], finds: r.x ?? [], sex: r.s === 1 ? 'f' : r.s === 2 ? 'people' : 'm', role: r.r ?? null, tribe: r.t ?? null, verses: summed(r.v), words: r.w ?? [],
    family: (r.f ?? []).map(([who, kin, verse, maybe]) => ({ who, kin: kin as Tie['kin'], verse, maybe: maybe === 1 })),
  }));
});

export const everyPlace = once(async (): Promise<Place[]> => {
  const rows = (await import('../data/places.json')).default as unknown as PlaceRow[];
  return rows.map((r) => ({
    what: 'place', id: r.id, slug: r.slug, name: r.n, also: r.as ?? [], kind: r.k, which: r.in ?? null, says: r.says ?? null, verses: summed(r.v), shape: r.shape ?? null, now: r.now ?? [], many: r.many ?? r.at?.length ?? 0,
    spots: (r.at ?? []).map((s) => ({ at: s.at, sure: s.sure ?? 0, name: s.n ?? '', country: s.c ?? '', how: s.how ?? null, km: s.km ?? null, same: s.same ?? null, by: s.by ?? null, near: s.by_id ?? null, rough: s.rough === true })),
  }));
});

export const outlines = once(async () => (await import('../data/shapes.json')).default as unknown as Record<string, Outline>);
/** The lines of the journeys: where each stop is, and the way to it from the one before. */
export interface Way {
  at: At[];
  /** the way to the second stop is the first of them. Empty between two stays at one place */
  legs: At[][];
}
export const ways = once(async (): Promise<Record<string, Way>> => {
  const { unit, ways: rows } = (await import('../data/routes.json')).default as unknown as { unit: number; ways: Record<string, { at: At[]; legs: number[][] }> };
  const line = (steps: readonly number[]): At[] => {
    let [x, y] = [0, 0];
    return Array.from({ length: steps.length / 2 }, (_, i) => [(x += steps[i * 2]!) / unit, (y += steps[i * 2 + 1]!) / unit]);
  };
  return Object.fromEntries(Object.entries(rows).map(([id, { at, legs }]) => [id, { at, legs: legs.map(line) }]));
});
export const base = once(async () => (await import('../data/base.json')).default as unknown as Base);
