import { describe, expect, it } from 'vitest';
import { noteDoc, noteMarkdown, type Mark, type Node } from '../src/noteDoc.ts';
import { saysTheSame, unmarked } from '../src/noteWords.ts';

const again = (md: string) => noteMarkdown(noteDoc(md));
const t = (text: string, ...marks: Mark['type'][]): Node => ({ type: 'text', text, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : null) });

describe('a note as a page', () => {
  it('has headings, paragraphs and lists inside lists', () => {
    expect(noteDoc('## Grace\n\nNot *earned*, but **given**.\nEven so.\n\n- One\n  - Under it\n- Two\n\n3. Third\n4. Fourth').content).toEqual([
      { type: 'heading', attrs: { level: 2 }, content: [t('Grace')] },
      { type: 'paragraph', content: [t('Not '), t('earned', 'italic'), t(', but '), t('given', 'bold'), t('.'), { type: 'hardBreak' }, t('Even so.')] },
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [t('One')] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [t('Under it')] }] }] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [t('Two')] }] },
        ],
      },
      { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [t('Third')] }] }, { type: 'listItem', content: [{ type: 'paragraph', content: [t('Fourth')] }] }] },
    ]);
  });

  it('comes back as the same note', () => {
    for (const md of [
      'Just words.',
      'One line\nand another\n\nA new paragraph',
      '# Big\n\n## Middle\n\n### Small\n\nWords',
      '- One\n- Two\n  - Two and a bit\n    - Further in\n- Three',
      '1. One\n   - A point\n   - Another\n2. Two',
      '- One\n  and more of it\n- Two',
      'Some **bold**, some ~~gone~~, and **bold with _both_**.',
      'John 3:16 (BSB) says “loved”: 2 * 3 * 4, snake_case, 50% ~ half.',
      '> A quote stays\n> as it was written',
      '| a | b |\n|---|---|\n| 1 | 2 |',
      '---',
      'בְּרֵאשִׁית **ἀγάπη** ok',
    ])
      expect(again(md)).toBe(md);
  });

  it('keeps numbers that are somebody’s own', () => {
    for (const md of [
      'John 1\n\n1. The Word in the beginning\n3. All things made through Him\n14. The Word became flesh\n\nSummary: 2 * 3 * 4 and snake_case, 🌾 אֱמֶת λόγος.',
      '3. One verse\n\n16. Another',
      '1. In order\n2. And so on\n\nThen\n\n5. Not\n4. In order',
      '01. With a nought\n02. As it was typed',
      '1. One\n1. One more\n2. And two',
      '- Verses\n  4. There is one body\n  6. One God',
    ])
      expect(again(md)).toBe(md);
    // one line changed, and nothing else
    const doc = noteDoc('1. The Word\n3. All things');
    doc.content![0]!.content!.unshift(t('Read '));
    expect(noteMarkdown(doc)).toBe('Read 1. The Word\n3. All things');
  });
  it('counts a list that’s left to it', () => {
    expect(again('1. One\n1. Two\n1. Three')).toBe('1. One\n2. Two\n3. Three');
    expect(noteDoc('7. Seven\n8. Eight').content![0]).toMatchObject({ type: 'orderedList', attrs: { start: 7 } });
  });

  it('reads the ways other editors write the same thing', () => {
    expect(again('*italic* and __bold__')).toBe('_italic_ and **bold**');
    expect(again('* One\n* Two')).toBe('- One\n- Two');
    expect(again('***both***')).toBe('**_both_**');
    expect(again('*all **of** it*')).toBe('_all_ **_of_** _it_');
    expect(again('un*believ*able')).toBe('un*believ*able');
    expect(again('One\r\nTwo')).toBe('One\nTwo');
  });

  it('puts the marks around the words, not the spaces beside them', () => {
    expect(noteMarkdown({ type: 'doc', content: [{ type: 'paragraph', content: [t('so'), t(' very ', 'bold'), t('good')] }] })).toBe('so **very** good');
    expect(noteMarkdown({ type: 'doc', content: [{ type: 'paragraph', content: [t('a '), t('  ', 'bold'), t(' b')] }] })).toBe('a    b');
  });

  it('keeps a star that was typed as a star', () => {
    const doc: Node = { type: 'doc', content: [{ type: 'paragraph', content: [t('a *star* and '), t('b', 'bold')] }] };
    expect(noteMarkdown(doc)).toBe('a \\*star\\* and **b**');
    expect(noteDoc(noteMarkdown(doc))).toEqual(doc);
  });

  it('is empty when the note is', () => {
    expect(noteDoc('')).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
    expect(noteMarkdown({ type: 'doc', content: [{ type: 'paragraph' }, { type: 'paragraph' }] })).toBe('');
  });

  it('never loses a word, whatever is thrown at it', () => {
    let seed = 7;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const bits = ['grace', 'and', '*', '**', '_', '__', '~~', ' ', ' ', '\n', '\n\n', '- ', '  - ', '1. ', '## ', '> ', '\\', 'ἀγάπη', 'שָׁלוֹם', '(', ').', '3:16', '***', '\t'];
    for (let i = 0; i < 4000; i++) {
      const md = Array.from({ length: 2 + next(16) }, () => bits[next(bits.length)]).join('');
      const once = again(md);
      expect(saysTheSame(md, once), JSON.stringify([md, once])).toBe(true);
      expect(saysTheSame(once, again(once)), JSON.stringify([once, again(once)])).toBe(true);
    }
  });

  it('reads back what it wrote, for any page an editor can make', () => {
    let seed = 11;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const some = ['grace', ' upon ', 'grace', ', ', 'John 1:16', ' and', ' 2'];
    const marks: Mark['type'][][] = [[], [], [], ['bold'], ['italic'], ['strike'], ['bold', 'italic']];
    for (let i = 0; i < 3000; i++) {
      const run = Array.from({ length: 1 + next(5) }, () => t(some[next(some.length)]!, ...marks[next(marks.length)]!));
      const md = noteMarkdown({ type: 'doc', content: [{ type: 'paragraph', content: run }] });
      const said = run.map((n) => n.text).join('').trim();
      expect(unmarked(md).replace(/[*_~\\]/g, ''), md).toBe(said);
      expect(noteDoc(md).content![0]!.content?.map((n) => n.text).join('') ?? '', md).toBe(said);
    }
  });

  it('takes an awkward note in its stride', () => {
    const from = performance.now();
    for (const md of ['**' + '*a* '.repeat(5000), '**a '.repeat(5000), '*x ' + '**a** '.repeat(5000), '_a b '.repeat(5000), '\n'.repeat(50_000) + 'a', 'a * b '.repeat(5000)]) {
      again(md);
      unmarked(md);
    }
    expect(performance.now() - from).toBeLessThan(2000);
  });
});
