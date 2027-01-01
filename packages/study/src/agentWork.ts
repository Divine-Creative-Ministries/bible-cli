/**
 * What agents made, put into this device's journal. The gateway sends each thing
 * once as a change; anything you've since edited, hidden or deleted here wins.
 */
import { editRead, readGuide, textMark, type Change, type EarlierNote } from '@bible-cli/api-schema';
import { chapterUnits, resolveScope } from '@divine-creative-ministries/bible-core';
import { dayOf, isRealDay } from './days.ts';
import type { EditPlace } from './edits.ts';
import { applyEdit, sendAgainFrom, topicsOf } from './editsHere.ts';
import { joinFolders, writeFolder } from './folders.ts';
import { bump, type Db, type Topic } from './host.ts';
import { unmarked } from './noteWords.ts';
import { prayedId } from './prayers.ts';
import { readPlan, readWidget } from './rows.ts';
import { KEEPS_ITS_DAY, kvGet, kvSet, transaction, userDb } from './shelf.ts';
import { dropOrphans } from './sync.ts';

/** Something new, for telling the user about it. */
export interface Arrival {
  kind: 'note' | 'research' | 'plan' | 'guide' | 'answer' | 'question' | 'widget' | 'edit';
  /** for a guide, the plan's. For a change to something that was here already, the change's own */
  id: string;
  /** of a change, what it did: "Highlighted John 15:4–5" */
  title: string;
  agent: string;
  at: number;
  /** research laid out as a report */
  report?: true;
  /** one of your own notes, laid out differently */
  laid?: true;
  /** where a change shows */
  where?: EditPlace;
  /** the change took back an earlier one, so there's nothing to undo */
  undid?: true;
}

type Kept = { created_at: number; updated_at: number; deleted_at: number | null };

const edges = (anchors: Array<{ start: number; end: number }>) => [anchors.length ? Math.min(...anchors.map((a) => a.start)) : null, anchors.length ? Math.max(...anchors.map((a) => a.end)) : null] as const;

/** True when the row here is new, or still exactly as the agent left it. */
async function untouched(db: Db, table: 'notes' | 'research' | 'plans' | 'widgets', id: string): Promise<{ write: boolean; fresh: boolean }> {
  const mine = await db.getFirstAsync<Kept>(`SELECT created_at, updated_at, deleted_at FROM ${table} WHERE id = ?`, id);
  return { write: !mine || (mine.deleted_at === null && mine.updated_at === mine.created_at), fresh: !mine };
}

const TABLES = { layout: 'notes', note: 'notes', research: 'research', plan: 'plans', question: 'questions', widget: 'widgets', guide: 'guides', edit: 'edits' } as const;

const deletedAt = (ch: Change): number | undefined => (ch.gone && 'at' in ch ? ch.at : undefined);
/** About something that may be here already: a change to it, or an agent deleting it. */
const later = (ch: Change) => ch.type === 'edit' || deletedAt(ch) !== undefined;

async function apply(db: Db, ch: Change, now: number): Promise<Arrival | null> {
  if (ch.type === 'layout') {
    const l = ch.layout;
    const mine = l && (await db.getFirstAsync<{ title: string | null; body_md: string; agent_visible: number }>('SELECT title, body_md, agent_visible FROM notes WHERE id = ? AND deleted_at IS NULL', l.note_id));
    // it was made from the note as it was then. What you've written or hidden since stands
    if (!l || !mine || !mine.agent_visible || textMark(mine.body_md) !== l.of || !l.body_md.trim()) return null;
    const by = l.source.kind === 'agent' ? l.source.display_name : '';
    const title = mine.title || l.title;
    await db.runAsync(
      'UPDATE notes SET title = ?, body_md = ?, earlier = ?, written_at = NULL, updated_at = MAX(?, updated_at + 1) WHERE id = ?',
      title, l.body_md, JSON.stringify({ title: mine.title, body_md: mine.body_md, by, at: l.created_at } satisfies EarlierNote), now, l.note_id,
    );
    return { kind: 'note', id: l.note_id, title: title ?? unmarked(l.body_md), agent: by, at: l.created_at, laid: true };
  }
  if (ch.type === 'edit') return ch.edit ? applyEdit(db, editRead(ch.edit), now) : null;
  if (ch.gone) {
    // An agent deleted it: dated then, so every device says the same, and what you've done with it since stands
    const at = deletedAt(ch);
    const day = ch.type === 'note' ? `${KEEPS_ITS_DAY}, ` : '';
    if (at) await db.runAsync(`UPDATE ${TABLES[ch.type]} SET ${day}deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL AND updated_at <= ?`, at, at, ch.id, at);
    else await db.runAsync(`UPDATE ${TABLES[ch.type]} SET ${day}deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ? AND deleted_at IS NULL`, now, now, ch.id);
    return null;
  }
  if (ch.type === 'guide') {
    const g = ch.guide!;
    const body = readGuide(g.guide);
    const mine = await db.getFirstAsync<{ body: string; made_at: number; updated_at: number; deleted_at: number | null }>('SELECT body, made_at, updated_at, deleted_at FROM guides WHERE id = ?', ch.id);
    const plan = await db.getFirstAsync<{ name: string; deleted_at: number | null }>('SELECT name, deleted_at FROM plans WHERE id = ?', ch.id);
    // the last version of the app may have let go of a part it didn't know
    if (body && mine && mine.made_at === g.at && mine.deleted_at === null && JSON.stringify(body).length > mine.body.length) {
      await db.runAsync('UPDATE guides SET body = ?, updated_at = updated_at + 1 WHERE id = ?', JSON.stringify(body), ch.id);
      return null;
    }
    // one you've had before stays as you left it, taken out or not
    if (!body || g.source.kind !== 'agent' || (mine && mine.made_at >= g.at) || (plan && plan.deleted_at !== null)) return null;
    await db.runAsync(
      'INSERT OR REPLACE INTO guides (id, body, made_at, source, created_at, updated_at) VALUES (?,?,?,?,?,?)',
      ch.id, JSON.stringify(body), g.at, JSON.stringify(g.source), g.created_at, Math.max(g.at, (mine?.updated_at ?? 0) + 1),
    );
    return plan && { kind: 'guide', id: ch.id, title: plan.name, agent: g.source.display_name, at: g.at };
  }
  if (ch.type === 'question') {
    const q = ch.question!;
    const mine = await db.getFirstAsync<Kept & { answer: string | null }>('SELECT created_at, updated_at, deleted_at, answer FROM questions WHERE id = ?', q.id);
    const theirs = q.answer?.answered_by.kind === 'agent' ? q.answer : null;
    const answer = q.answer ? JSON.stringify(q.answer) : null;
    if (mine && mine.deleted_at !== null) return null;
    if (mine && mine.updated_at >= q.updated_at) {
      // your changes stand, and an answer that hadn't reached you yet still does
      const seen = mine.answer ? (JSON.parse(mine.answer) as { answered_at: number }).answered_at : 0;
      if (!theirs || theirs.answered_at <= seen) return null;
      await db.runAsync("UPDATE questions SET answer = ?, status = 'answered', updated_at = MAX(?, updated_at + 1) WHERE id = ?", answer, now, q.id);
      return { kind: 'answer', id: q.id, title: q.text, agent: (theirs.answered_by as { display_name: string }).display_name, at: theirs.answered_at };
    }
    const [a, z] = edges(q.anchors);
    await db.runAsync(
      `INSERT OR REPLACE INTO questions (id, text, status, anchors, anchor_start, anchor_end, researching_by, answer, position, source, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      q.id, q.text, q.status, JSON.stringify(q.anchors), a, z, q.researching_by ? JSON.stringify(q.researching_by) : null, answer, q.position, JSON.stringify(q.source), q.created_at, q.updated_at,
    );
    if (q.answer?.answered_by.kind === 'agent' && answer !== mine?.answer) return { kind: 'answer', id: q.id, title: q.text, agent: q.answer.answered_by.display_name, at: q.answer.answered_at };
    if (!mine && q.source.kind === 'agent') return { kind: 'question', id: q.id, title: q.text, agent: q.source.display_name, at: q.created_at };
    return null;
  }
  const made = ch.type === 'note' ? ch.note! : ch.type === 'research' ? ch.research! : ch.type === 'widget' ? ch.widget! : ch.plan!;
  const { write, fresh } = await untouched(db, TABLES[ch.type], ch.id);
  if (!write) return null;
  const agent = made.source.kind === 'agent' ? made.source.display_name : '';
  const source = JSON.stringify(made.source);
  const at = made.created_at;
  // changed since it was made, before this device ever heard of it
  const since = Math.max(at, ('updated_at' in made && made.updated_at) || at);
  let title: string;
  if (ch.type === 'note') {
    const n = ch.note!;
    title = n.title ?? unmarked(n.body_md);
    // one it made for this, or one that hasn't come here yet from the device it was made on: whatever that one says about it counts
    if (n.folder && !(await db.getFirstAsync('SELECT 1 AS yes FROM folders WHERE id = ?', n.folder.id))) {
      await writeFolder(db, n.folder, 1);
      // the list of folders that went up last may not have had it
      await sendAgainFrom(db, since);
    }
    await db.runAsync(
      'INSERT OR REPLACE INTO notes (id, title, body_md, type, anchors, anchor_start, anchor_end, agent_visible, source, folder_id, answered_on, answer, created_at, updated_at) VALUES (?,?,?,?,?,?,?,1,?,?,?,?,?,?)',
      n.id, n.title, n.body_md, n.type, JSON.stringify(n.anchors), ...edges(n.anchors), source, n.folder?.id ?? null, n.answered_on ?? null, n.answer ?? null, at, since,
    );
    // a day you've already said something about here stays as you have it
    for (const day of (n.prayed ?? []).filter(isRealDay)) await db.runAsync('INSERT INTO prayed (id, note_id, day, created_at, updated_at) VALUES (?,?,?,?,?) ON CONFLICT (id) DO NOTHING', prayedId(n.id, day), n.id, day, since, since);
    if (n.folder) await joinFolders(db);
  } else if (ch.type === 'research') {
    const r = ch.research!;
    title = r.title;
    await db.runAsync(
      `INSERT OR REPLACE INTO research (id, title, summary, body_md, anchors, anchor_start, anchor_end, tags, method, conversation_url, question_id, blocks, replaces, agent_visible, source, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)`,
      r.id, r.title, r.summary, r.body_md, JSON.stringify(r.anchors), ...edges(r.anchors), JSON.stringify(r.tags), r.method, r.conversation_url, r.question_id ?? null, r.blocks?.length ? JSON.stringify(r.blocks) : null, r.replaces ?? null, source, at, at,
    );
  } else if (ch.type === 'widget') {
    const w = readWidget({ ...ch.widget!, blocks: JSON.stringify(ch.widget!.blocks), source });
    if (!w) return null; // only parts this version of the app can't draw
    title = w.name;
    await db.runAsync('INSERT OR REPLACE INTO widgets (id, name, look, blocks, replaces, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)', ch.id, w.name, w.look, w.blocks, w.replaces, source, at, at);
  } else {
    const p = ch.plan!;
    title = p.name;
    let units: string;
    try {
      units = JSON.stringify(p.units?.length ? p.units : chapterUnits(resolveScope(p.scope)));
    } catch {
      return null; // a scope this version of the app can't read
    }
    if (!readPlan({ ...p, units, start_date: '2000-01-01' })) return null;
    await db.runAsync(
      'INSERT OR REPLACE INTO plans (id, name, scope, unit, units, pace, start_date, cursor, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?,MIN(?, json_array_length(?)),?,?,?)',
      p.id, p.name, p.scope, 'chapter', units, Math.max(1, Math.round(p.pace)), p.start_date || dayOf(at), p.cursor ?? 0, units, source, at, since,
    );
  }
  return fresh && !(made.source.kind === 'agent' && made.source.yours) ? { kind: ch.type, id: ch.id, title, agent, at, ...(ch.type === 'research' && ch.research?.blocks?.length ? { report: true } : {}) } : null;
}

/** Applies a batch, all of it or none of it, and says what's new. */
export async function applyChanges(changes: Change[], now = Date.now()): Promise<Arrival[]> {
  // a newer gateway may have kinds of thing this version doesn't
  const read = changes.filter((ch) => Object.hasOwn(TABLES, ch.type));
  if (!read.length) return [];
  // an agent deleting something is a change as well, and that one knows whether you've written in it since. So it goes first
  const known = [...read.filter((ch) => deletedAt(ch) === undefined), ...read.filter((ch) => deletedAt(ch) !== undefined)];
  const news: Arrival[] = [];
  await transaction(async (db) => {
    for (const ch of known) {
      const a = await apply(db, ch, now);
      if (a) news.push(a);
    }
    if (known.some((ch) => ch.gone && ch.type === 'note')) await dropOrphans(db, now);
  });
  const touched = known.flatMap((ch): readonly Topic[] => (ch.type === 'guide' ? ['plans'] : ch.type === 'edit' ? ['edits', ...(ch.edit ? topicsOf(ch.edit.op) : [])] : [TABLES[ch.type]]));
  for (const t of new Set(touched)) bump(t);
  // a plan that came with its guide is one piece of news
  return news.filter((a) => a.kind !== 'guide' || !news.some((b) => b.kind === 'plan' && b.id === a.id));
}

/**
 * The same, for a batch from the feed. Changes to what's there come last, after
 * what your other devices did: what an agent changed may only be on one of those
 * so far. `others` brings that here, when there is any.
 */
export async function takeChanges(changes: Change[], others: (() => Promise<unknown>) | null): Promise<Arrival[]> {
  const edits = changes.filter(later);
  if (!edits.length || !others) return applyChanges(changes);
  const news = await applyChanges(changes.filter((ch) => !later(ch)));
  await others().catch(() => undefined);
  return [...news, ...(await applyChanges(edits))];
}

/** Raise this when agents can make something older versions let go by, so what came in that time is heard again. 1: plans with a guide. 2: quizzes. 3: new layouts for notes. 4: changes to what's there. 5: folders. 6: prayers that were prayed or answered. */
const FEED_READS = 6;
/**
 * Where to go on from in the gateway's changes. After an update that can read
 * more than the last version, that's the beginning, once: anything that's
 * already here stays as it is.
 */
export async function feedPlace(): Promise<number> {
  if ((await kvGet<number>('feedReads')) === FEED_READS) return (await kvGet<number>('feedAt')) ?? 0;
  await kvSet('feedAt', 0);
  await kvSet('feedReads', FEED_READS);
  return 0;
}

/** The newest thing one agent has put in this study since then, by the gateway's clock. */
export async function madeBy(agentId: string, since: number): Promise<Arrival | null> {
  const db = await userDb();
  const newest = (table: string, title: string, more = '') =>
    db.getFirstAsync<{ id: string; title: string; agent: string; at: number; report?: number }>(
      `SELECT id, ${title} AS title, json_extract(source, '$.display_name') AS agent, created_at AS at ${more} FROM ${table}
        WHERE deleted_at IS NULL AND created_at >= ? AND json_extract(source, '$.agent_id') = ? AND json_extract(source, '$.yours') IS NULL ORDER BY created_at DESC LIMIT 1`,
      since, agentId,
    );
  const [note, research, plan, widget] = await Promise.all([
    newest('notes', "COALESCE(NULLIF(title, ''), body_md)"),
    newest('research', 'title', ', blocks IS NOT NULL AS report'),
    newest('plans', 'name'),
    newest('widgets', 'name'),
  ]);
  const all: Array<[Arrival['kind'], typeof note]> = [['note', note], ['research', research], ['plan', plan], ['widget', widget]];
  return all
    .flatMap(([kind, r]) => (r ? [{ kind, id: r.id, title: kind === 'note' ? unmarked(r.title) : r.title, agent: r.agent, at: r.at, ...(r.report ? { report: true as const } : {}) }] : []))
    .sort((a, b) => b.at - a.at)[0] ?? null;
}
