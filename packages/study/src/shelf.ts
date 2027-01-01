/**
 * The user's own data, on their device (no account needed). Records follow
 * @bible-cli/api-schema: ULID ids, updated_at, soft deletes. sync.ts keeps
 * them the same on every device, and the later change to a record wins.
 */
import { DEFAULT_LEGEND, keySent, readBlocks, type Anchor, type ColorLegendEntry, type EarlierNote, type Folder, type Highlight, type HighlightKey, type Note, type NoteType, type Plan, type ReadingEvent, type ReadyPlanId, type ReportBlock, type Research } from '@bible-cli/api-schema';
import { chapterUnits, resolveScope } from '@divine-creative-ministries/bible-core';
import { dayOf } from './days.ts';
import { bump, theHost, type Db, type Topic, type Value } from './host.ts';
import { asItsOwn, wouldLose } from './mend.ts';
import { inWords } from './noteWords.ts';
import { readyPlan } from './ready.ts';
import { QUOTE_MOST, type FolderRow, type KindRow } from './rows.ts';
import { ulid } from './ulid.ts';
import { whose } from './whose.ts';

/** Seconds with a book open, or playing, on one day. */
export interface Spent {
  day: string;
  book: number;
  read_s: number;
  heard_s: number;
}

let dbp: Promise<Db> | null = null;

const MIGRATIONS: string[] = [
  `CREATE TABLE highlights (
     id TEXT PRIMARY KEY, verse_start INTEGER NOT NULL, verse_end INTEGER NOT NULL,
     color_key TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]',
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   CREATE INDEX idx_hl_range ON highlights(verse_start, verse_end) WHERE deleted_at IS NULL;
   CREATE TABLE color_legend (key TEXT PRIMARY KEY, label TEXT NOT NULL, updated_at INTEGER NOT NULL);
   CREATE TABLE notes (
     id TEXT PRIMARY KEY, title TEXT, body_md TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'journal',
     anchors TEXT NOT NULL DEFAULT '[]', anchor_start INTEGER, anchor_end INTEGER,
     agent_visible INTEGER NOT NULL DEFAULT 1, source TEXT NOT NULL DEFAULT '{"kind":"user"}',
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   CREATE INDEX idx_notes_anchor ON notes(anchor_start, anchor_end) WHERE deleted_at IS NULL;
   CREATE TABLE reading_events (
     id TEXT PRIMARY KEY, book INTEGER NOT NULL, chapter INTEGER NOT NULL, translation TEXT NOT NULL,
     read_at INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   CREATE INDEX idx_reading_at ON reading_events(read_at) WHERE deleted_at IS NULL;
   CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  `CREATE TABLE plans (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, scope TEXT NOT NULL, unit TEXT NOT NULL,
     units TEXT NOT NULL, pace REAL NOT NULL, start_date TEXT NOT NULL, cursor INTEGER NOT NULL DEFAULT 0,
     source TEXT NOT NULL DEFAULT '{"kind":"user"}',
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);`,
  `CREATE TABLE questions (
     id TEXT PRIMARY KEY, text TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'inbox',
     anchors TEXT NOT NULL DEFAULT '[]', anchor_start INTEGER, anchor_end INTEGER,
     researching_by TEXT, answer TEXT, position REAL NOT NULL DEFAULT 0,
     source TEXT NOT NULL DEFAULT '{"kind":"user"}',
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   CREATE INDEX idx_questions_status ON questions(status, position) WHERE deleted_at IS NULL;
   ALTER TABLE notes ADD COLUMN question_id TEXT;
   CREATE INDEX idx_notes_question ON notes(question_id) WHERE deleted_at IS NULL;`,
  `CREATE TABLE research (
     id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT, body_md TEXT NOT NULL,
     anchors TEXT NOT NULL DEFAULT '[]', anchor_start INTEGER, anchor_end INTEGER,
     tags TEXT NOT NULL DEFAULT '[]', method TEXT, conversation_url TEXT, question_id TEXT,
     agent_visible INTEGER NOT NULL DEFAULT 1, source TEXT NOT NULL,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   CREATE INDEX idx_research_anchor ON research(anchor_start, anchor_end) WHERE deleted_at IS NULL;`,
  // seconds spent in each book on each day, by this phone's own calendar. It never leaves the phone.
  `CREATE TABLE reading_time (
     day TEXT NOT NULL, book INTEGER NOT NULL, read_s INTEGER NOT NULL DEFAULT 0, heard_s INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (day, book)) WITHOUT ROWID;`,
  // reports: research laid out in parts, and the earlier version one stands in for
  `ALTER TABLE research ADD COLUMN blocks TEXT;
   ALTER TABLE research ADD COLUMN replaces TEXT;`,
  // the change to each record that your other devices know about. One with a later change here hasn't been sent.
  `CREATE TABLE synced (k TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID;`,
  // widgets you made or asked for: what each shows, not how it looks on any one day
  `CREATE TABLE widgets (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, look TEXT NOT NULL, blocks TEXT NOT NULL, replaces TEXT,
     source TEXT NOT NULL DEFAULT '{"kind":"user"}',
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);`,
  // what an agent put around a plan, by the plan's id, and which part of it a note was written for.
  // Apart from the plan, so reading on and an agent adding something never undo each other.
  `CREATE TABLE guides (
     id TEXT PRIMARY KEY, body TEXT NOT NULL, made_at INTEGER NOT NULL, source TEXT NOT NULL,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   ALTER TABLE notes ADD COLUMN plan_id TEXT;
   ALTER TABLE notes ADD COLUMN plan_day INTEGER;
   ALTER TABLE notes ADD COLUMN plan_ask TEXT;
   CREATE INDEX idx_notes_plan ON notes(plan_id) WHERE deleted_at IS NULL;`,
  // recordings, which belong to a note: the sound in pieces small enough to send, as text, in with everything
  // else, so there's no loose file to lose. Then what a note says about a report, the sentences you've marked
  // in one, and how you did on a plan's quizzes.
  `CREATE TABLE voices (
     id TEXT PRIMARY KEY, note_id TEXT NOT NULL, seconds REAL NOT NULL, shape TEXT NOT NULL DEFAULT '',
     kind TEXT NOT NULL DEFAULT 'm4a', parts INTEGER NOT NULL, heard INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   CREATE INDEX idx_voices_note ON voices(note_id) WHERE deleted_at IS NULL;
   CREATE TABLE voice_parts (
     id TEXT PRIMARY KEY, voice_id TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   CREATE INDEX idx_voice_parts ON voice_parts(voice_id, n) WHERE deleted_at IS NULL;
   CREATE INDEX idx_voice_parts_at ON voice_parts(updated_at);
   CREATE TABLE report_marks (
     id TEXT PRIMARY KEY, research_id TEXT NOT NULL, quote TEXT NOT NULL, color_key TEXT NOT NULL,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   CREATE INDEX idx_report_marks ON report_marks(research_id) WHERE deleted_at IS NULL;
   CREATE TABLE quiz_answers (
     id TEXT PRIMARY KEY, plan_id TEXT NOT NULL, plan_day INTEGER NOT NULL, question TEXT NOT NULL,
     picked TEXT NOT NULL, correct INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 1, agent_visible INTEGER NOT NULL DEFAULT 1,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   CREATE INDEX idx_quiz_answers ON quiz_answers(plan_id) WHERE deleted_at IS NULL;
   ALTER TABLE notes ADD COLUMN spoken INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE notes ADD COLUMN research_id TEXT;
   ALTER TABLE notes ADD COLUMN quote TEXT;
   CREATE INDEX idx_notes_research ON notes(research_id) WHERE deleted_at IS NULL;`,
  // how a note was before an agent laid it out differently: {title, body_md, by, at}
  `ALTER TABLE notes ADD COLUMN earlier TEXT;`,
  // what agents changed that was here already, and what it was before, so it can be undone. It stays on this device:
  // each of yours makes the same change itself, and what comes of it is kept in step like anything else.
  `CREATE TABLE edits (
     id TEXT PRIMARY KEY, source TEXT NOT NULL, title TEXT NOT NULL, op TEXT NOT NULL, was TEXT NOT NULL,
     undone_at INTEGER, created_at INTEGER NOT NULL);
   CREATE INDEX idx_edits_at ON edits(created_at);`,
  // kinds of highlights besides the five, and how each looks: its page and shade on the fan, and its place among them.
  // None of that for one of the five means it's how the app has it
  `ALTER TABLE color_legend ADD COLUMN page INTEGER;
   ALTER TABLE color_legend ADD COLUMN shade INTEGER;
   ALTER TABLE color_legend ADD COLUMN rank REAL;
   ALTER TABLE color_legend ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;`,
  // folders for notes. A deleted one keeps its name and its notes keep pointing at it, so putting it back brings all of it back
  `CREATE TABLE folders (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, same_as TEXT,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   ALTER TABLE notes ADD COLUMN folder_id TEXT;
   ALTER TABLE notes ADD COLUMN written_at INTEGER;
   CREATE INDEX idx_notes_folder ON notes(folder_id) WHERE deleted_at IS NULL;`,
  // prayers: when one was answered and how, and a line for each day you prayed it. A day is a record of its own, so two devices that each mark one don't undo each other
  `ALTER TABLE notes ADD COLUMN answered_on TEXT;
   ALTER TABLE notes ADD COLUMN answer TEXT;
   CREATE TABLE prayed (
     id TEXT PRIMARY KEY, note_id TEXT NOT NULL, day TEXT NOT NULL,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   CREATE INDEX idx_prayed_note ON prayed(note_id, day) WHERE deleted_at IS NULL;`,
  // Where you stopped (places.ts). A computer kept its own in the settings until now
  `CREATE TABLE places (
     id TEXT PRIMARY KEY, book INTEGER NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL, translation TEXT NOT NULL,
     voice TEXT, time REAL, shut INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);
   INSERT INTO places (id, book, chapter, verse, translation, seen, created_at, updated_at)
     SELECT printf('%026d', json_extract(p.value, '$.book')), json_extract(p.value, '$.book'), json_extract(p.value, '$.chapter'), json_extract(p.value, '$.verse'), json_extract(p.value, '$.translation'), 1, json_extract(p.value, '$.at'), json_extract(p.value, '$.at')
     FROM (SELECT value FROM kv WHERE key = 'terminalPlaces' AND json_type(value) = 'object') k, json_each(k.value) p
     WHERE json_extract(p.value, '$.at') > 0 AND json_extract(p.value, '$.verse') > 0;
   DELETE FROM kv WHERE key = 'terminalPlaces';`,
  // what you go by, and your picture (profile.ts)
  `CREATE TABLE profile (
     id TEXT PRIMARY KEY, name TEXT, photo TEXT,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);`,
  // Studies from accounts this device has left, put away when somebody logged in to another (aside.ts).
  // `base`: the last change to a record that this device and the others both had, which starting over with an account
  // doesn't forget, and `words`, what was written in it then (mend.ts). And what was deleted for good, so nothing that was out of touch brings it back (sync.ts).
  // `cleared`: when you last cleared your reading history, which is how the time it kept goes on your other devices too
  `CREATE TABLE aside_of (owner TEXT PRIMARY KEY, name TEXT, key_id TEXT, at INTEGER NOT NULL);
   CREATE TABLE aside (owner TEXT NOT NULL, tbl TEXT NOT NULL, id TEXT NOT NULL, row TEXT NOT NULL, PRIMARY KEY (owner, tbl, id));
   ALTER TABLE synced ADD COLUMN base INTEGER;
   ALTER TABLE synced ADD COLUMN words TEXT;
   CREATE TABLE erased (k TEXT PRIMARY KEY) WITHOUT ROWID;
   CREATE TABLE cleared (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER);`,
];

/** Suggested names; the user renames them (the legend agents receive). */
export { DEFAULT_LEGEND };

export function userDb(): Promise<Db> {
  if (!dbp) {
    dbp = (async () => {
      const db = await theHost().open();
      await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
      const version = async () => (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
      for (let i = await version(); i < MIGRATIONS.length; i++) {
        await db.withTransactionAsync(async () => {
          // on a computer, another window may have just done this one
          if ((await version()) > i) return;
          await db.execAsync(MIGRATIONS[i]!);
          await db.execAsync(`PRAGMA user_version = ${i + 1}`);
        });
      }
      return db;
    })();
    dbp.catch(() => (dbp = null));
  }
  return dbp;
}

let writing: Promise<unknown> = Promise.resolve();
/**
 * All of it or none of it. One at a time: agents' saves arrive whenever they
 * like, and SQLite refuses a transaction inside another.
 */
export function transaction(work: (db: Db) => Promise<void>): Promise<void> {
  const run = writing.then(async () => {
    const db = await userDb();
    await db.withTransactionAsync(() => work(db));
  });
  writing = run.catch(() => undefined);
  return run;
}

// ---------- kv (settings) ----------
let setting: Promise<unknown> = Promise.resolve();
export async function kvGet<T>(key: string): Promise<T | undefined> {
  await setting;
  const r = await (await userDb()).getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
  return r ? (JSON.parse(r.value) as T) : undefined;
}
/** One at a time, and read after that. The phone's database can finish two of these the other way around, and then the older value would stay. */
export function kvSet(key: string, value: unknown): Promise<void> {
  const text = JSON.stringify(value);
  const run = setting.then(async () => {
    await (await userDb()).runAsync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', key, text);
  });
  setting = run.catch(() => undefined);
  return run;
}
export function kvDrop(key: string): Promise<void> {
  const run = setting.then(async () => void (await (await userDb()).runAsync('DELETE FROM kv WHERE key = ?', key)));
  setting = run.catch(() => undefined);
  return run;
}
/**
 * Two of the switches in Settings. The desktop app, the browser and the terminal
 * all go by them: the first two say so for a whole computer, and it's the same
 * study. A phone has its own, and lends the host what it says.
 */
export const notesStartVisible = async (): Promise<boolean> => theHost().notesVisible?.() ?? (await kvGet<boolean>('desktop:notesVisible')) !== false;
export const historyPaused = async (): Promise<boolean> => (await kvGet<boolean>('desktop:pauseHistory')) === true;
export async function kvAll(): Promise<Record<string, unknown>> {
  await setting;
  const rows = await (await userDb()).getAllAsync<{ key: string; value: string }>('SELECT key, value FROM kv');
  return Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)]));
}

// ---------- highlights ----------
type HlRow = Omit<Highlight, 'tags'> & { tags: string };
const toHl = (r: HlRow): Highlight => ({ ...r, tags: JSON.parse(r.tags) as string[] });

export async function highlightsInRange(start: number, end: number): Promise<Highlight[]> {
  const rows = await (await userDb()).getAllAsync<HlRow>(
    'SELECT * FROM highlights WHERE deleted_at IS NULL AND verse_start <= ? AND verse_end >= ? ORDER BY updated_at, id',
    end,
    start,
  );
  return rows.map(toHl);
}

export async function allHighlights(): Promise<Highlight[]> {
  const rows = await (await userDb()).getAllAsync<HlRow>('SELECT * FROM highlights WHERE deleted_at IS NULL ORDER BY verse_start, id');
  return rows.map(toHl);
}

/**
 * Apply a colour (or clear with null) to a set of verses. Existing highlights
 * that overlap are trimmed/split so each verse has at most one colour.
 * Consecutive verses become one highlight record. `at` is when, for one that was
 * made somewhere else a while ago.
 */
export async function setHighlight(verseIds: number[], color: HighlightKey | null, at?: number): Promise<void> {
  if (verseIds.length === 0) return;
  const ids = [...new Set(verseIds)].sort((a, b) => a - b);
  const sel = new Set(ids);
  const now = at ?? Date.now();
  await transaction(async (db) => {
    const overlapping = await db.getAllAsync<HlRow>(
      'SELECT * FROM highlights WHERE deleted_at IS NULL AND verse_start <= ? AND verse_end >= ?',
      ids[ids.length - 1]!,
      ids[0]!,
    );
    for (const h of overlapping) {
      // keep the verses of h that are not selected, as contiguous pieces
      // (highlights never cross a chapter: selections are made within one)
      await db.runAsync('UPDATE highlights SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', now, now, h.id);
      const pieces: Array<[number, number]> = [];
      let pieceStart: number | null = null;
      let prev = 0;
      for (let v = h.verse_start; v <= h.verse_end; v++) {
        const keep = !sel.has(v);
        if (keep && pieceStart === null) pieceStart = v;
        if (!keep && pieceStart !== null) { pieces.push([pieceStart, prev]); pieceStart = null; }
        prev = v;
      }
      if (pieceStart !== null) pieces.push([pieceStart, prev]);
      for (const [a, z] of pieces) {
        // what's left of it was colored when it was, which is how another device knows that it's older than what you color there (mend.ts)
        await db.runAsync(
          'INSERT INTO highlights (id, verse_start, verse_end, color_key, tags, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
          ulid(), a, z, h.color_key, h.tags, h.created_at, now,
        );
      }
    }
    if (color) {
      let runStart = ids[0]!;
      for (let i = 1; i <= ids.length; i++) {
        const cur = ids[i];
        if (cur === undefined || cur !== ids[i - 1]! + 1) {
          await db.runAsync(
            'INSERT INTO highlights (id, verse_start, verse_end, color_key, tags, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
            ulid(), runStart, ids[i - 1]!, color, '[]', now, now,
          );
          if (cur !== undefined) runStart = cur;
        }
      }
    }
  });
  bump('highlights');
}

/** When the highlights on these verses were last changed, one that was taken off among them. 0 when there never was one. */
export async function highlightedAt(start: number, end: number): Promise<number> {
  const r = await (await userDb()).getFirstAsync<{ at: number | null }>('SELECT MAX(updated_at) AS at FROM highlights WHERE verse_start <= ? AND verse_end >= ?', end, start);
  return r?.at ?? 0;
}

/** Every kind of highlight you have, in your order, with the ones you've put away among them. */
export async function colorLegend(): Promise<ColorLegendEntry[]> {
  return (await rankedKinds(await userDb())).map(({ rank: _, updated_at: __, ...l }) => l);
}

export type RankedKind = ColorLegendEntry & { rank: number; updated_at: number };
type KindInDb = KindRow & { key: HighlightKey; updated_at: number };
export async function rankedKinds(db: Db): Promise<RankedKind[]> {
  const rows = new Map((await db.getAllAsync<KindInDb>('SELECT * FROM color_legend')).map((r) => [r.key, r]));
  const five = DEFAULT_LEGEND.map((d, i) => {
    const r = rows.get(d.key);
    rows.delete(d.key);
    return { key: d.key as HighlightKey, label: r?.label ?? d.label, page: r?.page ?? d.page, shade: r?.shade ?? d.shade, hidden: r?.hidden === 1, rank: r?.rank ?? i, updated_at: r?.updated_at ?? 0 };
  });
  const yours = [...rows.values()].map((r) => ({ key: r.key, label: r.label, page: r.page!, shade: r.shade!, hidden: r.hidden === 1, rank: r.rank ?? Infinity, updated_at: r.updated_at }));
  return [...five, ...yours].sort((a, b) => a.rank - b.rank || (a.key < b.key ? -1 : 1));
}


// ---------- notes ----------
type NoteRow = Omit<Note, 'anchors' | 'agent_visible' | 'source' | 'earlier' | 'folder' | 'written_at' | 'prayed'> & { anchors: string; agent_visible: number; source: string; earlier: string | null; folder_id: string | null; written_at: number | null };
/** When a note was last written in. Only one that has changed in some other way since says so itself: every change to a note that leaves its words alone sets KEEPS_ITS_DAY, and every change to them clears it. The words of a recording are the exception: they were said when it was made. */
/** Lists end with the id, so two things kept in the same instant stand in the same order on every device: the one they were kept in. */
const WRITTEN = 'COALESCE(written_at, updated_at)';
export const KEEPS_ITS_DAY = `written_at = ${WRITTEN}`;
/** The days each prayer was prayed, the first one first. */
export async function prayedDays(db: Db, note?: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (const { note_id, day } of await db.getAllAsync<{ note_id: string; day: string }>(`SELECT note_id, day FROM prayed WHERE deleted_at IS NULL ${note === undefined ? '' : 'AND note_id = ?'} ORDER BY day`, ...(note === undefined ? [] : [note]))) {
    const days = out.get(note_id);
    if (days) days.push(day);
    else out.set(note_id, [day]);
  }
  return out;
}
/** Notes, each with the folder it's in, and prayers with the days they were prayed. */
async function notesFrom(sql: string, ...args: Value[]): Promise<Note[]> {
  const db = await userDb();
  const rows = await db.getAllAsync<NoteRow>(sql, ...args);
  const folder = rows.some((r) => r.folder_id) ? await folderFinder(db) : () => null;
  const prayers = rows.filter((r) => r.type === 'prayer');
  const days = prayers.length ? await prayedDays(db, prayers.length === 1 ? prayers[0]!.id : undefined) : null;
  return rows.map(({ folder_id, answered_on, answer, ...r }) => ({
    ...r,
    ...(r.type === 'prayer' ? { prayed: days?.get(r.id) ?? [], answered_on, answer } : {}),
    anchors: JSON.parse(r.anchors) as Anchor[],
    agent_visible: r.agent_visible === 1,
    source: whose(r.source),
    earlier: r.earlier ? (JSON.parse(r.earlier) as EarlierNote) : null,
    folder: folder(folder_id),
    written_at: r.written_at ?? r.updated_at,
  }));
}

export type FolderInDb = FolderRow & { deleted_at: number | null };
/** Which folder an id comes to: the one that stayed, when it had the same name as another. */
export function folderIn(rows: readonly FolderInDb[]): (id: string | null | undefined) => FolderInDb | null {
  const all = new Map(rows.map((r) => [r.id, r]));
  return (id) => {
    let r = id ? all.get(id) : undefined;
    while (r?.same_as) r = all.get(r.same_as);
    return r ?? null;
  };
}
export const folderRows = (db: Db) => db.getAllAsync<FolderInDb>('SELECT * FROM folders');
/** The folder an id stands for, or null when there's none or it's been deleted. */
export async function folderFinder(db: Db): Promise<(id: string | null) => Folder | null> {
  const at = folderIn(await folderRows(db));
  return (id) => {
    const r = at(id);
    return r && r.deleted_at === null ? { id: r.id, name: r.name } : null;
  };
}

/** How a note was when you began to write in it. It may have been changed since, in another window, on another device or by an agent: what you left alone stays as it is by then, and both versions of what you didn't are kept. */
export interface NoteFrom {
  title: string | null;
  body_md: string;
  type: NoteType;
  anchors: Anchor[];
  agent_visible: boolean;
  folder?: string | null | undefined;
}
export interface NoteInput {
  id?: string;
  title?: string | null;
  body_md: string;
  type: NoteType;
  anchors: Anchor[];
  agent_visible: boolean;
  question_id?: string | null;
  /** the day of a plan it was written on, and which part of the plan it answers, if any */
  plan?: { id: string; day: number | null; ask: string | null } | null;
  /** the report it's about, and the sentence, if it's about one */
  report?: { id: string; quote: string | null } | null;
  /** it has a recording, or is about to */
  spoken?: boolean;
  /** the folder it goes in, by its id, or null for none. Left out, it stays where it is */
  folder?: string | null | undefined;
  /** a new one that was made away from here, like on a watch: the id it was given there, and when */
  made?: { id: string; at: number };
  from?: NoteFrom;
}
export interface SavedNote {
  /** the one you were writing in, or a new one when that was deleted for good meanwhile */
  id: string;
  /** Somebody else's words were there by then, from another window, device or agent. They're a note of their own now, with this title */
  other: string | null;
}
/** Keeps a note, and says what became of it. What it's tied to (a question, a plan, a report) is set when it's made and stays. */
export async function keepNote(input: NoteInput): Promise<SavedNote> {
  const { id, from } = input;
  if (!id) return { id: await newNote(input), other: null };
  const now = Date.now();
  let other: string | null = null;
  let here = false;
  await transaction(async (db) => {
    const is = await db.getFirstAsync<NoteRow>('SELECT * FROM notes WHERE id = ?', id);
    if (!is || (is.deleted_at !== null && !is.body_md && !is.spoken)) return;
    here = true;
    const to = { ...inWords({ title: input.title ?? null, body_md: input.body_md }, input.spoken || is.spoken), type: input.type, anchors: JSON.stringify(input.anchors), agent_visible: input.agent_visible ? 1 : 0, folder_id: input.folder === undefined ? is.folder_id : input.folder };
    if (from) {
      const was = { title: from.title ?? null, body_md: from.body_md, type: from.type, anchors: JSON.stringify(from.anchors), agent_visible: from.agent_visible ? 1 : 0, folder_id: from.folder };
      // you both wrote in it, and yours doesn't have all of what's there
      if (to.body_md !== was.body_md && is.body_md !== was.body_md && wouldLose(is.body_md, to.body_md, was.body_md)) {
        const own: Record<string, Value> = { ...asItsOwn({ ...is }), id: ulid(now), updated_at: now, deleted_at: null };
        other = String(own.title);
        const cols = Object.keys(own);
        await db.runAsync(`INSERT INTO notes (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...Object.values(own));
      }
      // what you left alone stays as it is now, and isn't put back to how it was when you began
      for (const c of Object.keys(to) as Array<keyof typeof to>) if (to[c] === was[c]) Object.assign(to, { [c]: is[c] });
    }
    const spoken = Math.max(Number(is.spoken), input.spoken ? 1 : 0);
    if (is.deleted_at === null && spoken === Number(is.spoken) && (Object.keys(to) as Array<keyof typeof to>).every((c) => to[c] === is[c])) return;
    const all = JSON.parse(to.anchors) as Anchor[];
    await db.runAsync(
      // once you've changed what an agent laid out, going back would lose that
      // and it was written in just now only when its words are other ones
      `UPDATE notes SET earlier = CASE WHEN body_md = ? THEN earlier END, written_at = CASE WHEN body_md = ? AND title IS ? THEN ${WRITTEN} END, title = ?, body_md = ?, type = ?, anchors = ?, anchor_start = ?, anchor_end = ?, agent_visible = ?, spoken = ?, folder_id = ?, deleted_at = NULL, updated_at = MAX(?, updated_at + 1) WHERE id = ?`,
      to.body_md, to.body_md, to.title, to.title, to.body_md, to.type, to.anchors, ...spanOf(all), to.agent_visible, spoken, to.folder_id, now, id,
    );
  });
  bump('notes');
  return { id: here ? id : await newNote(input), other };
}
export const saveNote = async (input: NoteInput): Promise<string> => (await keepNote(input)).id;

const spanOf = (anchors: Anchor[]): [number | null, number | null] => (anchors.length ? [Math.min(...anchors.map((a) => a.start)), Math.max(...anchors.map((a) => a.end))] : [null, null]);
async function newNote(said: NoteInput): Promise<string> {
  const input = inWords(said, said.spoken);
  const now = Date.now();
  const { id, at } = input.made ?? { id: ulid(now), at: now };
  await (await userDb()).runAsync(
    'INSERT INTO notes (id, title, body_md, type, anchors, anchor_start, anchor_end, agent_visible, question_id, plan_id, plan_day, plan_ask, research_id, quote, spoken, folder_id, created_at, updated_at, written_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, input.title ?? null, input.body_md, input.type, JSON.stringify(input.anchors), ...spanOf(input.anchors), input.agent_visible ? 1 : 0, input.question_id ?? null, input.plan?.id ?? null, input.plan?.day ?? null, input.plan?.ask ?? null, input.report?.id ?? null, input.report?.quote?.slice(0, QUOTE_MOST) ?? null, input.spoken ? 1 : 0, input.folder ?? null, at, now, input.made ? at : null,
  );
  bump('notes');
  if (input.question_id) bump('questions');
  return id;
}

export async function getNote(id: string): Promise<Note | null> {
  return (await notesFrom('SELECT * FROM notes WHERE id = ? AND deleted_at IS NULL', id))[0] ?? null;
}

/** Whether a note is here, or was until it was deleted. */
export async function hasNote(id: string): Promise<'here' | 'deleted' | null> {
  const r = await (await userDb()).getFirstAsync<{ deleted_at: number | null }>('SELECT deleted_at FROM notes WHERE id = ?', id);
  return r && (r.deleted_at === null ? 'here' : 'deleted');
}

/** Puts a note back how it was before an agent laid it out differently. */
export async function putBackNote(id: string): Promise<void> {
  const was = (await getNote(id))?.earlier;
  if (!was) return;
  await (await userDb()).runAsync('UPDATE notes SET title = ?, body_md = ?, earlier = NULL, written_at = NULL, updated_at = MAX(?, updated_at + 1) WHERE id = ?', was.title, was.body_md, Date.now(), id);
  bump('notes');
}

export async function listNotes(opts: { type?: NoteType } = {}): Promise<Note[]> {
  return notesFrom(`SELECT * FROM notes WHERE deleted_at IS NULL ${opts.type ? 'AND type = ?' : ''} ORDER BY ${WRITTEN} DESC, id DESC`, ...(opts.type ? [opts.type] : []));
}

export async function notesInRange(start: number, end: number): Promise<Note[]> {
  return notesFrom(`SELECT * FROM notes WHERE deleted_at IS NULL AND anchor_start <= ? AND anchor_end >= ? ORDER BY ${WRITTEN} DESC, id DESC`, end, start);
}

/** `where` is this package's own SQL, never anything a person typed. */
export async function notesWhere(where: string, ...args: Value[]): Promise<Note[]> {
  return notesFrom(`SELECT * FROM notes WHERE deleted_at IS NULL AND ${where}`, ...args);
}

export async function notesForQuestion(questionId: string): Promise<Note[]> {
  return notesWhere('question_id = ? ORDER BY created_at, id', questionId);
}

/** What you've written while reading a plan, oldest first. */
export async function notesForPlan(planId: string): Promise<Note[]> {
  return notesWhere('plan_id = ? ORDER BY created_at, id', planId);
}

export async function setNoteVisible(id: string, visible: boolean): Promise<void> {
  await (await userDb()).runAsync(`UPDATE notes SET agent_visible = ?, ${KEEPS_ITS_DAY}, updated_at = MAX(?, updated_at + 1) WHERE id = ?`, visible ? 1 : 0, Date.now(), id);
  bump('notes');
}

/** It can be put back for a while, recordings and all: deleted.ts. */
export async function deleteNote(id: string): Promise<void> {
  const now = Date.now();
  await (await userDb()).runAsync(`UPDATE notes SET deleted_at = ?, ${KEEPS_ITS_DAY}, updated_at = MAX(?, updated_at + 1) WHERE id = ?`, now, now, id);
  bump('notes');
}

/** Empties the recordings `where` finds, and marks them gone so other devices do the same. */
export async function eraseVoices(db: Db, where: string, args: Value[], now: number): Promise<void> {
  await db.runAsync(`UPDATE voice_parts SET data = '', deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE deleted_at IS NULL AND voice_id IN (SELECT id FROM voices WHERE ${where})`, now, now, ...args);
  await db.runAsync(`UPDATE voices SET shape = '', deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE deleted_at IS NULL AND ${where}`, now, now, ...args);
}

// ---------- research (agents write it; you read, hide or delete it) ----------
export type SavedResearch = Omit<Research, 'related'> & { blocks: ReportBlock[] | null; replaces: string | null };
type ResearchRow = Omit<SavedResearch, 'anchors' | 'tags' | 'agent_visible' | 'source' | 'blocks'> & { anchors: string; tags: string; agent_visible: number; source: string; blocks: string | null };
const toResearch = (r: ResearchRow): SavedResearch => ({
  ...r,
  anchors: JSON.parse(r.anchors) as Anchor[],
  tags: JSON.parse(r.tags) as string[],
  agent_visible: r.agent_visible === 1,
  source: JSON.parse(r.source) as Research['source'],
  blocks: r.blocks ? readBlocks(JSON.parse(r.blocks)) : null,
});

/** The newest version of each. An earlier one is still there, from the report that took its place. */
export async function listResearch(): Promise<SavedResearch[]> {
  const rows = await (await userDb()).getAllAsync<ResearchRow>(
    `SELECT * FROM research WHERE deleted_at IS NULL
       AND id NOT IN (SELECT replaces FROM research WHERE replaces IS NOT NULL AND replaces <> id AND deleted_at IS NULL)
     ORDER BY created_at DESC, id DESC`,
  );
  return rows.map(toResearch);
}

/** The versions either side of this one, where they're on this phone. */
export async function researchVersions(id: string): Promise<{ earlier: string | null; newer: string | null }> {
  const db = await userDb();
  const earlier = await db.getFirstAsync<{ id: string }>('SELECT old.id FROM research r JOIN research old ON old.id = r.replaces WHERE r.id = ? AND old.id <> r.id AND old.deleted_at IS NULL', id);
  const newer = await db.getFirstAsync<{ id: string }>('SELECT id FROM research WHERE replaces = ? AND id <> ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC', id, id);
  return { earlier: earlier?.id ?? null, newer: newer?.id ?? null };
}

export async function getResearch(id: string): Promise<SavedResearch | null> {
  const r = await (await userDb()).getFirstAsync<ResearchRow>('SELECT * FROM research WHERE id = ? AND deleted_at IS NULL', id);
  return r ? toResearch(r) : null;
}

export async function setResearchVisible(id: string, visible: boolean): Promise<void> {
  await (await userDb()).runAsync('UPDATE research SET agent_visible = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', visible ? 1 : 0, Date.now(), id);
  bump('research');
}

export async function deleteResearch(id: string): Promise<void> {
  const now = Date.now();
  await (await userDb()).runAsync('UPDATE research SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', now, now, id);
  bump('research');
}

// ---------- reading history (chapter level) ----------
export async function recordRead(book: number, chapter: number, translation: string, at?: number): Promise<void> {
  const db = await userDb();
  const now = at ?? Date.now();
  // one entry per chapter per hour, so paging back and forth doesn't spam history
  const recent = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM reading_events WHERE deleted_at IS NULL AND book = ? AND chapter = ? AND read_at > ? AND read_at < ?',
    book, chapter, now - 60 * 60 * 1000, now + 60 * 60 * 1000,
  );
  if (recent) return;
  await db.runAsync(
    'INSERT INTO reading_events (id, book, chapter, translation, read_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
    ulid(now), book, chapter, translation, now, now, now,
  );
  bump('history');
}

export async function history(limit = 300): Promise<ReadingEvent[]> {
  return (await userDb()).getAllAsync<ReadingEvent>('SELECT * FROM reading_events WHERE deleted_at IS NULL ORDER BY read_at DESC, id DESC LIMIT ?', limit);
}

/** Which chapters the reading history holds, by book number. Same data as the history list, counted once per chapter. */
export async function chaptersRead(): Promise<Map<number, Set<number>>> {
  const rows = await (await userDb()).getAllAsync<{ book: number; chapter: number }>('SELECT DISTINCT book, chapter FROM reading_events WHERE deleted_at IS NULL');
  const out = new Map<number, Set<number>>();
  for (const r of rows) out.set(r.book, (out.get(r.book) ?? new Set<number>()).add(r.chapter));
  return out;
}

export async function deleteHistoryEntry(id: string): Promise<void> {
  const now = Date.now();
  await transaction(async (db) => {
    const gone = await db.getFirstAsync<{ book: number; chapter: number; read_at: number }>('SELECT book, chapter, read_at FROM reading_events WHERE id = ? AND deleted_at IS NULL', id);
    await db.runAsync('UPDATE reading_events SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
    if (!gone) return;
    await dropTimeOf(db, [gone]);
    // and the last trace of a chapter takes the place you'd stopped at in it
    if (!(await db.getFirstAsync('SELECT 1 AS yes FROM reading_events WHERE deleted_at IS NULL AND book = ? AND chapter = ?', gone.book, gone.chapter))) await forgetPlaces(db, now, gone);
  });
  bump('history');
  bump('time');
  bump('places');
}

/** The last trace of a book on a day takes that day's time in it along, whichever device it was deleted on. */
export async function dropTimeOf(db: Db, gone: ReadonlyArray<{ book: number; read_at: number }>): Promise<void> {
  const left = new Map<number, Set<string>>();
  for (const { book, read_at } of gone) {
    if (!left.has(book)) left.set(book, new Set((await db.getAllAsync<{ read_at: number }>('SELECT read_at FROM reading_events WHERE deleted_at IS NULL AND book = ?', book)).map((r) => dayOf(r.read_at))));
    const day = dayOf(read_at);
    if (!left.get(book)!.has(day)) await db.runAsync('DELETE FROM reading_time WHERE day = ? AND book = ?', day, book);
  }
}

/** The one record that says when your reading history was last cleared. */
export const CLEARED_ID = 'READ'.padStart(26, '0');
/** Your history was cleared, here or on another device, and the time it kept goes with it. What this device has read since, or read before out of touch, has its chapters still in the history and keeps its days. */
export async function dropClearedTime(db: Db, at: number): Promise<void> {
  const kept = new Set((await db.getAllAsync<{ book: number; read_at: number }>('SELECT book, read_at FROM reading_events WHERE deleted_at IS NULL')).map((r) => `${dayOf(r.read_at)}/${r.book}`));
  for (const r of await db.getAllAsync<{ day: string; book: number }>('SELECT day, book FROM reading_time WHERE day <= ?', dayOf(at))) {
    if (!kept.has(`${r.day}/${r.book}`)) await db.runAsync('DELETE FROM reading_time WHERE day = ? AND book = ?', r.day, r.book);
  }
}

/** Where you stopped, in one chapter or in all of them. */
async function forgetPlaces(db: Db, now: number, only?: { book: number; chapter: number }): Promise<void> {
  const which = only ? 'AND book = ? AND chapter = ?' : '';
  await db.runAsync(`UPDATE places SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE deleted_at IS NULL ${which}`, now, now, ...(only ? [only.book, only.chapter] : []));
  const here = await db.getFirstAsync<{ value: string }>("SELECT value FROM kv WHERE key = 'placeHere'");
  const at = here && (JSON.parse(here.value) as { book: number; chapter: number } | null);
  if (!only || (at?.book === only.book && at.chapter === only.chapter)) await db.runAsync("DELETE FROM kv WHERE key = 'placeHere'");
}

export async function clearHistory(): Promise<void> {
  const now = Date.now();
  theHost().dropTime?.();
  await transaction(async (db) => {
    await db.runAsync('UPDATE reading_events SET deleted_at = ?, updated_at = ? WHERE deleted_at IS NULL', now, now);
    await db.runAsync('DELETE FROM reading_time');
    await forgetPlaces(db, now);
    // the time never leaves a device, so the others have to hear that theirs is to go
    await db.runAsync('INSERT INTO cleared (id, created_at, updated_at) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET updated_at = MAX(excluded.updated_at, updated_at + 1)', CLEARED_ID, now, now);
  });
  bump('history');
  bump('time');
  bump('places');
}

// ---------- reading time (by book and day; stays on this phone) ----------
export async function addTime(spent: Spent[]): Promise<void> {
  if (!spent.length) return;
  await transaction(async (db) => {
    for (const t of spent) {
      await db.runAsync(
        'INSERT INTO reading_time (day, book, read_s, heard_s) VALUES (?,?,?,?) ON CONFLICT (day, book) DO UPDATE SET read_s = read_s + excluded.read_s, heard_s = heard_s + excluded.heard_s',
        t.day, t.book, t.read_s, t.heard_s,
      );
    }
  });
  bump('time');
}

/** Seconds spent in each book in a year, read and heard together. Index 0 is Genesis. */
export async function timeByBook(year: number): Promise<number[]> {
  const rows = await (await userDb()).getAllAsync<{ book: number; s: number }>('SELECT book, SUM(read_s + heard_s) AS s FROM reading_time WHERE day BETWEEN ? AND ? GROUP BY book', `${year}-01-01`, `${year}-12-31`);
  const out = new Array<number>(66).fill(0);
  for (const r of rows) out[r.book - 1] = r.s;
  return out;
}

export async function hasTime(): Promise<boolean> {
  return !!(await (await userDb()).getFirstAsync('SELECT 1 AS yes FROM reading_time LIMIT 1'));
}

// ---------- reading plans ----------
type PlanRow = Omit<Plan, 'units' | 'source'> & { units: string; source: string };
const toPlan = (r: PlanRow): Plan => ({ ...r, units: JSON.parse(r.units) as Plan['units'], source: JSON.parse(r.source) as Plan['source'] });

/** Chapter-unit plan over a scope like "Isaiah 40-55" (bible-core units). Throws RefError on a bad scope. With `units` the readings were chosen, and the scope only says what they are. */
export async function createPlan(input: { name: string; scope: string; pace: number; start_date: string; units?: Plan['units'] }): Promise<string> {
  const units = input.units ?? chapterUnits(resolveScope(input.scope));
  if (units.length === 0) throw new Error('That scope has no chapters.');
  const now = Date.now();
  const id = ulid(now);
  await (await userDb()).runAsync(
    'INSERT INTO plans (id, name, scope, unit, units, pace, start_date, cursor, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    // whole chapters per day keeps "Day N of M" and Mark read consistent
    id, input.name.trim() || input.scope, input.scope, 'chapter', JSON.stringify(units), Math.max(1, Math.round(input.pace)), input.start_date, 0, now, now,
  );
  bump('plans');
  return id;
}

/** Starts one of the plans that are ready, from its first day. */
export async function startReady(id: ReadyPlanId): Promise<string> {
  const { name, scope, pace, units } = readyPlan(id);
  return createPlan({ name, scope, pace, units: units(), start_date: dayOf(Date.now()) });
}

export async function listPlans(): Promise<Plan[]> {
  const rows = await (await userDb()).getAllAsync<PlanRow>('SELECT * FROM plans WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC');
  return rows.map(toPlan);
}

export async function getPlan(id: string): Promise<Plan | null> {
  const r = await (await userDb()).getFirstAsync<PlanRow>('SELECT * FROM plans WHERE id = ? AND deleted_at IS NULL', id);
  return r ? toPlan(r) : null;
}

/** Mark today's portion read: advance the cursor by the pace (no streaks; a missed day just waits). */
export async function advancePlan(id: string, by: number): Promise<void> {
  const now = Date.now();
  await transaction(async (db) => {
    const at = () => db.getFirstAsync<{ cursor: number }>('SELECT cursor FROM plans WHERE id = ?', id);
    const from = (await at())?.cursor;
    if (from === undefined) return;
    await db.runAsync('UPDATE plans SET cursor = MIN(cursor + ?, json_array_length(units)), updated_at = MAX(?, updated_at + 1) WHERE id = ?', Math.max(1, Math.round(by)), now, id);
    await keepPlanDone(db, { plan: id, at: now, from, to: (await at())!.cursor });
  });
  bump('plans');
}

/** The last time a day of a plan was finished, so the widget can show today's as done and take it back. */
export interface PlanDone {
  plan: string;
  at: number;
  /** where the plan stood before and after */
  from: number;
  to: number;
}
export const keepPlanDone = (db: Db, last: PlanDone | null) => db.runAsync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', 'planDone', JSON.stringify(last));
export const lastPlanDone = async (): Promise<PlanDone | null> => (await kvGet<PlanDone | null>('planDone')) ?? null;

/** Done or Undo, pressed on the widget. */
export async function setPlanCursor(id: string, cursor: number, last: PlanDone | null): Promise<void> {
  await transaction(async (db) => {
    await db.runAsync('UPDATE plans SET cursor = MIN(?, json_array_length(units)), updated_at = MAX(?, updated_at + 1) WHERE id = ? AND deleted_at IS NULL', cursor, Date.now(), id);
    await keepPlanDone(db, last);
  });
  bump('plans');
}

/** What agents put with a plan, and how you did on its quizzes, go when it goes. */
export async function withPlan(db: Db, id: string, at: number): Promise<void> {
  await db.runAsync('UPDATE guides SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ? AND deleted_at IS NULL', at, at, id);
  await db.runAsync('UPDATE quiz_answers SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE plan_id = ? AND deleted_at IS NULL', at, at, id);
}
/** The plan, what agents put with it and how you did on its quizzes. What you wrote along the way stays in your journal. */
export async function deletePlan(id: string): Promise<void> {
  const now = Date.now();
  await transaction(async (db) => {
    await db.runAsync('UPDATE plans SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', now, now, id);
    await withPlan(db, id, now);
  });
  bump('plans');
}

// ---------- export (plan §2.3: export all data as JSON) ----------
export const EXPORT_FORMAT = 'bible-cli-export';
export const EXPORT_VERSION = 1;
/** What's being written in a window that's open now (drafts.ts). */
export const DRAFT = 'draft:';
/** About this device and its link to an account, so no use anywhere else. */
const DEVICE_KEYS = [
  'syncAt', 'syncOn',
  'deviceId', 'linkedAs', 'readingSeq', 'readingClearPending', 'consentWithdrawPending', 'consentGrantPending',
  'studySince', 'foldersAt', 'feedAt', 'feedReads', 'recentShares', 'pendingPlaces', 'daylight', 'daylightPlanned', 'reminders', 'planDone', 'homeWidget', 'toHear', 'voicesFull', 'sharedLinks', 'keptLinks', 'placeHere', 'studyOf',
];

/** Everything but the sound of your recordings, which is too much to hold at once: `voicePieces` has that. */
export async function exportAll(): Promise<Record<string, unknown>> {
  const db = await userDb();
  const [highlights, legend, notes, reading, plans, kv] = await Promise.all([
    db.getAllAsync('SELECT * FROM highlights WHERE deleted_at IS NULL'),
    colorLegend(),
    db.getAllAsync('SELECT * FROM notes WHERE deleted_at IS NULL'),
    db.getAllAsync('SELECT * FROM reading_events WHERE deleted_at IS NULL'),
    db.getAllAsync('SELECT * FROM plans WHERE deleted_at IS NULL'),
    kvAll(),
  ]);
  const folders = await db.getAllAsync('SELECT * FROM folders WHERE deleted_at IS NULL');
  const questions = await db.getAllAsync('SELECT * FROM questions WHERE deleted_at IS NULL');
  const research = await db.getAllAsync('SELECT * FROM research WHERE deleted_at IS NULL');
  const widgets = await db.getAllAsync('SELECT * FROM widgets WHERE deleted_at IS NULL');
  const guides = await db.getAllAsync('SELECT * FROM guides WHERE deleted_at IS NULL');
  const places = await db.getAllAsync('SELECT id, book, chapter, verse, translation, voice, time, shut, created_at, updated_at, deleted_at FROM places WHERE deleted_at IS NULL');
  const profile = await db.getAllAsync('SELECT * FROM profile WHERE deleted_at IS NULL');
  const time = await db.getAllAsync('SELECT * FROM reading_time');
  const marks = await db.getAllAsync('SELECT * FROM report_marks WHERE deleted_at IS NULL');
  const answers = await db.getAllAsync('SELECT * FROM quiz_answers WHERE deleted_at IS NULL');
  const prayed = await db.getAllAsync('SELECT * FROM prayed WHERE deleted_at IS NULL AND note_id IN (SELECT id FROM notes WHERE deleted_at IS NULL)');
  const voices = await db.getAllAsync('SELECT * FROM voices WHERE deleted_at IS NULL AND note_id IN (SELECT id FROM notes WHERE deleted_at IS NULL)');
  const settings = Object.fromEntries(Object.entries(kv).filter(([k]) => !DEVICE_KEYS.includes(k) && !k.startsWith(DRAFT)));
  // for an older version of the app, which would leave out one in a color it doesn't know
  for (const r of [...highlights, ...marks] as Array<{ color_key: HighlightKey }>) Object.assign(r, keySent(r.color_key));
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exported_at: new Date().toISOString(), profile, highlights, color_legend: legend, folders, notes, days_prayed: prayed, reading_history: reading, places, reading_time: time, plans, plan_guides: guides, questions, research, report_marks: marks, quiz_answers: answers, widgets, voices, settings };
}

/** Wipe every local record (soft-deleted rows too). Packs stay installed. `mine`: only the study that's here, and not one that somebody else left and that's put away. */
export async function deleteAllLocalData({ mine = false }: { mine?: boolean } = {}): Promise<void> {
  theHost().dropTime?.();
  await setting;
  const db = await userDb();
  await db.execAsync('DELETE FROM highlights; DELETE FROM color_legend; DELETE FROM notes; DELETE FROM prayed; DELETE FROM folders; DELETE FROM reading_events; DELETE FROM places; DELETE FROM profile; DELETE FROM plans; DELETE FROM guides; DELETE FROM questions; DELETE FROM research; DELETE FROM widgets; DELETE FROM voices; DELETE FROM voice_parts; DELETE FROM report_marks; DELETE FROM quiz_answers; DELETE FROM reading_time; DELETE FROM synced; DELETE FROM erased; DELETE FROM cleared; DELETE FROM edits; DELETE FROM kv;');
  if (!mine) await db.execAsync('DELETE FROM aside; DELETE FROM aside_of;');
  for (const t of ['highlights', 'legend', 'notes', 'history', 'time', 'plans', 'questions', 'research', 'widgets', 'edits', 'places', 'profile'] satisfies Topic[]) bump(t);
}
