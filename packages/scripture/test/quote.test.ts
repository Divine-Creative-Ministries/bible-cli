import { beforeEach, describe, expect, it } from 'vitest';
import { setPacks } from '../src/packs.ts';
import { posterWords } from '../src/quote.ts';

const PSALM = new Map([
  [19023001, 'A Psalm of David. The LORD is my shepherd; I shall not want.'],
  [19023002, 'He makes me lie down in green pastures; He leads me beside quiet waters.'],
  [19023003, 'He restores my soul;'],
  [19023004, 'I will fear no evil, for You are with me;'],
]);
beforeEach(() =>
  setPacks({
    installed: () => true,
    open: async () => ({
      getAllAsync: async <T>(_: string, from: number, to: number) => [...PSALM].filter(([v]) => v >= from && v <= to).map(([verse_id, text]) => ({ verse_id, verse: verse_id % 1000, text })) as T[],
      getFirstAsync: async () => null,
    }),
  } as unknown as Parameters<typeof setPacks>[0]),
);

describe('verses for a poster', () => {
  it('come in every length, the longest first, each tidied where it ends', async () => {
    expect(await posterWords('BSB', [19023002, 19023001, 19023003])).toEqual([
      { verses: [19023001, 19023002, 19023003], text: 'The LORD is my shepherd; I shall not want. He makes me lie down in green pastures; He leads me beside quiet waters. He restores my soul' },
      { verses: [19023001, 19023002], text: 'The LORD is my shepherd; I shall not want. He makes me lie down in green pastures; He leads me beside quiet waters.' },
      { verses: [19023001], text: 'The LORD is my shepherd; I shall not want.' },
    ]);
  });
  it('show where some were left out', async () => {
    expect((await posterWords('BSB', [19023001, 19023004]))[0]!.text).toBe('The LORD is my shepherd; I shall not want. … I will fear no evil, for You are with me');
  });
  it('are nothing when nothing was picked', async () => {
    expect(await posterWords('BSB', [])).toEqual([]);
  });
});
