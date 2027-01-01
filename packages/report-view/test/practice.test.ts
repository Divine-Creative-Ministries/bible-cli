import { describe, expect, it } from 'vitest';
import type { LearnPage, QuizPage } from '@bible-cli/api-schema';
import type { Look } from '../src/parts.ts';
import { again, begins, compare, coveredIn, goOn, keptAs, learnHtml, learnTold, others, peek, pick, quizHtml, quizNote, quizSaid, quizTold, resultOf, resultWords, showAll, step, write, type Learning, type Quizzing } from '../src/practice.ts';

const evil = '<img src=x onerror="alert(1)">';
const look: Look = { full: false, turn: true, save: true, ask: true, open: true, back: false, who: 'Claude', whole: true, all: false, menu: null, book: 43, tab: null, edit: null, just: null, opened: new Set(), written: new Map(), practice: null, map: null, view: null, family: null, kin: false, time: null, lit: null, stop: null, signed: false, hear: 'here', now: 0 };
const text = (html: string) => html.replace(/<[^>]*>/g, '');

const at = { ref: 'John 15:5', start: 43015005, end: 43015005 };
const quiz = (more: Partial<QuizPage> = {}): QuizPage => ({
  kind: 'quiz', title: 'John 15',
  questions: [
    { text: 'Who is the vine?', options: ['Jesus', 'The Father', 'Israel'], right: 'Jesus', explain: 'He says so twice.', at },
    { text: 'Who is the vinedresser?', options: ['Peter', 'The Father'], right: 'The Father' },
    { text: 'What does it mean to remain?', explain: 'Staying close, as a branch does.' },
  ],
  passages: { 'John 15:5': { ref: 'John 15:5', translation: 'BSB', verses: [{ id: 43015005, text: 'I am the vine.' }] } },
  ...more,
});
const start = (page: QuizPage) => begins(page) as Quizzing;
/** Presses the option with these words, wherever it stands. */
const choose = (page: QuizPage, s: Quizzing, words: string) => {
  const names = [...quizHtml(page, s, look).matchAll(/data-do="pick:(\d)"[^>]*><i[^>]*>.*?<\/i><span>(.*?)<\/span>/g)];
  return pick(page, s, Number(names.find((m) => m[2] === words)![1]));
};

describe('a quiz in a chat', () => {
  it('asks one at a time, and gives nothing away before it’s answered', () => {
    const page = quiz();
    const html = quizHtml(page, start(page), look);
    expect(html).toContain('Question 1 of 3');
    expect(text(html)).toContain('Who is the vine?');
    expect(text(html)).not.toMatch(/vinedresser|says so twice|I am the vine/);
    expect(html).not.toMatch(/data-is|data-do="next"/);
  });

  it('says what’s right and why, and the first answer counts', () => {
    const page = quiz();
    const s = choose(page, start(page), 'Israel');
    const html = quizHtml(page, s, look);
    expect(text(html)).toContain('Not quite.');
    expect(html).toMatch(/data-is="right"[^>]*>.*?<span>Jesus<\/span><span class="sr">, the right answer/);
    expect(html).toMatch(/data-is="wrong"[^>]*>.*?<span>Israel<\/span><span class="sr">, your answer, not quite right/);
    expect(text(html)).toMatch(/He says so twice\..*I am the vine\./);
    // pressing another one after that changes nothing
    expect([0, 1, 2].map((n) => pick(page, s, n))).toEqual([s, s, s]);
    expect(text(quizHtml(page, choose(page, start(page), 'Jesus'), look))).toContain('Right.');
  });

  it('gives the reference by itself when the passage isn’t there to show', () => {
    const page = quiz({ passages: {} });
    const html = quizHtml(page, choose(page, start(page), 'Jesus'), look);
    expect(html).not.toContain('<blockquote>');
    expect(html).toContain('>John 15:5</button>');
  });

  it('lets somebody answer in their own words, then see what a good answer has in it', () => {
    const page = quiz();
    const s = write({ ...start(page), at: 2 }, 'Staying <close>');
    expect(quizHtml(page, s, look)).toContain('>Staying &#60;close&#62;</textarea>');
    expect(text(quizHtml(page, s, look))).not.toContain('as a branch does');
    expect(quizHtml(page, s, look)).not.toContain('data-do="next"');
    expect(text(quizHtml(page, compare(s), look))).toMatch(/What a good answer has in it.*as a branch does.*See how you did/);
    // with nothing to compare it with, they just go on
    const bare = quiz({ questions: [{ text: 'What will you do?' }] });
    expect(quizHtml(bare, start(bare), look)).toContain('data-do="next"');
  });

  it('counts how it went, and asks what was missed again', () => {
    const page = quiz();
    let s = goOn(choose(page, start(page), 'Israel'));
    s = goOn(choose(page, s, 'The Father'));
    s = goOn(compare(s));
    expect(resultOf(page, s)).toEqual({ choice: 2, got: 1, missed: [0], own: 1, open: [2] });
    const html = quizHtml(page, s, look);
    expect(text(html)).toMatch(/1 of 2 right, and 1 still to answer in your own words\..*To look at again.*Who is the vine\?.*Jesus/);
    expect(html).toContain('data-do="retake:missed"');

    s = again(page, s, 'missed');
    expect(quizHtml(page, s, look)).toContain('Question 1 of 1');
    s = goOn(choose(page, s, 'Jesus'));
    expect(resultWords(resultOf(page, s))).toBe('Both right, and 1 still to answer in your own words');
    s = goOn(write(again(page, s, 'open'), 'Staying close'));
    expect(resultWords(resultOf(page, s))).toBe('Both right, and one answered in your own words');
    // from the start is all of them, and what they wrote is still there to go on from
    s = again(page, s, 'all');
    expect(s).toMatchObject({ list: [0, 1, 2], at: 0, picked: {}, said: { 2: 'Staying close' } });
  });

  it('says it in words that fit how many there are', () => {
    const of = (choice: number, got: number, own = 0) => resultWords({ choice, got, missed: [], own, open: [] });
    expect([of(1, 1), of(2, 2), of(4, 4), of(4, 0), of(0, 0, 2), of(3, 3, 2)]).toEqual(['You got it right', 'Both right', 'All 4 right', '0 of 4 right', 'Answered in your own words', 'All 3 right, and 2 answered in your own words']);
  });

  it('mixes the options, the same way each time it’s drawn', () => {
    const page = quiz({ questions: [{ text: 'Which?', options: ['a', 'b', 'c', 'd', 'e', 'f'], right: 'a' }] });
    const order = (s: Quizzing) => text(quizHtml(page, s, look).match(/<div class="opts".*?<\/div>/)![0]);
    expect(order(start(page))).toBe(order(start(page)));
    expect(new Set([0, 1, 2, 3, 4, 5].map((round) => order({ ...start(page), round }))).size).toBeGreaterThan(1);
  });

  it('tells the agent where they are without the answer, and at the end what they missed', () => {
    const page = quiz();
    let s = start(page);
    expect(quizTold(page, s)).toMatch(/question 1 of 3: “Who is the vine\?”/);
    expect(quizTold(page, s)).not.toMatch(/Jesus|says so/);
    s = goOn(choose(page, s, 'Israel'));
    s = goOn(choose(page, s, 'The Father'));
    s = goOn(compare(write(s, 'Staying close')));
    expect(quizTold(page, s)).toBe('The user finished the quiz “John 15”. They got 1 of 2 right. They missed “Who is the vine?” (they chose “Israel”, and it\'s “Jesus”). To “What does it mean to remain?” they answered: “Staying close”');
    expect(quizSaid(page, s)).toBe('I finished the quiz on John 15: 1 of 2 right. Let’s talk it over.\n\nI missed this one: “Who is the vine?” I said “Israel”.\n\n“What does it mean to remain?” I wrote: “Staying close”');
  });

  it('keeps what they wrote as a note of theirs, when they’d like that', () => {
    const own = { kind: 'quiz' as const, title: 'John 15', passages: {}, questions: [{ text: 'Who is the vine?', options: ['Israel', 'Jesus'], right: 'Jesus' }, { text: 'What does it mean to remain?', at: { ref: 'John 15:4', start: 43015004, end: 43015004 } }, { text: 'What’s hard about it?' }] };
    const start = begins(own) as Quizzing;
    const done = { ...start, at: 3, picked: { 0: 'Jesus' }, said: { 1: ' To stay. ', 2: '' } };
    expect(quizNote(own, done)).toEqual({ title: 'John 15, in my own words', text: '**What does it mean to remain?**\n\nTo stay.', refs: ['John 15:4'] });
    expect(quizHtml(own, done, look)).toContain('data-do="keep">Keep what you wrote');
    expect(quizHtml(own, { ...done, kept: 'saved' }, look)).toMatch(/is in your journal/);
    expect(quizHtml(own, { ...done, kept: 'saved' }, look)).not.toContain('data-do="keep"');
    // writing it again makes it something new to keep
    expect(write({ ...done, at: 1, kept: 'saved' }, 'To stay near.').kept).toBeUndefined();
    for (const html of [quizHtml(own, done, { ...look, save: false }), quizHtml(own, { ...done, said: {} }, look)]) expect(html).not.toContain('Keep what');
    expect(quizNote(own, start)).toBeNull();
  });

  it('only says it’s kept when it’s what was kept', () => {
    const own = { kind: 'quiz' as const, title: null, passages: {}, questions: [{ text: 'What does it mean to remain?' }] };
    const done = { ...(begins(own) as Quizzing), at: 1, said: { 0: 'To stay.' }, kept: 'wait' as const };
    const sent = quizNote(own, done)!;
    expect(keptAs(own, done, sent, 'saved').kept).toBe('saved');
    expect(keptAs(own, done, sent, undefined).kept).toBeUndefined();
    // something else was written while it was on its way
    const since = write({ ...done, at: 0 }, 'To stay near.');
    expect(keptAs(own, since, sent, 'saved').kept).toBeUndefined();
    expect(keptAs(own, { ...since, kept: 'wait' }, sent, 'saved').kept).toBeUndefined();
    // and that may be kept already by the time the first one is
    expect(keptAs(own, { ...since, kept: 'saved' }, sent, 'asked').kept).toBe('saved');
  });

  it('offers nothing the chat can’t do', () => {
    const page = quiz();
    const done = { ...start(page), at: 3 };
    const plain = { ...look, turn: false, ask: false };
    expect(quizHtml(page, done, plain)).not.toMatch(/data-turn|data-do="talk"/);
    expect(quizHtml(page, choose(page, start(page), 'Jesus'), plain)).not.toContain('data-turn');
  });
});

const learn = (words = 'In the beginning was the Word, and the Word was with God.'): LearnPage => ({
  kind: 'learn',
  passage: { ref: 'John 1:1', start: 43001001, end: 43001001, translation: 'BSB', url: 'https://biblecli.org/read/bsb/john/1/1', chapters: [{ book: 43, chapter: 1, parts: ['A heading', ['p', [1, 1, words]]], highlights: [], notes: [] }] },
});
const at1 = (page: LearnPage, n: number) => step(begins(page) as Learning, n);
/** The verse as it's seen: what's covered is a line. */
const seen = (page: LearnPage, s: Learning) => text(learnHtml(page, s, look).match(/<div class="chapter">.*?<\/div>/)![0].replace(/<i>.*?<\/i>/g, '_'));

describe('a verse to learn', () => {
  it('covers more of it each time', () => {
    const page = learn();
    expect(seen(page, at1(page, 0))).toBe('In the beginning was the Word, and the Word was with God.');
    // words worth covering first, and every other one of them
    expect(seen(page, at1(page, 1))).toBe('In the _ was the Word, and the _ was with God.');
    expect(seen(page, others(at1(page, 1)))).toBe('In the beginning was the _, and the Word was _ God.');
    expect(seen(page, at1(page, 2))).toBe('I_ t_ b_ w_ t_ W_, a_ t_ W_ w_ w_ G_.');
    expect(seen(page, at1(page, 3))).toBe('_ _ _ _ _ _, _ _ _ _ _ _.');
    expect(text(learnHtml(page, at1(page, 0), look))).not.toContain('A heading');
  });

  it('shows a word when it’s pressed, or all of it, and starts covered again at the next step', () => {
    const page = learn();
    const s = peek(at1(page, 3), 2);
    expect(seen(page, s)).toBe('_ _ beginning _ _ _, _ _ _ _ _ _.');
    expect(peek(s, 2).open.size).toBe(0);
    expect(seen(page, showAll(s))).toBe('In the beginning was the Word, and the Word was with God.');
    expect(seen(page, step(showAll(s), 2))).toContain('b_');
    expect(step(s, 9)).toBe(s);
  });

  it('always covers something, however short the verse is', () => {
    const page = learn('Jesus wept.');
    expect([0, 1, 2, 3].map((n) => coveredIn(page, at1(page, n)).size)).toEqual([0, 1, 2, 2]);
    expect(coveredIn(learn('Amen.'), others(at1(learn('Amen.'), 1))).size).toBe(1);
  });

  it('says what a covered word is without saying the word', () => {
    const page = learn('Pray & <rest>');
    const html = learnHtml(page, at1(page, 3), look);
    expect(html).not.toMatch(/aria-label="[^"]*(Pray|rest)/);
    expect(learnHtml(page, at1(page, 2), look)).toContain('aria-label="P, covered. Show it"');
    expect(html).not.toContain('<rest>');
    expect(learnHtml(learn(evil), at1(learn(evil), 1), look)).not.toMatch(/<img| onerror="/);
  });

  it('tells the agent how far along they are', () => {
    const page = learn();
    expect(learnTold(page, at1(page, 2))).toBe('On the card in this chat, the user is learning John 1:1 (BSB) by heart. They\'re at “First letters”.');
  });
});
