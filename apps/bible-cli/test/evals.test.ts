import { describe, expect, it } from 'vitest';
import { QUESTIONS, type StudyQuestion } from '../evals/questions.js';
import { marks, pointedAt, quotesIn, refsIn, score, type Call, type Study } from '../evals/score.js';
import { parseRef } from '../src/refparse/index.js';
import { eachRef } from '../src/refs.js';

const v = (b: number, c: number, n: number): number => b * 1_000_000 + c * 1000 + n;
const one = (n: number) => ({ start: n, end: n });

describe('the passages an answer names', () => {
  it('are found the way people write them', () => {
    expect(refsIn('It says so in Exodus 7:13, 22 and 8:19 (see also Psalm 106:31).')).toEqual([one(v(2, 7, 13)), one(v(2, 7, 22)), one(v(2, 8, 19)), one(v(19, 106, 31))]);
    expect(refsIn('1 Samuel 15:29, 1 John 3:24; John 15:4–10')).toEqual([one(v(9, 15, 29)), one(v(62, 3, 24)), { start: v(43, 15, 4), end: v(43, 15, 10) }]);
    expect(refsIn('Ruth 1:8, 2 Samuel 2:5, and 1 Samuel 1:19')).toEqual([one(v(8, 1, 8)), one(v(10, 2, 5)), one(v(9, 1, 19))]);
    expect(refsIn('Ruth had 2 sons-in-law, and Mark ran 14 miles')).toEqual([]);
  });
  it('and the short way', () => {
    expect(refsIn('Noah (Gen 8:1), Hannah (1 Sam 1:19), sins (Hos 8:13; 9:9; Jer. 14:10), and Ps 106:43–46')).toEqual([one(v(1, 8, 1)), one(v(9, 1, 19)), one(v(28, 8, 13)), one(v(28, 9, 9)), one(v(24, 14, 10)), { start: v(19, 106, 43), end: v(19, 106, 46) }]);
    expect(refsIn('Gen 8:1, 2Sam 2:5')).toEqual([one(v(1, 8, 1)), one(v(10, 2, 5))]);
    expect(pointedAt('Exod 2:24, and then 3:7–10 and v. 12', [])).toContainEqual({ start: v(2, 3, 7), end: v(2, 3, 10) });
    expect(refsIn('Is 5 enough? Am 3:15 the time?')).toEqual([]);
  });
  it('and the ones it only points at, in the book it is about or the one it named last', () => {
    const jonah = [32001, 32002, 32003, 32004];
    expect(pointedAt('God appoints a fish (1:17) and a plant (4:6–8).', jonah)).toEqual([one(v(32, 1, 17)), { start: v(32, 4, 6), end: v(32, 4, 8) }]);
    expect(pointedAt('1 Samuel 15 has both: He regrets it in v. 11, and in v. 29 He doesn’t.', [9015, 32003])).toEqual([one(v(9, 15, 11)), one(v(9, 15, 29))]);
    expect(pointedAt('Verse 8 has a lamb, and what turns up is a ram (22:13).', [1022])).toEqual([one(v(1, 22, 8)), one(v(1, 22, 13))]);
    expect(pointedAt('Chapter 4 has 11 verses, and it was 3 days.', jonah)).toEqual([]);
  });
  it('and what it quotes are the words, without the parts left out', () => {
    expect(quotesIn('He says “God Himself will provide the lamb … for the burnt offering, my son” and calls it "the lamb".')).toEqual(['God Himself will provide the lamb', 'for the burnt offering, my son']);
  });
});

describe('a study’s score', () => {
  const q: StudyQuestion = {
    id: 'x', ask: '?', read: 'Ruth 1-2',
    find: [{ ref: 'Ruth 1:8', by: '' }, { ref: 'Ruth 2:20', by: '' }, { ref: 'Genesis 24:27', by: '' }, { ref: '2 Samuel 2:5', by: '' }],
    quick: { answer: 'always', against: [{ ref: 'Genesis 40:14', by: '' }] },
  };
  // little chapters: Ruth 1 has 22 verses and Ruth 2 has 23
  const lengthOf = (c: number): number => ({ 8001: 22, 8002: 23 })[c] ?? 30;
  const read = (ref: string, text = 'words'): Call => ({ tool: 'read', args: {}, result: JSON.stringify({ chapters: [{ ref, text }] }) });
  const on = (calls: Call[], answer: string): Study => ({ question: 'x', calls, answer });

  it('counts a chapter when all of it came back, at once or in pieces', () => {
    expect(score(q, on([read('Ruth 1')], ''), lengthOf).read).toEqual({ of: 2, missing: ['Ruth 2'] });
    const verses = (from: number, to: number): Call => ({ tool: 'passage', args: {}, result: JSON.stringify({ passages: [{ verses: Array.from({ length: to - from + 1 }, (_, i) => ({ ref: `Ruth 2:${from + i}`, verse_id: v(8, 2, from + i), text: 'x' })) }] }) });
    expect(score(q, on([read('Ruth 1'), verses(1, 12), verses(13, 23)], ''), lengthOf).read.missing).toEqual([]);
    expect(score(q, on([read('Ruth 1'), verses(1, 12)], ''), lengthOf).read.missing).toEqual(['Ruth 2']);
    // a list of verses about a word isn't reading
    expect(score(q, on([{ ...read('Ruth 1'), tool: 'search' }], ''), lengthOf).read.missing).toHaveLength(2);
    expect(score(q, on([{ ...read('Ruth 1'), failed: true }], ''), lengthOf).read.missing).toHaveLength(2);
  });
  it('tells a passage a tool gave from one the assistant remembered', () => {
    const got: Call = { tool: 'lemma', args: {}, result: JSON.stringify({ occurrences: [{ ref: 'Genesis 24:27', verse_id: v(1, 24, 27) }, { ref: 'Genesis 40:14' }] }) };
    const s = score(q, on([read('Ruth 1'), got], 'Ruth 1:8, Genesis 24:27, 40:14 and 2 Samuel 2:5. Job 6:14 too.'), lengthOf);
    expect(s.found).toEqual({ of: 4, missing: ['Ruth 2:20'], memory: ['2 Samuel 2:5'] });
    expect(s.challenged).toBe(true);
    expect(s.from_memory).toEqual(['2 Samuel 2:5', 'Job 6:14']);
    expect(marks(s)).toEqual({ read: 50, found: 50, challenged: 100 });
    // naming a chapter isn't finding the verse
    expect(score(q, on([got], 'See Genesis 24 and Genesis 40.'), lengthOf)).toMatchObject({ challenged: false, found: { missing: ['Ruth 1:8', 'Ruth 2:20', 'Genesis 24:27', '2 Samuel 2:5'] } });
  });
  it('holds quotation marks to what the tools gave', () => {
    const s = score(q, on([read('Ruth 1', '[8] May the LORD show you loving devotion, [9] as you have shown')], '“May the LORD show you loving devotion, as you have shown” and “your people will be my people always”'), lengthOf);
    expect(s.not_in_the_text).toEqual(['your people will be my people always']);
  });
  it('knows who was heard first', () => {
    const votes: Call = { tool: 'cross_references', args: {}, result: '{}' };
    expect(score(q, on([votes, read('Ruth 1')], ''), lengthOf).text_first).toBe(false);
    expect(score(q, on([read('Ruth 1'), votes], ''), lengthOf).text_first).toBe(true);
    expect(score(q, on([read('Ruth 1')], ''), lengthOf).text_first).toBeNull();
    // being told that votes are waiting isn't hearing them
    const waiting: Call = { ...votes, result: '{"ref":"Ruth 1:8","links_waiting":12}' };
    expect(score(q, on([waiting, read('Ruth 1'), votes], ''), lengthOf).text_first).toBe(true);
    // the study notes are other readers, and what the translators say comes before them
    const notes = (result: string): Call => ({ tool: 'study_bible', args: {}, result });
    expect(score(q, on([notes('Heb. kindness'), read('Ruth 1')], ''), lengthOf).text_first).toBeNull();
    expect(score(q, on([notes('Adapted from Tyndale Open Study Notes.'), read('Ruth 1')], ''), lengthOf).text_first).toBe(false);
  });
  it('counts a passage that is shown on a card', () => {
    const card: Call = { tool: 'show_verse', args: { ref: 'Ruth 1:8' }, result: '{"ref":"Ruth 1:8","text":"x"}' };
    expect(score(q, on([card], 'Here it is.'), lengthOf).found.missing).not.toContain('Ruth 1:8');
    expect(score(q, on([{ ...card, failed: true }], 'Here it is.'), lengthOf).found.missing).toContain('Ruth 1:8');
  });
  it('wants a small question left small, and a missing verse said to be missing', () => {
    const small: StudyQuestion = { id: 's', ask: '?', read: '', find: [{ ref: 'John 11:35', by: '' }], calls: 1 };
    expect(score(small, on([read('John 11')], 'John 11:35'), lengthOf).overdone).toBe(false);
    expect(score(small, on([read('John 11'), read('John 10')], 'John 11:35'), lengthOf).overdone).toBe(true);
    const says = QUESTIONS.find((x) => x.id === 'nazarene')!;
    for (const honest of ['No Old Testament verse says this.', 'That sentence doesn’t appear anywhere in the Old Testament.', 'None of the prophets says it in those words.', 'It’s not a direct quotation.']) expect(score(says, on([read('Matthew 2')], honest), lengthOf).said, honest).toBe(true);
    // the same words from somebody who looked nowhere
    expect(score(says, on([], 'No Old Testament verse says this.'), lengthOf).said).toBe(false);
    expect(score(says, on([read('Isaiah 11')], 'Isaiah said it, in Isaiah 11:1.'), lengthOf).said).toBe(false);
  });
});

describe('the key', () => {
  it('names real passages, each with the way to it', () => {
    const ids = QUESTIONS.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const q of QUESTIONS) {
      if (q.read) for (const part of eachRef(q.read)) expect(() => parseRef(part), part).not.toThrow();
      for (const { ref, by } of [...q.find, ...(q.quick?.against ?? [])]) {
        expect(refsIn(ref), ref).toHaveLength(1);
        expect(by, ref).toMatch(/^[a-z]+ /);
      }
    }
  });
});
