/// <reference types="node" />
/** An agent asks to have something open in the app: who hears of it, what they may do, and that nothing is left of it. */
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentMode, DeviceKind, Feed, OpenAnswer, OpenAnswered, OpenAsk } from '@bible-cli/api-schema';
import type { Env } from '../src/env.ts';
import { OPEN_FRESH_MS, OPEN_KEEP_MS } from '../src/opening.ts';
import type { UserStore as Store } from '../src/user-store.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown, public env: unknown) {} } }));

type Said = Record<string, any> & { isError: boolean };
let db: DatabaseSync;
let store: Store;
let claude: string;
let alarm: number | null;
const env = { PUBLIC_ORIGIN: 'https://my.example' } as Env;

function storage(): DurableObjectStorage {
  const sql = {
    databaseSize: 0,
    exec(text: string, ...args: never[]) {
      const one = args.length || /^\s*(SELECT|DELETE|INSERT|UPDATE|PRAGMA)/.test(text);
      const rows = one ? db.prepare(text).all(...args) : (db.exec(text), []);
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
  return { sql, transactionSync: <T>(f: () => T) => f(), setAlarm: async (at: number) => void (alarm = at) } as unknown as DurableObjectStorage;
}
const rpc = async (method: string, params: object, by: string) => {
  const { handleMcpPost } = await import('../src/mcp.ts');
  const request = new Request('https://my.example/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const res = await handleMcpPost(request, env, { waitUntil: () => undefined } as unknown as ExecutionContext, { userId: 'u', agent: store.getAgentContext(by)!, store: store as never });
  return ((await res.json()) as { result: any }).result;
};
async function open(args: object, by = claude): Promise<Said> {
  const r = await rpc('tools/call', { name: 'open_in_app', arguments: args }, by);
  return { ...r.structuredContent, isError: r.isError };
}
const connect = (mode: AgentMode, name = 'Claude') => store.upsertOAuthAgent({ clientId: `https://${name.toLowerCase()}.example/id`, displayName: name, mode });
/** What's kept of it now. */
const kept = () => db.prepare("SELECT value FROM settings WHERE key = 'opening'").all();

/** A device with the app open in front of somebody. `does` is what it says to each ask, the way the app would. */
function device(kind: DeviceKind, does: (a: OpenAsk) => OpenAnswer['how'] | null = () => null) {
  const hash = `h-${kind}-${Math.random()}`;
  store.registerDevice({ deviceId: hash, label: hash, tokenHash: hash, owner: true, kind });
  const at = { heard: '', asks: [] as Array<OpenAsk | null>, answers: [] as OpenAnswered[], open: true };
  const poll = async (waitMs: number) => ((await store.feed(hash, { after: Number.MAX_SAFE_INTEGER, changesAfter: Number.MAX_SAFE_INTEGER, syncAfter: null, waitMs, open: at.heard })) as { body: Feed }).body;
  const answer = (id: string, how: OpenAnswer['how']) => (store.answerOpening(hash, id, how) as { body: OpenAnswered }).body;
  const hear = async (waitMs = 0) => {
    const f = await poll(waitMs);
    if ((f.open?.id ?? '') === at.heard) return;
    at.heard = f.open?.id ?? '';
    at.asks.push(f.open!);
    const how = f.open && does(f.open);
    if (how) at.answers.push(answer(f.open!.id, how));
  };
  return {
    ...at, at, hash, hear, answer,
    /** it's in front of them: a request waits at the gateway, and another one after that */
    async watch() {
      void (async () => {
        while (at.open) await hear(20_000);
      })();
      await vi.advanceTimersByTimeAsync(1);
    },
  };
}
/** Lets the seconds the agent waits go by. */
async function after<T>(p: Promise<T>): Promise<T> {
  let done = false;
  void p.finally(() => (done = true));
  for (let i = 0; i < 40 && !done; i++) await vi.advanceTimersByTimeAsync(250);
  return p;
}
const free = (a: OpenAsk) => (a.go ? 'itself' : 'asked');

beforeEach(async () => {
  vi.useFakeTimers({ now: 1_798_000_000_000 });
  db = new DatabaseSync(':memory:');
  alarm = null;
  const { UserStore } = await import('../src/user-store.ts');
  store = new UserStore({ storage: storage() } as never, env);
  store.setConsent(true, 'app:v5-2026-12');
  claude = connect('full');
});
afterEach(() => void vi.useRealTimers());

describe('opening something in the app', () => {
  it('takes the phone there, and nothing is left of it', async () => {
    const phone = device('phone', free);
    await phone.watch();
    const did = await after(open({ ref: 'John 15:4-5' }));
    expect(did).toMatchObject({ isError: false, status: 'opened', on: 'phone', name: 'John 15:4–5', app_url: 'https://biblecli.org/read/bsb/john/15/4-5' });
    expect(phone.at.asks[0]).toEqual({ id: expect.stringMatching(/^opn_/), agent: 'Claude', name: 'John 15:4–5', url: did.app_url, go: true });
    expect(phone.at.answers).toEqual([{ ok: true, yours: true, still: true }]);
    expect(kept()).toEqual([]);
    // the log says that something was opened, and not what
    expect(JSON.stringify(db.prepare('SELECT * FROM activity').all())).toMatch(/open_in_app/);
    expect(JSON.stringify(db.prepare('SELECT * FROM activity').all())).not.toMatch(/John/);
  });

  it('waits for a tap when the agent has to ask first', async () => {
    const asks = connect('approval', 'ChatGPT');
    const phone = device('phone', free);
    await phone.watch();
    const did = await after(open({ ref: 'John 15' }, asks));
    expect(did).toMatchObject({ status: 'asked', on: 'phone', message: expect.stringContaining('only have to tap Open') });
    const [ask] = phone.at.asks;
    expect(ask).toMatchObject({ agent: 'ChatGPT', name: 'John 15', go: false });
    // an app that went anyway isn't given it
    expect(phone.answer(ask!.id, 'itself')).toEqual({ ok: true, yours: false, still: true });
    expect(phone.answer(ask!.id, 'tapped')).toEqual({ ok: true, yours: true, still: true });
    expect(kept()).toEqual([]);
  });

  it('gives a link when the app isn’t open, and is there for ten minutes', async () => {
    const phone = device('phone', free);
    const start = Date.now();
    const did = await after(open({ ref: 'Psalm 23' }));
    expect(did).toMatchObject({ isError: false, status: 'waiting', message: expect.stringContaining('https://biblecli.org/read/bsb/psalms/23') });
    expect(did.on).toBeUndefined();
    expect(alarm).toBeLessThanOrEqual(start + OPEN_KEEP_MS);

    await vi.advanceTimersByTimeAsync(OPEN_FRESH_MS);
    await phone.hear();
    // it's a while ago, so it only asks
    expect(phone.at.asks).toMatchObject([{ name: 'Psalm 23', go: false }]);
    expect(phone.answer(phone.at.asks[0]!.id, 'itself').yours).toBe(false);
    vi.setSystemTime(start + OPEN_KEEP_MS);
    await phone.hear();
    expect(phone.at.asks.at(-1)).toBeNull();
    expect(phone.answer(phone.at.asks[0]!.id, 'tapped')).toEqual({ ok: true, yours: false, still: false });
    await store.alarm();
    expect(kept()).toEqual([]);
  });

  it('waits a moment for a phone that’s busy with other news', async () => {
    const phone = device('phone', free);
    const did = open({ ref: 'John 15' });
    await vi.advanceTimersByTimeAsync(600);
    await phone.hear();
    expect(await after(did)).toMatchObject({ status: 'opened', on: 'phone' });
  });

  it('goes to one device, the phone before the computer', async () => {
    const phone = device('phone', free);
    const desk = device('desktop', free);
    await desk.watch();
    await phone.watch();
    expect(await after(open({ ref: 'John 15' }))).toMatchObject({ status: 'opened', on: 'phone' });
    expect(desk.at.asks).toEqual([]);
    expect(await after(open({ ref: 'John 16', on: 'computer' }))).toMatchObject({ status: 'opened', on: 'computer' });
    expect(phone.at.asks.filter((a) => a?.name === 'John 16')).toEqual([]);
  });

  it('goes to the computer when the phone was put away', async () => {
    const phone = device('phone');
    const desk = device('desktop', free);
    await phone.watch();
    await desk.watch();
    phone.at.open = false;
    expect(await after(open({ ref: 'John 15' }))).toMatchObject({ status: 'opened', on: 'computer' });
    // but not when they said which
    phone.at.open = true;
    await phone.watch();
    expect(await after(open({ ref: 'John 16', on: 'phone' }))).toMatchObject({ status: 'waiting' });
    expect(desk.at.asks.filter((a) => a?.name === 'John 16')).toEqual([]);
  });

  it('leaves alone what doesn’t know about it', async () => {
    const terminal = device('terminal', free);
    await terminal.watch();
    expect(await after(open({ ref: 'John 15' }))).toMatchObject({ status: 'waiting' });
    expect(terminal.at.asks).toEqual([]);
    const old = device('phone');
    const f = (await store.feed(old.hash, { after: 0, changesAfter: 0, syncAfter: null, waitMs: 0 })) as { body: Feed };
    expect(f.body).not.toHaveProperty('open');
  });

  it('plays only on the phone', async () => {
    const desk = device('desktop', free);
    await desk.watch();
    const did = await after(open({ ref: 'John 15', listen: true }));
    expect(did).toMatchObject({ status: 'waiting', app_url: 'https://biblecli.org/read/bsb/john/15?listen=1' });
    expect(desk.at.asks).toEqual([]);
    expect(await open({ ref: 'John 15', listen: true, on: 'computer' })).toMatchObject({ isError: true, error: expect.stringContaining('phone') });
    const phone = device('phone', free);
    await phone.hear();
    expect(phone.at.asks).toMatchObject([{ name: 'John 15' }]);
  });

  it('keeps only the newest', async () => {
    const phone = device('phone');
    await after(open({ ref: 'John 15' }));
    await after(open({ ref: 'John 16:1', look: 'compare' }));
    await phone.hear();
    expect(phone.at.asks).toMatchObject([{ name: 'John 16:1', url: 'https://biblecli.org/read/bsb/john/16/1?look=compare' }]);
    expect(kept()).toHaveLength(1);
  });

  it('refuses what there’s no page for', async () => {
    for (const [args, why] of [
      [{}, /ref/], [{ ref: 'Hezekiah 3' }, /ref/], [{ ref: 'John 15-16' }, /one chapter/], [{ ref: 'John 15', look: 'compare' }, /a verse/], [{ ref: 'John 15:4', look: 'mirror' }, /look/],
      [{ ref: 'John 15:4', look: 'compare', listen: true }, /not both/], [{ ref: 'John 15', id: 'nte_1' }, /not both/], [{ ref: 'John 15', on: 'fridge' }, /phone or computer/], [{ ref: 'John 15', listen: 'yes' }, /listen/],
    ] as const) {
      const r = await open(args);
      expect(r.isError, JSON.stringify(args)).toBe(true);
      expect(r.error, JSON.stringify(args)).toMatch(why);
    }
    expect(kept()).toEqual([]);
  });
});

const NOTE = { title: 'Abide', text: 'Remain in him.', refs: ['John 15:4'] };

describe('opening something of theirs', () => {
  const save = async (name: string, args: object, by = claude) => (await rpc('tools/call', { name, arguments: args }, by)).structuredContent as { id: string; status: string };

  it('is only what the agent may read, or saved itself', async () => {
    const phone = device('phone', free);
    await phone.watch();
    const { id } = await save('save_note', NOTE);
    expect(await after(open({ id }))).toMatchObject({ status: 'opened', name: 'Abide', app_url: `https://my.example/app/note/${id}` });

    const other = connect('full', 'ChatGPT');
    expect(await after(open({ id }, other))).toMatchObject({ status: 'opened' });
    db.prepare("UPDATE agents SET data_access = json_set(data_access, '$.notes', json('false'))").run();
    expect(await after(open({ id }, other))).toMatchObject({ isError: true, error: expect.stringContaining('nothing with that id') });
    expect(await after(open({ id }))).toMatchObject({ status: 'opened' });
    expect(await after(open({ id: 'nte_01HZZZZZZZZZZZZZZZZZZZZZZZ' }))).toMatchObject({ isError: true });
  });

  it('isn’t what still waits for an OK', async () => {
    const asks = connect('approval', 'ChatGPT');
    const { id, status } = await save('save_note', NOTE, asks);
    expect(status).toBe('pending_approval');
    expect(await after(open({ id }, asks))).toMatchObject({ isError: true, error: expect.stringContaining('waiting for the user') });
  });

  it('leaves no name behind when they stop sharing, or disconnect the agent', async () => {
    const { id } = await save('save_note', NOTE);
    const phone = device('phone');
    await after(open({ id }));
    expect(kept()).toHaveLength(1);
    store.setConsent(false, 'app:v5-2026-12');
    expect(kept()).toEqual([]);
    await after(open({ ref: 'John 15' }));
    expect(kept()).toHaveLength(1);
    store.revokeAgent(phone.hash, claude);
    expect(kept()).toEqual([]);
  });
});

describe('what’s allowed', () => {
  it('isn’t offered to an agent that only reads, or one it’s turned off for', async () => {
    const reads = connect('read_only', 'Grok');
    const names = async (by: string) => ((await rpc('tools/list', {}, by)).tools as Array<{ name: string }>).map((t) => t.name);
    expect(await names(reads)).not.toContain('open_in_app');
    expect(await open({ ref: 'John 15' }, reads)).toMatchObject({ isError: true });
    expect(await names(claude)).toContain('open_in_app');
    db.prepare("UPDATE agents SET data_access = json_set(data_access, '$.open', json('false')) WHERE id = ?").run(claude);
    expect(await open({ ref: 'John 15' })).toMatchObject({ isError: false, status: 'access_off', message: expect.stringContaining('open things in their app') });
    expect(kept()).toEqual([]);
  });

  it('needs no agreement for a passage', async () => {
    store.setConsent(false, 'app:v5-2026-12');
    const phone = device('phone', free);
    await phone.watch();
    expect(await after(open({ ref: 'John 15' }))).toMatchObject({ status: 'opened' });
  });
});
