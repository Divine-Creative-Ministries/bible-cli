/** What you were writing when the window went, and what the next one makes of it. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nodeHost } from '../src/node.ts';
import type { Draft } from '../src/index.ts';

type Study = typeof import('../src/index.ts');
let s: Study;
const soon = () => vi.setSystemTime(Date.now() + 5000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
  vi.resetModules();
  s = await import('../src/index.ts');
  s.setHost(nodeHost(':memory:'));
  return () => vi.useRealTimers();
});
const note = (body_md: string, more = {}): Draft => ({ kind: 'note', note: { title: null, body_md, type: 'journal', anchors: [], agent_visible: true, folder: null, ...more }, naming: null });
const notes = async () => (await s.listNotes()).map((n) => [n.title, n.body_md]);
const john = [{ start: 43015004, end: 43015005 }];

describe('a window that went while you were writing', () => {
  it('leaves a new note, and the next window saves it once', async () => {
    await s.keepDraft('a/1', note('Abide means'));
    await s.keepDraft('a/1', note('Abide means to stay.', { title: 'Abide', anchors: john }));
    expect(await s.draftsLeft()).toEqual(['a/1']);
    expect(await notes()).toEqual([]);
    expect(await s.saveDraft('a/1')).toMatchObject({ kind: 'note', type: 'journal' });
    expect(await notes()).toEqual([['Abide', 'Abide means to stay.']]);
    expect(await s.draftsLeft()).toEqual([]);
    expect(await s.saveDraft('a/1')).toBeNull();
    expect(await notes()).toHaveLength(1);
  });

  it('leaves nothing behind for one that was saved or put away', async () => {
    await s.keepDraft('a/1', note('Never mind'));
    await s.keepDraft('a/1', null);
    expect(await s.draftsLeft()).toEqual([]);
  });

  it('makes no second note when it was saved and only the window had no time to say so', async () => {
    for (const d of [note('Abide.'), note('', { title: 'Abide' })]) {
      await s.keepDraft('a/1', d);
      soon();
      await s.keepNote((d as Extract<Draft, { kind: 'note' }>).note);
      expect(await s.saveDraft('a/1')).toBeNull();
      soon();
    }
    expect(await notes()).toHaveLength(2);
    // the same words written on another day are another note
    await s.keepDraft('b/1', note('Abide.'));
    expect(await s.saveDraft('b/1')).not.toBeNull();
  });

  it('puts your changes in the note they were to, and keeps what somebody else wrote there meanwhile', async () => {
    const id = await s.saveNote({ title: null, body_md: 'Abide.', type: 'journal', anchors: [], agent_visible: true });
    const from = { title: null, body_md: 'Abide.', type: 'journal' as const, anchors: [], agent_visible: true, folder: null };
    soon();
    await s.keepDraft('a/1', note('Abide. Stay.', { id, from }));
    await s.saveDraft('a/1');
    expect(await notes()).toEqual([[null, 'Abide. Stay.']]);
    await s.keepDraft('a/1', note('Abide. Stay. Mine.', { id, from: { ...from, body_md: 'Abide. Stay.' } }));
    soon();
    await s.saveNote({ id, title: null, body_md: 'Theirs.', type: 'journal', anchors: [], agent_visible: true });
    await s.saveDraft('a/1');
    expect((await notes()).map(([, body]) => body).sort()).toEqual(['Abide. Stay. Mine.', 'Theirs.']);
  });

  it('makes the folder it was to go in', async () => {
    await s.keepDraft('a/1', { ...(note('In a folder') as Extract<Draft, { kind: 'note' }>), naming: 'John' });
    await s.saveDraft('a/1');
    expect(await s.listFolders()).toMatchObject([{ name: 'John', notes: 1 }]);
  });

  it('puts a question on the board, or changes the one it was', async () => {
    await s.keepDraft('a/1', { kind: 'question', id: null, text: 'What is abiding?', anchors: john });
    const made = await s.saveDraft('a/1');
    expect(made?.kind).toBe('question');
    await s.keepDraft('a/2', { kind: 'question', id: made!.id, text: 'What does abiding mean?', anchors: john });
    expect(await s.saveDraft('a/2')).toEqual(made);
    expect((await s.listQuestions()).inbox.map((q) => q.text)).toEqual(['What does abiding mean?']);
    await s.keepDraft('a/3', { kind: 'question', id: null, text: 'Twice?', anchors: [] });
    soon();
    await s.createQuestion({ text: 'Twice?', anchors: [] });
    expect(await s.saveDraft('a/3')).toBeNull();
  });

  it('keeps an answer that isn’t finished with its question, and how a prayer was answered with the prayer', async () => {
    const q = await s.createQuestion({ text: 'Why?', anchors: [] });
    await s.keepDraft('a/1', { kind: 'answer', id: q, text: 'Because', anchors: john });
    expect(await s.saveDraft('a/1')).toEqual({ kind: 'answer', id: q });
    expect(await s.kvGet(s.answerWaits(q))).toEqual({ text: 'Because', anchors: john });
    expect((await s.getQuestion(q))?.status).toBe('inbox');
    const prayer = await s.saveNote({ title: null, body_md: 'For rain', type: 'prayer', anchors: [], agent_visible: false });
    await s.keepDraft('a/2', { kind: 'answered', id: prayer, on: '2027-01-01', how: 'It rained.' });
    await s.saveDraft('a/2');
    expect(await s.getNote(prayer)).toMatchObject({ answered_on: '2027-01-01', answer: 'It rained.' });
    // and nothing for what's gone since
    await s.deleteQuestion(q);
    await s.keepDraft('a/3', { kind: 'answer', id: q, text: 'Because', anchors: [] });
    expect(await s.saveDraft('a/3')).toBeNull();
  });

  it('goes where the study goes: put away with it, erased with it, and not in a copy of it', async () => {
    const q = await s.createQuestion({ text: 'Why?', anchors: [] });
    await s.keepDraft('a/1', note('Mine alone'));
    await s.kvSet(s.answerWaits(q), { text: 'Because', anchors: [] });
    expect(JSON.stringify(await s.exportAll())).not.toContain('Mine alone');
    await s.studyLeft({ name: 'ruth@example.com', key_id: 'k1' });
    await s.settleStudy({ name: 'boaz@example.com', key_id: 'k2' });
    expect(await s.draftsLeft()).toEqual([]);
    expect(await s.kvGet(s.answerWaits(q))).toBeUndefined();
    await s.studyLeft({ name: 'boaz@example.com', key_id: 'k2' });
    await s.settleStudy({ name: 'ruth@example.com', key_id: 'k1' });
    expect(await s.draftsLeft()).toEqual(['a/1']);
    expect(await s.kvGet(s.answerWaits(q))).toMatchObject({ text: 'Because' });
    await s.deleteAllLocalData();
    expect(await s.draftsLeft()).toEqual([]);
  });
});

describe('a note with only a title', () => {
  it('says what its title said, so it reaches the other devices', async () => {
    const id = await s.saveNote({ title: 'Abide', body_md: '', type: 'journal', anchors: [], agent_visible: true });
    expect(await notes()).toEqual([[null, 'Abide']]);
    const key = s.newKey();
    const sent = await s.collectSync(key);
    vi.resetModules();
    const other: Study = await import('../src/index.ts');
    other.setHost(nodeHost(':memory:'));
    await other.applySync(key, sent);
    expect((await other.listNotes()).map((n) => n.body_md)).toEqual(['Abide']);
    // one whose words were taken out, and whose title was left
    await s.saveNote({ id, title: 'Stay', body_md: ' ', type: 'journal', anchors: [], agent_visible: true });
    expect(await notes()).toEqual([[null, 'Stay']]);
  });
  it('keeps its title when it has a recording', async () => {
    await s.saveNote({ title: 'Said aloud', body_md: '', type: 'journal', anchors: [], agent_visible: true, spoken: true });
    expect(await notes()).toEqual([['Said aloud', '']]);
  });
});
