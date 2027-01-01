import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Heard } from '@bible-cli/asks';

afterEach(() => vi.unstubAllGlobals());

describe('what the pages hear', () => {
  it('comes through when their file ran before there was anything to listen to, as it does in a build', async () => {
    const window: { bible?: unknown } = {};
    vi.stubGlobal('window', window);
    const { onNews } = await import('~/bible/desk');
    const behind = new Set<(n: Heard) => void>();
    window.bible = { ask: async () => ({ ok: null }), news: (f: (n: Heard) => void) => (behind.add(f), () => behind.delete(f)) };
    const heard: string[] = [];
    const stop = onNews((n) => heard.push(`one ${n.kind}`));
    onNews((n) => heard.push(`two ${n.kind}`));
    const say = (n: Heard) => behind.forEach((f) => f(n));
    say({ kind: 'account' });
    stop();
    say({ kind: 'asked', how: 'in' });
    expect(heard).toEqual(['one account', 'two account', 'two asked']);
    expect(behind.size).toBe(1);
  });
});
