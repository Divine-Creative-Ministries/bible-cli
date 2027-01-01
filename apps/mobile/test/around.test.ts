import { describe, expect, it, vi } from 'vitest';
import { inShort, opensOn } from '../src/components/around/opens';

vi.mock('@/data/packs', () => ({ isInstalled: () => false, openPack: async () => null }));

describe('what "Around this passage" opens on', () => {
  it('is a chapter, or the verses that were picked in the order of the Bible', () => {
    expect(opensOn('43004000')).toEqual({ at: 'chapter', book: 43, chapter: 4 });
    expect(opensOn('43004007')).toEqual({ at: 'verses', verses: [43004007] });
    expect(opensOn('43004009,43004007,43004007')).toEqual({ at: 'verses', verses: [43004007, 43004009] });
  });
  it('is nothing when a link names no passage', () => {
    for (const v of [undefined, '', 'John 4', '0', '-43004007', '43004007.5', '43022000', '67001001', '43004007,', '43004007,x', '43004007,44001001', '1e99'])
      expect(opensOn(v), String(v)).toBeNull();
  });
});

describe('the line on the way in', () => {
  const it_ = (name: string) => ({ it: { name }, verses: [43004005] });
  const found = (notes: number, places: string[], people: string[], footnotes = 0) => ({ notes: Array(notes).fill({}), footnotes: Array(footnotes).fill({}), essays: [], places: places.map(it_), people: people.map(it_) }) as never;
  it('says how many notes there are and who and where', () => {
    expect(inShort(found(1, ['Sychar'], ['Jacob', 'Joseph']))).toBe('1 note · Sychar, Jacob, Joseph');
    expect(inShort(found(3, ['Sychar'], ['Jacob', 'Joseph', 'Jesus']))).toBe('3 notes · Sychar, Jacob and 2 more');
    expect(inShort(found(2, [], []))).toBe('2 notes');
    expect(inShort(found(2, [], [], 1))).toBe('3 notes');
    expect(inShort(found(0, [], [], 1))).toBe('1 note');
    expect(inShort(found(0, [], []))).toBe('');
  });
});
