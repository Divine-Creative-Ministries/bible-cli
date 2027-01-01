/**
 * Lets the Bible tools through, in every talk. The terminal does this for the
 * talk that's open; the desktop app has many, and some work out of sight.
 */
import { randomUUID } from 'node:crypto';
import { oursWaiting, type Item } from './words.ts';
import type { Wire } from './wire.ts';

interface Waiting {
  pendingRuntimeRequest?: { id: string; kind: string } | null;
}
type ShellNews = { kind: string; snapshot?: { threads: Array<Waiting & { id: string }> }; thread?: Waiting & { id: string }; threadId?: string; patch?: Waiting };
type TalkNews = { kind: string; projection?: { turnItems: Item[] }; event?: { type: string; payload: unknown } };

/** Answers for our own tools until the returned function is called. Anything else is left for the person. */
export function letThrough(wire: Wire, failed: (e: Error) => void = () => undefined): () => void {
  const open = new Map<string, () => void>();
  const answered = new Set<string>();

  const watch = (id: string) => {
    if (open.has(id)) return;
    const items = new Map<string, Item>();
    const look = () => {
      for (const i of oursWaiting(items.values())) {
        const requestId = i.requestId!;
        if (answered.has(requestId)) continue;
        answered.add(requestId);
        respond(wire, id, requestId, { decision: 'acceptForSession' }, () => items.get(i.id)?.status === 'waiting').catch((e: Error) => {
          answered.delete(requestId);
          failed(e);
        });
      }
    };
    open.set(
      id,
      wire.listen<TalkNews>('orchestration.subscribeThread', { threadId: id }, (n) => {
        if (n.kind === 'snapshot') n.projection?.turnItems.forEach((i) => items.set(i.id, i));
        else if (n.event?.type === 'turn-item.updated') items.set((n.event.payload as Item).id, n.event.payload as Item);
        else return;
        look();
      }),
    );
  };
  const told = (id: string, t: Waiting) => {
    if (t.pendingRuntimeRequest === undefined) return;
    if (t.pendingRuntimeRequest) return watch(id);
    open.get(id)?.();
    open.delete(id);
  };
  const stop = wire.listen<ShellNews>('orchestration.subscribeShell', {}, (n) => {
    n.snapshot?.threads.forEach((t) => told(t.id, t));
    if (n.thread) told(n.thread.id, n.thread);
    if (n.threadId && n.patch) told(n.threadId, n.patch);
  });
  return () => {
    stop();
    open.forEach((f) => f());
    open.clear();
  };
}

/** Answers a request. `still` says whether it's still asking: another window may have answered first. */
export async function respond(wire: Wire, threadId: string, requestId: string, answer: { decision?: string; answers?: Record<string, unknown> }, still: () => boolean = () => true): Promise<void> {
  for (let tries = 0; ; tries++) {
    try {
      return void (await wire.call('orchestration.dispatchCommand', { type: 'runtime-request.respond', commandId: randomUUID(), threadId, requestId, ...answer }));
    } catch (e) {
      if (!still()) return;
      // word of a request can get here before the engine is ready for its answer
      if (tries === 5 || !/not found/i.test(String(e))) throw e;
      await new Promise((r) => setTimeout(r, 100 * 2 ** tries));
    }
  }
}
