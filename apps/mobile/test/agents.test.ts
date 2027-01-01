import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Change, StudyRecord } from '@bible-cli/api-schema';
import { applyChanges } from '@/data/user';
import { readBackup, restoreBackup } from '@/data/backup';
import { answerQuestion, createQuestion, deleteQuestion, getQuestion, moveQuestion, updateQuestion } from '@/data/questions';
import { batches, collectStudy, collectTakedowns } from '@/data/user';
import * as user from '@/data/user';
import { providerNamed, PROVIDERS } from '@bible-cli/study/providers';

vi.mock('@/data/packs', () => ({ TRANSLATIONS: ['BSB', 'KJV', 'WEB', 'ASV'], isInstalled: () => true }));

const T = 1_790_000_000_000;
const JOHN = 43_015_000;
const claude = { kind: 'agent' as const, agent_id: 'agt_1', display_name: 'Claude' };
const id = (n: number) => `01HZZZZZZZZZZZZZZZZZZZZZ${String(n).padStart(2, '0')}`;
const anchors = [{ start: JOHN + 4, end: JOHN + 5 }];
const note = (n: number, more = {}): Change => ({ rev: n, type: 'note', id: id(n), gone: false, note: { id: id(n), source: claude, created_at: T, title: 'Abide', body_md: 'μένω runs through the chapter', type: 'observation', anchors, ...more } });
const research = (n: number): Change => ({
  rev: n, type: 'research', id: id(n), gone: false,
  research: { id: id(n), source: claude, created_at: T, title: 'The vine', summary: null, body_md: 'OBSERVED: ten times', anchors, tags: ['vine'], method: null, conversation_url: null, question_id: null },
});
const gone = (type: Change['type'], n: number) => ({ rev: 99, type, id: id(n), gone: true }) as Change;
const sent = (rs: StudyRecord[], type: string) => rs.filter((r) => r.type === type).map((r) => ({ id: r.id, data: r.data, ...(r.deleted ? { deleted: true } : {}) }));

beforeEach(() => user.deleteAllLocalData());

describe('what agents save lands in the journal', () => {
  it('files a note, research and a plan, and says they’re new', async () => {
    const news = await applyChanges([note(1), research(2), { rev: 3, type: 'plan', id: id(3), gone: false, plan: { id: id(3), source: claude, created_at: T, name: 'Farewell', scope: 'John 13-17', pace: 1, start_date: '' } }]);
    expect(news.map((n) => [n.kind, n.title, n.agent])).toEqual([['note', 'Abide', 'Claude'], ['research', 'The vine', 'Claude'], ['plan', 'Farewell', 'Claude']]);
    expect(await user.getNote(id(1))).toMatchObject({ title: 'Abide', agent_visible: true, source: claude, anchors });
    expect((await user.listResearch())[0]).toMatchObject({ title: 'The vine', tags: ['vine'], agent_visible: true });
    const plan = (await user.listPlans())[0]!;
    expect(plan.units).toHaveLength(5);
    expect(plan.start_date).toMatch(/^\d{4}-\d\d-\d\d$/);
  });

  it('files what you wrote yourself, on a page in an agent’s chat, as yours', async () => {
    const yours = { source: { ...claude, yours: true as const } };
    // you know you wrote it, so it isn't news
    expect(await applyChanges([note(1, yours), note(2)])).toMatchObject([{ id: id(2) }]);
    expect((await user.getNote(id(1)))!.source).toEqual({ kind: 'user' });
    const file = JSON.stringify(await user.exportAll());
    // the gateway has it already, so it's only told when it goes
    expect(sent(await collectStudy(1), 'note')).toEqual([]);
    await user.deleteNote(id(1));
    expect(sent(await collectStudy(1), 'note')).toEqual([{ id: id(1), data: null, deleted: true }]);
    // and it's still yours when it comes back from a backup
    await user.deleteAllLocalData();
    await restoreBackup(readBackup(file));
    expect((await user.getNote(id(1)))!.source).toEqual({ kind: 'user' });
  });

  it('says nothing the second time', async () => {
    await applyChanges([note(1)]);
    expect(await applyChanges([note(1)])).toEqual([]);
    expect(await user.listNotes()).toHaveLength(1);
  });

  it('never writes over a note you’ve edited, or brings back one you deleted', async () => {
    await applyChanges([note(1), note(2)]);
    await user.saveNote({ id: id(1), body_md: 'Mine now', type: 'observation', anchors, agent_visible: true });
    await user.deleteNote(id(2));
    await applyChanges([note(1), note(2)]);
    expect((await user.getNote(id(1)))?.body_md).toBe('Mine now');
    expect(await user.getNote(id(2))).toBeNull();
  });

  it('takes away what was undone', async () => {
    await applyChanges([note(1), research(2)]);
    await applyChanges([gone('note', 1), gone('research', 2)]);
    expect(await user.listNotes()).toEqual([]);
    expect(await user.listResearch()).toEqual([]);
  });

  it('skips a plan whose passage it can’t read, and keeps the rest', async () => {
    const odd: Change = { rev: 1, type: 'plan', id: id(1), gone: false, plan: { id: id(1), source: claude, created_at: T, name: 'Odd', scope: 'Hezekiah 4', pace: 1, start_date: '' } };
    expect(await applyChanges([odd, note(2)])).toHaveLength(1);
    expect(await user.listPlans()).toEqual([]);
  });

  it('answers your question, unless you’ve touched it since', async () => {
    const qid = await createQuestion({ text: 'What does abide mean?', anchors });
    const q = (await getQuestion(qid))!;
    const answer = { body_md: 'To stay.', refs: anchors, sources: [], answered_by: claude, answered_at: T, research_id: null };
    const change = (updated_at: number): Change => ({ rev: 1, type: 'question', id: qid, gone: false, question: { id: qid, text: q.text, status: 'answered', anchors, researching_by: claude, answer, position: 1, source: { kind: 'user' }, created_at: q.created_at, updated_at } });
    expect(await applyChanges([change(q.updated_at + 60_000)])).toMatchObject([{ kind: 'answer', agent: 'Claude' }]);
    expect(await getQuestion(qid)).toMatchObject({ status: 'answered', answer: { body_md: 'To stay.' } });
    // the gateway's clock is a minute ahead here, and an edit made now still counts as later
    await moveQuestion(qid, 'inbox');
    expect((await getQuestion(qid))!.updated_at).toBeGreaterThan(q.updated_at + 60_000);
    expect(await applyChanges([change(q.updated_at + 60_000)])).toEqual([]);
    expect((await getQuestion(qid))!.status).toBe('inbox');
  });

  it('keeps your edit to a question and still brings the answer you hadn’t seen', async () => {
    const qid = await createQuestion({ text: 'What does abide mean?', anchors });
    const q = (await getQuestion(qid))!;
    const answer = { body_md: 'To stay.', refs: anchors, sources: [], answered_by: claude, answered_at: q.updated_at + 1, research_id: null };
    const older = (more: object): Change => ({ rev: 1, type: 'question', id: qid, gone: false, question: { id: qid, text: q.text, status: 'answered', anchors, researching_by: claude, answer, position: 1, source: { kind: 'user' }, created_at: q.created_at, updated_at: q.updated_at + 1, ...more } });
    await updateQuestion(qid, { text: 'What does “abide” mean here?' });
    await updateQuestion(qid, { text: 'What does “abide” mean in John 15?' });
    const mine = (await getQuestion(qid))!;
    // an older copy with no answer changes nothing
    expect(await applyChanges([older({ status: 'researching', answer: null })])).toEqual([]);
    expect(await applyChanges([older({})])).toMatchObject([{ kind: 'answer', agent: 'Claude' }]);
    const now = (await getQuestion(qid))!;
    expect(now).toMatchObject({ text: 'What does “abide” mean in John 15?', status: 'answered', answer: { body_md: 'To stay.' } });
    // newer than what the gateway has, so it goes up as answered
    expect(now.updated_at).toBeGreaterThan(mine.updated_at);
    // once seen, putting it back in the inbox is final
    await moveQuestion(qid, 'inbox');
    expect(await applyChanges([older({})])).toEqual([]);
    expect((await getQuestion(qid))!.status).toBe('inbox');
  });

  it('never puts an agent’s answer over one you wrote after it', async () => {
    const qid = await createQuestion({ text: 'Mine', anchors });
    const q = (await getQuestion(qid))!;
    await answerQuestion(qid, { body_md: 'My own answer', refs: [] });
    const answer = { body_md: 'Theirs', refs: anchors, sources: [], answered_by: claude, answered_at: q.updated_at - 5, research_id: null };
    expect(await applyChanges([{ rev: 1, type: 'question', id: qid, gone: false, question: { id: qid, text: q.text, status: 'answered', anchors, researching_by: null, answer, position: 1, source: { kind: 'user' }, created_at: q.created_at, updated_at: q.updated_at } }])).toEqual([]);
    expect((await getQuestion(qid))!.answer!.body_md).toBe('My own answer');
  });
});

describe('what an agent puts with a plan', () => {
  const plan: Change = { rev: 1, type: 'plan', id: id(3), gone: false, plan: { id: id(3), source: claude, created_at: T, name: 'Farewell', scope: 'John 13-17', pace: 1, start_date: '' } };
  const guide = (rev: number, at: number, about: string, from = claude): Change => ({ rev, type: 'guide', id: id(3), gone: false, guide: { id: id(3), guide: { about, after: [{ type: 'question', text: 'What stays with you?' }] }, source: from, created_at: T, at } });

  it('is one piece of news with a plan it just made, and its own when it comes later', async () => {
    expect((await applyChanges([plan, guide(2, T, 'His last evening.')])).map((n) => n.kind)).toEqual(['plan']);
    expect((await user.getGuide(id(3)))?.guide.about).toBe('His last evening.');
    const later = await applyChanges([guide(3, T + 5, 'His last evening with them.', { ...claude, display_name: 'ChatGPT' })]);
    expect(later).toMatchObject([{ kind: 'guide', id: id(3), title: 'Farewell', agent: 'ChatGPT' }]);
    expect(await user.getGuide(id(3))).toMatchObject({ by: 'ChatGPT', guide: { about: 'His last evening with them.' } });
    // heard again, or an older one late
    expect(await applyChanges([guide(3, T + 5, 'again'), guide(2, T, 'old')])).toEqual([]);
  });

  it('stays out once you’ve taken it out, until the agent adds something new', async () => {
    await applyChanges([plan, guide(2, T, 'One')]);
    await user.removeGuide(id(3));
    expect(await collectTakedowns(0)).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'guide', id: id(3), deleted: true })]));
    await applyChanges([guide(2, T, 'One')]);
    expect(await user.getGuide(id(3))).toBeNull();
    await applyChanges([guide(4, T + 9, 'Two')]);
    expect((await user.getGuide(id(3)))?.guide.about).toBe('Two');
  });

  it('goes with the plan, and leaves what you wrote', async () => {
    await applyChanges([plan, guide(2, T, 'One')]);
    const ask = { type: 'question', text: 'What stays with you?' } as const;
    const p = (await user.getPlan(id(3)))!;
    const mine = await user.writeForPlan(p, ask, { id: null, day: 2, text: 'He washed their feet', visible: true });
    expect(await user.getNote(mine!)).toMatchObject({ type: 'observation', title: 'What stays with you?', plan_id: id(3), plan_day: 2, anchors: [{ start: 43_014_000, end: 43_014_999 }] });
    // the same note as you go on, and none once it's empty
    expect(await user.writeForPlan(p, ask, { id: mine, day: 2, text: 'He washed their feet. All of them.', visible: true })).toBe(mine);
    await user.deletePlan(id(3));
    expect(await user.getGuide(id(3))).toBeNull();
    expect((await user.getNote(mine!))?.body_md).toBe('He washed their feet. All of them.');
    expect(await user.writeForPlan(p, ask, { id: mine, day: 2, text: '  ', visible: true })).toBeNull();
    expect(await user.listNotes()).toEqual([]);
  });

  it('starts a list of people that’s yours from then on, even an empty one', async () => {
    await applyChanges([plan]);
    const ask = { type: 'pray', text: 'Pray for them', people: ['Mom', 'Daniel'] } as const;
    const p = (await user.getPlan(id(3)))!;
    const ours = { ...ask, people: [...ask.people] };
    expect((await user.listsStarted(p.id)).size).toBe(0);
    const list = await user.writeForPlan(p, ours, { id: null, day: null, text: '- Mom\n2. Ruth\n\nMom', visible: false });
    const note = (await user.getNote(list!))!;
    expect(note).toMatchObject({ title: user.PEOPLE_TITLE, type: 'prayer', agent_visible: false, plan_day: null, anchors: [] });
    expect(user.peopleIn(note)).toEqual(['Mom', 'Ruth']);
    await user.writeForPlan(p, ours, { id: list, day: null, text: '', visible: false });
    expect(await user.notesForPlan(p.id)).toEqual([]);
    expect((await user.listsStarted(p.id)).size).toBe(1);
  });
});

describe('what goes up for agents to read', () => {
  const save = (body_md: string, agent_visible = true) => user.saveNote({ body_md, type: 'journal', anchors, agent_visible });

  it('never holds the words of a hidden note', async () => {
    await save('open');
    await save('a private prayer', false);
    for (const since of [null, 0]) expect(JSON.stringify(await collectStudy(since))).not.toContain('private prayer');
  });

  it('leaves hidden and deleted things out the first time, and takes them down after that', async () => {
    const a = await save('one');
    const b = await save('two');
    await user.setNoteVisible(a, false);
    await user.deleteNote(b);
    expect(sent(await collectStudy(null), 'note')).toEqual([]);
    expect(sent(await collectStudy(0), 'note')).toEqual(expect.arrayContaining([{ id: a, data: null }, { id: b, data: null, deleted: true }]));
  });

  it('takes down an agent’s own work even the first time, because the gateway already has it', async () => {
    await applyChanges([note(1), research(2), note(3)]);
    await user.deleteNote(id(1));
    await user.setResearchVisible(id(2), false);
    const up = await collectStudy(null);
    expect(sent(up, 'note')).toEqual(expect.arrayContaining([{ id: id(1), data: null, deleted: true }]));
    expect(sent(up, 'research')).toEqual([{ id: id(2), data: null }]);
  });

  it('takes down an agent’s work without consent, and sends nothing else', async () => {
    const mine = await save('one of mine');
    await user.deleteNote(mine);
    await save('a private prayer', false);
    await applyChanges([note(1), research(2), note(3), { rev: 4, type: 'question', id: id(4), gone: false, question: { id: id(4), text: 'Asked by an agent', status: 'inbox', anchors, researching_by: null, answer: null, position: 1, source: claude, created_at: T, updated_at: T } }]);
    expect(await collectTakedowns(0)).toEqual([]);
    await user.deleteNote(id(1));
    await user.setResearchVisible(id(2), false);
    await deleteQuestion(id(4));
    expect((await collectTakedowns(0)).map(({ updated_at: _, ...r }) => r)).toEqual([
      { type: 'note', id: id(1), data: null, deleted: true },
      { type: 'research', id: id(2), data: null },
      { type: 'question', id: id(4), data: null, deleted: true },
    ]);
    expect(await collectTakedowns(Date.now() + 1000)).toEqual([]);
  });

  it('sends only what changed since', async () => {
    await save('old');
    await new Promise((r) => setTimeout(r, 5));
    const mark = Date.now();
    const b = await save('new');
    expect(sent(await collectStudy(mark), 'note').map((r) => r.id)).toEqual([b]);
  });

  it('doesn’t echo what an agent saved, until you edit or hide it', async () => {
    await applyChanges([note(1), research(2)]);
    expect((await collectStudy(1)).filter((r) => r.type !== 'legend')).toEqual([]);
    await user.setResearchVisible(id(2), false);
    await user.saveNote({ id: id(1), title: 'Abide', body_md: 'Edited', type: 'observation', anchors, agent_visible: true });
    const up = await collectStudy(1);
    expect(sent(up, 'research')).toEqual([{ id: id(2), data: null }]);
    expect(sent(up, 'note')[0]!.data).toMatchObject({ body_md: 'Edited' });
  });

  it('sends your own answers and leaves agents’ to the gateway', async () => {
    const a = await createQuestion({ text: 'Mine', anchors });
    await answerQuestion(a, { body_md: 'I think so', refs: [] });
    const b = await createQuestion({ text: 'Theirs', anchors });
    await answerQuestion(b, { body_md: 'Claude thinks so', refs: [], by: claude });
    await updateQuestion(b, { text: 'Theirs?' });
    const qs = sent(await collectStudy(null), 'question');
    expect(qs.find((q) => q.id === a)!.data).toMatchObject({ answer: { body_md: 'I think so' } });
    expect(qs.find((q) => q.id === b)!.data).not.toHaveProperty('answer');
  });

  it('includes what your colors mean', async () => {
    await user.changeKind('sage', { label: 'Hope' });
    expect(sent(await collectStudy(null), 'legend')[0]!.data).toMatchObject({ entries: expect.arrayContaining([{ key: 'sage', label: 'Hope', page: 58, shade: 1, hidden: false }]) });
  });

  it('splits long sends by count and by size', () => {
    const r = (n: number, chars = 1): StudyRecord => ({ type: 'note', id: id(n), updated_at: T, data: { body_md: 'x'.repeat(chars) } });
    expect(batches(Array.from({ length: 250 }, (_, i) => r(i))).map((b) => b.length)).toEqual([100, 100, 50]);
    expect(batches([r(1, 300_000), r(2, 300_000), r(3)]).map((b) => b.length)).toEqual([1, 2]);
  });
});

describe('research in a backup', () => {
  it('comes back as it was, and stays hidden if it was', async () => {
    await applyChanges([research(1), research(2)]);
    await user.setResearchVisible(id(2), false);
    const file = JSON.stringify(await user.exportAll());
    await user.deleteAllLocalData();
    expect(await restoreBackup(readBackup(file))).toMatchObject({ research: 2 });
    const back = await user.listResearch();
    expect(back.find((r) => r.id === id(1))).toMatchObject({ title: 'The vine', source: claude, agent_visible: true });
    expect(back.find((r) => r.id === id(2))!.agent_visible).toBe(false);
  });
  it('drops a link that isn’t a web address', () => {
    const row = { id: id(1), title: 'x', body_md: 'y', conversation_url: 'javascript:alert(1)', created_at: T, updated_at: T };
    expect(readBackup(JSON.stringify({ format: 'bible-cli-export', version: 1, research: [row] })).research[0]!.conversation_url).toBeNull();
  });
});

describe('knowing an app by its name', () => {
  it.each([
    ['Claude', 'claude'], ['Claude Code (plugin)', 'claudecode'], ['claude-code', 'claudecode'], ['ChatGPT', 'chatgpt'], ['Codex', 'codex'],
    ['Grok Bot', 'grokbot'], ['Grok', 'grok'], ['Hermes Agent', 'hermes'], ['Visual Studio Code', 'vscode'], ['Google Gemini', 'gemini'],
  ])('%s', (name, want) => expect(providerNamed(name)?.id).toBe(want));
  it('leaves strangers alone', () => {
    for (const n of ['My Script', 'Grokking Tools', '', null]) expect(providerNamed(n)).toBeNull();
  });
  it('puts the address it was given into every app’s steps', () => {
    const server = 'https://example.test/mcp';
    for (const p of PROVIDERS) {
      const steps = JSON.stringify(p.steps(server));
      expect(steps.includes(server) || steps.includes(encodeURIComponent(server)), p.name).toBe(true);
    }
  });
});
