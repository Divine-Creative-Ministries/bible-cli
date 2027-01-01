/**
 * Keeps your study the same on each of your devices.
 *
 * Every device has all of it and works without a connection. When it can, it
 * takes what the others changed, then sends what changed here, each record
 * locked (vault.ts). The later change to a record wins. `synced` remembers which
 * change to each record is known out there, so nothing depends on this device's
 * clock being right.
 *
 * It's for your own devices only, hidden notes included. What agents may read is
 * a separate, open copy: forAgents.ts.
 */
import { keySent, plainKey, MAX_GONE_BOX, MAX_SYNC_BATCH, MAX_SYNC_BOX, PUT_BACK_MS, type HighlightKey, type SyncPage, type SyncPush, type SyncRecord } from '@bible-cli/api-schema';
import { emptied, isDeletable, isEmptied } from './deleted.ts';
import { joinFolders } from './folders.ts';
import { bump, type Db, type Topic, type Value } from './host.ts';
import { bothNotes, bothQuestions, mendHighlights, noteMarks, questionMarks, type Both } from './mend.ts';
import { dated, isObject, isText, readAnswer, readFolder, readHighlight, readKindRow, readMark, readNote, readPlace, readPlan, readPlanGuide, readPrayed, readProfile, readQuestion, readReading, readResearch, readVoice, readVoicePart, readWidget, unitsOf, type Dated, type Raw } from './rows.ts';
import { CLEARED_ID, dropClearedTime, dropTimeOf, eraseVoices, KEEPS_ITS_DAY, kvGet, kvSet, transaction, userDb } from './shelf.ts';
import { noteName } from './noteWords.ts';
import { tooLong, tooLongToSend } from './tooLong.ts';
import { ulid } from './ulid.ts';
import { keyId, lock, unlock } from './vault.ts';

interface Kind {
  table: string;
  topic: Topic;
  id: 'id' | 'key';
  /** has a switch that hides it from agents */
  hides?: true;
  /** columns an older version of the app doesn't send. A change made there leaves them as they are here, and goes back out with them. */
  newer?: readonly string[];
  /** columns an older version drops without a word. A change made with one, on this device before it was updated, didn't mean to empty them */
  drops?: readonly string[];
  /** a column an older version can only keep part of. Of two that changed at the same moment, the longer one stands */
  whole?: string;
  /** a column that takes room, emptied when the record is deleted */
  heavy?: string;
  /** a column that's about this device and never leaves it. What comes from another device starts without it */
  here?: string;
  /** how many to have in memory at once */
  few?: number;
  /** when it was changed in two places at once, what has to be kept of the version that doesn't stand */
  both?: (stands: Record<string, Value>, other: Record<string, Value>, was: string | null) => Both;
  /** what's written in it, for knowing later who changed that */
  marks?: (r: Record<string, Value>) => string;
  read(r: Raw, base: Dated, now: number): object | null;
}
const KINDS: Record<string, Kind> = {
  highlight: { table: 'highlights', topic: 'highlights', id: 'id', read: readHighlight },
  // before the notes that are in them
  folder: { table: 'folders', topic: 'notes', id: 'id', read: readFolder },
  note: { table: 'notes', topic: 'notes', id: 'id', hides: true, newer: ['plan_id', 'plan_day', 'plan_ask', 'spoken', 'research_id', 'quote', 'earlier', 'folder_id', 'answered_on', 'answer'], drops: ['folder_id', 'answered_on', 'answer'], both: bothNotes, marks: noteMarks, read: readNote },
  prayed: { table: 'prayed', topic: 'notes', id: 'id', read: readPrayed },
  question: { table: 'questions', topic: 'questions', id: 'id', both: bothQuestions, marks: questionMarks, read: readQuestion },
  plan: { table: 'plans', topic: 'plans', id: 'id', read: (r) => readPlan({ ...r, units: r.units ?? unitsOf(r.scope) }) },
  guide: { table: 'guides', topic: 'plans', id: 'id', whole: 'body', read: readPlanGuide },
  research: { table: 'research', topic: 'research', id: 'id', hides: true, read: readResearch },
  widget: { table: 'widgets', topic: 'widgets', id: 'id', read: readWidget },
  read: { table: 'reading_events', topic: 'history', id: 'id', read: readReading },
  // after the chapters it cleared
  cleared: { table: 'cleared', topic: 'time', id: 'id', read: (_, base) => (base.id === CLEARED_ID ? {} : null) },
  profile: { table: 'profile', topic: 'profile', id: 'id', read: readProfile },
  place: { table: 'places', topic: 'places', id: 'id', here: 'seen', read: readPlace },
  legend: { table: 'color_legend', topic: 'legend', id: 'key', newer: ['page', 'shade', 'rank', 'hidden'], read: (r) => readKindRow(r.key, r) },
  mark: { table: 'report_marks', topic: 'research', id: 'id', read: readMark },
  answer: { table: 'quiz_answers', topic: 'plans', id: 'id', hides: true, read: readAnswer },
  voice: { table: 'voices', topic: 'notes', id: 'id', read: readVoice },
  // last, so everything you've written goes before the sound of it
  voice_part: { table: 'voice_parts', topic: 'notes', id: 'id', heavy: 'data', few: 3, read: readVoicePart },
};

/** Worked out from the rest of the row, or sealed in with the box. */
const LEFT_OUT = new Set(['id', 'key', 'updated_at', 'deleted_at', 'anchor_start', 'anchor_end', 'seen']);
/** A clock this far ahead of the gateway's is wrong, not just early. */
const AHEAD_MS = 60_000;

const breathe = () => new Promise<void>((done) => setTimeout(done, 0));

const bytes = new TextEncoder();
/** What the other devices can't be sent, by name. */
export async function notesTooLong(): Promise<string[]> {
  // one that's shorter than this fits, whatever's in it
  const rows = await (await userDb()).getAllAsync<{ title: string | null; body_md: string }>('SELECT title, body_md FROM notes WHERE deleted_at IS NULL AND length(body_md) > ? ORDER BY updated_at DESC', MAX_SYNC_BOX / 16);
  return rows.filter(tooLongToSend).map(noteName);
}

/** What changed here that the other devices don't have, oldest first. `quiet` leaves the sound of recordings here: there's no more room for it. */
export async function collectSync(key: string, limit = MAX_SYNC_BATCH, serverNow?: number, quiet = false): Promise<SyncRecord[]> {
  const db = await userDb();
  const out: SyncRecord[] = [];
  let size = 0;
  const erased = new Set((await db.getAllAsync<{ k: string }>('SELECT k FROM erased')).map((r) => r.k));
  for (const [type, kind] of Object.entries(KINDS)) {
    // changes stamped in the future would beat every later one from anywhere else
    if (serverNow) await db.runAsync(`UPDATE ${kind.table} SET updated_at = ? WHERE updated_at > ?`, serverNow, serverNow + AHEAD_MS);
    const gone = `${kind.id === 'id' ? 'AND NOT (t.deleted_at IS NOT NULL AND s.at IS NULL)' : ''}${kind.heavy && quiet ? ' AND t.deleted_at IS NOT NULL' : ''}`;
    for (let past = 0; ; ) {
      const most = Math.min(limit - out.length, kind.few ?? limit);
      const rows = await db.getAllAsync<Raw & { updated_at: number; deleted_at?: number | null }>(
        `SELECT t.* FROM ${kind.table} t LEFT JOIN synced s ON s.k = '${type}/' || t.${kind.id} WHERE (s.at IS NULL OR s.at < t.updated_at) ${gone} ORDER BY t.updated_at, t.${kind.id} LIMIT ? OFFSET ?`,
        most,
        past,
      );
      let held = false;
      for (const row of rows) {
        const k = `${type}/${String(row[kind.id])}`;
        const at = row.updated_at;
        // a deleted record leaves its words behind
        const { units, ...rest } = row.deleted_at != null ? { deleted: true, ...(isEmptied(type, row) ? { erased: true } : {}), ...(erased.has(k) ? { for_good: true } : {}), units: undefined } : row;
        const plain = Object.fromEntries(Object.entries(rest).filter(([c]) => !LEFT_OUT.has(c)));
        if (typeof units === 'string' && units !== unitsOf(row.scope)) plain.units = units;
        if (typeof plain.color_key === 'string') Object.assign(plain, keySent(plain.color_key as HighlightKey));
        const box = tooLong(plain) ? null : lock(key, k, at, plain);
        if (box === null || box.length > MAX_SYNC_BOX) {
          held = true;
          continue;
        }
        if (out.length && size + box.length > MAX_SYNC_BOX * 2) return out;
        size += box.length;
        out.push({ k, at, box });
        // locking half a minute of sound takes a phone a moment, and you may be scrolling
        if (kind.heavy) await breathe();
      }
      // What's too long to send stays unsent, and mustn't hold up what comes after it
      if (!held || rows.length < most || out.length >= limit) break;
      past += rows.length;
    }
    if (out.length >= limit) break;
  }
  return out;
}

/** Is all of it out there? Asked after a `syncNow`, before what's here is erased. What's so long that it may never have been sent counts as not. */
export async function everythingSent(key: string): Promise<boolean> {
  if ((await collectSync(key, 1)).length) return false;
  const db = await userDb();
  for (const kind of Object.values(KINDS)) {
    // a piece of a recording is made small enough
    if (kind.heavy) continue;
    for (const row of await db.getAllAsync<Raw>(`SELECT * FROM ${kind.table}${kind.id === 'id' ? ' WHERE deleted_at IS NULL' : ''}`)) {
      // a box is a third longer than what's in it, and this leaves some room besides
      if (bytes.encode(JSON.stringify(row)).length * 1.5 > MAX_SYNC_BOX) return false;
    }
  }
  return true;
}

/** `at` starts over with each account or copy, and `base` doesn't: it's what this device and the others last had the same. */
const known = (db: Db, k: string, at: number, words: string | null = null) =>
  db.runAsync(
    'INSERT INTO synced (k, at, base, words) VALUES (?, ?, ?, ?) ON CONFLICT (k) DO UPDATE SET at = MAX(at, excluded.at), words = CASE WHEN excluded.at >= MAX(at, COALESCE(base, 0)) THEN excluded.words ELSE words END, base = MAX(COALESCE(base, 0), excluded.at)',
    k, at, at, words,
  );
/** What's written in a record that was sent, or came from another device. Null when it's of a kind nobody asks that of. */
async function wordsOf(db: Db, k: string, at: number, data: unknown, now: number): Promise<string | null> {
  const slash = k.indexOf('/');
  const kind = KINDS[k.slice(0, slash)];
  if (!kind?.marks || !isObject(data) || data.deleted === true) return null;
  const id = k.slice(slash + 1);
  const row = readRow(kind, id, at, data, now);
  return row && kind.marks(filled(kind, row, data, await db.getFirstAsync<Record<string, Value>>(`SELECT * FROM ${kind.table} WHERE id = ?`, id)));
}
/** What another device's version of the app knows nothing of is as it is here. */
function filled(kind: Kind, row: Record<string, Value>, data: Raw, mine: Record<string, Value> | null): Record<string, Value> {
  return mine ? { ...row, ...Object.fromEntries((kind.newer ?? []).filter((c) => !Object.hasOwn(data, c)).map((c) => [c, mine[c] ?? null])) } : row;
}

/** A new record, not sent yet. */
const addRow = (db: Db, table: string, row: Record<string, Value>, now: number, gone = false) => {
  const all = { ...row, id: ulid(now), updated_at: now, deleted_at: gone ? now : null };
  const cols = Object.keys(all);
  return db.runAsync(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...Object.values(all));
};

type Gone = { book: number; read_at: number };
async function applyOne(db: Db, type: string, kind: Kind, id: string, at: number, data: Raw, now: number, again: boolean, gone: Gone[]): Promise<boolean> {
  const k = `${type}/${id}`;
  const mine = await db.getFirstAsync<{ updated_at: number; deleted_at: number | null; agent_visible?: number } & Record<string, Value>>(`SELECT * FROM ${kind.table} WHERE ${kind.id} = ?`, id);
  const seen = await db.getFirstAsync<{ at: number; base: number | null; words: string | null }>('SELECT at, base, words FROM synced WHERE k = ?', k);
  const base = seen && Math.max(seen.at, seen.base ?? 0);
  const theirsIsNew = base !== null && at > base;
  /** changed here since, and nobody else has that yet */
  const mineIsNew = !!mine && base !== null && mine.updated_at > base;

  // Deleted for good is for good. What was written in it out of touch goes with what was deleted here, where it can be put back
  if (isDeletable(type)) {
    if (data.for_good === true) {
      if (!mine || isEmptied(type, mine)) return false;
      if (mineIsNew && mine.deleted_at === null) await addRow(db, kind.table, mine, now, true);
      await emptied(db, type, id, at);
      await db.runAsync('INSERT OR IGNORE INTO erased (k) VALUES (?)', k);
      return true;
    }
    if (mine && data.deleted !== true && (await db.getFirstAsync('SELECT 1 AS yes FROM erased WHERE k = ?', k))) {
      const theirs = theirsIsNew ? readRow(kind, id, at, data, now) : null;
      if (theirs) await addRow(db, kind.table, theirs, now, true);
      if (mine.updated_at > at) return !!theirs;
      // and the others are told again
      await db.runAsync(`UPDATE ${kind.table} SET updated_at = ? WHERE id = ?`, at + 1, id);
      return true;
    }
  }

  const bothNew = mineIsNew && theirsIsNew && mine.deleted_at === null && data.deleted !== true;
  /** keeps what the version that stands would have written over, and gives what goes into that one */
  let copied = false;
  const keepBoth = async (stands: Record<string, Value>, other: Record<string, Value>): Promise<Record<string, Value>> => {
    const { add = {}, copy } = kind.both?.(stands, other, seen!.words) ?? {};
    if (copy) await addRow(db, kind.table, copy, now);
    copied = !!copy;
    return add;
  };
  if (mine && mine.updated_at > at) {
    // Changed here as well, and later. That stands, and this is what it takes from the other one
    const set: Record<string, Value> = {};
    if (again && mine.deleted_at === null) for (const c of kind.drops ?? []) if (mine[c] === null && isText(data[c])) set[c] = data[c];
    // what you've hidden from agents anywhere stays hidden
    if (kind.hides && data.agent_visible === 0 && mine.agent_visible === 1 && mine.deleted_at === null) set.agent_visible = 0;
    const theirs = bothNew ? readRow(kind, id, at, data, now) : null;
    if (theirs) Object.assign(set, await keepBoth(mine, filled(kind, theirs, data, mine)));
    const cols = Object.keys(set);
    if (!cols.length) return copied;
    await db.runAsync(`UPDATE ${kind.table} SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = updated_at + 1 WHERE id = ?`, ...Object.values(set), id);
    return true;
  }
  if (data.deleted === true) {
    if (mine && data.erased === true && isDeletable(type)) {
      if (isEmptied(type, mine)) return false;
      await emptied(db, type, id, at);
      return true;
    }
    if (!mine || mine.deleted_at !== null) return false;
    if (type === 'read') gone.push(mine as unknown as Gone);
    await db.runAsync(`UPDATE ${kind.table} SET ${kind.heavy ? `${kind.heavy} = '', ` : ''}${type === 'note' ? `${KEEPS_ITS_DAY}, ` : ''}deleted_at = ?, updated_at = ? WHERE id = ?`, at, at, id);
    return true;
  }
  const row = readRow(kind, id, at, data, now);
  if (!row) return false;
  if (mine && kind.id === 'id') {
    if (kind.whole && mine.updated_at === at && mine.deleted_at === null && String(mine[kind.whole]).length > String(row[kind.whole]).length) return false;
    // an older version only knows the nearest of the five, so that by itself isn't another color
    if ('color_key' in row && !Object.hasOwn(data, 'own') && plainKey(mine.color_key as HighlightKey) === row.color_key) row.color_key = mine.color_key!;
  }
  // this device's own, come back to it
  if (mine && kind.here && mine.updated_at === at) row[kind.here] = mine[kind.here]!;
  if (mine) {
    for (const c of kind.newer ?? []) {
      if (Object.hasOwn(data, c)) continue;
      row[c] = mine[c]!;
      // What's out there now has lost this, and so would every device that reads it from there. Dated a moment later, it goes back up whole
      if (mine[c]) row.updated_at = at + 1;
    }
  }
  if (bothNew) {
    const add = await keepBoth(row, mine);
    if (kind.hides && mine.agent_visible === 0 && row.agent_visible === 1) add.agent_visible = 0;
    if (Object.keys(add).length) Object.assign(row, add, { updated_at: at + 1 });
  }
  const cols = Object.keys(row);
  await db.runAsync(`INSERT OR REPLACE INTO ${kind.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...Object.values(row));
  return true;
}
/** What came from another device, as it goes in the table. Null when it isn't what it should be. */
function readRow(kind: Kind, id: string, at: number, data: Raw, now: number): Record<string, Value> | null {
  if (kind.id === 'key') {
    const rest = kind.read({ ...data, key: id }, { id, created_at: at, updated_at: at }, now);
    return rest && { key: id, ...rest, updated_at: at };
  }
  const base = dated({ id, created_at: data.created_at, updated_at: at }, Math.max(now, at));
  const rest = base && kind.read(data, base, now);
  return rest && { ...base, ...rest, updated_at: at, deleted_at: null };
}

/** Puts what other devices changed in its place here. All of a page or none of it. `again` while everything out there is being read, for the first time or after an update. */
export async function applySync(key: string, records: SyncRecord[], now = Date.now(), again = false): Promise<number> {
  if (!records.length) return 0;
  const touched = new Set<Topic>();
  let n = 0;
  await transaction(async (db) => {
    /** chapters deleted from the history somewhere else */
    const gone: Gone[] = [];
    for (const { k, at, box } of records) {
      const slash = k.indexOf('/');
      const kind = KINDS[k.slice(0, slash)];
      if (!kind) continue; // from a newer version of the app
      let data: unknown;
      try {
        data = unlock(key, k, at, box);
      } catch {
        continue; // not locked by one of your devices
      }
      if (isObject(data) && (await applyOne(db, k.slice(0, slash), kind, k.slice(slash + 1), at, data, now, again, gone))) {
        touched.add(kind.topic);
        n++;
      }
      await known(db, k, at, await wordsOf(db, k, at, data, now));
    }
    if (gone.length) {
      await dropTimeOf(db, gone);
      touched.add('time');
    }
    const cleared = touched.has('time') && (await db.getFirstAsync<{ at: number }>('SELECT updated_at AS at FROM cleared WHERE id = ?', CLEARED_ID));
    if (cleared) await dropClearedTime(db, cleared.at);
    if (touched.has('highlights')) await mendHighlights(db);
    if (touched.has('notes')) {
      await joinFolders(db);
      await dropOrphans(db, now);
    }
  });
  // The list of folders agents get is one thing, dated by the latest change in it. What came from another device is older than what this one may have said since, so it says it again
  if (touched.has('notes')) await kvSet('foldersAt', now);
  touched.forEach(bump);
  return n;
}

/** Recordings of a note that's gone for good go too, whatever deleted it. One that can still be put back keeps its own. */
export async function dropOrphans(db: Db, now: number): Promise<void> {
  await eraseVoices(db, "note_id IN (SELECT id FROM notes WHERE deleted_at IS NOT NULL AND (deleted_at <= ? OR (body_md = '' AND spoken = 0)))", [now - PUT_BACK_MS], now);
  await db.runAsync("UPDATE voice_parts SET data = '', deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE deleted_at IS NULL AND voice_id IN (SELECT id FROM voices WHERE deleted_at IS NOT NULL)", now, now);
}

/** Nothing here is known to the other devices any more: a different account, or its copy was started again. What they had is remembered, for telling which of two versions somebody changed. */
export async function forgetSync(): Promise<void> {
  const db = await userDb();
  await db.runAsync('UPDATE synced SET base = MAX(COALESCE(base, 0), at), at = 0');
  // what you write goes along to the next account, but whoever is on that one keeps their own name and picture
  await db.runAsync('UPDATE profile SET updated_at = 1');
  await kvSet('syncAt', null);
}

/** A piece of a recording, and not just word that one was deleted. The gateway goes by the same: it can see a box's size, never what's in it. */
const isSound = (r: SyncRecord) => r.k.startsWith('voice_part/') && r.box.length > MAX_GONE_BOX;

/** One exchange with the gateway. */
export type Wire = (push: SyncPush) => Promise<SyncPage>;
interface Place {
  epoch: string;
  rev: number;
  /** READS when it was read */
  reads: number;
  /** everything out there has been here once, so this device's own changes needn't come back */
  whole: boolean;
}
/** Raise this when there's something older versions couldn't read, so it's all read again. 2: widgets. 3: what goes with a plan. 4: recordings, marks in reports, quizzes. 5: sermon notes. 6: more kinds of parts in widgets. 7: highlights of your own. 8: folders. 9: prayers that were prayed or answered. 10: where you stopped. 11: your name and picture. 12: when your reading history was cleared. */
const READS = 12;

/** Takes what's new, then sends what's new here. Throws when the gateway can't be reached or says no; trying again later is safe. */
export async function syncNow(key: string, wire: Wire, { start = false, byItself = false } = {}): Promise<{ got: number; sent: number }> {
  const key_id = keyId(key);
  let place = await kvGet<Place | null>('syncAt');
  if (place && place.reads !== READS) place = { ...place, rev: 0, whole: false };
  let got = 0;
  let sent = 0;
  let sending: SyncRecord[] = [];
  let took = false;
  let full = (await kvGet<boolean>('voicesFull')) ?? false;
  for (;;) {
    const page = await wire({ key_id, after: place?.rev ?? 0, records: sending, ...(place?.whole ? {} : { mine: true }), ...(start ? { start } : {}), ...(start && byItself ? { by_itself: true } : {}) });
    if (place && page.epoch !== place.epoch) {
      await forgetSync();
      place = null;
      sending = [];
      took = false;
      continue;
    }
    got += await applySync(key, page.records, undefined, !place?.whole);
    if (sending.length) {
      const db = await userDb();
      // sound that didn't fit stays unsent, to go when there's room
      const kept = page.voice_full ? sending.filter((r) => !isSound(r)) : sending;
      for (const r of kept) await known(db, r.k, r.at, KINDS[r.k.slice(0, r.k.indexOf('/'))]!.marks ? await wordsOf(db, r.k, r.at, unlock(key, r.k, r.at, r.box), Date.now()) : null);
      sent += kept.length;
    }
    place = { epoch: page.epoch, rev: page.rev, reads: READS, whole: (place?.whole ?? false) || !page.more };
    await kvSet('syncAt', place);
    if ((page.voice_full ?? false) !== full) await kvSet('voicesFull', (full = page.voice_full ?? false));
    took ||= !page.more;
    // everything out there first, so a change made here is made on top of it
    sending = took ? await collectSync(key, MAX_SYNC_BATCH, page.now, full) : [];
    if (!page.more && !sending.length) return { got, sent };
  }
}
