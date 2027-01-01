/** The chat, with an engine that only writes down what it's told. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/engine/install.ts', () => ({ unsettled: async () => ({ engine: false, consent: false }), settle: async () => undefined }));
const { Chat } = await import('../src/screen/chat.ts');
const { Canvas } = await import('../src/screen/canvas.ts');
const { PAGES } = await import('../src/look/color.ts');

import type { Engine } from '@bible-cli/agents/node';
import type { Screen, View } from '../src/screen/app.ts';

const MODEL = { slug: 'm', name: 'M', usual: true, levels: null };
const agent = (id: string) => ({ id, name: id, models: [MODEL], ready: true, looking: false, installed: true, why: null, canSignIn: true, canInstall: true });

function set(more: object = {}, from: object = {}) {
  const told: Array<{ tag: string; payload: Record<string, any> }> = [];
  let hear: (n: any) => void = () => undefined;
  const engine = {
    agents: [agent('claudeAgent')],
    get ready(): Array<ReturnType<typeof agent>> {
      return this.agents.filter((a: { ready: boolean }) => a.ready) as Array<ReturnType<typeof agent>>;
    },
    wire: {
      call: async (tag: string, payload: Record<string, any>) => void told.push({ tag, payload }),
      listen: (_: string, __: object, each: (n: any) => void) => ((hear = each), () => undefined),
    },
    open: async () => undefined,
    close: vi.fn(),
    settle: async () => undefined,
    project: async () => 'p',
    chosen: () => null,
    usual: (a: { id: string }) => ({ instanceId: a.id, model: 'm' }),
    choose: (c: object) => c,
    onAgents: () => () => undefined,
    find(c: { instanceId: string }) {
      const a = this.ready.find((x: { id: string }) => x.id === c?.instanceId);
      return a ? { agent: a, model: MODEL } : null;
    },
    ...more,
  };
  const canvas = new Canvas();
  canvas.resize(80, 24);
  const views: View[] = [];
  const s: Screen = {
    canvas,
    page: PAGES.dark,
    draw: () => views.at(-1)?.render(s),
    open: (v) => (views.push(v), void v.start?.(s)),
    close: () => views.pop()?.ended?.(),
    lend: async (work) => work(),
  };
  const chat = new Chat({ engine: engine as unknown as Engine, ...from });
  return { told, engine, s, views, chat, hear: (n: any) => hear(n), page: () => (views.at(-1)!.render(s), canvas.text().join('\n')) };
}
const settle = () => vi.advanceTimersByTimeAsync(50);
const press = async (t: ReturnType<typeof set>, ...ks: string[]) => {
  for (const k of ks) await t.views.at(-1)?.key(k.length === 1 ? { name: k, text: k } : { name: k }, t.s);
};
const request = (id: string) => ({ kind: 'event', event: { type: 'turn-item.updated', payload: { id, ordinal: 1, runId: null, status: 'waiting', type: 'approval_request', title: null, requestId: id, requestKind: 'command', prompt: 'ls ~' } } });

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }));

describe('opening a talk', () => {
  it('asks what you came with as soon as it’s ready', async () => {
    const t = set({}, { question: 'Who wrote Hebrews?' });
    t.s.open(t.chat);
    await settle();
    expect(t.told.map((x) => x.tag)).toEqual(['orchestration.launchThread']);
  });
  it('asks nothing when it’s closed before it’s ready', async () => {
    let ready!: () => void;
    const t = set({ open: () => new Promise<void>((ok) => (ready = ok)) }, { question: 'Who wrote Hebrews?' });
    t.s.open(t.chat);
    await settle();
    await press(t, 'esc');
    ready();
    await settle();
    expect(t.told).toEqual([]);
    expect(t.views).toEqual([]);
    expect(t.engine.close).toHaveBeenCalled();
  });
  it('waits for the one you chose last to be ready', async () => {
    let looked = false;
    const t = set({ agents: [agent('claudeAgent'), agent('codex')], settle: async () => void (looked = true), chosen: () => (looked ? { instanceId: 'codex', model: 'm' } : null) }, { question: 'Hello' });
    t.s.open(t.chat);
    await settle();
    expect(t.told[0]!.payload.modelSelection.instanceId).toBe('codex');
  });
  it('says what went wrong, keeps your question, and tries again on Enter', async () => {
    let down = true;
    const t = set({ open: async () => { if (down) throw new Error('Couldn’t reach the engine.'); } }, { question: 'Hello' });
    t.s.open(t.chat);
    await settle();
    expect(t.page()).toContain('Couldn’t reach the engine.');
    expect(t.page()).toContain('Hello');
    down = false;
    await press(t, 'enter');
    await settle();
    expect(t.told.map((x) => x.tag)).toEqual(['orchestration.launchThread']);
  });
  it('can open a talk from before with nobody ready to go on with it', async () => {
    const t = set({ agents: [] }, { resume: { id: 'x', title: 'Before' } });
    t.s.open(t.chat);
    await settle();
    expect(t.page()).toContain('Set up an agent to go on with');
  });
});

describe('being asked for permission', () => {
  const asked = async () => {
    const t = set({}, { question: 'Hello' });
    t.s.open(t.chat);
    await settle();
    t.told.length = 0;
    return t;
  };
  it('doesn’t take the middle of a word for a yes', async () => {
    const t = await asked();
    await press(t, 'w', 'h');
    t.hear(request('r'));
    t.page();
    // still typing: "what about…"
    for (const k of 'at yesterday') {
      await press(t, k);
      await vi.advanceTimersByTimeAsync(150);
    }
    expect(t.told).toEqual([]);
    expect(t.page()).toContain('wants to run a command on this computer');
    // a moment later, a key is an answer
    await vi.advanceTimersByTimeAsync(900);
    await press(t, 'n');
    expect(t.told.map((x) => x.payload)).toMatchObject([{ requestId: 'r', decision: 'decline' }]);
    // and what was typed is all still there
    t.hear({ kind: 'event', event: { type: 'turn-item.updated', payload: { ...request('r').event.payload, status: 'completed' } } });
    expect(t.page()).toContain('what yesterday');
  });
  it('shows the keys only once they count', async () => {
    const t = await asked();
    t.hear(request('r'));
    expect(t.page()).not.toContain('let it, this once');
    await vi.advanceTimersByTimeAsync(900);
    expect(t.page()).toContain('let it, this once');
  });
});
