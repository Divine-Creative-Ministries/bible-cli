import { describe, expect, it } from 'vitest';
import { among, tidyCode } from '../src/agentWords.ts';

describe('codes', () => {
  it('are read however they’re typed', () => {
    for (const typed of ['k7qf2m9x', 'K7QF-2M9X', ' k7qf 2m9x ', 'K7QF—2M9X!']) expect(tidyCode(typed)).toBe('K7QF-2M9X');
    expect(tidyCode('k7')).toBe('K7');
    expect(tidyCode('k7qf2m9x and more')).toBe('K7QF-2M9X');
  });
  it('are shown with two that aren’t it, and not always in the same place', () => {
    const places = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const all = among('K7QF-2M9X');
      expect(all).toHaveLength(3);
      expect(new Set(all).size).toBe(3);
      for (const c of all) expect(c).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
      places.add(all.indexOf('K7QF-2M9X'));
    }
    expect([...places].sort()).toEqual([0, 1, 2]);
  });
});
