/**
 * What agents may read of your study, gathered from this device. Hidden and
 * deleted things go up as a bare id with nothing in it, which takes down any
 * copy the gateway has. Your own devices get everything instead: that's sync.ts.
 */
import { byName, DEFAULT_DATA_ACCESS, keySent, MAX_FOLDERS, MAX_KINDS, MAX_NOTE_SENT, MAX_PRAYED_SENT, MAX_STUDY_BATCH, type HighlightKey, type SentFolder, type StudyRecord } from '@bible-cli/api-schema';
import { isEmptied } from './deleted.ts';
import { answersFor } from './guides.ts';
import { kindsUsed, putAway } from './kinds.ts';
import { plainWords } from './reportWords.ts';
import { marksOn, versionsOf } from './reports.ts';
import { unitsOf } from './rows.ts';
import type { Db } from './host.ts';
import { colorLegend, folderFinder, folderRows, kvGet, prayedDays, userDb } from './shelf.ts';

/** as far back as they may look */
const READS_KEPT_MS = DEFAULT_DATA_ACCESS.history_window_days * 86_400_000;
type Row = Record<string, unknown> & { id: string; updated_at: number; created_at: number; deleted_at: number | null; source?: string; agent_visible?: number };

const cut = (s: unknown, max: number) => (typeof s === 'string' ? s.slice(0, max) : s);
const isAgents = (r: Row) => typeof r.source === 'string' && (JSON.parse(r.source) as { kind: string }).kind === 'agent';
const anchorsOf = (r: Row) => (JSON.parse(r.anchors as string) as unknown[]).slice(0, 50);

const down = (type: StudyRecord['type'], r: Row): StudyRecord => ({ type, id: r.id, updated_at: r.updated_at, data: null, ...(r.deleted_at !== null ? { deleted: true, ...(isEmptied(type, r) ? { erased: true } : {}) } : {}) });

/** When a day of each prayer was last marked. That's a change to the prayer, and an older copy of one never replaces a newer one, so everything said about it is dated by whichever came last. */
const daysMarked = async (db: Db) => new Map((await db.getAllAsync<{ note_id: string; at: number }>('SELECT note_id, MAX(updated_at) AS at FROM prayed GROUP BY note_id')).map((r) => [r.note_id, r.at]));

/**
 * What agents made that you've since hidden or deleted. The gateway has had these
 * since they were saved, so taking them down doesn't wait for consent; nothing
 * goes up but their ids.
 */
export async function collectTakedowns(since: number): Promise<StudyRecord[]> {
  const db = await userDb();
  const out: StudyRecord[] = [];
  const marked = await daysMarked(db);
  for (const [type, table] of [['note', 'notes'], ['research', 'research'], ['plan', 'plans'], ['question', 'questions'], ['widget', 'widgets'], ['guide', 'guides']] as const) {
    const rows = await db.getAllAsync<Row>(`SELECT * FROM ${table} WHERE updated_at >= ? ORDER BY updated_at`, since);
    if (type === 'note') for (const r of rows) r.updated_at = Math.max(r.updated_at, marked.get(r.id) ?? 0);
    out.push(...rows.filter((r) => isAgents(r) && (r.deleted_at !== null || r.agent_visible === 0)).map((r) => down(type, r)));
  }
  return out;
}

/**
 * Everything changed at or after `since`. `null` is the first time this account
 * hears from this phone: nothing of yours is up there to take down, so what you've
 * hidden or deleted isn't mentioned, unless an agent made it.
 */
export async function collectStudy(since: number | null, now = Date.now()): Promise<StudyRecord[]> {
  const db = await userDb();
  const first = since === null;
  const out: StudyRecord[] = [];
  const add = (type: StudyRecord['type'], r: Row, data: Record<string, unknown> | null) => {
    if (r.deleted_at === null && r.agent_visible !== 0 && data) out.push({ type, id: r.id, updated_at: r.updated_at, data });
    else if (!first || isAgents(r)) out.push(down(type, r));
  };
  const changed = (table: string) => db.getAllAsync<Row>(`SELECT * FROM ${table} WHERE updated_at >= ? ORDER BY updated_at`, since ?? 0);
  // what an agent saved is up there already, unless you've changed it since or this is a full send. An agent of somebody who shared it with you didn't save it there
  const theirs = (r: Row) => !!since && isAgents(r) && r.updated_at === r.created_at && (JSON.parse(r.source!) as { agent_id?: string }).agent_id !== 'shared';

  for (const r of await changed('highlights')) add('highlight', r, { verse_start: r.verse_start, verse_end: r.verse_end, ...keySent(r.color_key as HighlightKey), tags: JSON.parse(r.tags as string) });
  const folder = await folderFinder(db);
  const [marked, prayed] = [await daysMarked(db), await prayedDays(db)];
  const notes = await changed('notes');
  const seenNotes = new Set(notes.map((r) => r.id));
  const markedNow = new Set((await changed('prayed')).map((d) => String(d.note_id)));
  // one that's hidden or deleted has been taken down already, and its days with it
  for (const id of markedNow) if (!seenNotes.has(id)) notes.push(...(await db.getAllAsync<Row>('SELECT * FROM notes WHERE id = ? AND deleted_at IS NULL AND agent_visible = 1', id)));
  for (const r of notes) {
    if (theirs(r) && !markedNow.has(r.id)) continue;
    r.updated_at = Math.max(r.updated_at, marked.get(r.id) ?? 0);
    const body = cut(r.body_md, MAX_NOTE_SENT) as string;
    add('note', r, body.trim() ? { title: cut(r.title, 200), body_md: body, type: r.type, anchors: anchorsOf(r), created_at: r.created_at, ...(r.plan_id ? { plan_id: r.plan_id, plan_day: r.plan_day } : {}),
      // they get the words of a recording, never the sound
      ...(r.spoken ? { spoken: true } : {}), ...(r.research_id ? { research_id: r.research_id, ...(r.quote ? { quote: r.quote } : {}) } : {}),
      // always said, none as well: a version from before there were folders doesn't, and mustn't take a note out of one
      folder_id: folder(r.folder_id as string | null)?.id ?? null,
      // and always for a prayer, for the same reason
      ...(r.type === 'prayer' ? { answered_on: r.answered_on, answer: r.answer, prayed: (prayed.get(r.id) ?? []).slice(-MAX_PRAYED_SENT) } : {}) } : null);
  }
  // of a report, only whether they may read it and what you've marked in it. A mark counts on later versions too
  const remarked = new Set((await changed('report_marks')).map((m) => String(m.research_id)));
  const research = await changed('research');
  if (remarked.size) {
    const seen = new Set(research.map((r) => r.id));
    for (const r of await db.getAllAsync<Row>('SELECT * FROM research WHERE deleted_at IS NULL')) if (!seen.has(r.id) && (await versionsOf(r.id)).some((id) => remarked.has(id))) research.push(r);
  }
  for (const r of research) {
    const said = plainWords(`${String(r.summary ?? '')}\n${String(r.body_md)}`);
    const marks = r.deleted_at === null ? (await marksOn(r.id)).filter((m) => said.includes(m.quote)).slice(0, 200) : [];
    if (!theirs(r) || marks.length || remarked.size) add('research', r, { marks: marks.map((m) => ({ quote: m.quote, ...keySent(m.color_key) })) });
  }
  for (const r of await changed('questions')) {
    const a = r.answer ? (JSON.parse(r.answer as string) as { body_md: string; refs: unknown[]; answered_at: number; answered_by: { kind: string } }) : null;
    add('question', r, {
      text: cut(r.text, 2000), status: r.status, anchors: anchorsOf(r), position: r.position, created_at: r.created_at,
      // an agent's answer came from the gateway, with its author; only yours is news to it
      ...(a?.answered_by.kind === 'user' && a.body_md.trim() ? { answer: { body_md: a.body_md.slice(0, 20_000), refs: a.refs.slice(0, 50), answered_at: a.answered_at || r.updated_at } } : {}),
    });
  }
  const answered = new Set((await changed('quiz_answers')).map((a) => String(a.plan_id)));
  const plans = await changed('plans');
  if (answered.size) {
    const seen = new Set(plans.map((r) => r.id));
    plans.push(...(await db.getAllAsync<Row>('SELECT * FROM plans WHERE deleted_at IS NULL')).filter((r) => answered.has(r.id) && !seen.has(r.id)));
  }
  for (const r of plans) {
    const all = r.deleted_at === null ? await answersFor(r.id) : [];
    const answers = all.filter((a) => a.agent_visible);
    if (theirs(r) && !answers.length && !answered.has(r.id)) continue;
    // answering, or hiding an answer, is a change to the plan: an older copy never replaces a newer one
    r.updated_at = Math.max(r.updated_at, ...all.map((a) => a.updated_at));
    const units = JSON.parse(r.units as string) as unknown[];
    add('plan', r, {
      ...(answers.length || answered.has(r.id) ? { answers: answers.slice(0, 500).map((a) => ({ day: a.plan_day, question: a.question, picked: a.picked, correct: a.correct === 1, tries: a.tries })) } : {}),
      name: cut(r.name, 200), scope: cut(r.scope, 200), pace: Math.max(1, Math.round(r.pace as number)), start_date: r.start_date, cursor: r.cursor, length: units.length, created_at: r.created_at,
      // passages chosen one by one can't be told from the scope
      ...(r.units === unitsOf(r.scope) ? {} : { units: units.slice(0, 2000) }) });
  }
  // agents never see your widgets. One of theirs that you've deleted is all there is to say
  for (const r of await changed('widgets')) if (r.deleted_at !== null && isAgents(r)) out.push(down('widget', r));
  // nor what's here of a plan's guide, which came from there. Only that you took it out. One that went with its plan comes back with it, so that isn't said
  const withPlans = new Set(first ? [] : (await db.getAllAsync<Row>('SELECT g.* FROM guides g JOIN plans p ON p.id = g.id WHERE g.deleted_at = p.deleted_at')).map((r) => r.id));
  for (const r of await changed('guides')) if (r.deleted_at !== null && !withPlans.has(r.id)) out.push(down('guide', r));
  for (const r of await changed('reading_events')) {
    if (r.deleted_at === null && (r.read_at as number) < now - READS_KEPT_MS) continue;
    add('read', r, { book: r.book, chapter: r.chapter, translation: r.translation, read_at: r.read_at });
  }
  // what your colors mean, in your words, and what they look like
  const named = (await db.getFirstAsync<{ at: number | null }>('SELECT MAX(updated_at) AS at FROM color_legend'))?.at ?? 1;
  const legend = await colorLegend();
  const kept = putAway(legend, await kindsUsed());
  if (!since || named >= since) out.push({ type: 'legend', id: 'legend', updated_at: named, data: { entries: legend.filter((l) => !l.hidden || kept.includes(l)).slice(0, MAX_KINDS) } });
  // The folders by name, once there's been one. A folder whose notes are all hidden is hidden with them, so a note that's hidden or moved can change this too
  const folders = await folderRows(db);
  const filed = Math.max((await kvGet<number>('foldersAt')) ?? 0, ...folders.map((f) => f.updated_at), (await db.getFirstAsync<{ at: number | null }>('SELECT MAX(updated_at) AS at FROM notes'))?.at ?? 1);
  if (folders.length && (!since || filed >= since)) {
    const seen = new Map<string, boolean>();
    for (const n of await db.getAllAsync<{ folder_id: string; seen: number }>('SELECT folder_id, MAX(agent_visible) AS seen FROM notes WHERE deleted_at IS NULL AND folder_id IS NOT NULL GROUP BY folder_id')) {
      const f = folder(n.folder_id);
      if (f) seen.set(f.id, seen.get(f.id) || n.seen === 1);
    }
    const entries = folders.filter((f) => !f.same_as && f.deleted_at === null && seen.get(f.id) !== false).map(({ id, name }): SentFolder => {
      const also = folders.filter((o) => o.same_as && folder(o.id)?.id === id).map((o) => o.id);
      return { id, name, ...(also.length ? { also } : {}) };
    });
    out.push({ type: 'folders', id: 'folders', updated_at: filed, data: { entries: entries.sort(byName).slice(0, MAX_FOLDERS) } });
  }
  return out;
}

const MAX_BATCH_CHARS = 500_000;
/** Splits records so no request is too long or too large. */
export function batches(records: StudyRecord[]): StudyRecord[][] {
  const out: StudyRecord[][] = [];
  let size = Infinity;
  for (const r of records) {
    const n = JSON.stringify(r).length;
    const last = out[out.length - 1];
    if (!last || last.length >= MAX_STUDY_BATCH || size + n > MAX_BATCH_CHARS) {
      out.push([r]);
      size = n;
    } else {
      last.push(r);
      size += n;
    }
  }
  return out;
}
