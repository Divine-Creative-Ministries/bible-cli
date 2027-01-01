import { describe, expect, it } from 'vitest';
import { besideOurs, InputError, validateAgentPatch, validateDecision, validateShare, validateStudy } from '../src/study.ts';

const NOW = 1_766_500_000_000;
const one = (r: unknown) => validateStudy({ records: [r] }, NOW)[0]!;

describe('validateStudy', () => {
  it('keeps the fields agents may read and drops the rest', () => {
    const note = one({
      type: 'note', id: '01NOTE', updated_at: NOW,
      data: { title: 'Abide', body_md: 'Remain in him.', type: 'observation', anchors: [{ start: 43015004, end: 43015005 }], created_at: NOW - 5, hidden: false, secret: 'x' },
    });
    expect(note.data).toEqual({ title: 'Abide', body_md: 'Remain in him.', type: 'observation', anchors: [{ start: 43015004, end: 43015005 }], created_at: NOW - 5 });
    expect([note.start, note.end]).toEqual([43015004, 43015005]);
  });

  it('takes a note or question about a whole chapter, as “John 15” is written', () => {
    const anchors = [{ start: 43015000, end: 43015999 }, { start: 43014000, end: 43017999 }];
    expect(one({ type: 'question', id: 'q', updated_at: NOW, data: { text: 'Why a vine?', status: 'inbox', anchors, position: 1, created_at: NOW } }).data).toMatchObject({ anchors });
    for (const end of [43015177, 43022999, 43015998]) expect(() => one({ type: 'note', id: 'n', updated_at: NOW, data: { body_md: 'x', anchors: [{ start: 43015000, end }], created_at: NOW } })).toThrow(InputError);
  });

  it('keeps which day of a plan a note was written on', () => {
    const note = (more: object) => one({ type: 'note', id: 'n', updated_at: NOW, data: { body_md: 'x', type: 'journal', anchors: [], created_at: NOW, ...more } }).data;
    expect(note({ plan_id: '01PLAN', plan_day: 3 })).toMatchObject({ plan_id: '01PLAN', plan_day: 3 });
    expect(note({ plan_id: 'a b', plan_day: 3 })).not.toHaveProperty('plan_id');
    expect(note({ plan_id: '01PLAN', plan_day: 'x' })).toMatchObject({ plan_day: null });
  });

  it('keeps what’s said of a prayer, and only of a prayer', () => {
    const sent = (more: object) => validateStudy({ records: [{ type: 'note', id: 'n1', updated_at: 5, data: { title: null, body_md: 'Rain', type: 'prayer', anchors: [], created_at: 5, folder_id: null, ...more } }] })[0]!;
    const said = { answered_on: '2026-12-09', answer: 'It rained.', prayed: ['2026-12-05', '2026-12-03', '2026-12-05', 'Tuesday', '2026-02-30'] };
    expect(sent(said).data).toMatchObject({ answered_on: '2026-12-09', answer: 'It rained.', prayed: ['2026-12-03', '2026-12-05'] });
    expect(sent(said).older).toBeUndefined();
    expect(sent({ ...said, answered_on: null }).data).toMatchObject({ answered_on: null, answer: null });
    expect(sent({ ...said, type: 'journal' }).data).not.toHaveProperty('prayed');
    expect(() => sent({ ...said, answered_on: 'Tuesday' })).toThrow('answered_on must be a date.');
    // from before there was any of it
    expect(sent({}).older).toBe(true);
    const had = { type: 'prayer', folder_id: 'f1', ...said };
    expect(besideOurs('note', { type: 'prayer', body_md: 'New' }, had)).toEqual({ type: 'prayer', body_md: 'New', ...said, folder_id: 'f1' });
    expect(besideOurs('note', { type: 'prayer', folder_id: null }, had)).toMatchObject({ folder_id: null, answered_on: '2026-12-09' });
    expect(besideOurs('note', { type: 'journal', body_md: 'New' }, had)).toEqual({ type: 'journal', body_md: 'New', folder_id: 'f1' });
  });

  it('is only ever told that what goes with a plan was taken out', () => {
    expect(one({ type: 'guide', id: 'p', updated_at: NOW, data: null, deleted: true })).toMatchObject({ type: 'guide', deleted: true });
    expect(() => one({ type: 'guide', id: 'p', updated_at: NOW, data: { about: 'x' } })).toThrow(InputError);
  });

  it('takes a record down with null, and tells hidden from deleted', () => {
    expect(one({ type: 'note', id: 'a', updated_at: NOW, data: null })).toMatchObject({ data: null, deleted: false });
    expect(one({ type: 'note', id: 'a', updated_at: NOW, data: null, deleted: true })).toMatchObject({ data: null, deleted: true });
    expect(one({ type: 'research', id: 'a', updated_at: NOW, data: { body_md: 'not stored from here' } }).data).toEqual({});
  });

  it('never trusts a clock that runs ahead', () => {
    expect(one({ type: 'highlight', id: 'h', updated_at: NOW + 86_400_000, data: { verse_start: 43003016, verse_end: 43003016, color_key: 'amber', tags: [] } }).updated_at).toBe(NOW);
  });

  it('turns a chapter read into its verse range', () => {
    expect(one({ type: 'read', id: 'r', updated_at: NOW, data: { book: 43, chapter: 15, translation: 'BSB', read_at: NOW } })).toMatchObject({ start: 43015000, end: 43015999 });
  });

  it("only takes a question's answer as the user's own", () => {
    const q = one({
      type: 'question', id: 'q', updated_at: NOW,
      data: {
        text: 'Why?', status: 'answered', anchors: [], position: 1, created_at: NOW,
        answer: { body_md: 'Because.', refs: [], answered_at: NOW, answered_by: { kind: 'agent', agent_id: 'agt_x', display_name: 'Claude' } },
      },
    });
    expect(q.data).toMatchObject({ answer: { body_md: 'Because.', answered_by: { kind: 'user' } } });
  });

  it.each([
    ['an unknown type', { type: 'password', id: 'a', updated_at: NOW, data: {} }],
    ['a bad id', { type: 'note', id: 'a b', updated_at: NOW, data: null }],
    ['no time', { type: 'note', id: 'a', data: null }],
    ['a chapter that does not exist', { type: 'read', id: 'r', updated_at: NOW, data: { book: 43, chapter: 22, translation: 'BSB', read_at: NOW } }],
    ['a color we do not have', { type: 'highlight', id: 'h', updated_at: NOW, data: { verse_start: 43003016, verse_end: 43003016, color_key: 'gold' } }],
    ['a backwards range', { type: 'highlight', id: 'h', updated_at: NOW, data: { verse_start: 43003017, verse_end: 43003016, color_key: 'amber' } }],
    ['an empty note', { type: 'note', id: 'n', updated_at: NOW, data: { body_md: ' ', anchors: [], created_at: NOW } }],
  ])('refuses %s', (_, r) => expect(() => one(r)).toThrow(InputError));

  it('refuses more than a batch', () => {
    expect(() => validateStudy({ records: Array.from({ length: 101 }, () => ({})) })).toThrow(/at most 100/);
  });
});

describe('validateShare', () => {
  const anchors = [{ start: 43015001, end: 43015011 }];
  it('needs a passage or a question', () => {
    expect(validateShare({ anchors, translation: 'BSB' })).toMatchObject({ anchors, question: null, agent_id: null });
    expect(validateShare({ anchors: [], translation: 'BSB', question: 'What is grace?' }).question).toBe('What is grace?');
    expect(() => validateShare({ anchors: [], translation: 'BSB' })).toThrow(/passage, a question/);
    expect(() => validateShare({ anchors, translation: 'NIV' })).toThrow(/translation/);
  });
});

describe('validateDecision', () => {
  const code = 'K7QF-2M9X';
  it('reads an approval with what the agent may do', () => {
    expect(validateDecision({ code, decision: 'approve', number: 47, mode: 'approval', data_access: { notes: false } })).toEqual({ code, approve: true, number: 47, mode: 'approval', dataAccess: { notes: false } });
  });
  it('never fills in a number that is missing or odd', () => {
    expect(validateDecision({ code, decision: 'approve' }).number).toBeNull();
    expect(validateDecision({ code, decision: 'approve', number: '47' }).number).toBeNull();
    expect(validateDecision({ code, decision: 'approve', number: 470 }).number).toBeNull();
  });
  it('refuses unclear decisions, modes and switches', () => {
    expect(() => validateDecision({ code, decision: 'yes' })).toThrow(InputError);
    expect(() => validateDecision({ code, decision: 'approve', mode: 'admin' })).toThrow(/mode/);
    expect(() => validateDecision({ code, decision: 'approve', data_access: { everything: true } })).toThrow(/everything/);
  });
});

describe('validateAgentPatch', () => {
  it('changes only what it was given, and cleans the name', () => {
    expect(validateAgentPatch({ name: '  My\n Claude ' })).toEqual({ name: 'My Claude' });
    expect(validateAgentPatch({ data_access: { highlights: false } })).toEqual({ data_access: { highlights: false } });
    expect(() => validateAgentPatch({ mode: 'root' })).toThrow(InputError);
  });
});
