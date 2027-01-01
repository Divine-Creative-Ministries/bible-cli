import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Draft } from '../src/drafts.ts';
import { Writing } from '../src/writing.ts';

const q = (text: string): Draft => ({ kind: 'question', id: null, text, anchors: [] });
let put: ReturnType<typeof vi.fn<(key: string, d: Draft | null) => Promise<void>>>;
let w: Writing;
beforeEach(() => {
  vi.useFakeTimers();
  put = vi.fn(async () => undefined);
  w = new Writing('a/1', put);
  return () => vi.useRealTimers();
});

describe('what you write, as you write it', () => {
  it('is kept every moment, and not only once you stop', () => {
    for (let i = 1; i <= 10; i++) {
      w.keep(q('x'.repeat(i)));
      vi.advanceTimersByTime(100);
    }
    expect(put.mock.calls.length).toBeGreaterThanOrEqual(2);
    vi.advanceTimersByTime(500);
    expect(put.mock.lastCall).toEqual(['a/1', q('x'.repeat(10))]);
  });
  it('is kept at once when the window may be going', () => {
    w.keep(q('Why'));
    w.now();
    expect(put).toHaveBeenCalledExactlyOnceWith('a/1', q('Why'));
    vi.advanceTimersByTime(1000);
    expect(put).toHaveBeenCalledTimes(1);
  });
  it('is let go of once it’s saved, and nothing that was on its way comes after', () => {
    w.keep(q('Why'));
    w.now();
    w.keep(q('Why not'));
    w.drop();
    vi.advanceTimersByTime(1000);
    expect(put.mock.calls.map(([, d]) => d)).toEqual([q('Why'), null]);
  });
  it('asks for nothing when there was never anything to keep', () => {
    w.drop();
    w.keep(q('Why'));
    w.drop();
    vi.advanceTimersByTime(1000);
    expect(put).not.toHaveBeenCalled();
  });
});
