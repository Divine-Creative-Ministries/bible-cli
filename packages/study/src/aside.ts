/**
 * Whose study this is. What you've written stays on a device when it leaves your
 * account, and the next person to log in there may be somebody else. Then yours
 * is put away: still on the device, and no part of what they see or save. Log in
 * to your account again and it's back.
 *
 * What never was in an account, or was in one that's been erased, is nobody
 * else's. That goes along to whichever account comes first.
 */
import { bump, type Db, type Topic } from './host.ts';
import { kvGet, kvSet, transaction, userDb } from './shelf.ts';

/** An account, as far as a device can tell one from another: what it goes by, and which key its study is locked with. */
export interface Whose {
  name: string | null;
  key_id: string | null;
}
export interface AsideStudy {
  id: string;
  /** null for one from before names were kept */
  name: string | null;
  notes: number;
  highlights: number;
}

/** Everything a study is made of, by what tells its records apart. A new table goes in here, or in the test's list of what isn't a study. */
export const STUDY_TABLES = {
  highlights: 'id', color_legend: 'key', notes: 'id', prayed: 'id', folders: 'id', reading_events: 'id', places: 'id', profile: 'id', plans: 'id', guides: 'id', questions: 'id',
  research: 'id', widgets: 'id', voices: 'id', voice_parts: 'id', report_marks: 'id', quiz_answers: 'id', edits: 'id', reading_time: "day || '/' || book", synced: 'k', erased: 'k', cleared: 'id',
} as const;
type Table = keyof typeof STUDY_TABLES;
const TABLES = Object.keys(STUDY_TABLES) as Table[];
/** The settings that say something about what you've read, heard, asked or sent. The others are about the device. */
const PERSONAL = ['placeHere', 'planDone', 'terminalTalks', 'toHear', 'recentShares', 'keptLinks'];
type Listed = { id: string; at: number };
const newestFirst = (here: Listed[], back: Listed[]): Listed[] => [...new Map([...back, ...here].map((x) => [x.id, x])).values()].sort((a, b) => b.at - a.at);
/** Those of them that are lists. When there's one here too, they're put together. */
const JOINED: Record<string, (here: never, back: never) => unknown> = {
  terminalTalks: newestFirst,
  recentShares: newestFirst,
  toHear: (here: string[], back: string[]) => [...new Set([...back, ...here])],
  keptLinks: (here: object, back: object) => ({ ...back, ...here }),
};
/** And what you've begun to write: a page that was open, and answers that aren't finished (drafts.ts). */
const BEGUN = "key LIKE 'draft:%' OR key LIKE 'desktop:answer:%'";
const TOPICS = ['highlights', 'legend', 'notes', 'history', 'time', 'plans', 'questions', 'research', 'widgets', 'edits', 'places', 'profile'] as const satisfies Topic[];

const LEFT = 'studyOf';
/** This device is leaving an account that goes on without it, and the study stays here. Said before it's left, so there's no moment when nobody knows. */
export const studyLeft = (who: Whose): Promise<void> => kvSet(LEFT, who);
/** The account the study here was in. Null when it's in the one this device is on, or never was in any. */
export const leftStudy = async (): Promise<Whose | null> => (await kvGet<Whose | null>(LEFT)) ?? null;

/** Its key stays the same when it gets a new name, and its name when it's started again with a new key. */
const same = (a: Whose, b: Whose): boolean => (a.key_id !== null && a.key_id === b.key_id) || (a.name !== null && a.name === b.name);

/**
 * This device is about to be on an account, and this comes first. A study that
 * was in another one is put away, and one that was put away from this one is
 * brought back. True when one was put away.
 */
export async function settleStudy(now: Whose): Promise<boolean> {
  let away = false;
  // a setting on its way down would otherwise land after this
  await leftStudy();
  await transaction(async (db) => {
    const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', LEFT);
    const left = r && (JSON.parse(r.value) as Whose | null);
    if (left && !same(left, now)) {
      await putAway(db, left);
      away = true;
    }
    await db.runAsync('DELETE FROM kv WHERE key = ?', LEFT);
  });
  if (away) TOPICS.forEach(bump);
  await backAgain(now);
  return away;
}
/** What was put away from the account this device is on now. Until the account has said which key its study has, there's only the name to go by, so this is asked again then. */
export async function backAgain(now: Whose): Promise<void> {
  const theirs = async (db: Db) => (await db.getAllAsync<Whose & { owner: string }>('SELECT owner, name, key_id FROM aside_of')).filter((a) => same(a, now));
  if (!(await theirs(await userDb())).length) return;
  await transaction(async (db) => {
    for (const a of await theirs(db)) await takeBack(db, a.owner, true);
  });
  TOPICS.forEach(bump);
}

const columns = (db: Db, table: Table) => db.getAllAsync<{ name: string; dflt_value: string | null }>(`PRAGMA table_info(${table})`);

async function putAway(db: Db, who: Whose): Promise<void> {
  const owner = who.key_id ?? who.name ?? 'earlier';
  await db.runAsync('INSERT OR REPLACE INTO aside_of (owner, name, key_id, at) VALUES (?, ?, ?, ?)', owner, who.name, who.key_id, Date.now());
  for (const table of TABLES) {
    const row = (await columns(db, table)).map((c) => `'${c.name}', ${c.name}`).join(', ');
    await db.runAsync(`INSERT OR REPLACE INTO aside (owner, tbl, id, row) SELECT ?, '${table}', ${STUDY_TABLES[table]}, json_object(${row}) FROM ${table}`, owner);
    await db.runAsync(`DELETE FROM ${table}`);
  }
  const these = PERSONAL.map(() => '?').join(', ');
  await db.runAsync(`INSERT OR REPLACE INTO aside (owner, tbl, id, row) SELECT ?, 'kv', key, value FROM kv WHERE key IN (${these}) OR ${BEGUN}`, owner, ...PERSONAL);
  await db.runAsync(`DELETE FROM kv WHERE key IN (${these}) OR ${BEGUN}`, ...PERSONAL);
}

/** In with what's here. Of two versions of a record, the later one stands. `own`: it's the account it came from. */
async function takeBack(db: Db, owner: string, own: boolean): Promise<void> {
  for (const table of TABLES) {
    // another account has its own name and picture, and never heard of any of this
    if (!own && (table === 'profile' || table === 'synced')) continue;
    const id = STUDY_TABLES[table];
    const all = await columns(db, table);
    const names = all.map((c) => c.name);
    // one that was put away before the app was updated has no such column
    const values = all.map((c) => (c.dflt_value === null ? `json_extract(a.row, '$.${c.name}')` : `COALESCE(json_extract(a.row, '$.${c.name}'), ${c.dflt_value})`));
    const from = `SELECT ${values.join(', ')} FROM aside a WHERE a.owner = ? AND a.tbl = '${table}'`;
    const into = `INTO ${table} (${names.join(', ')}) ${from}`;
    if (table === 'reading_time') await db.runAsync(`INSERT ${into} ON CONFLICT (day, book) DO UPDATE SET read_s = read_s + excluded.read_s, heard_s = heard_s + excluded.heard_s`, owner);
    else if (names.includes('updated_at')) await db.runAsync(`INSERT OR REPLACE ${into} AND NOT EXISTS (SELECT 1 FROM ${table} t WHERE t.${id} = a.id AND t.updated_at >= json_extract(a.row, '$.updated_at'))`, owner);
    else await db.runAsync(`INSERT OR IGNORE ${into}`, owner);
  }
  for (const { id, row } of await db.getAllAsync<{ id: string; row: string }>("SELECT id, row FROM aside WHERE owner = ? AND tbl = 'kv'", owner)) {
    // what was sent to an agent can only be looked up in the account it was sent from
    if (!own && id === 'recentShares') continue;
    const here = JOINED[id] && (await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', id));
    const both = here && JSON.parse(here.value) ? JSON.stringify(JOINED[id]!(JSON.parse(here.value) as never, JSON.parse(row) as never)) : row;
    await db.runAsync(`INSERT OR ${JOINED[id] ? 'REPLACE' : 'IGNORE'} INTO kv (key, value) VALUES (?, ?)`, id, both);
  }
  await forgetAside(db, owner);
}
async function forgetAside(db: Db, owner: string): Promise<void> {
  await db.runAsync('DELETE FROM aside WHERE owner = ?', owner);
  await db.runAsync('DELETE FROM aside_of WHERE owner = ?', owner);
}

/** Studies that were here before and are put away now, the last one first. One with nothing in it isn't worth a word. */
export async function putAwayHere(): Promise<AsideStudy[]> {
  const n = (table: Table) => `(SELECT COUNT(*) FROM aside WHERE owner = o.owner AND tbl = '${table}' AND json_extract(row, '$.deleted_at') IS NULL)`;
  const rows = await (await userDb()).getAllAsync<AsideStudy & { more: number }>(
    `SELECT owner AS id, name, ${n('notes')} AS notes, ${n('highlights')} AS highlights, ${n('questions')} + ${n('plans')} + ${n('research')} + ${n('reading_events')} AS more FROM aside_of o ORDER BY at DESC`,
  );
  return rows.filter((r) => r.notes || r.highlights || r.more).map(({ more: _, ...r }) => r);
}

/** It was yours too: it joins the study that's here, and goes wherever that goes. */
export async function bringAlong(id: string): Promise<void> {
  await leftStudy();
  await transaction((db) => takeBack(db, id, false));
  TOPICS.forEach(bump);
}
