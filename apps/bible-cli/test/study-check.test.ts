import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import { chapterList, readingOf, stillToDo, type CheckInput, type CheckNote } from '../src/study/check.js';
import { eachRef } from '../src/refs.js';
import { ask, makeLittleBible, type Answer } from './fixtures/little-bible.js';

const verse = (b: number, c: number, v: number): number => b * 1_000_000 + c * 1000 + v;
const chapter = (b: number, c: number, n = 3): { id: number; verses: number[] } => ({ id: b * 1000 + c, verses: Array.from({ length: n }, (_, i) => verse(b, c, i + 1)) });
const all = { chapters: 1, read: 1, partly: [], not_read: [] };
const note = (id: number, type: CheckNote['type'], over: Partial<CheckNote> = {}): CheckNote => ({ id, type, text: 'a note', refs: [verse(8, 1, 8), verse(40, 5, 7)], ...over });
const todo = (notes: CheckNote[], over: Partial<CheckInput> = {}): string => stillToDo({ notes, noted: all, seenAgain: new Map(), ...over }).join('\n');
const seen = note(1, 'observation');

describe('what was read', () => {
  it('tells a chapter read through from one only begun', () => {
    expect(readingOf([chapter(8, 1), chapter(8, 2), chapter(8, 3)], [{ start: verse(8, 1, 0), end: verse(8, 1, 999) }, { start: verse(8, 2, 1), end: verse(8, 2, 2) }])).toEqual({
      chapters: 3,
      read: 1,
      partly: [8002],
      not_read: [8003],
    });
  });
  it('names stretches of chapters, and a book of one chapter by its name', () => {
    expect(chapterList([8001, 8002, 8004, 1022, 65001])).toBe('Genesis 22, Ruth 1–2, Ruth 4, Jude');
  });
});

describe('references the way people write them', () => {
  it('fills in the book and the chapter a part leaves out', () => {
    expect(eachRef('Ruth 1:8, 2:20, 22; 2 Samuel 2:5-6, 9')).toEqual(['Ruth 1:8', 'Ruth 2:20', 'Ruth 2:22', '2 Samuel 2:5-6', '2 Samuel 2:9']);
    expect(eachRef('Genesis 1, 3; Ruth')).toEqual(['Genesis 1', 'Genesis 3', 'Ruth']);
    expect(eachRef('Song of Songs 1:2, 4, 1 John 4:8')).toEqual(['Song of Songs 1:2', 'Song of Songs 1:4', '1 John 4:8']);
  });
});

describe('what a study still owes the text', () => {
  it('is nothing when it was read, seen, tested and settled', () => {
    expect(todo([seen, note(2, 'pattern', { status: 'supported' }), note(3, 'conclusion')])).toBe('');
  });
  it('is observations first, when there are only conclusions', () => {
    expect(todo([note(1, 'conclusion')])).toContain('no observations yet');
  });
  it('is the chapters its notes stand on, and the rest of what it is about', () => {
    const said = todo([seen], { noted: { ...all, not_read: [8003] }, scope: { name: 'Ruth', chapters: 4, read: 2, partly: [], not_read: [8003, 8004] } });
    expect(said).toContain("notes on Ruth 3, and haven't read that chapter through");
    expect(said).toContain('2 of 4 chapters are read. Unread: Ruth 4.');
  });
  it('is a search against a pattern, until one was made or it was settled', () => {
    expect(todo([seen, note(2, 'pattern')])).toContain('break pattern #2');
    expect(todo([seen, note(2, 'pattern'), note(3, 'counterexample', { against: 2 })])).not.toContain('break pattern');
    expect(todo([seen, note(2, 'pattern', { status: 'refuted' })])).not.toContain('pattern #2');
  });
  it('is a second place for a pattern that has one', () => {
    expect(todo([seen, note(2, 'pattern', { refs: [verse(8, 1, 8)] })])).toContain('rests on one verse (Ruth 1:8)');
  });
  it("is the verses where a pattern's words come together and no note has been", () => {
    const words = [{ strongs: 'H2617', lemma: 'חֶסֶד', gloss: 'kindness', in_your_verses: 2, verses_in_bible: 240 }];
    const at = (...ids: number[]): CheckInput['seenAgain'] => new Map([[2, { words, common: [], elsewhere: { total: ids.length, verses: ids.map((verse_id) => ({ verse_id, words: ['a', 'b'] })) } }]]);
    expect(todo([seen, note(2, 'pattern')], { seenAgain: at(verse(1, 24, 27)) })).toContain('come together again in Genesis 24:27.');
    // one that some note is already on has been looked at
    expect(todo([seen, note(2, 'pattern'), note(3, 'observation', { refs: [verse(1, 24, 27)] })], { seenAgain: at(verse(1, 24, 27)) })).not.toContain('come together');
    expect(todo([seen, note(2, 'pattern')], { seenAgain: new Map([[2, { words: [], common: [], elsewhere: { total: 0, verses: [] } }]]) })).toContain('share no Hebrew or Greek word');
    expect(todo([seen, note(2, 'pattern')], { seenAgain: new Map([[2, { words: [], common: words, elsewhere: { total: 0, verses: [] } }]]) })).toContain('share only common words (חֶסֶד “kindness”)');
  });
  it('is a count for a word that claims every case, and not for the text\'s own "all"', () => {
    expect(todo([seen, note(2, 'conclusion', { text: 'The LORD always answers' })])).toContain('says “always”');
    expect(todo([seen, note(2, 'conclusion', { text: 'All Israel heard it' })])).not.toContain('Give the count');
  });
  it('is the other Testament, unless the study is about one book', () => {
    const ruth = [note(1, 'observation', { refs: [verse(8, 1, 8)] }), note(2, 'conclusion', { refs: [verse(8, 1, 8)] })];
    expect(todo(ruth)).toContain('Look in the New too');
    expect(todo(ruth, { scope: { ...all, name: 'Ruth' } })).not.toContain('Testament');
  });
  it('is an answer to its own questions', () => {
    expect(todo([seen, note(2, 'question'), note(3, 'question')])).toContain('Questions #2, #3 are open');
  });
});

describe('bible study check, on a little Bible', () => {
  let dir: string;
  const check = (notes: unknown, ...more: string[]): Promise<Answer> => ask(dir, 'study', 'check', '--notes', typeof notes === 'string' ? notes : JSON.stringify(notes), ...more);
  beforeAll(() => {
    dir = makeLittleBible();
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('puts the verses beside the notes, and finds the pattern where nobody looked', async () => {
    const { data } = await check(
      [
        { type: 'observation', text: 'God said it', refs: 'Gen 1:1' },
        { type: 'pattern', text: 'A covenant is made', refs: 'Gen 9:9, Gen 9:10' },
        { type: 'pattern', text: 'God speaks', refs: 'Gen 1:2, Gen 1:3' },
      ],
      '--read',
      'Genesis 1',
    );
    expect(data.notes[0]).toMatchObject({ id: 1, refs: 'Genesis 1:1', verses: [{ ref: 'Genesis 1:1', text: 'And God said it.' }] });
    expect(data.notes[1].shared_words.map((w: { strongs: string }) => w.strongs)).toEqual(expect.arrayContaining(['H1285', 'H3772']));
    // 9:11 has the covenant and the little word before it, and nobody cuts one there
    expect(data.notes[1].together_elsewhere.verses.map((v: { ref: string }) => v.ref)).toEqual([]);
    expect(data.notes[2].together_elsewhere.total).toBe(28);
    expect(data.notes[2].together_elsewhere.verses.map((v: { ref: string }) => v.ref)).toContain('Genesis 1:4');
    expect(data.read).toEqual({ chapters: 2, read: 1, not_read: 'Genesis 9' });
    expect(data.still_to_do.join(' ')).toContain('Genesis 9');
    expect(data.note).toContain("doesn't mean it's right");
  });
  it('follows a pattern from one Testament into the other by the Septuagint', async () => {
    const { data } = await check([{ type: 'pattern', text: 'A covenant in blood', refs: 'Gen 9:9, Heb 13:20' }]);
    expect(data.notes[0].shared_words.map((w: { strongs: string }) => w.strongs)).toEqual(['G0129', 'G1242']);
  });
  it('counts a passage once, however often it is named', async () => {
    const { data } = await check([{ type: 'observation', text: 'God said it', refs: 'Gen 1:1' }], '--read', 'Genesis 1:1-20; Genesis 1:15-40; Genesis 1', '--scope', 'Genesis 1; Genesis 1:1-9; Genesis 9');
    expect(data.read).toEqual({ scope: 'Genesis 1; Genesis 1:1-9; Genesis 9', chapters: 2, read: 1, not_read: 'Genesis 9' });
  });
  it('says which findings are linked already, and never that one is new', async () => {
    const { data } = await check([
      { type: 'conclusion', text: 'He was forsaken, as the psalm says', refs: 'Matt 27:46; Ps 22:1; Prov 14:34' },
      { type: 'pattern', text: 'Kindness from the LORD', refs: 'Ruth 1:8; Ruth 2:20' },
      { type: 'pattern', text: 'A covenant', refs: 'Gen 9:9; Heb 9:15' },
    ]);
    // the order they're given in is the Bible's
    expect(data.notes[0].already_linked).toEqual({ by_readers: [{ from: 'Matthew 27:46', to: 'Psalms 22:1', votes: 83 }], by_wording: [], not_linked: ['Proverbs 14:34'] });
    expect(data.notes[1].already_linked).toEqual({ by_readers: [], by_wording: [{ from: 'Ruth 1:8', to: 'Ruth 2:20', tier: 'allusion', shared: 'עשה חסד עם' }], not_linked: [] });
    expect(data.notes[2].already_linked).toEqual({ by_readers: [], by_wording: [], not_linked: ['Genesis 9:9', 'Hebrews 9:15'] });
    expect(data.on_what_is_new).toContain("never that it's new");
  });
  it('has nothing to say about links for what is only seen, given up, or in one chapter', async () => {
    const { data } = await check([
      { type: 'observation', text: 'Forsaken', refs: 'Matt 27:46; Ps 22:1' },
      { type: 'pattern', text: 'Forsaken', refs: 'Matt 27:46; Ps 22:1', status: 'refuted' },
      { type: 'pattern', text: 'A covenant', refs: 'Gen 9:9; Gen 9:10' },
    ]);
    for (const n of data.notes) expect(n).not.toHaveProperty('already_linked');
    expect(data).not.toHaveProperty('on_what_is_new');
  });
  it('says plainly what is wrong with a notebook', async () => {
    const wrong = async (notes: unknown): Promise<string> => (await check(notes)).error ?? '';
    expect(await wrong('not json')).toContain('must be JSON');
    expect(await wrong([])).toContain('at least one note');
    expect(await wrong([{ type: 'idea', text: 'x', refs: 'Gen 1:1' }])).toContain('Note #1: type must be one of');
    expect(await wrong([{ type: 'observation', text: 'x' }])).toContain('Note #1 has no verses');
    expect(await wrong([{ type: 'observation', text: 'x', refs: 'Genesis' }])).toContain('at most 30 together');
    expect(await wrong([{ type: 'counterexample', text: 'x', refs: 'Gen 1:1', against: 1 }])).toContain('the number of the pattern it tests');
    expect(await wrong([null])).toContain('Note #1');
  });
  it("checks a session's own notebook", async () => {
    await ask(dir, 'study', 'start', 'Ruth', '--name', 'ruth');
    expect((await ask(dir, 'study', 'check')).error).toContain('notebook is empty');
    await ask(dir, 'study', 'next');
    await ask(dir, 'study', 'note', 'Naomi asks for kindness', '--type', 'observation', '--refs', 'Ruth 1:8');
    const { data } = await ask(dir, 'study', 'check');
    expect(data).toMatchObject({ read: { scope: 'Ruth', read: 1, not_read: 'Ruth 2' }, notes: [{ id: 1, refs: 'Ruth 1:8' }] });
  });
});
