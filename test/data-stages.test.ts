import { describe, expect, it } from 'vitest';
import { LEMMA_FIXES, lemmaFor } from '../pipeline/lemma-fixes.js';
import { articlesFor, type Article } from '../pipeline/stages/lexicons.js';
import { greekPlace } from '../pipeline/stages/numbering.js';
import { editionParagraphs } from '../pipeline/stages/paragraphs.js';

describe('dictionary forms put right by hand', () => {
  it('gives "great" its own word, however its points are ordered', () => {
    const heap = LEMMA_FIXES[0]!.was;
    expect(lemmaFor('H1419A', heap)).toBe('גָּדוֹל');
    expect(lemmaFor('H1419A', heap.normalize('NFD'))).toBe('גָּדוֹל');
  });
  it('leaves a form that was right, and the same form where it belongs', () => {
    expect(lemmaFor('H1419A', 'גָּדוֹל')).toBe('גָּדוֹל');
    expect(lemmaFor('H1530', LEMMA_FIXES[0]!.was)).toBe(LEMMA_FIXES[0]!.was);
    expect(lemmaFor(undefined, null)).toBeNull();
  });
});

describe("a number's articles in the dictionary", () => {
  const on = (lemma: string, gloss: string, head = lemma): Article => ({ head, lemma, gloss, def: gloss });
  it('are the ones about the word the text has for it', () => {
    const { articles, matched, head } = articlesFor(['אֱלֹהִים'], [on('יהוה', 'Yahweh'), on('אֱלֹהִים', 'God')]);
    expect(articles.map((a) => a.gloss)).toEqual(['God']);
    expect({ matched, head }).toEqual({ matched: true, head: 'אֱלֹהִים' });
  });
  it('are found when only a letter that comes and goes is different', () => {
    expect(articlesFor(['גָּדוֹל'], [on('גַּל', 'heap'), on('גָּדֹל', 'great')]).articles.map((a) => a.gloss)).toEqual(['great']);
  });
  it('lead with the commonest spelling, when the text has the word two ways', () => {
    expect(articlesFor(['אִם', 'כִּי אִם'], [on('כִּי אִם', 'except'), on('אִם', 'if')]).head).toBe('אִם');
  });
  it('all stay when none fits, under the spelling the text has', () => {
    const both = [on('אבג', 'one'), on('דהז', 'two')];
    expect(articlesFor(['שָׁלוֹם'], both)).toEqual({ articles: both, matched: false, head: 'שָׁלוֹם' });
  });
  it("keep their own heading for a word the text hasn't", () => {
    expect(articlesFor([], [on('אבג', 'one')])).toMatchObject({ matched: false, head: 'אבג' });
  });
});

describe('where a verse is counted', () => {
  const native = { bookNum: 47, chapter: 13, verse: 14 };
  const ref = { verseId: 47013013, native } as Parameters<typeof greekPlace>[0];
  it("is its own number, or the KJV's when ours has no such verse", () => {
    expect(greekPlace(ref, () => true)).toBe(47013013);
    expect(greekPlace(ref, () => false)).toBe(47013014);
    expect(greekPlace({ ...ref, native: undefined } as typeof ref, () => false)).toBe(47013013);
  });
});

describe("the Greek edition's paragraphs", () => {
  it('start with a verse, or are inside one', () => {
    const xml = '<p><verse-number id="Matthew 1:1">1:1</verse-number><w>Βίβλος</w></p><p>\n<w>καὶ</w><verse-number id="Matthew 1:3">3</verse-number></p><p><title/></p>';
    expect(editionParagraphs(xml)).toEqual({ starts: ['Matthew 1:1'], inside: 1 });
  });
});
