import { describe, expect, it } from 'vitest';
import { validateListQuestions, validateQuestionWrite, validateRefs, validateWrite, ValidationError } from '../src/validate.ts';

describe('validateRefs', () => {
  it('parses refs into anchors and canonical labels', () => {
    const { anchors, refs } = validateRefs(['John 15:1-11', 'ps 23']);
    expect(anchors).toEqual([
      { start: 43015001, end: 43015011 },
      { start: 19023000, end: 19023999 },
    ]);
    expect(refs).toEqual(['John 15:1–11', 'Psalms 23']);
  });

  it('rejects an unknown book with a helpful message', () => {
    expect(() => validateRefs(['Hezekiah 3:1'])).toThrow(ValidationError);
    try {
      validateRefs(['John 3:16', 'Hezekiah 3:1']);
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).toContain('refs[1]');
      expect(msg).toContain('Hezekiah');
      expect(msg).toContain('e.g. "John 15:1-11"');
    }
  });

  it('takes none at all, since not everything is about a passage', () => {
    for (const none of [undefined, null, []]) expect(validateRefs(none)).toEqual({ anchors: [], refs: [] });
  });

  it('rejects out-of-range chapters, blank and non-array refs', () => {
    expect(() => validateRefs(['John 22:1'])).toThrow(/John has 21 chapter.*got chapter 22/); // bible-core pluralizes this backwards ("21 chapter"); see README
    expect(() => validateRefs('John 3:16')).toThrow(/array/);
    expect(() => validateRefs([''])).toThrow(/non-empty/);
  });
});

describe('validateWrite', () => {
  it('accepts save_research and keeps markdown as text', () => {
    const v = validateWrite('save_research', { title: 'Abide', body_md: '# OBSERVED\n<script>x</script>', refs: ['John 15:1-11'] });
    expect(v.kind).toBe('research');
    expect(v.payload.body_md).toBe('# OBSERVED\n<script>x</script>');
  });

  it('enforces size caps and required fields', () => {
    expect(() => validateWrite('save_research', { title: 'x'.repeat(121), body_md: 'b', refs: ['Gen 1'] })).toThrow(/limit is 120/);
    expect(() => validateWrite('save_research', { title: 't', body_md: 'b'.repeat(50_001), refs: ['Gen 1'] })).toThrow(/limit is 50000/);
    expect(() => validateWrite('save_research', { title: 't', refs: ['Gen 1'] })).toThrow(/'body_md' is required/);
    expect(() => validateWrite('save_note', { title: 'hi' })).toThrow(/'text' is required/);
    expect(() => validateWrite('save_note', { text: 'hi', refs: ['Gen 1'], type: 'poem' })).toThrow(/'type' must be one of/);
  });

  it('keeps a sermon note, with or without a passage', () => {
    expect(validateWrite('save_note', { text: 'Rest is a gift.', type: 'sermon' })).toMatchObject({ anchors: [], refs: [], payload: { type: 'sermon' } });
    expect(validateWrite('save_note', { text: 'Rest is a gift.', type: 'sermon', refs: ['Heb 4:9'] }).refs).toEqual(['Hebrews 4:9']);
  });

  it('validates save_plan scope with bible-core', () => {
    const v = validateWrite('save_plan', { name: 'Comfort', scope: 'Isaiah 40-55', unit: 'chapter', pace: 1 });
    expect(v.payload.chapter_count).toBe(16);
    expect(() => validateWrite('save_plan', { name: 'x', scope: 'Hezekiah', unit: 'chapter', pace: 1 })).toThrow(/not a Bible range/);
    expect(() => validateWrite('save_plan', { name: 'x', scope: 'Romans', unit: 'chapter', pace: 0 })).toThrow(/'pace'/);
  });
});

describe('validateQuestionWrite', () => {
  it('create_question: text required (≤500), refs optional and parsed', () => {
    expect(validateQuestionWrite('create_question', { text: '  What does "abide" mean?  ' })).toEqual({
      tool: 'create_question', kind: 'question', text: 'What does "abide" mean?', anchors: [], refs: [],
    });
    const v = validateQuestionWrite('create_question', { text: 'q', refs: ['John 15:5'] });
    expect(v).toMatchObject({ anchors: [{ start: 43015005, end: 43015005 }], refs: ['John 15:5'] });
    expect(() => validateQuestionWrite('create_question', {})).toThrow(/'text' is required/);
    expect(() => validateQuestionWrite('create_question', { text: '   ' })).toThrow(/must not be empty/);
    expect(() => validateQuestionWrite('create_question', { text: 'x'.repeat(501) })).toThrow(/limit is 500/);
    expect(() => validateQuestionWrite('create_question', { text: 'q', refs: ['Hezekiah 3:1'] })).toThrow(/not a Bible reference/);
    expect(() => validateQuestionWrite('create_question', { text: 'q', refs: 'John 3:16' })).toThrow(/array/);
  });

  it('move_question: status must be a column; answered points to answer_question', () => {
    expect(validateQuestionWrite('move_question', { id: 'qst_1', status: 'researching' })).toEqual({
      tool: 'move_question', kind: 'question_move', id: 'qst_1', status: 'researching',
    });
    expect(() => validateQuestionWrite('move_question', { id: 'qst_1', status: 'answered' })).toThrow(/use answer_question/i);
    expect(() => validateQuestionWrite('move_question', { id: 'qst_1', status: 'done' })).toThrow(/one of: inbox, researching, answered/);
    expect(() => validateQuestionWrite('move_question', { id: 'qst_1' })).toThrow(/'status' is required/);
    expect(() => validateQuestionWrite('move_question', { status: 'inbox' })).toThrow(/'id' is required/);
  });

  it('answer_question: caps answer (20000) and sources (20 × 500), parses refs, save_as_research boolean', () => {
    const v = validateQuestionWrite('answer_question', {
      id: 'qst_1', answer: 'OBSERVED: …', refs: ['John 15:1-11'], sources: ['word_study G3306'], save_as_research: true,
    });
    expect(v).toMatchObject({ kind: 'question_answer', refs: ['John 15:1–11'], sources: ['word_study G3306'], saveAsResearch: true });
    expect(validateQuestionWrite('answer_question', { id: 'q', answer: 'a' })).toMatchObject({ anchors: [], sources: [], saveAsResearch: false });
    expect(() => validateQuestionWrite('answer_question', { id: 'q' })).toThrow(/'answer' is required/);
    expect(() => validateQuestionWrite('answer_question', { id: 'q', answer: 'a'.repeat(20_001) })).toThrow(/limit is 20000/);
    expect(() => validateQuestionWrite('answer_question', { id: 'q', answer: 'a', sources: Array(21).fill('s') })).toThrow(/limit is 20/);
    expect(() => validateQuestionWrite('answer_question', { id: 'q', answer: 'a', sources: ['s'.repeat(501)] })).toThrow(/longer than 500/);
    expect(() => validateQuestionWrite('answer_question', { id: 'q', answer: 'a', save_as_research: 'yes' })).toThrow(/true or false/);
    expect(() => validateQuestionWrite('save_note', {})).toThrow(ValidationError);
  });
});

describe('validateListQuestions', () => {
  it('defaults to inbox + researching, limit 50', () => {
    expect(validateListQuestions({})).toEqual({ statuses: ['inbox', 'researching'], anchor: null, limit: 50 });
    expect(validateListQuestions(undefined).statuses).toEqual(['inbox', 'researching']);
  });

  it('filters by one status and a ref; clamps limit to 100', () => {
    expect(validateListQuestions({ status: 'answered', ref: 'John 15', limit: 500 })).toEqual({
      statuses: ['answered'], anchor: { start: 43015000, end: 43015999 }, limit: 100,
    });
  });

  it('rejects bad status, ref and limit helpfully', () => {
    expect(() => validateListQuestions({ status: 'done' })).toThrow(/one of: inbox, researching, answered/);
    expect(() => validateListQuestions({ ref: 'Hezekiah 3' })).toThrow(/"Hezekiah 3" is not a Bible reference.*e\.g\. "John 15"/);
    expect(() => validateListQuestions({ limit: 0 })).toThrow(/'limit'/);
    expect(() => validateListQuestions({ limit: 2.5 })).toThrow(/'limit'/);
  });
});
