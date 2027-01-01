/**
 * Questions board (Inbox → Researching → Answered): a research to-do list the
 * user leaves for their agents. Agents read and write it through the gateway's
 * list/get/create/move/answer_question tools.
 */
import { notThere, type Anchor, type Question, type QuestionAnswer, type QuestionStatus, type Source } from '@bible-cli/api-schema';
import { parseRef } from '@divine-creative-ministries/bible-core';
import { bump, theHost } from './host.ts';
import { notesStartVisible, saveNote, userDb } from './shelf.ts';
import { ulid } from './ulid.ts';

type Row = Omit<Question, 'anchors' | 'researching_by' | 'answer' | 'source'> & {
  anchors: string;
  researching_by: string | null;
  answer: string | null;
  source: string;
  note_count?: number;
};

export interface BoardQuestion extends Question {
  note_count: number;
}

const toQ = (r: Row): BoardQuestion => ({
  ...r,
  anchors: JSON.parse(r.anchors) as Anchor[],
  researching_by: r.researching_by ? (JSON.parse(r.researching_by) as Source) : null,
  answer: r.answer ? (JSON.parse(r.answer) as QuestionAnswer) : null,
  source: JSON.parse(r.source) as Source,
  note_count: r.note_count ?? 0,
});

const span = (anchors: Anchor[]): [number | null, number | null] =>
  anchors.length ? [Math.min(...anchors.map((a) => a.start)), Math.max(...anchors.map((a) => a.end))] : [null, null];

/** Parse "John 15:5, Rom 8" style tags; returns anchors and any part that failed. */
export function parseTags(input: string): { anchors: Anchor[]; bad: string[] } {
  const anchors: Anchor[] = [];
  const bad: string[] = [];
  for (const part of input.split(/[;,]\s*(?=[1-3]?\s*[A-Za-z])/).map((s) => s.trim()).filter(Boolean)) {
    try {
      const r = parseRef(part);
      if (notThere(r)) bad.push(part);
      else anchors.push({ start: r.start, end: r.end });
    } catch {
      bad.push(part);
    }
  }
  return { anchors, bad };
}

export async function listQuestions(): Promise<Record<QuestionStatus, BoardQuestion[]>> {
  const rows = await (await userDb()).getAllAsync<Row>(
    `SELECT q.*, (SELECT COUNT(*) FROM notes n WHERE n.question_id = q.id AND n.deleted_at IS NULL) AS note_count
       FROM questions q WHERE q.deleted_at IS NULL ORDER BY q.position, q.created_at, q.id`,
  );
  const out: Record<QuestionStatus, BoardQuestion[]> = { inbox: [], researching: [], answered: [] };
  for (const r of rows) out[(r.status as QuestionStatus) ?? 'inbox']?.push(toQ(r));
  // answered: most recently answered first
  out.answered.sort((a, b) => (b.answer?.answered_at ?? b.updated_at) - (a.answer?.answered_at ?? a.updated_at));
  return out;
}

export async function getQuestion(id: string): Promise<BoardQuestion | null> {
  const r = await (await userDb()).getFirstAsync<Row>(
    `SELECT q.*, (SELECT COUNT(*) FROM notes n WHERE n.question_id = q.id AND n.deleted_at IS NULL) AS note_count
       FROM questions q WHERE q.id = ? AND q.deleted_at IS NULL`,
    id,
  );
  return r ? toQ(r) : null;
}

async function nextPosition(status: QuestionStatus): Promise<number> {
  const r = await (await userDb()).getFirstAsync<{ p: number | null }>('SELECT MAX(position) AS p FROM questions WHERE status = ? AND deleted_at IS NULL', status);
  return (r?.p ?? 0) + 1;
}

/** Which of these are on your board already, word for word. */
export async function questionsAsked(texts: string[]): Promise<Map<string, string>> {
  if (!texts.length) return new Map();
  const rows = await (await userDb()).getAllAsync<{ id: string; text: string }>(`SELECT id, text FROM questions WHERE deleted_at IS NULL AND text IN (${texts.map(() => '?').join(',')})`, ...texts.map((t) => t.trim()));
  return new Map(rows.map((r) => [r.text, r.id]));
}

export async function createQuestion(input: { text: string; anchors: Anchor[]; status?: QuestionStatus; source?: Source }): Promise<string> {
  const db = await userDb();
  const now = Date.now();
  const id = ulid(now);
  const status = input.status ?? 'inbox';
  const [a, z] = span(input.anchors);
  await db.runAsync(
    'INSERT INTO questions (id, text, status, anchors, anchor_start, anchor_end, position, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    id, input.text.trim(), status, JSON.stringify(input.anchors), a, z, await nextPosition(status), JSON.stringify(input.source ?? { kind: 'user' }), now, now,
  );
  bump('questions');
  return id;
}

export async function updateQuestion(id: string, patch: { text?: string; anchors?: Anchor[] }): Promise<void> {
  const db = await userDb();
  const now = Date.now();
  if (patch.text !== undefined) await db.runAsync('UPDATE questions SET text = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', patch.text.trim(), now, id);
  if (patch.anchors) {
    const [a, z] = span(patch.anchors);
    await db.runAsync('UPDATE questions SET anchors = ?, anchor_start = ?, anchor_end = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', JSON.stringify(patch.anchors), a, z, now, id);
  }
  bump('questions');
}

/** Move between columns. Moving back to Inbox clears who was researching; un-answering keeps the answer for reference until a new one. */
export async function moveQuestion(id: string, status: QuestionStatus): Promise<void> {
  const db = await userDb();
  const now = Date.now();
  await db.runAsync(
    `UPDATE questions SET status = ?, position = ?, researching_by = CASE WHEN ? = 'inbox' THEN NULL ELSE researching_by END, updated_at = MAX(?, updated_at + 1) WHERE id = ?`,
    status, await nextPosition(status), status, now, id,
  );
  bump('questions');
}

/** The user's own answer (agents answer through the gateway). */
export async function answerQuestion(id: string, input: { body_md: string; refs: Anchor[]; sources?: string[]; by?: Source; alsoAsNote?: boolean }): Promise<void> {
  const db = await userDb();
  const now = Date.now();
  const answer: QuestionAnswer = {
    body_md: input.body_md.trim(),
    refs: input.refs,
    sources: input.sources ?? [],
    answered_by: input.by ?? { kind: 'user' },
    answered_at: now,
    research_id: null,
  };
  await db.runAsync(`UPDATE questions SET status = 'answered', answer = ?, position = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?`, JSON.stringify(answer), await nextPosition('answered'), now, id);
  if (input.alsoAsNote) {
    const q = await getQuestion(id);
    await saveNote({ title: q?.text.slice(0, 120) ?? null, body_md: answer.body_md, type: 'conclusion', anchors: input.refs.length ? input.refs : (q?.anchors ?? []), agent_visible: await notesStartVisible(), question_id: id });
  }
  bump('questions');
}

/**
 * Keeps an answer from a talk, with the question it's to. `question` is the one on
 * the board the talk began with. Kept already, from here or from another app, it
 * isn't kept again: `already`. One that has another answer keeps that.
 */
export async function keepAnswer(a: { question?: string | null; text: string; anchors: Anchor[]; body_md: string; by: Source }): Promise<{ id: string; already: boolean }> {
  const [began, body] = [a.question ? await getQuestion(a.question) : null, a.body_md.trim()];
  const text = began?.text ?? a.text.trim();
  const rows = await (await userDb()).getAllAsync<{ id: string; answer: string }>('SELECT id, answer FROM questions WHERE deleted_at IS NULL AND answer IS NOT NULL AND text IN (?, ?)', text, a.text.trim());
  const there = rows.find((r) => (JSON.parse(r.answer) as QuestionAnswer).body_md === body);
  if (there) return { id: there.id, already: true };
  const id = began && !began.answer ? began.id : await createQuestion({ text: a.text, anchors: a.anchors });
  await answerQuestion(id, { body_md: body, refs: a.anchors, by: a.by });
  return { id, already: false };
}

export async function deleteQuestion(id: string): Promise<void> {
  const now = Date.now();
  await (await userDb()).runAsync('UPDATE questions SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', now, now, id);
  bump('questions');
}

export async function openQuestionsForRange(start: number, end: number): Promise<number> {
  const r = await (await userDb()).getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM questions WHERE deleted_at IS NULL AND status != 'answered' AND anchor_start <= ? AND anchor_end >= ?`,
    end,
    start,
  );
  return r?.n ?? 0;
}
