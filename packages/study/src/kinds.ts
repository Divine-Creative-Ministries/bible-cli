/**
 * Your kinds of highlights: making one, and changing what it's called, its color
 * or its place. The first five in your order are the ones in front.
 */
import { isYours, MAX_KIND_LABEL, sameName, type ColorLegendEntry, type HighlightKey, type KindChange } from '@bible-cli/api-schema';
import { nearestOf, type Hue } from '@bible-cli/open-light/hues';
import { bump, type Db } from './host.ts';
import { rankedKinds, transaction, userDb, type RankedKind } from './shelf.ts';
import { ulid } from './ulid.ts';

const words = (label: string) => label.replace(/\s+/g, ' ').trim().slice(0, MAX_KIND_LABEL);

/** Writes one down whole, so another device has all of it whichever part changed. */
export async function writeKind(db: Db, k: Omit<RankedKind, 'updated_at'>, at: number, exactly = false): Promise<void> {
  await db.runAsync(
    `INSERT INTO color_legend (key, label, page, shade, rank, hidden, updated_at) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT (key) DO UPDATE SET label = excluded.label, page = excluded.page, shade = excluded.shade, rank = excluded.rank, hidden = excluded.hidden, updated_at = ${exactly ? 'excluded.updated_at' : 'MAX(excluded.updated_at, updated_at + 1)'}`,
    k.key, k.label, k.page, k.shade, k.rank, k.hidden ? 1 : 0, at,
  );
}

/** Where one goes that comes after all the others. */
export const lastRank = (all: readonly RankedKind[]): number => Math.max(-1, ...all.map((k) => k.rank).filter(Number.isFinite)) + 1;

/** A new kind of highlight, after the ones you have. When there's one with that name, that's the one you get: a button can be pressed twice. */
export async function addKind({ label, page, shade }: Pick<ColorLegendEntry, 'label'> & Hue): Promise<HighlightKey> {
  const now = Date.now();
  let key: HighlightKey = `${nearestOf({ page, shade })}.${ulid(now).slice(-8).toLowerCase()}`;
  await transaction(async (db) => {
    const all = await rankedKinds(db);
    const same = sameName(all, words(label));
    if (same) key = same.key;
    else await writeKind(db, { key, label: words(label), page, shade, hidden: false, rank: lastRank(all) }, now);
  });
  bump('legend');
  return key;
}

/** Its own name, or when another has that by now, the name with a number after it. */
function freeName(all: readonly RankedKind[], { key, label }: RankedKind): string {
  let name = label;
  for (let n = 2; sameName(all, name, key); n++) name = `${label.slice(0, MAX_KIND_LABEL - 4)} ${n}`;
  return name;
}

/** Another name or color for one, or putting it away. Everything marked with it follows. */
export async function changeKind(key: HighlightKey, { label, ...set }: KindChange): Promise<void> {
  await transaction(async (db) => {
    const all = await rankedKinds(db);
    const mine = all.find((k) => k.key === key);
    if (!mine) return;
    const next = { ...mine, ...set, label: (label !== undefined && words(label)) || mine.label };
    // while it was put away, its name could be given to a new one
    if (mine.hidden && !next.hidden) next.label = freeName(all, next);
    if (next.label === mine.label && next.page === mine.page && next.shade === mine.shade && next.hidden === mine.hidden) return;
    await writeKind(db, next, Date.now());
  });
  bump('legend');
}

/** Puts one at a place among the ones you can pick: 0 is the first. */
export async function moveKind(key: HighlightKey, to: number): Promise<void> {
  await transaction(async (db) => {
    const all = await rankedKinds(db);
    const mine = all.find((k) => k.key === key);
    if (!mine) return;
    const rest = all.filter((k) => !k.hidden && k.key !== key);
    const [before, after] = [rest[to - 1], rest[to]];
    const rank = before && after ? (before.rank + after.rank) / 2 : after ? after.rank - 1 : lastRank(rest);
    if ((!before || before.rank < rank) && (!after || rank < after.rank)) return writeKind(db, { ...mine, rank }, Date.now());
    // Two devices that each made one can give both the same place, and then there's nothing between them. So all of them are counted again
    const order = all.filter((k) => k.key !== key);
    order.splice(after ? order.indexOf(after) : order.length, 0, mine);
    for (const [i, k] of order.entries()) if (k.rank !== i) await writeKind(db, { ...k, rank: i }, Date.now());
  });
  bump('legend');
}

/** How many verses' highlights and reports' sentences each is on. */
export async function kindsUsed(): Promise<Map<HighlightKey, number>> {
  const rows = await (await userDb()).getAllAsync<{ key: HighlightKey; n: number }>(
    'SELECT color_key AS key, COUNT(*) AS n FROM (SELECT color_key FROM highlights WHERE deleted_at IS NULL UNION ALL SELECT color_key FROM report_marks WHERE deleted_at IS NULL) GROUP BY color_key',
  );
  return new Map(rows.map((r) => [r.key, r.n]));
}
/** The ones put away that there's something to bring back for. One you made and never used is simply gone. */
export const putAway = (legend: readonly ColorLegendEntry[], used: ReadonlyMap<HighlightKey, number>): ColorLegendEntry[] => legend.filter((l) => l.hidden && (!isYours(l.key) || used.has(l.key)));
