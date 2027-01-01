/**
 * An agent's changes, made on this device: to what's here, which may have words
 * the gateway hasn't seen. Each device makes the change itself, and all of them
 * have to end up the same without asking each other. So a change counts from one
 * moment everywhere (`upto`): it only touches what's older than that, and leaves
 * what it touched dated then.
 */
import { DELETABLE, folderCalled, PUT_BACK_MS, textMark, type Anchor, type Deletable, type EditOp, type EditWas, type HighlightKey, type NoteType, type Source, type StudyEdit } from '@bible-cli/api-schema';
import type { Arrival } from './agentWork.ts';
import { differing, folderBack, idFrom, inChapter, kindAfter, kindBack, kindNow, noteAfter, noteBack, noteDiffers, paint, planAfter, planBack, questionAfter, questionBack, unpaint, whereOf, type FoldersNow, type Lit, type NoteNow, type PlanNow, type QuestionNow } from './edits.ts';
import { joinFolders, writeFolder } from './folders.ts';
import { bump, type Db, type Topic, type Value } from './host.ts';
import { versionsOf } from './reports.ts';
import { lastRank, writeKind } from './kinds.ts';
import { markDay, prayedId } from './prayers.ts';
import { folderIn, folderRows, KEEPS_ITS_DAY, keepPlanDone, prayedDays, rankedKinds, transaction, userDb, withPlan, type FolderInDb } from './shelf.ts';
import { ulid } from './ulid.ts';
import { whose } from './whose.ts';

const TABLE = { note: 'notes', research: 'research', question: 'questions', plan: 'plans' } as const satisfies Record<Deletable, string>;
/** Which lists show something changed. */
const TOPICS: Record<EditOp['do'], readonly Topic[]> = {
  highlight: ['highlights'], mark: ['research'], name_color: ['legend'], kind: ['legend'], plan: ['plans'], note: ['notes'], question: ['questions'], folder: ['notes'],
  delete: ['notes', 'research', 'questions', 'plans'], restore: ['notes', 'research', 'questions', 'plans'],
};
const holes = (all: readonly unknown[]) => all.map(() => '?').join(',');

/**
 * The date a changed row gets. When this device has something in it that the
 * others haven't had yet, theirs comes out different, so this one has to win.
 */
async function dateFor(db: Db, kind: string, row: { id: string; updated_at: number }, upto: number): Promise<number> {
  const sent = await db.getFirstAsync<{ at: number }>('SELECT at FROM synced WHERE k = ?', `${kind}/${row.id}`);
  return !sent || sent.at < row.updated_at ? upto + 1 : upto;
}
/** Known to your other devices, whichever of them made it first. Without this, deleting it here before it's sent wouldn't be mentioned to them. */
const mention = (db: Db, k: string) => db.runAsync('INSERT INTO synced (k, at) VALUES (?, 0) ON CONFLICT (k) DO NOTHING', k);
/** Yours, and later than what the agent was looking at. Dated after the change, so it goes back up and stands there too. */
const stands = (db: Db, table: string, id: string, upto: number) => db.runAsync(`UPDATE ${table} SET ${table === 'notes' ? `${KEEPS_ITS_DAY}, ` : ''}updated_at = ? WHERE id = ? AND updated_at < ?`, upto + 1, id, upto);

const span = (anchors: readonly Anchor[]) => [anchors.length ? Math.min(...anchors.map((a) => a.start)) : null, anchors.length ? Math.max(...anchors.map((a) => a.end)) : null] as const;

type HlRow = { id: string; verse_start: number; verse_end: number; color_key: HighlightKey; tags: string; updated_at: number };
async function litOver(db: Db, at: readonly Anchor[]): Promise<Lit[]> {
  const [a, z] = span(at);
  if (a === null || z === null) return [];
  const rows = await db.getAllAsync<HlRow>('SELECT * FROM highlights WHERE deleted_at IS NULL AND verse_start <= ? AND verse_end >= ?', z, a);
  return rows.map((r) => ({ id: r.id, start: r.verse_start, end: r.verse_end, color: r.color_key, tags: JSON.parse(r.tags) as string[], updated_at: r.updated_at }));
}
/** Another device has said something about this one since, and it isn't here: it's gone. */
const goneSince = async (db: Db, id: string, upto: number) => !!(await db.getFirstAsync('SELECT 1 AS yes FROM synced WHERE k = ? AND at > ?', `highlight/${id}`, upto));
const has = async (db: Db, table: string, id: string) => !!(await db.getFirstAsync(`SELECT 1 AS yes FROM ${table} WHERE id = ?`, id));

type NoteRow = { id: string; title: string | null; body_md: string; type: NoteType; anchors: string; answered_on: string | null; answer: string | null; agent_visible: number; updated_at: number };
const noteNow = async (db: Db, r: NoteRow): Promise<NoteNow> => ({ title: r.title, body_md: r.body_md, type: r.type, anchors: JSON.parse(r.anchors) as Anchor[], answered_on: r.answered_on, answer: r.answer, prayed: (await prayedDays(db, r.id)).get(r.id) ?? [] });
const noteHere = (db: Db, id: string) => db.getFirstAsync<NoteRow>('SELECT id, title, body_md, type, anchors, answered_on, answer, agent_visible, updated_at FROM notes WHERE id = ? AND deleted_at IS NULL', id);
/** What's known here of a day of a prayer, marked or not. */
const dayHere = (db: Db, note: string, day: string) => db.getFirstAsync<{ id: string; updated_at: number }>('SELECT id, updated_at FROM prayed WHERE id = ?', prayedId(note, day));
type PlanRow = PlanNow & { id: string; updated_at: number; length: number };
const planHere = (db: Db, id: string) => db.getFirstAsync<PlanRow>('SELECT id, name, pace, start_date, cursor, updated_at, json_array_length(units) AS length FROM plans WHERE id = ? AND deleted_at IS NULL', id);
const planNow = ({ cursor, pace, name, start_date }: PlanRow): PlanNow => ({ cursor, pace, name, start_date });
type QuestionRow = { id: string; text: string; anchors: string; updated_at: number };
const questionNow = (r: QuestionRow): QuestionNow => ({ text: r.text, anchors: JSON.parse(r.anchors) as Anchor[] });
const questionHere = (db: Db, id: string) => db.getFirstAsync<QuestionRow>('SELECT id, text, anchors, updated_at FROM questions WHERE id = ? AND deleted_at IS NULL', id);
/** A kind of highlight as it is here. One of the five always is, whether or not you've changed anything about it. */
const kindHere = async (db: Db, key: HighlightKey) => (await rankedKinds(db)).find((k) => k.key === key) ?? null;
/** Folders and what's in them, as they are here. */
async function foldersHere(db: Db): Promise<FoldersNow & { rows: Map<string, FolderInDb> }> {
  const rows = await folderRows(db);
  const at = folderIn(rows);
  const notes = new Map((await db.getAllAsync<{ id: string; folder_id: string | null }>('SELECT id, folder_id FROM notes WHERE deleted_at IS NULL')).map((n) => [n.id, n.folder_id]));
  /** of one that's been deleted, none */
  const live = (id: string | null) => {
    const f = at(id);
    return f && f.deleted_at === null ? f.id : null;
  };
  return {
    rows: new Map(rows.map((r) => [r.id, r])),
    at: (id) => {
      const f = at(id);
      return f && { id: f.id, name: f.name, gone: f.deleted_at !== null };
    },
    of: (note) => (notes.has(note) ? live(notes.get(note)!) : undefined),
    held: (id) => [...notes].filter(([, f]) => live(f) === id).map(([n]) => n),
  };
}
async function marksHere(db: Db, id: string, quote: string) {
  const versions = await versionsOf(id);
  return db.getAllAsync<{ id: string; color_key: HighlightKey; updated_at: number }>(`SELECT id, color_key, updated_at FROM report_marks WHERE deleted_at IS NULL AND quote = ? AND research_id IN (${holes(versions)}) ORDER BY updated_at DESC, id DESC`, quote, ...versions);
}

/** Words that are still there once something is deleted. An erased one has none, and can't be put back. */
export const HAS_WORDS: Record<Deletable, string> = { note: "(body_md <> '' OR spoken = 1)", research: "body_md <> ''", question: "text <> ''", plan: "name <> ''" };

interface Making {
  /** the change's id, or a new one when you undo it */
  id: string;
  upto: number;
  /** who's changing it, and when. Nobody, when something is put back */
  by: { name: string; at: number } | null;
}

/** Makes a change to what's here. Gives what was there before, or null when nothing here changed. */
async function make(db: Db, op: EditOp, { id: edit, upto, by }: Making): Promise<EditWas | null> {
  switch (op.do) {
    case 'highlight': {
      const at = op.at.filter(inChapter);
      const rows = await litOver(db, at);
      // one from another device that hasn't come here yet: what's left of it is to be kept as well
      for (const o of op.over) {
        if (!inChapter(o) || (await has(db, 'highlights', o.id)) || (await goneSince(db, o.id, upto))) continue;
        rows.push({ ...o, updated_at: 0 });
        await db.runAsync('INSERT INTO highlights (id, verse_start, verse_end, color_key, tags, created_at, updated_at, deleted_at) VALUES (?,?,?,?,?,?,?,?)', o.id, o.start, o.end, o.color, JSON.stringify(o.tags), upto, 0, upto);
      }
      const p = paint(rows, at, edit, upto);
      const gone = new Set(p.drop);
      for (const o of rows) {
        if (gone.has(o.id)) {
          await db.runAsync('UPDATE highlights SET deleted_at = ?, updated_at = ? WHERE id = ?', upto, upto, o.id);
          if (o.updated_at === 0) await mention(db, `highlight/${o.id}`);
        }
        // it isn't in the way after all
        else if (o.updated_at === 0) await db.runAsync('DELETE FROM highlights WHERE id = ? AND updated_at = 0', o.id);
      }
      for (const h of p.make) {
        if (await goneSince(db, h.id, upto)) continue;
        await db.runAsync('INSERT INTO highlights (id, verse_start, verse_end, color_key, tags, created_at, updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT (id) DO NOTHING', h.id, h.start, h.end, h.color, JSON.stringify(h.tags), upto, upto);
        await mention(db, `highlight/${h.id}`);
      }
      // the gateway made these from what it had. Here it came out another way, so they go
      for (const m of op.made) {
        if ((await has(db, 'highlights', m)) || (await goneSince(db, m, upto))) continue;
        await db.runAsync("INSERT INTO highlights (id, verse_start, verse_end, color_key, created_at, updated_at, deleted_at) VALUES (?,0,0,'amber',?,?,?)", m, upto, upto + 1, upto);
        await mention(db, `highlight/${m}`);
      }
      return p.was.length ? { do: 'highlight', at: p.was } : null;
    }
    case 'mark': {
      const was: Extract<EditWas, { do: 'mark' }>['at'] = [];
      for (const { quote, color } of op.at) {
        const had = await marksHere(db, op.research_id, quote);
        if (had.some((m) => m.updated_at >= upto) || (had[0]?.color_key ?? null) === color) continue;
        was.push({ quote, color: had[0]?.color_key ?? null });
        const [keep, ...rest] = color ? had : [undefined, ...had];
        for (const m of rest) await db.runAsync('UPDATE report_marks SET deleted_at = ?, updated_at = ? WHERE id = ?', upto, upto, m!.id);
        if (!color) continue;
        if (keep) await db.runAsync('UPDATE report_marks SET color_key = ?, updated_at = ? WHERE id = ?', color, upto, keep.id);
        else {
          const id = idFrom(edit, quote);
          await db.runAsync('INSERT INTO report_marks (id, research_id, quote, color_key, created_at, updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT (id) DO NOTHING', id, op.research_id, quote, color, upto, upto);
          await mention(db, `mark/${id}`);
        }
      }
      return was.length ? { do: 'mark', at: was } : null;
    }
    case 'name_color': case 'kind': {
      const change = op.do === 'kind' ? op : ({ do: 'kind', key: op.color, set: { label: op.label } } as const);
      const all = await rankedKinds(db);
      const mine = all.find((k) => k.key === change.key) ?? null;
      const now = mine && kindNow(mine);
      const after = kindAfter(now, change);
      if (!after || (mine && mine.updated_at >= upto)) return null;
      const was = now && differing(now, after);
      if (now && !was) return null;
      await writeKind(db, { key: change.key, ...after, rank: mine?.rank ?? lastRank(all) }, mine?.updated_at ? await dateFor(db, 'legend', { id: mine.key, updated_at: mine.updated_at }, upto) : upto, true);
      return op.do === 'kind' ? { do: 'kind', set: was } : { do: 'name_color', label: now!.label };
    }
    case 'plan': {
      const row = await planHere(db, op.id);
      if (!row || row.updated_at >= upto) {
        // you've deleted it, which the gateway hadn't heard
        if (!row) await stands(db, 'plans', op.id, upto);
        return null;
      }
      const now = planNow(row);
      const after = planAfter(now, op);
      if (!after) {
        await stands(db, 'plans', op.id, upto);
        return null;
      }
      after.cursor = Math.max(0, Math.min(after.cursor, row.length));
      const was = differing(now, after);
      if (!was) return null;
      await db.runAsync('UPDATE plans SET name = ?, pace = ?, start_date = ?, cursor = ?, updated_at = ? WHERE id = ?', after.name, after.pace, after.start_date, after.cursor, await dateFor(db, 'plan', row, upto), op.id);
      if (after.cursor !== now.cursor) await keepPlanDone(db, by && after.cursor > now.cursor ? { plan: op.id, at: by.at, from: now.cursor, to: after.cursor } : null);
      return { do: 'plan', set: was };
    }
    case 'note': {
      const row = await noteHere(db, op.id);
      const { prayed: said = {}, ...set } = op.set;
      const prayed: Record<string, boolean> = {};
      for (const [day, on] of Object.entries(said)) if (((await dayHere(db, op.id, day))?.updated_at ?? 0) < upto) prayed[day] = on;
      // a day you prayed is marked whatever you've written in it since. The rest isn't
      const late = !!row && row.updated_at >= upto;
      if (!row || (late && !Object.keys(prayed).length)) {
        // you've deleted it, which the gateway hadn't heard
        if (!row) await stands(db, 'notes', op.id, upto);
        return null;
      }
      const now = await noteNow(db, row);
      const after = !row.agent_visible ? null : noteAfter(now, late ? { do: 'note', id: op.id, set: { prayed } } : { ...op, set: { ...set, prayed } });
      if (!after) {
        await stands(db, 'notes', op.id, upto);
        return null;
      }
      const all = noteDiffers(now, after);
      if (!all) return null;
      for (const [day, had] of Object.entries(all.prayed ?? {})) {
        const mark = await dayHere(db, op.id, day);
        await markDay(db, op.id, day, !had, mark ? await dateFor(db, 'prayed', mark, upto) : upto);
        await mention(db, `prayed/${prayedId(op.id, day)}`);
      }
      const { prayed: _, ...was } = all;
      if (!Object.keys(was).length) return { do: 'note', set: all };
      const reworded = was.body_md !== undefined;
      await db.runAsync(
        `UPDATE notes SET title = ?, body_md = ?, type = ?, anchors = ?, anchor_start = ?, anchor_end = ?, answered_on = ?, answer = ?, ${reworded ? 'earlier = ?, ' : ''}${reworded || was.title !== undefined ? 'written_at = NULL' : KEEPS_ITS_DAY}, updated_at = ? WHERE id = ?`,
        after.title, after.body_md, after.type, JSON.stringify(after.anchors), ...span(after.anchors), after.answered_on, after.answer,
        // the note's own page can put it back too, for as long as nobody has written in it since
        ...(reworded ? [by && now.body_md.trim() ? JSON.stringify({ title: now.title, body_md: now.body_md, by: by.name, at: by.at }) : null] : []),
        await dateFor(db, 'note', row, upto), op.id,
      );
      return { do: 'note', set: all };
    }
    case 'question': {
      const row = await questionHere(db, op.id);
      if (!row || row.updated_at >= upto) {
        // you've deleted it, which the gateway hadn't heard
        if (!row) await stands(db, 'questions', op.id, upto);
        return null;
      }
      const now = questionNow(row);
      const after = questionAfter(now, op);
      if (!after) {
        await stands(db, 'questions', op.id, upto);
        return null;
      }
      const was = differing(now, after);
      if (!was) return null;
      await db.runAsync('UPDATE questions SET text = ?, anchors = ?, anchor_start = ?, anchor_end = ?, updated_at = ? WHERE id = ?', after.text, JSON.stringify(after.anchors), ...span(after.anchors), await dateFor(db, 'question', row, upto), op.id);
      return { do: 'question', set: was };
    }
    case 'folder': {
      const had = await foldersHere(db);
      const mine = had.at(op.id);
      const row = mine && had.rows.get(mine.id)!;
      /** what it was, null when it wasn't there. Nothing yet when the change leaves the folder itself alone */
      let set: Extract<EditWas, { do: 'folder' }>['set'] | undefined;
      if (!mine || !row) {
        if (op.set.gone) return null;
        // the gateway knew of one that hasn't come here yet: whatever is said about it out there counts, so this one is dated before all of it
        await writeFolder(db, { id: op.id, name: op.set.name ?? op.name }, op.set.name === undefined ? 1 : upto);
        await mention(db, `folder/${op.id}`);
        if (op.set.name !== undefined) set = op.set.name === op.name ? null : { name: op.name };
      } else if (mine.gone && op.set.gone === undefined) {
        // you've deleted it, which the gateway hadn't heard
        await stands(db, 'folders', mine.id, upto);
        // and it has the notes in there by now
        for (const id of Object.keys(op.notes)) await stands(db, 'notes', id, upto);
        return null;
      }
      const notes: Record<string, string | null> = {};
      for (const [id, to] of Object.entries(op.notes)) {
        const note = await noteHere(db, id);
        if (note && note.updated_at >= upto) continue;
        if (!note || !note.agent_visible) {
          await stands(db, 'notes', id, upto);
          continue;
        }
        const from = had.of(id) ?? null;
        const goes = to && (had.at(to)?.id ?? to);
        if (from === goes) continue;
        await db.runAsync(`UPDATE notes SET folder_id = ?, ${KEEPS_ITS_DAY}, updated_at = ? WHERE id = ?`, goes, await dateFor(db, 'note', note, upto), id);
        notes[id] = from;
      }
      if (mine && row && row.updated_at < upto) {
        const now = { name: mine.name, gone: mine.gone };
        // You have another one called that, and agents can't see it while its notes are hidden. Then this one keeps its name: making one of the two isn't what was asked for
        const taken = op.set.name !== undefined && !!folderCalled([...had.rows.values()].filter((r) => r.deleted_at === null && !r.same_as), op.set.name, mine.id);
        if (taken) await stands(db, 'folders', mine.id, upto);
        const after = { ...now, ...op.set, ...(taken ? { name: now.name } : {}) };
        if (op.if_empty && (await foldersHere(db)).held(mine.id).length) after.gone = false;
        const was = differing(now, after);
        if (was) {
          const at = await dateFor(db, 'folder', row, upto);
          await db.runAsync('UPDATE folders SET name = ?, deleted_at = ?, updated_at = ? WHERE id = ?', after.name, after.gone ? (row.deleted_at ?? at) : null, at, mine.id);
          set = was;
        }
      }
      // one of yours may have that name already
      await joinFolders(db);
      return set === undefined && !Object.keys(notes).length ? null : { do: 'folder', set: set === undefined ? {} : set, notes };
    }
    case 'delete': {
      const at: Record<string, number> = {};
      for (const { kind, id, of } of op.items) {
        if (!Object.hasOwn(TABLE, kind)) continue;
        const words = kind === 'note' ? 'body_md' : kind === 'question' ? 'text' : 'NULL';
        const row = await db.getFirstAsync<{ id: string; updated_at: number; words: string | null; seen: number }>(`SELECT id, updated_at, ${words} AS words, ${kind === 'note' || kind === 'research' ? 'agent_visible' : '1'} AS seen FROM ${TABLE[kind]} WHERE id = ? AND deleted_at IS NULL`, id);
        if (!row || row.updated_at >= upto) continue;
        if (!row.seen || (of !== undefined && row.words !== null && textMark(row.words) !== of)) {
          await stands(db, TABLE[kind], id, upto);
          continue;
        }
        const when = await dateFor(db, kind, row, upto);
        await db.runAsync(`UPDATE ${TABLE[kind]} SET deleted_at = ?, ${kind === 'note' ? `${KEEPS_ITS_DAY}, ` : ''}updated_at = ? WHERE id = ?`, when, when, id);
        await mention(db, `${kind}/${id}`);
        if (kind === 'plan') await withPlan(db, id, when);
        at[id] = when;
      }
      return Object.keys(at).length ? { do: 'items', at } : null;
    }
    case 'restore': {
      const at: Record<string, number> = {};
      for (const { kind, id } of op.items) {
        if (!Object.hasOwn(TABLE, kind)) continue;
        const row = await db.getFirstAsync<{ id: string; updated_at: number; deleted_at: number }>(`SELECT id, updated_at, deleted_at FROM ${TABLE[kind]} WHERE id = ? AND deleted_at IS NOT NULL AND ${HAS_WORDS[kind]}`, id);
        if (!row || row.updated_at >= upto) continue;
        await undelete(db, kind, row, await dateFor(db, kind, row, upto));
        at[id] = row.deleted_at;
      }
      return Object.keys(at).length ? { do: 'items', at } : null;
    }
  }
}

/** Puts something deleted back, with what went when it did. */
export async function undelete(db: Db, kind: Deletable, row: { id: string; deleted_at: number }, at: number): Promise<void> {
  await db.runAsync(`UPDATE ${TABLE[kind]} SET deleted_at = NULL, updated_at = MAX(?, updated_at + 1) WHERE id = ?`, at, row.id);
  if (kind !== 'plan') return;
  await db.runAsync("UPDATE guides SET deleted_at = NULL, updated_at = MAX(?, updated_at + 1) WHERE id = ? AND deleted_at = ? AND body <> ''", at, row.id, row.deleted_at);
  await db.runAsync('UPDATE quiz_answers SET deleted_at = NULL, updated_at = MAX(?, updated_at + 1) WHERE plan_id = ? AND deleted_at = ?', at, row.id, row.deleted_at);
}

/** The change that takes one back here, from how things are now. Null when nothing is left of it: you've changed it since, or it's been put back. */
async function takeBack(db: Db, op: EditOp, was: EditWas): Promise<EditOp | null> {
  if (op.do === 'highlight' && was.do === 'highlight') {
    const at = unpaint(await litOver(db, was.at), op.at, was.at);
    return at.length ? { do: 'highlight', at, made: [], over: [] } : null;
  }
  if (op.do === 'mark' && was.do === 'mark') {
    const at = [];
    for (const w of was.at) if (((await marksHere(db, op.research_id, w.quote))[0]?.color_key ?? null) === op.at.find((m) => m.quote === w.quote)?.color) at.push(w);
    return at.length ? { do: 'mark', research_id: op.research_id, at } : null;
  }
  if (op.do === 'name_color' && was.do === 'name_color') return (await kindHere(db, op.color))?.label === op.label ? { do: 'name_color', color: op.color, label: was.label } : null;
  if (op.do === 'kind' && was.do === 'kind') {
    const mine = await kindHere(db, op.key);
    return mine && kindBack(kindNow(mine), op, was.set);
  }
  if (op.do === 'plan' && was.do === 'plan') {
    const row = await planHere(db, op.id);
    return row && planBack(planNow(row), op, was.set);
  }
  if (op.do === 'note' && was.do === 'note') {
    const row = await noteHere(db, op.id);
    return row && noteBack(await noteNow(db, row), op, was.set);
  }
  if (op.do === 'question' && was.do === 'question') {
    const row = await questionHere(db, op.id);
    return row && questionBack(questionNow(row), op, was.set);
  }
  if (op.do === 'folder' && was.do === 'folder') return folderBack(await foldersHere(db), op, was);
  if ((op.do === 'delete' || op.do === 'restore') && was.do === 'items') {
    const items = [];
    for (const { kind, id } of op.items) {
      if (!Object.hasOwn(was.at, id) || !Object.hasOwn(TABLE, kind)) continue;
      // put back since, or deleted again by you: not this change's any more
      const row = await db.getFirstAsync<{ deleted_at: number | null; words: number }>(`SELECT deleted_at, ${HAS_WORDS[kind]} AS words FROM ${TABLE[kind]} WHERE id = ?`, id);
      if (row && (op.do === 'delete' ? row.deleted_at !== null && Math.abs(row.deleted_at - was.at[id]!) <= 1 && row.words : row.deleted_at === null)) items.push({ kind, id });
    }
    return items.length ? { do: op.do === 'delete' ? 'restore' : 'delete', items } : null;
  }
  return null;
}

// ------------------------------------------------- what agents changed here

/** A change an agent made to something that was here already. */
export interface EditHere {
  id: string;
  source: Source;
  title: string;
  op: EditOp;
  was: EditWas;
  /** you undid it, or the agent did when you asked */
  undone: boolean;
  created_at: number;
}
type EditRow = { id: string; source: string; title: string; op: string; was: string; undone_at: number | null; created_at: number };
const toEdit = (r: EditRow): EditHere => ({ id: r.id, source: whose(r.source), title: r.title, op: JSON.parse(r.op) as EditOp, was: JSON.parse(r.was) as EditWas, undone: r.undone_at !== null, created_at: r.created_at });

const DOES = new Set<string>(Object.keys(TOPICS));
/** Makes an agent's change here, once, in the transaction the rest of the news is in. */
export async function applyEdit(db: Db, e: StudyEdit, now: number): Promise<Arrival | null> {
  if (!DOES.has(e.op.do) || (await has(db, 'edits', e.id))) return null;
  const agent = e.source.kind === 'agent' ? e.source.display_name : '';
  // what you did yourself, on a page in a chat, is no news to you
  const yours = e.source.kind === 'agent' && !!e.source.yours;
  const was = await make(db, e.op, { id: e.id, upto: e.upto, by: e.undoes || yours ? null : { name: agent, at: e.created_at } });
  await sendAgainFrom(db, e.upto);
  const news: Arrival | null = yours ? null : { kind: 'edit', id: e.id, title: e.title, agent, at: e.created_at, where: whereOf(e.op) };
  if (e.undoes) {
    await db.runAsync('UPDATE edits SET undone_at = ? WHERE id = ? AND undone_at IS NULL', now, e.undoes);
    return was && news && { ...news, undid: true };
  }
  // Another device made it first, and it came from there: then what the gateway had is what was here. Or it doesn't show here at all.
  if (!was && !(await takeBack(db, e.op, e.was))) return null;
  await db.runAsync('INSERT INTO edits (id, source, title, op, was, created_at) VALUES (?,?,?,?,?,?)', e.id, JSON.stringify(e.source), e.title, JSON.stringify(e.op), JSON.stringify(was ?? e.was), e.created_at);
  return news;
}

/** What each kind of push has sent up to. */
const MARKS = ['studySince', 'takedownsSince'] as const;
/** What this changed is dated in the past, so the next push has to look that far back. */
export const sendAgainFrom = (db: Db, upto: number) => db.runAsync(`UPDATE kv SET value = ? WHERE key IN (${holes(MARKS)}) AND value <> 'null' AND CAST(value AS INTEGER) > ?`, String(upto), ...MARKS, upto);
/** Everything up to `now` has gone up, unless an agent changed something further back while it was going. `last` is what the mark was before. */
export async function sentUpTo(mark: (typeof MARKS)[number], last: number | null, now: number): Promise<void> {
  await (await userDb()).runAsync('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE value = ?', mark, JSON.stringify(now), JSON.stringify(last));
}

/** What agents changed lately, newest first: all of them, or one. */
export async function editsHere(agentId?: string): Promise<EditHere[]> {
  const rows = await (await userDb()).getAllAsync<EditRow>(`SELECT * FROM edits WHERE created_at > ? ${agentId ? "AND json_extract(source, '$.agent_id') = ?" : ''} ORDER BY created_at DESC, id DESC`, Date.now() - PUT_BACK_MS, ...(agentId ? [agentId] : []));
  return rows.map(toEdit);
}

/**
 * Undoes an agent's change, except for what you've changed yourself since. It
 * counts as something you did. False when there was nothing left to undo.
 */
export async function undoEdit(id: string): Promise<boolean> {
  const now = Date.now();
  let did: EditOp | null = null;
  await transaction(async (db) => {
    const row = await db.getFirstAsync<EditRow>('SELECT * FROM edits WHERE id = ? AND undone_at IS NULL', id);
    if (!row) return;
    const e = toEdit(row);
    did = await takeBack(db, e.op, e.was);
    // later than anything it touches, whatever this device's clock says
    if (did) await make(db, did, { id: ulid(now), upto: Math.max(now, (await newestIn(db, did)) + 1), by: null });
    await db.runAsync('UPDATE edits SET undone_at = ? WHERE id = ?', now, id);
  });
  if (did) TOPICS[(did as EditOp).do].forEach(bump);
  bump('edits');
  return !!did;
}
/** The date of the newest thing a change would touch. */
async function newestIn(db: Db, op: EditOp): Promise<number> {
  const of = async (table: string, ids: readonly string[]) => (await db.getFirstAsync<{ at: number | null }>(`SELECT MAX(updated_at) AS at FROM ${table} WHERE id IN (${holes(ids)})`, ...(ids as Value[])))?.at ?? 0;
  switch (op.do) {
    case 'highlight': return Math.max(0, ...(await litOver(db, op.at)).map((r) => r.updated_at));
    case 'mark': {
      const all = [];
      for (const m of op.at) all.push(...(await marksHere(db, op.research_id, m.quote)).map((r) => r.updated_at));
      return Math.max(0, ...all);
    }
    case 'name_color': case 'kind': return (await kindHere(db, op.do === 'kind' ? op.key : op.color))?.updated_at ?? 0;
    case 'note': return Math.max(await of('notes', [op.id]), await of('prayed', Object.keys(op.set.prayed ?? {}).map((day) => prayedId(op.id, day))));
    case 'plan': case 'question': return of(TABLE[op.do], [op.id]);
    case 'folder': return Math.max(await of('folders', [(await foldersHere(db)).at(op.id)?.id ?? op.id]), await of('notes', Object.keys(op.notes)));
    case 'delete': case 'restore': {
      const all = [];
      for (const kind of DELETABLE) all.push(await of(TABLE[kind], op.items.filter((i) => i.kind === kind).map((i) => i.id)));
      return Math.max(0, ...all);
    }
  }
}

export const topicsOf = (op: EditOp): readonly Topic[] => TOPICS[op.do] ?? [];
