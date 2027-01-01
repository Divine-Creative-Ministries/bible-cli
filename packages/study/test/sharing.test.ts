import { beforeEach, describe, expect, it, vi } from 'vitest';

type Study = typeof import('../src/index.ts');
/** Somebody's device, with nothing on it yet. */
async function device(): Promise<Study> {
  vi.resetModules();
  const study = await import('../src/index.ts');
  const { nodeHost } = await import('../src/node.ts');
  study.setHost(nodeHost(':memory:'));
  return study;
}
const JOHN = [{ start: 43015004, end: 43015005 }];
const NOW = Date.UTC(2026, 11, 26, 18);
const CREDIT = '*Shared with me December 26, 2026*';
/** The whole way: copied, locked, opened and kept on another device. */
async function send(a: Study, b: Study, kind: 'note' | 'report' | 'plan' | 'question', id: string, visible = true) {
  const key = a.newKey();
  const shared = b.openShared(key, a.lockShared(key, (await a.copyToShare(kind, id, 'KJV', NOW))!))!;
  return { shared, kept: await b.keepShared('link1', shared, visible, NOW) };
}

let mine: Study;
let theirs: Study;
beforeEach(async () => {
  mine = await device();
  theirs = await device();
});

describe('sharing a note', () => {
  it('sends the words and the passage, and nothing about where they were kept', async () => {
    const id = await mine.saveNote({ title: 'Abide', body_md: 'Remaining comes *before* fruit.', type: 'sermon', anchors: JOHN, agent_visible: false, question_id: 'qst_1', plan: { id: 'pln_1', day: 3, ask: 'x' }, report: { id: 'rsc_1', quote: 'The vine is the source.' } });
    const { shared, kept } = await send(mine, theirs, 'note', id, false);
    expect(shared).toEqual({ kind: 'note', at: NOW, by: null, translation: 'KJV', title: 'Abide', body_md: 'Remaining comes *before* fruit.', type: 'sermon', anchors: JOHN, quote: 'The vine is the source.' });
    expect(await theirs.getNote(kept.id)).toMatchObject({ title: 'Abide', body_md: `> The vine is the source.\n\nRemaining comes *before* fruit.\n\n${CREDIT}`, type: 'sermon', anchors: JOHN, agent_visible: false, question_id: null, plan_id: null, research_id: null, source: { kind: 'user' } });
  });

  it('has nothing to send when it’s gone, or it’s a recording nobody has written down yet', async () => {
    const id = await mine.saveNote({ title: null, body_md: '', type: 'prayer', anchors: [], agent_visible: true, spoken: true });
    expect(await mine.copyToShare('note', id, 'BSB')).toBeNull();
    expect(await mine.copyToShare('note', 'nope', 'BSB')).toBeNull();
    expect(await mine.copyToShare('report', 'nope', 'BSB')).toBeNull();
    expect(await mine.copyToShare('plan', 'nope', 'BSB')).toBeNull();
    expect(await mine.copyToShare('question', 'nope', 'BSB')).toBeNull();
  });

  it('is kept once, however often it’s saved, and again after it was deleted', async () => {
    const id = await mine.saveNote({ title: 'Abide', body_md: 'x', type: 'journal', anchors: [], agent_visible: true });
    const { shared, kept } = await send(mine, theirs, 'note', id);
    expect(await theirs.keepShared('link1', shared, true)).toEqual(kept);
    expect(await theirs.listNotes()).toHaveLength(1);
    await theirs.deleteNote(kept.id);
    expect(await theirs.keptFrom('link1')).toBeNull();
    expect(await theirs.keepShared('link1', shared, true)).not.toEqual(kept);
  });
});

describe('sharing a plan', () => {
  it('starts at the first day for them, and leaves out the people you pray for', async () => {
    const id = await mine.createPlan({ name: 'Comfort', scope: 'Isaiah 40-55', pace: 2, start_date: '2026-11-01' });
    await mine.advancePlan(id, 2);
    await mine.applyChanges([{ rev: 1, type: 'guide', id, guide: { id, at: NOW, created_at: NOW, source: { kind: 'agent', agent_id: 'agt_1', display_name: 'Claude' }, guide: { about: 'Slowly.', after: [{ type: 'pray', text: 'Pray for these people.', people: ['Ruth', 'Ben'] }], days: [{ day: 1, title: 'Comfort', after: [{ type: 'pray', text: 'And these.', people: ['Naomi'] }] }] } } }] as never);
    expect((await mine.getGuide(id))!.guide.after![0]).toMatchObject({ people: ['Ruth', 'Ben'] });
    const { shared, kept } = await send(mine, theirs, 'plan', id);
    expect(JSON.stringify(shared)).not.toMatch(/Ruth|Ben|Naomi|cursor|start_date/);
    expect(await theirs.getPlan(kept.id)).toMatchObject({ name: 'Comfort', scope: 'Isaiah 40-55', pace: 2, cursor: 0, units: (await mine.getPlan(id))!.units });
    expect(await theirs.getGuide(kept.id)).toMatchObject({ by: 'Claude', guide: { about: 'Slowly.', days: [{ day: 1, title: 'Comfort' }] } });
  });
});

describe('sharing a report and a question', () => {
  it('keeps who made it, and never sends the conversation it came from', async () => {
    const report = { id: 'rsc_01J00000000000000000000000', title: 'To abide', summary: 'It means to stay.', body_md: 'OBSERVED: it stays.', anchors: JOHN, tags: ['private tag'], method: 'word_study', conversation_url: 'https://claude.ai/chat/secret', related: [], blocks: [{ type: 'text', text: 'It stays.' }], source: { kind: 'agent', agent_id: 'agt_1', display_name: 'Claude' }, created_at: NOW, updated_at: NOW };
    await mine.applyChanges([{ rev: 1, type: 'research', id: report.id, research: report }] as never);
    const { shared, kept } = await send(mine, theirs, 'report', report.id);
    expect(JSON.stringify(shared)).not.toMatch(/secret|private tag|agt_1/);
    expect(await theirs.getResearch(kept.id)).toMatchObject({ title: 'To abide', summary: 'It means to stay.', blocks: [{ type: 'text', text: 'It stays.' }], tags: ['shared with me'], method: 'word_study', conversation_url: null, source: { kind: 'agent', display_name: 'Claude' } });
  });

  it('brings the answer along, and says it wasn’t yours', async () => {
    const id = await mine.createQuestion({ text: 'What is the vine?', anchors: JOHN });
    const open = await send(mine, theirs, 'question', id);
    expect(await theirs.getQuestion(open.kept.id)).toMatchObject({ text: 'What is the vine?', status: 'inbox', answer: null });
    await mine.answerQuestion(id, { body_md: 'Jesus.', refs: JOHN, sources: ['John 15'] });
    const key = mine.newKey();
    const answered = theirs.openShared(key, mine.lockShared(key, (await mine.copyToShare('question', id, 'BSB', NOW))!))!;
    const kept = await theirs.keepShared('link2', answered, true, NOW);
    expect(await theirs.getQuestion(kept.id)).toMatchObject({ status: 'answered', answer: { body_md: `Jesus.\n\n${CREDIT}`, refs: JOHN, sources: ['John 15'], answered_by: { kind: 'user' } } });
  });
});

describe('what a backup holds', () => {
  it('has no keys to the links you’ve shared', async () => {
    await mine.kvSet('sharedLinks', [{ id: 'a', key: 'SECRETKEY' }]);
    expect(JSON.stringify(await mine.exportAll())).not.toContain('SECRETKEY');
  });
});
