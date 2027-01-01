import { describe, expect, it } from 'vitest';
import { askKey, askLine, guideLines, quizKey, readGuide } from '@bible-cli/api-schema';
import { chapterUnits, resolveScope } from '@divine-creative-ministries/bible-core';
import { afterWords, dayReading, endsIn, mixOptions, planParts, planWords, portionName, unitsOn } from '../src/plans.ts';

const over = (scope: string, pace: number) => ({ scope, pace, units: chapterUnits(resolveScope(scope)) });
const at = (book: number, chapter: number, from = 1, to = 999, label = '') => ({ start: book * 1e6 + chapter * 1e3 + from, end: book * 1e6 + chapter * 1e3 + to, label });

/** Every day once, in order, with none left out. */
const covers = (parts: Array<{ from: number; to: number }>, days: number) => {
  let next = 1;
  for (const p of parts) {
    expect(p.from).toBe(next);
    expect(p.to).toBeGreaterThanOrEqual(p.from);
    next = p.to + 1;
  }
  expect(next).toBe(days + 1);
};

describe('a plan at a glance', () => {
  it('goes by its books', () => {
    const p = over('Matthew-John', 2);
    expect(planParts(p)).toEqual([
      { name: 'Matthew', from: 1, to: 14 },
      { name: 'Mark', from: 15, to: 22 },
      { name: 'Luke', from: 23, to: 34 },
      { name: 'John', from: 35, to: 45 },
    ]);
  });
  it('is one list when it’s short, or a month of one book', () => {
    expect(planParts(over('Ruth', 1))).toEqual([{ name: '', from: 1, to: 4 }]);
    expect(planParts(over('Matthew-Mark', 4))).toEqual([{ name: '', from: 1, to: 11 }]);
    expect(planParts(over('Matthew', 1))).toEqual([{ name: '', from: 1, to: 28 }]);
  });
  it('breaks a long book up by its chapters', () => {
    const parts = planParts(over('Psalms', 1));
    expect(parts.map((p) => p.name)).toEqual(['Psalms 1–30', 'Psalms 31–60', 'Psalms 61–90', 'Psalms 91–120', 'Psalms 121–150']);
    covers(parts, 150);
  });
  it('goes by days when the readings jump about', () => {
    const units = Array.from({ length: 100 }, (_, i) => at((i * 7) % 66 + 1, 1));
    const parts = planParts({ pace: 1, units });
    expect(parts.map((p) => p.name)).toEqual(['Days 1–30', 'Days 31–60', 'Days 61–100']);
    covers(parts, 100);
    expect(planParts({ pace: 1, units: units.slice(0, 30) })).toHaveLength(1);
  });
  it('leaves no day out, whatever the plan', () => {
    for (const scope of ['Genesis-Revelation', 'nt', 'Isaiah', 'Genesis-Exodus', 'Psalms-Proverbs'])
      for (const pace of [1, 2, 3, 4, 7]) {
        const p = over(scope, pace);
        covers(planParts(p), Math.ceil(p.units.length / pace));
      }
  });
});

describe('the day that reads a verse', () => {
  const psalms = { id: 'p', cursor: 4, ...over('Psalms', 2) }; // days 1 and 2 are read; today is Psalms 5 and 6
  const verse = (chapter: number, v: number) => [{ start: 19e6 + chapter * 1e3 + v, end: 19e6 + chapter * 1e3 + v }];
  it('is where the plan is now', () => {
    expect(dayReading([psalms], verse(6, 3))).toEqual({ plan: psalms, day: 3 });
    expect(dayReading([psalms], verse(6, 0))?.day).toBe(3);
  });
  it('or the day it just finished, and no other', () => {
    expect(dayReading([psalms], verse(4, 8))?.day).toBe(2);
    expect(dayReading([psalms], verse(1, 1))).toBeNull();
    expect(dayReading([psalms], verse(7, 1))).toBeNull();
    const done = { ...psalms, cursor: 150 };
    expect(dayReading([done], verse(150, 6))?.day).toBe(75);
    expect(dayReading([done], verse(147, 1))).toBeNull();
  });
  it('and all the verses have to be in it', () => {
    expect(dayReading([psalms], [...verse(5, 1), ...verse(6, 1)])?.day).toBe(3);
    expect(dayReading([psalms], [...verse(5, 1), ...verse(9, 1)])).toBeNull();
    expect(dayReading([psalms], [])).toBeNull();
  });
  it('prefers a plan that reads it today to one that did yesterday', () => {
    const ahead = { ...psalms, id: 'q', cursor: 6 };
    expect(dayReading([ahead, psalms], verse(6, 1))?.plan.id).toBe('p');
  });
});

describe('what a day reads', () => {
  it('is said in few words', () => {
    const p = over('Matthew-John', 2);
    expect(portionName(unitsOn(p, 1))).toBe('Matthew 1–2');
    expect(portionName([at(19, 63, 1, 8, 'Psalms 63:1–8'), at(43, 15)])).toBe('Psalm 63:1–8, John 15');
    expect(unitsOn(p, 45)).toHaveLength(1);
    expect(planWords(p)).toBe('Matthew-John · 2 chapters/day');
    expect(planWords({ scope: 'nt', pace: 1 })).toBe('New Testament · 1 chapter/day');
    expect(planWords({ scope: 'Psalm 23, John 15 and more', pace: 1 })).toBe('One reading a day');
  });
  it('and so is what comes after', () => {
    const verse = { type: 'verse', at: { ref: 'John 15:5', start: 43_015_005, end: 43_015_005 } } as const;
    expect(afterWords([{ type: 'question', text: 'Why?' }])).toBe('a question');
    expect(afterWords([{ type: 'question', text: 'Why?' }, { type: 'question', text: 'Who?' }, { type: 'pray', text: 'For them' }, verse])).toBe('2 questions, a prayer and a verse to remember');
    expect(afterWords([])).toBe('');
  });
  it('says what to do once, however the agent put it', () => {
    expect(askLine({ type: 'question', text: 'Why begin with names?' })).toBe('Answer: Why begin with names?');
    expect(askLine({ type: 'pray', text: 'Pray for them by name.', people: ['Ruth', 'Sam'] })).toBe('Pray for them by name (Ruth, Sam)');
    expect(askLine({ type: 'pray', text: 'Your church' })).toBe('Pray: Your church');
  });
});

describe('where a day’s reading ends', () => {
  it('is its last chapter, whichever one it began in', () => {
    const upper = { start: 43014001, end: 43017999, label: 'John 14–17' };
    const p = { pace: 1, units: [at(43, 13), upper, at(19, 63, 1, 8)] };
    expect([1, 2, 3, 4].map((day) => endsIn(p, day))).toEqual([43013, 43017, 19063, null]);
    expect(endsIn(over('Matthew', 2), 1)).toBe(40002);
  });
});

describe('a quiz read back', () => {
  const read = (questions: unknown[]) => readGuide({ after: [{ type: 'quiz', questions }] })?.after ?? [];
  it('keeps what can be answered and leaves out what can’t', () => {
    const good = { text: 'Who ran?', options: ['The father', 'The son'], right: 'The father', explain: 'He saw him.', at: { ref: 'Luke 15:20', start: 42015020, end: 42015020 } };
    const own = { text: 'What did he give back?', voice: true };
    expect(read([good, own, { ...good, text: 'No right one', right: 'Neither' }, { ...good, text: 'One to choose', options: ['The father'] }, { ...good, text: 'who ran?' }, 'x', {}])).toEqual([{ type: 'quiz', questions: [good, own] }]);
    expect(read([{ text: 'x', options: [], right: 'x' }])).toEqual([]);
    // a passage it can't read is only a passage: the question stands
    expect(read([{ ...own, at: { ref: 'Luke', start: 5, end: 2 } }])).toEqual([{ type: 'quiz', questions: [own] }]);
  });
  it('is still the same question when others come and go', () => {
    const [a, b] = [{ text: 'Who ran?' }, { text: 'Why?' }];
    expect(quizKey({ text: 'WHO RAN?' })).toBe(quizKey(a));
    expect(askKey({ type: 'quiz', questions: [a] })).not.toBe(askKey({ type: 'quiz', questions: [a, b] }));
    expect(askKey({ type: 'question', text: 'x', voice: true })).toBe(askKey({ type: 'question', text: 'x' }));
  });
  it('is said in few words, without its answers', () => {
    const quiz = { type: 'quiz' as const, questions: [{ text: 'Who ran?', options: ['The father', 'The son'], right: 'The father' }, { text: 'Why?' }] };
    expect(askLine(quiz)).toBe('Quiz: 2 questions');
    expect(afterWords([quiz, { type: 'reflect', text: 'x' }])).toBe('something to write about and a quiz');
    expect(guideLines({ days: [{ day: 2, after: [quiz] }] })).toEqual(['After day 2. Quiz: 2 questions', '1. Who ran? (The father / The son)', '2. Why?']);
  });
});

describe('the options of a question', () => {
  const q = (options: string[], text = 'Who wrote it?') => ({ text, options });
  const names = ['Paul', 'Peter', 'John', 'Luke'];
  it('are mixed, the same way each time until it’s asked again', () => {
    expect(mixOptions(q(names), 0)).toEqual(mixOptions(q(names), 0));
    expect([...mixOptions(q(names), 0)].sort()).toEqual([...names].sort());
    expect(new Set([0, 1, 2, 3, 4, 5].map((n) => mixOptions(q(names), n).join())).size).toBeGreaterThan(2);
  });
  it('don’t leave the first one in any one place', () => {
    const where = [0, 0, 0, 0];
    for (let i = 0; i < 400; i++) where[mixOptions(q(names, `Question ${i}`), 0).indexOf('Paul')]!++;
    for (const n of where) expect(n).toBeGreaterThan(60);
  });
  it('keep an order that means something', () => {
    expect(mixOptions(q(['False', 'True']), 3)).toEqual(['True', 'False']);
    expect(mixOptions(q(['40 days', '3 days', '7 days']), 2)).toEqual(['3 days', '7 days', '40 days']);
    expect(mixOptions(q(['1,000', '144']), 2)).toEqual(['144', '1,000']);
    expect(mixOptions(q(['All of these', 'Faith', 'Hope', 'Love']), 1).at(-1)).toBe('All of these');
    // verses aren't numbers to sort by
    expect(new Set([0, 1, 2, 3, 4, 5, 6, 7].map((n) => mixOptions(q(['3:16', '1:1', '10:9']), n)[0])).size).toBeGreaterThan(1);
  });
});
