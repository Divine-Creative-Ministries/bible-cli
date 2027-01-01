import { byBookNum } from '@divine-creative-ministries/bible-core';
import { expect, it } from 'vitest';
import { layoutChapter, notesByVerse, splitAfter, withDoubted } from '@bible-cli/scripture/layout';
import type { ChapterData } from '@/data/bible';

const text = 'the Jews began to grumble because He had said, “I am the bread.” (And they asked, “‘Is this Jesus?’”';
const at = (words: string) => text.indexOf(words);
const chapter: ChapterData = {
  translation: 'BSB',
  book: byBookNum.get(43)!,
  chapter: 6,
  verses: [{ verse_id: 43_006_041, verse: 41, text, bridge_end: null }],
  headings: new Map([[43_006_041, ['Bread of Life']]]),
  paragraphs: [
    { verse_id: 43_006_041, eng_offset: 0, style: 'p' },
    { verse_id: 43_006_041, eng_offset: at('I am'), style: 'q1' },
    { verse_id: 43_006_041, eng_offset: at('And they'), style: 'p' },
    { verse_id: 43_006_041, eng_offset: at('Is this'), style: 'q1' },
  ],
};

it('starts a line with its opening quote or bracket, and loses no words', () => {
  const blocks = layoutChapter(chapter, { versePerLine: false, headings: true });
  expect(blocks.map((b) => (b.kind === 'heading' ? b.text : b.pieces.map((p) => p.text).join('')))).toEqual([
    'Bread of Life',
    'the Jews began to grumble because He had said, ',
    '“I am the bread.” ',
    '(And they asked, ',
    '“‘Is this Jesus?’”',
  ]);
  // the offsets still point into the verse, where the Greek is lined up
  for (const p of blocks.flatMap((b) => (b.kind === 'para' ? b.pieces : []))) expect(text.slice(p.offset, p.offset + p.text.length)).toBe(p.text);
});

const verse = (n: number, words: string) => ({ verse_id: 43_015_000 + n, verse: n, text: words, bridge_end: null });
const vine: ChapterData = {
  translation: 'BSB',
  book: byBookNum.get(43)!,
  chapter: 15,
  verses: [verse(1, 'I am the vine.'), verse(2, 'He cuts off every branch.'), verse(3, 'You are clean.'), verse(4, 'Remain in Me, and I in you.')],
  headings: new Map(),
  paragraphs: [
    { verse_id: 43_015_001, eng_offset: 0, style: 'p' },
    { verse_id: 43_015_004, eng_offset: 0, style: 'q1' },
    { verse_id: 43_015_004, eng_offset: 14, style: 'q2' },
  ],
};
const said = (blocks: ReturnType<typeof layoutChapter>) => blocks.map((b) => (b.kind === 'heading' ? b.text : b.pieces.map((p) => `${p.verseId % 1000}:${p.text}`).join('|')));

it('breaks a paragraph after a verse that has something open under it, and loses no words', () => {
  const blocks = layoutChapter(vine, { versePerLine: false, headings: true });
  expect(splitAfter(blocks, new Set())).toBe(blocks);
  const open = splitAfter(blocks, new Set([43_015_002]));
  expect(said(open)).toEqual(['1:I am the vine.|2:He cuts off every branch.', '3:You are clean.', '4:Remain in Me, ', '4:and I in you.']);
  // every part has its own key, and the first keeps the one it had
  expect(new Set(open.map((b) => b.key)).size).toBe(open.length);
  expect(open[0]!.key).toBe(blocks[0]!.key);
  expect(said(splitAfter(blocks, new Set([43_015_001, 43_015_002])))).toEqual(['1:I am the vine.', '2:He cuts off every branch.', '3:You are clean.', '4:Remain in Me, ', '4:and I in you.']);
  // nothing follows the last verse of a paragraph, and a verse of poetry isn't broken after its first line
  expect(said(splitAfter(blocks, new Set([43_015_003, 43_015_004])))).toEqual(said(blocks));
});

it('marks a note on the last verse it is about in the chapter', () => {
  const ids = vine.verses.map((v) => v.verse_id);
  const note = (id: string, ...anchors: Array<[number, number]>) => ({ id, source: { kind: id === 'agent' ? 'agent' : 'user' }, anchors: anchors.map(([start, end]) => ({ start, end })) });
  const all = [note('agent', [43_015_002, 43_015_002]), note('two', [43_015_001, 43_015_002]), note('on', [43_015_003, 43_016_005]), note('whole', [43_015_001, 43_015_999]), note('twice', [43_015_002, 43_015_002], [43_015_001, 43_015_002]), note('else', [43_014_001, 43_014_031], [1_001_001, 1_001_001])];
  const at = notesByVerse(all, ids);
  expect([...at].map(([v, n]) => [v % 1000, n.map((x) => x.id)])).toEqual([
    // yours first, whatever order they come in
    [2, ['two', 'twice', 'agent']],
    [4, ['on', 'whole']],
  ]);
  expect(notesByVerse(all, []).size).toBe(0);
});

const chapterOf = (chapter: number, verses: Array<[number, string]>, starts: number[], heading?: number): ChapterData => ({
  translation: 'KJV',
  book: byBookNum.get(43)!,
  chapter,
  verses: verses.map(([n, text]) => ({ verse_id: 43_000_000 + chapter * 1000 + n, verse: n, text, bridge_end: null })),
  headings: new Map(heading ? [[43_000_000 + chapter * 1000 + heading, ['The Woman Caught in Adultery']]] : []),
  paragraphs: starts.map((n) => ({ verse_id: 43_000_000 + chapter * 1000 + n, eng_offset: 0, style: 'p' })),
});
const page = (c: ChapterData, versePerLine = false) => withDoubted(layoutChapter(c, { versePerLine, headings: true })).map((b) => (b.kind === 'doubted' ? `(${b.text} ${b.verse})` : said([b])[0]));

it('says over a passage that some early manuscripts don’t have it, and splits a paragraph it starts inside', () => {
  const says = 'Some early manuscripts do not include John 7:53 through John 8:11.';
  const seven = chapterOf(7, [[51, 'Doth our law judge?'], [52, 'Search, and look.'], [53, 'And every man went home.']], [51]);
  expect(page(seven)).toEqual(['51:Doth our law judge?|52:Search, and look.', `(${says} 43007053)`, '53:And every man went home.']);
  expect(page(seven, true)).toEqual(['51:Doth our law judge?', '52:Search, and look.', `(${says} 43007053)`, '53:And every man went home.']);
  // it goes on in the next chapter, over that chapter's heading
  const eight = chapterOf(8, [[1, 'Jesus went.'], [2, 'And early.']], [1, 2], 1);
  expect(page(eight)).toEqual([`(${says} 43008001)`, 'The Woman Caught in Adultery', '1:Jesus went.', '2:And early.']);
  // and no other page has a line like it
  expect(page(vine)).toEqual(said(layoutChapter(vine, { versePerLine: false, headings: true })));
});
