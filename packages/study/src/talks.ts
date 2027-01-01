/**
 * The talks with agents that were had on this computer, in the terminal or in
 * the desktop app. The engine both of them use has what was said. This has the
 * list, and it's kept with the study, so a talk goes away with the study of
 * whoever had it, and comes back with it.
 */
import type { Db } from './host.ts';
import { kvGet, transaction, userDb } from './shelf.ts';

export interface TalkHere {
  id: string;
  title: string;
  /** who it was with, by name. Empty when that isn't known yet */
  agent: string;
  /** when something was last asked in it */
  at: number;
}
const KEY = 'terminalTalks';
const MOST = 500;

/** The newest first. */
export const talksHere = async (): Promise<TalkHere[]> => (await kvGet<TalkHere[]>(KEY)) ?? [];
/** Those of a study that's put away, by id. */
export const talksPutAway = async (): Promise<string[]> => putAwayIn(await userDb());
async function putAwayIn(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ row: string }>("SELECT row FROM aside WHERE tbl = 'kv' AND id = ?", KEY);
  return rows.flatMap((r) => (JSON.parse(r.row) as TalkHere[]).map((t) => t.id));
}
/** A terminal and the desktop app may both be at it, so it's read and written in one go. */
const change = (f: (now: TalkHere[], away: Set<string>) => TalkHere[]): Promise<void> =>
  transaction(async (db) => {
    const before = (await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', KEY))?.value ?? '[]';
    const after = JSON.stringify(f(JSON.parse(before) as TalkHere[], new Set(await putAwayIn(db))).sort((a, b) => b.at - a.at).slice(0, MOST));
    if (after !== before) await db.runAsync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', KEY, after);
  });
/** Adds these to the list, or what's new about them. One from a study that's put away isn't this one's. */
export const keepTalks = (some: readonly TalkHere[]): Promise<void> =>
  change((now, away) => {
    const all = new Map(now.map((t) => [t.id, t]));
    for (const t of some) {
      const was = all.get(t.id);
      if (!away.has(t.id)) all.set(t.id, { id: t.id, title: t.title, agent: t.agent || was?.agent || '', at: Math.max(t.at, was?.at ?? 0) });
    }
    return [...all.values()];
  });
export const forgetTalk = (id: string): Promise<void> => change((now) => now.filter((t) => t.id !== id));
