import type { Arrival } from '@bible-cli/study';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepInStep, type Account } from '../src/index.ts';

/** An account whose connection can be cut. Listening takes 25 seconds unless there's none. */
function cuttable(connected: boolean) {
  const at = { connected, steps: 0, sent: 0 };
  const wait = (ms: number, stop?: AbortSignal) =>
    new Promise<void>((done, no) => {
      const t = setTimeout(done, ms);
      stop?.addEventListener('abort', () => (clearTimeout(t), no(new Error('closed'))));
    });
  const account = {
    signedIn: true,
    async step() {
      at.steps++;
      if (!at.connected) throw new Error('offline');
      at.sent++;
      return { arrived: [] as Arrival[] };
    },
    async hear(seconds: number, stop?: AbortSignal) {
      if (!at.connected) throw new Error('offline');
      await wait(seconds * 1000, stop);
      return { arrived: [] as Arrival[], feed: {} };
    },
  };
  return { at, account: account as unknown as Account };
}

describe('staying in step', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

  it('sends what was changed offline once there’s a connection, without another change', async () => {
    const { at, account } = cuttable(true);
    const live = keepInStep(account, () => undefined);
    await pass(1);
    expect(at.sent).toBe(1);
    at.connected = false;
    live.changed();
    await pass(30);
    expect(at.sent).toBe(1);
    at.connected = true;
    await pass(61);
    expect(at.sent).toBe(2);
    // and only the once
    await pass(300);
    expect(at.sent).toBe(2);
    expect(await live.end()).toBe(true);
  });
  it('looks again after starting with no connection', async () => {
    const { at, account } = cuttable(false);
    const live = keepInStep(account, () => undefined);
    await pass(20);
    expect(at.sent).toBe(0);
    at.connected = true;
    await pass(61);
    expect(at.sent).toBe(1);
    expect(await live.end()).toBe(true);
  });
  it('says so when it’s closed with something still to go', async () => {
    const { at, account } = cuttable(true);
    const live = keepInStep(account, () => undefined);
    await pass(1);
    at.connected = false;
    live.changed();
    await pass(5);
    expect(await live.end()).toBe(false);
  });
  it('lets something small wait for the next time it’s on the line, or until nobody is looking', async () => {
    const { at, account } = cuttable(true);
    const live = keepInStep(account, () => undefined);
    await pass(1);
    live.soon();
    await pass(10);
    live.soon();
    expect(at.sent).toBe(1);
    // both in one go
    await pass(16);
    expect(at.sent).toBe(2);
    live.soon();
    live.leaving();
    await pass(1);
    expect(at.sent).toBe(3);
    // and there's nothing left to send on the way out a second time
    live.leaving();
    await pass(1);
    expect(at.sent).toBe(3);
    // closing doesn't lose it either
    live.soon();
    expect(await live.end()).toBe(false);
  });
  it('says there’s a connection as soon as anything gets through', async () => {
    const { at, account } = cuttable(true);
    const said: boolean[] = [];
    const live = keepInStep(account, () => undefined, (yes) => said.push(yes));
    await pass(1);
    expect(said).toEqual([true]);
    at.connected = false;
    await pass(25);
    expect(said.at(-1)).toBe(false);
    at.connected = true;
    live.changed();
    await pass(2);
    expect(said.at(-1)).toBe(true);
    await live.end();
  });
  it('says what it was asked to open, once, and only while the window is there', async () => {
    const john = { id: 'opn_1', agent: 'Claude', name: 'John 15', url: 'https://biblecli.org/read/bsb/john/15', go: true };
    let open: typeof john | null = john;
    let there = false;
    const said: Array<string | undefined> = [];
    const heard: Array<typeof john | null> = [];
    const account = {
      signedIn: true,
      step: async () => ({ arrived: [] }),
      async hear(_seconds: number, stop: AbortSignal, knows?: string) {
        said.push(knows);
        if (knows === undefined || (open?.id ?? '') === knows) await new Promise<void>((done, no) => { setTimeout(done, 25_000); stop.addEventListener('abort', () => no(new Error('closed'))); });
        return { arrived: [], feed: knows === undefined ? {} : { open } };
      },
    };
    const live = keepInStep(account as unknown as Account, () => undefined, undefined, { can: () => there, asked: (a) => heard.push(a) });
    await pass(1);
    expect([said, heard]).toEqual([[undefined], []]);
    there = true;
    await pass(26);
    expect(heard).toEqual([john]);
    expect(said.slice(0, 3)).toEqual([undefined, '', 'opn_1']);
    // another device opened it
    open = null;
    await pass(26);
    expect(heard).toEqual([john, null]);
    await live.end();
  });
});
