/** One list of talks for every app on the computer, and an answer that's kept once. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nodeHost } from '../src/node.ts';

type Study = typeof import('../src/index.ts');
let s: Study;
beforeEach(async () => {
  vi.resetModules();
  s = await import('../src/index.ts');
  s.setHost(nodeHost(':memory:'));
});
const talk = (id: string, at: number, more = {}) => ({ id, title: `Talk ${id}`, agent: 'Claude', at, ...more });
const ids = async () => (await s.talksHere()).map((t) => t.id);

describe('the talks on this computer', () => {
  it('are one list, whichever app they were had in, the newest first', async () => {
    await s.keepTalks([talk('terminal', 1)]);
    await s.keepTalks([talk('desk', 3), talk('older', 2)]);
    expect(await ids()).toEqual(['desk', 'older', 'terminal']);
    await s.keepTalks([talk('terminal', 4)]);
    expect(await ids()).toEqual(['terminal', 'desk', 'older']);
    await s.forgetTalk('desk');
    expect(await ids()).toEqual(['terminal', 'older']);
  });
  it('take a new name, and lose neither who it was with nor when', async () => {
    await s.keepTalks([talk('a', 5)]);
    await s.keepTalks([talk('a', 4, { title: 'The vine', agent: '' })]);
    expect(await s.talksHere()).toEqual([{ id: 'a', title: 'The vine', agent: 'Claude', at: 5 }]);
  });
  it('aren’t the next person’s, and are there again for whoever had them', async () => {
    const [ruth, naomi] = [{ name: 'ruth@example.org', key_id: 'r' }, { name: 'naomi@example.org', key_id: 'n' }];
    await s.keepTalks([talk('hers', 1)]);
    await s.studyLeft(ruth);
    await s.settleStudy(naomi);
    expect(await ids()).toEqual([]);
    expect(await s.talksPutAway()).toEqual(['hers']);
    // the desktop app still has it, and says so
    await s.keepTalks([talk('hers', 1), talk('mine', 2)]);
    expect(await ids()).toEqual(['mine']);
    await s.studyLeft(naomi);
    await s.settleStudy(ruth);
    expect(await ids()).toEqual(['hers']);
    expect(await s.talksPutAway()).toEqual(['mine']);
  });
});

describe('keeping an answer', () => {
  const by = (agent_id: string) => ({ kind: 'agent', agent_id, display_name: 'Claude' }) as const;
  const abide = { text: 'What does abide mean?', anchors: [{ start: 43015004, end: 43015004 }], body_md: 'To stay.' };
  const answered = async () => (await s.listQuestions()).answered;

  it('keeps it once, from whichever app', async () => {
    const first = await s.keepAnswer({ ...abide, by: by('terminal') });
    expect(first.already).toBe(false);
    expect(await s.keepAnswer({ ...abide, body_md: 'To stay.\n', by: by('desktop') })).toEqual({ id: first.id, already: true });
    expect(await answered()).toMatchObject([{ text: abide.text, anchors: abide.anchors, answer: { body_md: 'To stay.', answered_by: by('terminal') } }]);
  });
  it('keeps another answer to the same question beside the first', async () => {
    await s.keepAnswer({ ...abide, by: by('terminal') });
    await s.keepAnswer({ ...abide, body_md: 'To remain.', by: by('terminal') });
    expect((await answered()).map((q) => q.answer!.body_md).sort()).toEqual(['To remain.', 'To stay.']);
  });
  it('answers the question on the board it began with, and never writes over the answer that has', async () => {
    const question = await s.createQuestion({ text: 'Abide?', anchors: [] });
    expect(await s.keepAnswer({ ...abide, question, by: by('terminal') })).toEqual({ id: question, already: false });
    expect(await s.keepAnswer({ ...abide, question, by: by('desktop') })).toEqual({ id: question, already: true });
    expect((await s.keepAnswer({ ...abide, question, body_md: 'To remain.', by: by('desktop') })).id).not.toBe(question);
    expect((await s.getQuestion(question))!.answer!.body_md).toBe('To stay.');
  });
  it('keeps it again once you’ve deleted it', async () => {
    const { id } = await s.keepAnswer({ ...abide, by: by('terminal') });
    await s.deleteQuestion(id);
    expect((await s.keepAnswer({ ...abide, by: by('terminal') })).already).toBe(false);
  });
});
