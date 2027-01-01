import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { letThrough, respond } from '../src/gate.ts';
import type { Wire } from '../src/wire.ts';

/** An engine that writes down what it's told, and says what it's given to say. */
function pretend(fail: () => Error | null = () => null) {
  const told: Array<Record<string, unknown>> = [];
  const hear = new Map<string, (n: unknown) => void>();
  const wire = {
    call: async (_: string, payload: Record<string, unknown>) => {
      told.push(payload);
      const e = fail();
      if (e) throw e;
      return {};
    },
    listen: (tag: string, p: { threadId?: string }, each: (n: unknown) => void) => {
      const key = p.threadId ?? tag;
      hear.set(key, each);
      return () => void hear.delete(key);
    },
  } as unknown as Wire;
  return { told, wire, hear, shell: (n: object) => hear.get('orchestration.subscribeShell')!(n), talk: (id: string, n: object) => hear.get(id)!(n) };
}
const pending = { id: 'q', kind: 'command' };
const tool = (native: string, toolName: string) => ({ id: `t-${native}`, status: 'running', type: 'dynamic_tool', toolName, title: null, nativeItemRef: { driver: 'claudeAgent', nativeId: native } });
const request = (native: string, requestId: string, more: object = {}) => ({ id: `r-${native}`, status: 'waiting', type: 'approval_request', requestId, requestKind: 'command', prompt: 'mcp__bible__passage: {}', title: null, nativeItemRef: { driver: 'claudeAgent', nativeId: native }, ...more });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('letting the Bible tools through in every talk', () => {
  it('looks only at talks that are asking, however word of it comes', () => {
    const t = pretend();
    letThrough(t.wire);
    t.shell({ kind: 'snapshot', snapshot: { threads: [{ id: 'quiet', pendingRuntimeRequest: null }, { id: 'a', pendingRuntimeRequest: pending }] } });
    t.shell({ kind: 'thread.updated', thread: { id: 'b', pendingRuntimeRequest: pending } });
    t.shell({ kind: 'thread.patched', threadId: 'c', patch: { pendingRuntimeRequest: pending } });
    t.shell({ kind: 'thread.patched', threadId: 'd', patch: { title: 'New name' } });
    expect([...t.hear.keys()].sort()).toEqual(['a', 'b', 'c', 'orchestration.subscribeShell']);
    t.shell({ kind: 'thread.patched', threadId: 'b', patch: { pendingRuntimeRequest: null } });
    expect(t.hear.has('b')).toBe(false);
  });
  it('answers for ours once, and leaves the rest to the person', () => {
    const t = pretend();
    letThrough(t.wire);
    t.shell({ kind: 'thread.updated', thread: { id: 'a', pendingRuntimeRequest: pending } });
    t.talk('a', { kind: 'snapshot', projection: { turnItems: [tool('1', 'mcp__bible__passage'), request('1', 'ours'), tool('2', 'mcp__files__write'), request('2', 'theirs'), request('3', 'a command')] } });
    t.talk('a', { kind: 'event', event: { type: 'turn-item.updated', payload: request('1', 'ours') } });
    expect(t.told).toEqual([expect.objectContaining({ threadId: 'a', requestId: 'ours', decision: 'acceptForSession' })]);
  });
  it('waits for word of the tool, and never goes by what a request says', () => {
    const t = pretend();
    letThrough(t.wire);
    t.shell({ kind: 'thread.updated', thread: { id: 'a', pendingRuntimeRequest: pending } });
    t.talk('a', { kind: 'snapshot', projection: { turnItems: [request('1', 'q')] } });
    expect(t.told).toEqual([]);
    t.talk('a', { kind: 'event', event: { type: 'turn-item.updated', payload: tool('1', 'mcp__bible__search') } });
    expect(t.told).toHaveLength(1);
  });
  it('stops listening everywhere when it’s told to', () => {
    const t = pretend();
    const stop = letThrough(t.wire);
    t.shell({ kind: 'thread.updated', thread: { id: 'a', pendingRuntimeRequest: pending } });
    stop();
    expect(t.hear.size).toBe(0);
  });
});

describe('answering a request', () => {
  it('tries again when the engine isn’t ready for it, and gives up in the end', async () => {
    let times = 2;
    const t = pretend(() => (times-- > 0 ? new Error('Runtime request q was not found.') : null));
    const done = respond(t.wire, 'a', 'q', { decision: 'accept' });
    await vi.runAllTimersAsync();
    await done;
    expect(t.told).toHaveLength(3);
    const never = pretend(() => new Error('Runtime request q was not found.'));
    const over = expect(respond(never.wire, 'a', 'q', { decision: 'accept' })).rejects.toThrow('not found');
    await vi.runAllTimersAsync();
    await over;
  });
  it('is content when another window answered first', async () => {
    const t = pretend(() => new Error('That request was already answered.'));
    await expect(respond(t.wire, 'a', 'q', { decision: 'accept' }, () => false)).resolves.toBeUndefined();
    await expect(respond(t.wire, 'a', 'q', { decision: 'accept' }, () => true)).rejects.toThrow('already');
  });
});
