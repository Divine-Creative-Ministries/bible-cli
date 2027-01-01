import { describe, expect, it } from 'vitest';
import { asNote, inOrder, linesIn } from '@/lib/pageText';
import type { Piece } from '../modules/read-page';

/** A line of writing: its height, and about how wide that many letters are. */
const line = (text: string, x: number, y: number, h = 0.03): Piece => ({ text, x, y, w: text.length * 0.0125, h });
const page = (...lines: Piece[]) => ({ lines, paragraphs: null });

describe('a page of somebody’s notes', () => {
  const notes = [
    line('Sunday sermon', 0.07, 0.05, 0.05),
    line('Text: Romans 8:28-30', 0.07, 0.15),
    line('God works all things together for good for those who love him. Not', 0.07, 0.21),
    line('that all things are good, but that he is at work in every one of', 0.07, 0.25),
    line('them.', 0.07, 0.29),
    line('- He knows us before we know him', 0.09, 0.37),
    line('- He calls us by name and does not take it back when we wander a-', 0.09, 0.41),
    line('way', 0.11, 0.45),
    line('• even at night', 0.16, 0.49),
    line('- He finishes', 0.09, 0.53),
    line('1) Read Philippians 1:6', 0.09, 0.6),
    line('2) Call Mom', 0.09, 0.64),
    line('----', 0.09, 0.7),
    line('Pray for the trip', 0.07, 0.76),
  ];

  it('reads a tall thin stroke on its own as the word I', () => {
    expect(asNote(page(line('How do t know | am called? l can’t tell.', 0.07, 0.1), line('Not at all | 3', 0.07, 0.3)))).toBe('How do I know I am called? I can’t tell.\n\nNot at all | 3');
  });

  it('comes out with its heading, paragraphs and lists', () => {
    expect(asNote(page(...notes))).toBe(
      [
        '## Sunday sermon',
        '',
        'Text: Romans 8:28-30',
        '',
        'God works all things together for good for those who love him. Not that all things are good, but that he is at work in every one of them.',
        '',
        '- He knows us before we know him',
        '- He calls us by name and does not take it back when we wander away',
        '    - even at night',
        '- He finishes',
        '',
        '1. Read Philippians 1:6',
        '2. Call Mom',
        '',
        'Pray for the trip',
      ].join('\n'),
    );
  });

  it('goes by the system’s paragraphs where it has them', () => {
    const paragraphs = [
      { ...line('Small group', 0.1, 0.1), title: true },
      { ...line('• Dead in sin', 0.1, 0.2), title: false },
      { ...line('Grace is a gift, so it can’t be earned.', 0.1, 0.3), title: false },
    ];
    expect(asNote({ lines: [], paragraphs })).toBe('## Small group\n\n- Dead in sin\n\nGrace is a gift, so it can’t be earned.');
  });

  it('is nothing when there was nothing on it', () => {
    expect(asNote(page())).toBe('');
    expect(asNote({ lines: [], paragraphs: [] })).toBe('');
    expect(asNote(page(line('——', 0.1, 0.1)))).toBe('');
  });
});

describe('a page in two columns', () => {
  const left = Array.from({ length: 8 }, (_, i) => line(`left ${i} of the words on it`, 0.05, 0.1 + i * 0.05));
  const right = Array.from({ length: 6 }, (_, i) => line(`right ${i} of the words on it`, 0.55, 0.11 + i * 0.05));
  const head = line('ROMANS 8 AND THE LAW OF THE SPIRIT OF LIFE', 0.25, 0.02);

  it('is read down one and then the other, under what runs across both', () => {
    const mixed = [...left, ...right].sort((a, b) => a.y - b.y);
    expect(inOrder([...mixed, head])).toEqual([head, ...left, ...right]);
  });

  it('only counts what’s inside the frame', () => {
    expect(linesIn(page(head, ...left, ...right), { x: 0.5, y: 0.1, w: 0.5, h: 0.1 })).toEqual([right[0]!.text, right[1]!.text]);
  });

  it('leaves a page with one column alone', () => {
    const one = Array.from({ length: 9 }, (_, i) => line('a line that goes most of the way across the page, more or less', 0.05, 0.1 + i * 0.05));
    expect(inOrder(one)).toEqual(one);
  });
});
