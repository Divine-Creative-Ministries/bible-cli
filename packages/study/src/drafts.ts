/**
 * What somebody is in the middle of writing. Closing a page saves it, but a
 * window can go without closing its pages: the app quits, the browser is shut,
 * the computer stops. So it's kept here as it's written, and the next window
 * saves it, the way closing the page would have.
 *
 * It goes where the study goes: put away with it, and erased with it.
 */
import type { Anchor, NoteType } from '@bible-cli/api-schema';
import { addFolder } from './folders.ts';
import { setAnswered } from './prayers.ts';
import { createQuestion, getQuestion, updateQuestion } from './questions.ts';
import { DRAFT, getNote, keepNote, kvDrop, kvGet, kvSet, userDb, type NoteInput } from './shelf.ts';

export type Draft =
  | { kind: 'note'; note: Omit<NoteInput, 'made' | 'spoken'>; /** a folder that's made once the note is saved */ naming: string | null }
  | { kind: 'question'; id: string | null; text: string; anchors: Anchor[] }
  /** your own answer to a question, which waits with the question until it's finished */
  | { kind: 'answer'; id: string; text: string; anchors: Anchor[] }
  /** how a prayer was answered */
  | { kind: 'answered'; id: string; on: string; how: string };
/** What became of one. */
export type DraftSaved = { kind: 'note'; id: string; type: NoteType } | { kind: 'question' | 'answer' | 'answered'; id: string };

/** Where an answer waits that isn't finished. */
export const answerWaits = (question: string): string => `desktop:answer:${question}`;

/** `key` is a window's own, and one for each page it writes on. Null when it's been saved, or let go of. */
export const keepDraft = (key: string, draft: Draft | null): Promise<void> => (draft ? kvSet(DRAFT + key, { ...draft, at: Date.now() }) : kvDrop(DRAFT + key));

export async function draftsLeft(): Promise<string[]> {
  await kvGet(DRAFT);
  const rows = await (await userDb()).getAllAsync<{ key: string }>("SELECT key FROM kv WHERE key LIKE 'draft:%' ORDER BY json_extract(value, '$.at')");
  return rows.map((r) => r.key.slice(DRAFT.length));
}

/** Saves one that was left, the way closing its page would have. Null when there's nothing to save any more. */
export async function saveDraft(key: string): Promise<DraftSaved | null> {
  const d = await kvGet<Draft & { at: number }>(DRAFT + key);
  const saved = d ? await save(d) : null;
  await kvDrop(DRAFT + key);
  return saved;
}
async function save(d: Draft & { at: number }): Promise<DraftSaved | null> {
  const db = await userDb();
  if (d.kind === 'note') {
    const { note } = d;
    // it was saved, and the window went before it could say so
    if (!note.id && (await db.getFirstAsync("SELECT 1 FROM notes WHERE body_md IN (?, ?) AND created_at >= ?", note.body_md, note.title ?? note.body_md, d.at))) return null;
    const folder = d.naming?.trim() ? await addFolder(d.naming) : note.folder;
    const { id } = await keepNote({ ...note, folder });
    return { kind: 'note', id, type: note.type };
  }
  if (d.kind === 'question') {
    if (d.id && (await getQuestion(d.id))) return await updateQuestion(d.id, { text: d.text, anchors: d.anchors }), { kind: 'question', id: d.id };
    const is = await db.getFirstAsync<{ id: string }>('SELECT id FROM questions WHERE text = ? AND created_at >= ?', d.text, d.at);
    return is ? null : { kind: 'question', id: await createQuestion({ text: d.text, anchors: d.anchors }) };
  }
  if (d.kind === 'answer') {
    if (!(await getQuestion(d.id))) return null;
    await kvSet(answerWaits(d.id), { text: d.text, anchors: d.anchors });
    return { kind: 'answer', id: d.id };
  }
  const prayer = await getNote(d.id);
  if (prayer?.type !== 'prayer') return null;
  await setAnswered(d.id, { on: d.on, how: d.how });
  return { kind: 'answered', id: d.id };
}
