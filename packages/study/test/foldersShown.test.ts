import { describe, expect, it } from 'vitest';
import { anotherOn, foldersInFront } from '../src/noteWords.ts';

const f = (id: string, notes: number) => ({ id, notes });

describe('the folders over your notes', () => {
  const nine = [f('a', 1), f('b', 9), f('c', 3), f('d', 4), f('e', 5), f('f', 6), f('g', 7), f('h', 8), f('i', 2)];
  const ids = (some: Array<{ id: string }>) => some.map((x) => x.id).join('');
  it('are all there while there are few, even one more than fits, since “More” takes that place', () => {
    expect(ids(foldersInFront(nine.slice(0, 5), null))).toBe('abcde');
    expect(foldersInFront([], null)).toEqual([]);
  });
  it('are the fullest once there are many, in the order they had', () => {
    expect(ids(foldersInFront(nine, null))).toBe('bfgh');
  });
  it('always have the one you’re in', () => {
    expect(ids(foldersInFront(nine, 'a'))).toBe('abgh');
  });
});

describe('another note on a verse', () => {
  const J = 43015000;
  const on = (...runs: Array<[number, number]>) => ({ anchors: runs.map(([start, end]) => ({ start: J + start, end: J + end })) });
  it('goes on the same verses as the ones that are there', () => {
    expect(anotherOn([on([1, 5]), on([1, 5])], J + 5)).toEqual({ start: J + 1, end: J + 5 });
    expect(anotherOn([on([9, 9], [1, 5])], J + 5)).toEqual({ start: J + 1, end: J + 5 });
  });
  it('goes on the one verse when theirs differ', () => {
    expect(anotherOn([on([1, 5]), on([5, 5])], J + 5)).toEqual({ start: J + 5, end: J + 5 });
    expect(anotherOn([on([9, 9])], J + 5)).toEqual({ start: J + 5, end: J + 5 });
  });
});
