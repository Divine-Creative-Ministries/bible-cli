/** The engine's socket. It speaks the messages its own app does: requests with an id, answered once or as a stream. */

/** What the engine said went wrong. */
export class EngineError extends Error {}

interface Waiting {
  each?: (value: unknown) => void;
  ok: (value: unknown) => void;
  no: (e: Error) => void;
}
type Heard = { _tag: string; requestId?: string; values?: unknown[]; exit?: { _tag: string; value?: unknown; cause?: unknown } };

/** The sentence a person can use, wherever it is in what came back. */
export function reason(cause: unknown): string {
  const all: string[] = [];
  const walk = (x: unknown) => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (typeof x !== 'object' || x === null) return;
    for (const [k, v] of Object.entries(x)) {
      if (typeof v === 'string' && /^(message|detail|reason)$/.test(k) && v) all.push(v);
      else walk(v);
    }
  };
  walk(cause);
  return all[0] ?? 'The engine that runs your agents couldn’t do that.';
}

export const socketAt = (origin: string, ticket: string): string => `${origin.replace(/^http/, 'ws')}/ws?orchestrationProtocol=2&wsTicket=${encodeURIComponent(ticket)}`;

export class Wire {
  private ws: WebSocket | null = null;
  private waiting = new Map<string, Waiting>();
  private n = 0;
  private closing = false;
  /** it went away by itself: the engine was stopped, or updated */
  onLost: () => void = () => undefined;

  /** `dial` gives the address of the engine's socket, with a ticket to get in, each time one is needed. */
  constructor(private dial: () => Promise<string>) {}

  async open(): Promise<void> {
    const ws = new WebSocket(await this.dial());
    await new Promise<void>((ok, no) => {
      ws.onopen = () => ok();
      ws.onerror = () => no(new EngineError('Couldn’t reach the engine that runs your agents.'));
    });
    this.ws = ws;
    ws.onmessage = (e) => {
      for (const m of [JSON.parse(String(e.data)) as Heard | Heard[]].flat()) this.heard(m);
    };
    ws.onerror = null;
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      const all = [...this.waiting.values()];
      this.waiting.clear();
      all.forEach((w) => w.no(new EngineError('The engine that runs your agents stopped.')));
      if (!this.closing) this.onLost();
    };
  }
  private send(m: object): void {
    this.ws?.send(JSON.stringify(m));
  }
  private heard(m: Heard): void {
    if (m._tag === 'Ping') return this.send({ _tag: 'Pong' });
    const w = m.requestId === undefined ? undefined : this.waiting.get(m.requestId);
    if (m._tag === 'Chunk') {
      this.send({ _tag: 'Ack', requestId: m.requestId });
      m.values?.forEach((v) => w?.each?.(v));
    } else if (m._tag === 'Exit') {
      this.waiting.delete(m.requestId!);
      if (m.exit?._tag === 'Success') w?.ok(m.exit.value);
      else w?.no(new EngineError(reason(m.exit)));
    }
  }

  private ask(tag: string, payload: object, w: Waiting): string {
    if (!this.ws) throw new EngineError('The engine that runs your agents isn’t running.');
    const id = String(++this.n);
    this.waiting.set(id, w);
    this.send({ _tag: 'Request', id, tag, payload, headers: [] });
    return id;
  }
  call<T>(tag: string, payload: object = {}): Promise<T> {
    return new Promise((ok, no) => this.ask(tag, payload, { ok: ok as (v: unknown) => void, no }));
  }
  /** Listens until the returned function is called. `over` hears why, if it ends before that. */
  listen<T>(tag: string, payload: object, each: (value: T) => void, over: (e: Error | null) => void = () => undefined): () => void {
    const id = this.ask(tag, payload, { each: each as (v: unknown) => void, ok: () => over(null), no: over });
    return () => {
      if (!this.waiting.delete(id)) return;
      this.send({ _tag: 'Interrupt', requestId: id });
    };
  }
  close(): void {
    this.closing = true;
    this.ws?.close();
    this.ws = null;
  }
}
