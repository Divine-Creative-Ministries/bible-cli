import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EngineError, socketAt, Wire } from '../src/wire.ts';

/** The engine's end of the socket. */
class Pretend {
  static last: Pretend;
  sent: Array<Record<string, unknown>> = [];
  onopen?: () => void;
  onclose?: () => void;
  onerror?: (() => void) | null;
  onmessage?: (e: { data: string }) => void;
  constructor(public url: string) {
    Pretend.last = this;
    queueMicrotask(() => this.onopen?.());
  }
  send(s: string) {
    this.sent.push(JSON.parse(s));
  }
  close() {
    this.onclose?.();
  }
  say(...m: object[]) {
    this.onmessage?.({ data: JSON.stringify(m.length === 1 ? m[0] : m) });
  }
}
const opened = async () => {
  const w = new Wire(async () => socketAt('http://127.0.0.1:1', 'a ticket'));
  await w.open();
  return { w, far: Pretend.last };
};
beforeEach(() => void vi.stubGlobal('WebSocket', Pretend));
afterEach(() => void vi.unstubAllGlobals());

describe('the engine’s socket', () => {
  it('sends the ticket along, and asks for the messages it knows', async () => {
    const { far } = await opened();
    expect(far.url).toBe('ws://127.0.0.1:1/ws?orchestrationProtocol=2&wsTicket=a%20ticket');
  });
  it('matches answers to what was asked, whatever order they come in', async () => {
    const { w, far } = await opened();
    const a = w.call('one', { x: 1 });
    const b = w.call('two');
    expect(far.sent).toMatchObject([{ _tag: 'Request', id: '1', tag: 'one', payload: { x: 1 } }, { id: '2', tag: 'two', payload: {} }]);
    far.say({ _tag: 'Exit', requestId: '2', exit: { _tag: 'Success', value: 'b' } }, { _tag: 'Exit', requestId: '1', exit: { _tag: 'Success', value: 'a' } });
    expect(await Promise.all([a, b])).toEqual(['a', 'b']);
  });
  it('says why something couldn’t be done', async () => {
    const { w, far } = await opened();
    const a = w.call('one');
    far.say({ _tag: 'Exit', requestId: '1', exit: { _tag: 'Failure', cause: [{ error: { message: 'No such model.' } }] } });
    await expect(a).rejects.toThrow('No such model.');
  });
  it('hears a stream until it stops listening, and says it got each piece', async () => {
    const { w, far } = await opened();
    const got: unknown[] = [];
    const stop = w.listen('news', {}, (v) => got.push(v));
    far.say({ _tag: 'Chunk', requestId: '1', values: [1, 2] });
    far.say({ _tag: 'Ping' });
    stop();
    far.say({ _tag: 'Chunk', requestId: '1', values: [3] });
    expect(got).toEqual([1, 2]);
    expect(far.sent.slice(1).map((m) => m._tag)).toEqual(['Ack', 'Pong', 'Interrupt', 'Ack']);
  });
  it('ends everything that was waiting when the engine goes away, and says so once', async () => {
    const { w, far } = await opened();
    w.onLost = vi.fn();
    const a = w.call('one');
    const over = vi.fn();
    w.listen('news', {}, () => undefined, over);
    far.onclose!();
    await expect(a).rejects.toThrow(EngineError);
    expect(over).toHaveBeenCalledOnce();
    expect(w.onLost).toHaveBeenCalledOnce();
    // asking now fails in the ordinary way. It doesn't throw where nobody's listening
    await expect(w.call('two')).rejects.toThrow('isn’t running');
  });
  it('doesn’t call it lost when it was closed here', async () => {
    const { w } = await opened();
    w.onLost = vi.fn();
    w.close();
    expect(w.onLost).not.toHaveBeenCalled();
  });
});
