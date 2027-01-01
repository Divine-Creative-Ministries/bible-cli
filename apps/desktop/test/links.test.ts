import { describe, expect, it, vi } from 'vitest';

const heard = vi.hoisted(() => new Map<string, (e: unknown, url: string) => void>());
vi.mock('electron', () => ({ app: { on: (what: string, f: (e: unknown, url: string) => void) => heard.set(what, f) } }));
const { cameBy, onLink } = await import('../main/links.ts');

describe('a link that’s opened', () => {
  it('waits for a window that isn’t there yet, and is given once', () => {
    heard.get('open-url')!(null, 'biblecli://plans');
    expect(cameBy()).toEqual({ to: 'plans' });
    expect(cameBy()).toBeNull();
  });
  it('is said as it comes, and doesn’t come again once the window has it', () => {
    const got: unknown[] = [];
    // what the window does when it hears of one
    onLink((l) => (cameBy(), got.push(l)));
    heard.get('open-url')!(null, 'biblecli://approve?code=K7QF-2M9X');
    heard.get('open-url')!(null, 'https://biblecli.org');
    expect(got).toEqual([{ to: 'approve', code: 'K7QF-2M9X' }]);
    expect(cameBy()).toBeNull();
  });
});
