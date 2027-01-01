/**
 * Recently Deleted. What you delete, or an agent deletes for you, can be put
 * back for 30 days. Every device does this from what it has itself: deleting
 * something has only ever marked it, and other devices are told the same. After
 * that its words are cleared here too.
 */
import { DELETABLE, PUT_BACK_MS, type Anchor, type Deletable, type EditOp, type EditWas } from '@bible-cli/api-schema';
import { nameThings } from './edits.ts';
import { HAS_WORDS, undelete } from './editsHere.ts';
import { bump, type Db, type Topic } from './host.ts';
import { unmarked } from './noteWords.ts';
import { eraseVoices, transaction, userDb } from './shelf.ts';
import { whose } from './whose.ts';

/** What's left of each once it's deleted for good: the bare record, so other devices hear of it. */
const EMPTY: Record<Deletable, string> = {
  note: "title = NULL, body_md = '', earlier = NULL, quote = NULL, anchors = '[]', anchor_start = NULL, anchor_end = NULL, spoken = 0, folder_id = NULL, answered_on = NULL, answer = NULL",
  research: "title = '', summary = NULL, body_md = '', anchors = '[]', anchor_start = NULL, anchor_end = NULL, tags = '[]', method = NULL, conversation_url = NULL, blocks = NULL",
  question: "text = '', anchors = '[]', anchor_start = NULL, anchor_end = NULL, answer = NULL",
  plan: "name = '', scope = '', units = '[]'",
};
const TABLE = { note: 'notes', research: 'research', question: 'questions', plan: 'plans' } as const satisfies Record<Deletable, string>;
const TOPIC = TABLE satisfies Record<Deletable, Topic>;
/** What each is called in a list. */
const TITLE: Record<Deletable, string> = { note: "COALESCE(NULLIF(title, ''), body_md)", research: 'title', question: 'text', plan: 'name' };
const called = (kind: Deletable, title: string) => (kind === 'note' ? unmarked(title) || 'A recording' : title);
export const isDeletable = (kind: string): kind is Deletable => (DELETABLE as readonly string[]).includes(kind);

export interface DeletedThing {
  kind: Deletable;
  id: string;
  title: string;
  /** research laid out as a report */
  report: boolean;
  anchors: Anchor[];
  at: number;
  /** whole days until it's gone for good */
  left: number;
  /** the agent that deleted it, when one did */
  by: string | null;
}

/** What can still be put back, the last deleted first. */
export async function recentlyDeleted(now = Date.now()): Promise<DeletedThing[]> {
  const db = await userDb();
  const out: DeletedThing[] = [];
  const rows = async (kind: Deletable, more = 'anchors, 0 AS report') => {
    const all = await db.getAllAsync<{ id: string; title: string; at: number; anchors: string; report: number }>(`SELECT id, ${TITLE[kind]} AS title, deleted_at AS at, ${more} FROM ${TABLE[kind]} WHERE deleted_at > ? AND ${HAS_WORDS[kind]}`, now - PUT_BACK_MS);
    for (const r of all) out.push({ kind, id: r.id, title: called(kind, r.title), report: !!r.report, anchors: JSON.parse(r.anchors) as Anchor[], at: r.at, left: Math.max(1, Math.ceil((r.at + PUT_BACK_MS - now) / 86_400_000)), by: null });
  };
  await rows('note');
  await rows('research', 'anchors, blocks IS NOT NULL AS report');
  await rows('question');
  await rows('plan', "'[]' AS anchors, 0 AS report");
  if (out.length) {
    const by = new Map<string, string>();
    for (const e of await db.getAllAsync<{ source: string; op: string }>("SELECT source, op FROM edits WHERE undone_at IS NULL AND json_extract(op, '$.do') = 'delete' ORDER BY created_at")) {
      const who = whose(e.source);
      if (who.kind === 'agent') for (const { id } of (JSON.parse(e.op) as Extract<EditOp, { do: 'delete' }>).items) by.set(id, who.display_name);
    }
    for (const t of out) t.by = by.get(t.id) ?? null;
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Puts it back where it was. False when it's too late. */
export async function putBackDeleted(kind: Deletable, id: string): Promise<boolean> {
  let did = false;
  await transaction(async (db) => {
    const row = await db.getFirstAsync<{ id: string; deleted_at: number }>(`SELECT id, deleted_at FROM ${TABLE[kind]} WHERE id = ? AND deleted_at IS NOT NULL AND ${HAS_WORDS[kind]}`, id);
    if (!row) return;
    await undelete(db, kind, row, Date.now());
    did = true;
  });
  bump(TOPIC[kind]);
  return did;
}

/** Clears its words, and what went with it. */
async function empty(db: Db, kind: Deletable, where: string, args: Array<string | number>, now: number): Promise<void> {
  const ids = (await db.getAllAsync<{ id: string }>(`SELECT id FROM ${TABLE[kind]} WHERE deleted_at IS NOT NULL AND ${where}`, ...args)).map((r) => r.id);
  for (const id of ids) {
    if (kind === 'note') {
      await eraseVoices(db, 'note_id = ?', [id], now);
      await db.runAsync('UPDATE prayed SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE note_id = ? AND deleted_at IS NULL', now, now, id);
    }
    if (kind === 'plan') await db.runAsync("UPDATE guides SET body = '' WHERE id = ? AND deleted_at IS NOT NULL", id);
    await db.runAsync(`UPDATE ${TABLE[kind]} SET ${EMPTY[kind]} WHERE id = ?`, id);
  }
}

/** Deletes these for good, here and everywhere else they are. */
export async function deleteForGood(things: ReadonlyArray<Pick<DeletedThing, 'kind' | 'id'>>): Promise<void> {
  const now = Date.now();
  await transaction(async (db) => {
    for (const { kind, id } of things) {
      await empty(db, kind, 'id = ?', [id], now);
      await db.runAsync(`UPDATE ${TABLE[kind]} SET updated_at = MAX(?, updated_at + 1) WHERE id = ? AND deleted_at IS NOT NULL`, now, id);
      // not the same as gone after 30 days: nothing another device says brings it back
      await db.runAsync(`INSERT OR IGNORE INTO erased (k) SELECT ? FROM ${TABLE[kind]} WHERE id = ? AND deleted_at IS NOT NULL`, `${kind}/${id}`, id);
      // what an agent changed in it says what it was before
      await forget(db, id);
    }
  });
  for (const t of new Set(things.map((x) => TOPIC[x.kind]))) bump(t);
  bump('edits');
}
async function forget(db: Db, id: string): Promise<void> {
  await db.runAsync("DELETE FROM edits WHERE json_extract(op, '$.id') = ? OR json_extract(op, '$.research_id') = ?", id, id);
  // a note an agent put in a folder. By itself it's named there, and among others it isn't
  for (const e of await db.getAllAsync<{ id: string; op: string; was: string }>("SELECT id, op, was FROM edits WHERE json_extract(op, '$.do') = 'folder'")) {
    const [op, was] = [JSON.parse(e.op) as Extract<EditOp, { do: 'folder' }>, JSON.parse(e.was) as Extract<EditWas, { do: 'folder' }>];
    if (!Object.hasOwn(op.notes, id)) continue;
    delete op.notes[id];
    delete was.notes[id];
    if (Object.keys(op.notes).length || Object.keys(op.set).length) await db.runAsync('UPDATE edits SET op = ?, was = ? WHERE id = ?', JSON.stringify(op), JSON.stringify(was), e.id);
    else await db.runAsync('DELETE FROM edits WHERE id = ?', e.id);
  }
  // one of several things an agent deleted at once: the others can still be undone, and it isn't named any more
  for (const e of await db.getAllAsync<{ id: string; op: string }>("SELECT id, op FROM edits WHERE json_extract(op, '$.do') = 'delete'")) {
    const op = JSON.parse(e.op) as Extract<EditOp, { do: 'delete' }>;
    const items = op.items.filter((i) => i.id !== id);
    if (items.length === op.items.length) continue;
    const names = [];
    for (const { kind, id: other } of items) {
      const row = await db.getFirstAsync<{ title: string }>(`SELECT ${TITLE[kind]} AS title FROM ${TABLE[kind]} WHERE id = ? AND ${HAS_WORDS[kind]}`, other);
      if (row) names.push({ kind, name: called(kind, row.title) });
    }
    if (names.length) await db.runAsync('UPDATE edits SET op = ?, title = ? WHERE id = ?', JSON.stringify({ ...op, items }), `Deleted ${nameThings(names)}`, e.id);
    else await db.runAsync('DELETE FROM edits WHERE id = ?', e.id);
  }
}

/** Another device deleted it for good. */
export async function emptied(db: Db, kind: Deletable, id: string, at: number): Promise<void> {
  await db.runAsync(`UPDATE ${TABLE[kind]} SET deleted_at = COALESCE(deleted_at, ?), updated_at = ? WHERE id = ?`, at, at, id);
  await empty(db, kind, 'id = ?', [id], at);
  await forget(db, id);
}
/** Its words are gone here, so other devices are told to clear theirs. */
export const isEmptied = (kind: string, row: Record<string, unknown>): boolean =>
  kind === 'note' ? row.body_md === '' && row.spoken === 0 : kind === 'research' ? row.body_md === '' : kind === 'question' ? row.text === '' : kind === 'plan' && row.name === '';

/** Clears what was deleted more than 30 days ago, and what agents changed before then. Once a day is plenty. */
export async function clearOldDeleted(now = Date.now()): Promise<void> {
  const until = now - PUT_BACK_MS;
  await transaction(async (db) => {
    for (const kind of DELETABLE) await empty(db, kind, `deleted_at <= ? AND ${HAS_WORDS[kind]}`, [until], now);
    await db.runAsync('DELETE FROM edits WHERE created_at <= ?', until);
  });
}
