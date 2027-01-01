/**
 * What goes with a reading plan on this device: the guide an agent put around
 * it, and what you've written along the way. The guide is the agent's, and you
 * can take it out. What you write is a note like any other: it's in your
 * journal, has its own switch for agents, and stays when the plan is gone.
 */
import { askKey, quizKey, readGuide, type Guide, type NoteType, type Plan, type QuizAnswer, type QuizQuestion, type Source } from '@bible-cli/api-schema';
import { bump } from './host.ts';
import { unitsOn, type Written } from './plans.ts';
import { deleteNote, getNote, saveNote, transaction, userDb } from './shelf.ts';
import { ulid } from './ulid.ts';

export interface PlanGuide {
  guide: Guide;
  /** the agent that last added to it */
  by: string;
}
type Row = { id: string; body: string; source: string };
const toGuide = (r: Row): PlanGuide | null => {
  const guide = readGuide(JSON.parse(r.body));
  const source = JSON.parse(r.source) as Source;
  return guide && { guide, by: source.kind === 'agent' ? source.display_name : '' };
};

export async function getGuide(planId: string): Promise<PlanGuide | null> {
  const r = await (await userDb()).getFirstAsync<Row>('SELECT id, body, source FROM guides WHERE id = ? AND deleted_at IS NULL', planId);
  return r && toGuide(r);
}

/** By plan, for a list of them. */
export async function allGuides(): Promise<Map<string, PlanGuide>> {
  const rows = await (await userDb()).getAllAsync<Row>('SELECT id, body, source FROM guides WHERE deleted_at IS NULL');
  return new Map(rows.flatMap((r) => {
    const g = toGuide(r);
    return g ? [[r.id, g] as const] : [];
  }));
}

/** Takes out what agents put around a plan. The plan stays, and so does everything you wrote. */
export async function removeGuide(planId: string): Promise<void> {
  const now = Date.now();
  await (await userDb()).runAsync('UPDATE guides SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ? AND deleted_at IS NULL', now, now, planId);
  bump('plans');
}

const NOTE_FOR: Record<Written['type'], NoteType> = { question: 'observation', reflect: 'journal', pray: 'prayer' };
export const PEOPLE_TITLE = 'People I’m praying for';

/** The lists of people that have become yours, so the agent's names don't come back once you've emptied one. */
export async function listsStarted(planId: string): Promise<Set<string>> {
  const rows = await (await userDb()).getAllAsync<{ plan_ask: string }>('SELECT DISTINCT plan_ask FROM notes WHERE plan_id = ? AND plan_day IS NULL AND plan_ask IS NOT NULL', planId);
  return new Set(rows.map((r) => r.plan_ask));
}

/**
 * Keeps what you wrote for one part of a plan: a note the first time, the same
 * note after that, and gone when there's nothing left of it. One with a recording
 * can be without words. Returns its id.
 */
export async function writeForPlan(plan: Pick<Plan, 'id' | 'pace' | 'units'>, ask: Written, w: { id: string | null; day: number | null; text: string; visible: boolean; spoken?: boolean }): Promise<string | null> {
  const text = w.text.trim();
  const mine = w.id ? await getNote(w.id) : null;
  if (!text && !w.spoken && !mine?.spoken) {
    if (mine) await deleteNote(mine.id);
    return null;
  }
  // a title or a passage you've changed in the journal stays changed
  if (mine) return saveNote({ id: mine.id, title: mine.title, body_md: text, type: mine.type, anchors: mine.anchors, agent_visible: w.visible });
  return saveNote({
    title: w.day === null ? PEOPLE_TITLE : ask.text.length > 120 ? `${ask.text.slice(0, 119).trimEnd()}…` : ask.text,
    body_md: text,
    type: NOTE_FOR[ask.type],
    anchors: w.day === null ? [] : unitsOn(plan, w.day).map(({ start, end }) => ({ start, end })),
    agent_visible: w.visible,
    plan: { id: plan.id, day: w.day, ask: askKey(ask) },
    spoken: w.spoken,
  });
}

// ---------------------------------------------------------------- quizzes

type AnswerRow = Omit<QuizAnswer, 'agent_visible'> & { agent_visible: number };

/** How you did on a plan's multiple-choice questions, the last time you took each. */
export async function answersFor(planId: string): Promise<QuizAnswer[]> {
  // two devices may each have answered one: the later answer is the one that counts
  const rows = await (await userDb()).getAllAsync<AnswerRow>('SELECT * FROM quiz_answers WHERE deleted_at IS NULL AND plan_id = ? ORDER BY updated_at DESC, id DESC', planId);
  const seen = new Set<string>();
  return rows.filter((r) => !seen.has(`${r.plan_day}|${r.question}`) && seen.add(`${r.plan_day}|${r.question}`)).map((r) => ({ ...r, agent_visible: r.agent_visible === 1 }));
}
export const answerTo = (answers: readonly QuizAnswer[], day: number, q: QuizQuestion): QuizAnswer | null => answers.find((a) => a.plan_day === day && a.question === quizKey(q)) ?? null;

export async function saveAnswer(planId: string, day: number, q: QuizQuestion, picked: string, visible: boolean): Promise<void> {
  const now = Date.now();
  const correct = picked === q.right ? 1 : 0;
  await transaction(async (db) => {
    const had = await db.getFirstAsync<{ id: string }>('SELECT id FROM quiz_answers WHERE deleted_at IS NULL AND plan_id = ? AND plan_day = ? AND question = ? ORDER BY updated_at DESC, id DESC LIMIT 1', planId, day, quizKey(q));
    if (had) await db.runAsync('UPDATE quiz_answers SET picked = ?, correct = ?, tries = tries + 1, agent_visible = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', picked, correct, visible ? 1 : 0, now, had.id);
    else
      await db.runAsync('INSERT INTO quiz_answers (id, plan_id, plan_day, question, picked, correct, tries, agent_visible, created_at, updated_at) VALUES (?,?,?,?,?,?,1,?,?,?)', ulid(now), planId, day, quizKey(q), picked, correct, visible ? 1 : 0, now, now);
  });
  bump('plans');
}

/** Lets agents see how you did on one day's quizzes, or not. */
export async function setAnswersVisible(planId: string, day: number, visible: boolean): Promise<void> {
  await (await userDb()).runAsync('UPDATE quiz_answers SET agent_visible = ?, updated_at = MAX(?, updated_at + 1) WHERE deleted_at IS NULL AND plan_id = ? AND plan_day = ?', visible ? 1 : 0, Date.now(), planId, day);
  bump('plans');
}
