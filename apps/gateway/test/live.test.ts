import { afterEach, describe, expect, it, vi } from 'vitest';
import { push, signToken } from '../src/apns.ts';
import type { Env } from '../src/env.ts';
import { cardOf, decided, due, GAP_MS, nextLook, payload, QUIET_MS, step, validateLive, without, type Phone, type Run } from '../src/live.ts';

const T = 1_766_500_000_000;
const did = (tool: string, at: number, status = 'ok', agent = 'a1', name = 'Claude') => ({ agent, name, tool, status, count: status === 'ok' ? 3 : null, item: status === 'pending_approval' ? `item-${at}` : undefined, at });
const run = (...steps: Array<ReturnType<typeof did>>) => steps.reduce<Run | null>((r, s) => step(r, s), null)!;
const phone = (p: Partial<Phone> = {}): Phone => ({ device_id: 'd', start_token: 'aa', update_token: null, sandbox: 0, card: null, sent: 0, ...p });
const events = (r: Run, p: Phone, now: number) => due(r, [p], now).map((s) => s.event);

describe('a run', () => {
  it('counts steps and shows the latest', () => {
    const r = run(did('search', T), did('passage', T + 5000));
    expect(cardOf(r, T + 5000)).toMatchObject({ name: 'Claude', app: 'claude', steps: 2, state: 'working' });
    expect(cardOf(r, T + 5000).says).not.toBe(cardOf(run(did('search', T)), T).says);
  });

  it('starts over after a long pause', () => {
    const r = run(did('search', T), did('passage', T + QUIET_MS));
    expect(r).toMatchObject({ id: String(T + QUIET_MS), agents: { a1: { steps: 1 } } });
  });

  it('counts each agent on its own', () => {
    const r = run(did('search', T), did('search', T + 1000), did('passage', T + 2000, 'ok', 'a2', 'ChatGPT'));
    expect(cardOf(r, T + 2000)).toMatchObject({ name: 'ChatGPT', steps: 1 });
    expect(cardOf(step(r, did('passage', T + 3000)), T + 3000)).toMatchObject({ name: 'Claude', steps: 3 });
  });

  it('ends on what was saved, even when a lookup came after', () => {
    const r = run(did('save_note', T, 'saved'), did('search', T + 1000));
    expect(cardOf(r, T + 1000)).toMatchObject({ state: 'working' });
    expect(cardOf(r, T + 1000 + QUIET_MS)).toMatchObject({ state: 'done', says: 'Saved a note' });
  });

  it('says so while something waits for an OK', () => {
    const r = run(did('save_note', T, 'pending_approval'), did('search', T + 1000));
    expect(r.saved).toBeNull();
    expect(cardOf(r, T + 1000)).toMatchObject({ state: 'waiting', says: 'Waiting for your OK' });
    expect(cardOf(decided(r, `item-${T}`, true), T + 1000 + QUIET_MS)).toMatchObject({ state: 'done', says: 'Saved a note' });
    expect(cardOf(decided(r, `item-${T}`, false), T + 1000 + QUIET_MS).says).toBe(cardOf(run(did('search', T)), T).says);
  });

  it('never says something was saved when you said no', () => {
    const r = decided(run(did('save_note', T, 'pending_approval')), `item-${T}`, false);
    expect(r.saved).toBeNull();
    expect(cardOf(r, T)).toMatchObject({ state: 'working', says: 'Not saved' });
  });

  it('settles each thing it asked for on its own, and nothing it didn’t', () => {
    const r = run(did('save_note', T, 'pending_approval'), did('save_note', T + 1000, 'pending_approval'));
    expect(decided(r, 'an older one', true)).toBe(r);
    const one = decided(r, `item-${T}`, false);
    expect(cardOf(one, T + 1000)).toMatchObject({ state: 'waiting' });
    expect(cardOf(decided(one, `item-${T + 1000}`, true), T + 1000)).toMatchObject({ state: 'working', says: 'Saved a note' });
    expect(decided(one, `item-${T + 1000}`, false).saved).toBeNull();
    expect(one.rev).toBe(r.rev + 1);
  });

  it('credits whoever did it when two work at once', () => {
    const look = did('search', T + 1000, 'ok', 'a2', 'ChatGPT');
    const saved = run(did('save_note', T, 'saved'), look);
    expect(cardOf(saved, T + 1000)).toMatchObject({ name: 'ChatGPT', state: 'working' });
    expect(cardOf(saved, T + 1000 + QUIET_MS)).toMatchObject({ name: 'Claude', says: 'Saved a note', state: 'done' });
    expect(cardOf(run(did('save_note', T, 'pending_approval'), look), T + 1000)).toMatchObject({ name: 'Claude', state: 'waiting' });
  });

  it('goes on without an agent you disconnect, and what it asked for', () => {
    const r = run(did('save_note', T, 'pending_approval'), did('search', T + 1000, 'ok', 'a2', 'ChatGPT'));
    expect(cardOf(without(r, 'a1'), T + 1000)).toMatchObject({ name: 'ChatGPT', state: 'working' });
    expect(without(r, 'a1')).toMatchObject({ over: false, rev: r.rev + 1 });
    expect(without(r, 'a3')).toBe(r);
    const alone = without(run(did('save_note', T, 'saved')), 'a1');
    expect(alone).toMatchObject({ over: true, saved: null, asked: [] });
    expect(() => payload(alone, 'end', T)).not.toThrow();
  });
});

describe('what a phone is told', () => {
  const two = run(did('search', T), did('passage', T + 1000));

  it('nothing for a single lookup, and a card at the second step or a save', () => {
    expect(events(run(did('search', T)), phone(), T)).toEqual([]);
    expect(events(two, phone(), T + 1000)).toEqual(['start']);
    expect(events(run(did('save_note', T, 'saved')), phone(), T)).toEqual(['start']);
    expect(events(run(did('save_note', T, 'pending_approval')), phone(), T)).toEqual(['start']);
  });

  it('a card is opened once, then updated when there is news and somewhere to send it', () => {
    const open = phone({ card: two.id, sent: two.rev });
    expect(events(two, open, T + 1000)).toEqual([]);
    const three = step(two, did('search', T + 2000));
    expect(events(three, open, T + 2000)).toEqual([]);
    expect(events(three, { ...open, update_token: 'bb' }, T + 2000)).toEqual(['update']);
  });

  it('closes the card once it has gone quiet, whenever its address turns up', () => {
    const later = T + 1000 + QUIET_MS;
    expect(events(two, phone({ card: two.id, sent: 2, update_token: 'bb' }), later)).toEqual(['end']);
    expect(events({ ...two, over: true }, phone({ update_token: 'bb' }), T + 2000)).toEqual(['end']);
    expect(events(two, phone(), later)).toEqual([]);
  });

  it('closes a card left from an earlier run before opening another', () => {
    expect(events(two, phone({ card: 'before', update_token: 'bb' }), T + 1000)).toEqual(['end', 'start']);
  });
});

describe('when to look again', () => {
  const two = run(did('search', T), did('passage', T + 1000));
  it('at once, then no more often than the gap, then when it goes quiet', () => {
    expect(nextLook(two, [phone()], T + 1000)).toBe(T + 1000);
    const open = phone({ card: two.id, sent: two.rev, update_token: 'bb' });
    expect(nextLook(two, [open], T + 1000)).toBe(T + 1000 + QUIET_MS);
    const three = step({ ...two, sentAt: T + 1000 }, did('search', T + 1500));
    expect(nextLook(three, [open], T + 1500)).toBe(T + 1000 + GAP_MS);
  });
  it('never again once it is over', () => {
    expect(nextLook({ ...two, over: true }, [phone()], T + 5000)).toBeNull();
    expect(nextLook(two, [], T + 1000)).toBeNull();
  });
});

describe('what goes through Apple', () => {
  const two = run(did('search', T), did('passage', T + 1000));
  type Aps = { aps: Record<string, unknown> & { 'content-state': { name: string; props: string } } };

  it('is the shape the card expects, and small', () => {
    const start = payload(two, 'start', T + 1000) as Aps;
    expect(start.aps).toMatchObject({
      event: 'start', timestamp: (T + 1000) / 1000, 'attributes-type': 'LiveActivityAttributes', attributes: { url: 'biblecli://agents' }, 'input-push-token': 1,
      alert: { title: 'Claude is at work' }, 'stale-date': (T + 1000 + QUIET_MS + 60_000) / 1000,
    });
    expect(start.aps['content-state'].name).toBe('AgentAtWork');
    expect(JSON.parse(start.aps['content-state'].props)).toEqual(cardOf(two, T + 1000));
    expect(JSON.stringify(start).length).toBeLessThan(4096);
    expect(payload(two, 'update', T + 1000)).not.toHaveProperty('aps.alert');
  });

  it('takes a finished card away, unless it has something to tell you', () => {
    const later = T + 1000 + QUIET_MS;
    const leaves = (r: Run) => (payload(r, 'end', later) as Aps).aps['dismissal-date'] as number;
    expect(leaves(two)).toBeLessThan(later / 1000);
    expect(leaves(step(two, did('save_note', T + 1000, 'saved')))).toBeGreaterThan(later / 1000 + 60);
  });
});

describe('validateLive', () => {
  const t = 'ab'.repeat(40);
  it('takes either address, and only addresses', () => {
    expect(validateLive({ start_token: t })).toEqual({ start_token: t });
    expect(validateLive({ update_token: t, extra: 1 })).toEqual({ update_token: t });
    for (const bad of [undefined, null, 'x', {}, { start_token: 'zz'.repeat(40) }, { start_token: 'ab' }, { start_token: `${t}/../x` }, { start_token: t, update_token: 5 }]) expect(validateLive(bad)).toBeNull();
  });
});

describe('Apple', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function setup(answer: (url: string) => Response) {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const der = new Uint8Array((await crypto.subtle.exportKey('pkcs8', pair.privateKey)) as ArrayBuffer);
    const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der)).replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----\n`;
    const kv = new Map<string, string>();
    const env = {
      APNS_KEY: pem, APNS_KEY_ID: 'KEY1234567', APNS_TEAM_ID: 'TEAM123456',
      OAUTH_KV: { get: async (k: string) => JSON.parse(kv.get(k) ?? 'null') as unknown, put: async (k: string, v: string) => void kv.set(k, v) },
    } as unknown as Env;
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    vi.stubGlobal('fetch', async (url: string, init: { headers: Record<string, string> }) => {
      calls.push({ url, headers: init.headers });
      return answer(url);
    });
    return { env, calls, pair };
  }
  const p = { to: 'ab', sandbox: false, priority: 5 as const, body: {} };
  const no = (status: number, reason: string) => new Response(JSON.stringify({ reason }), { status });

  it('signs a token Apple can check, with a key pasted either way', async () => {
    const { env, pair } = await setup(() => new Response(''));
    const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    for (const key of [env.APNS_KEY!, env.APNS_KEY!.replace(/\n/g, '\\n')]) {
      const [head, claims, sig] = (await signToken({ ...env, APNS_KEY: key }, T)).split('.') as [string, string, string];
      expect(JSON.parse(atob(head))).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
      expect(JSON.parse(atob(claims))).toEqual({ iss: 'TEAM123456', iat: T / 1000 });
      expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, bytes(sig), new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
    }
  });

  it('sends to the right place and reuses one token', async () => {
    const { env, calls } = await setup(() => new Response(''));
    expect(await push(env, p, T)).toEqual({ ok: true, sandbox: false });
    await push(env, p, T + 60_000);
    expect(calls[0]!.url).toBe('https://api.push.apple.com/3/device/ab');
    expect(calls[0]!.headers).toMatchObject({ 'apns-push-type': 'liveactivity', 'apns-topic': 'org.biblecli.app.push-type.liveactivity', 'apns-priority': '5' });
    expect(calls[1]!.headers.authorization).toBe(calls[0]!.headers.authorization);
    await push(env, p, T + 46 * 60_000);
    expect(calls[2]!.headers.authorization).not.toBe(calls[0]!.headers.authorization);
  });

  it('finds a test build on Apple’s other server', async () => {
    const { env } = await setup((url) => (url.includes('sandbox') ? new Response('') : no(400, 'BadDeviceToken')));
    expect(await push(env, p, T)).toEqual({ ok: true, sandbox: true });
  });

  it('tells an address that is gone from a moment that went wrong', async () => {
    expect(await push((await setup(() => no(410, 'Unregistered'))).env, p, T)).toMatchObject({ ok: false, gone: true });
    expect(await push((await setup(() => no(400, 'BadDeviceToken'))).env, p, T)).toMatchObject({ ok: false, gone: true });
    expect(await push((await setup(() => no(429, 'TooManyRequests'))).env, p, T)).toMatchObject({ ok: false, gone: false });
    expect(await push((await setup(() => { throw new Error('down'); })).env, p, T)).toEqual({ ok: false, gone: false, reason: 'down' });
  });
});
