/// <reference types="node" />
/** What the gateway keeps, and for how long: your page only once you've agreed, and what you sent an agent for 30 days. */
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReadingContextAck, ReadingContextUpdate, Share } from '@bible-cli/api-schema';
import type { Env } from '../src/env.ts';
import type { UserStore } from '../src/user-store.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown, public env: unknown) {} } }));

const T = Date.UTC(2026, 11, 25, 12);
const DAY = 86_400_000;

let db: DatabaseSync;
/** when the gateway asked to be woken */
let alarm: number | null;

/** The account, as it is each time the gateway wakes up. */
async function wake(env: Partial<Env> = {}): Promise<UserStore> {
  const { UserStore } = await import('../src/user-store.ts');
  const sql = {
    databaseSize: 0,
    exec(text: string, ...args: never[]) {
      const one = args.length || /^\s*(SELECT|DELETE|INSERT|UPDATE|PRAGMA)/.test(text);
      const rows = one ? db.prepare(text).all(...args) : (db.exec(text), []);
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
  const storage = { sql, transactionSync: <T>(f: () => T) => f(), setAlarm: async (at: number) => void (alarm = at) };
  return new UserStore({ storage } as never, { PUBLIC_ORIGIN: 'https://my.example', ...env } as Env);
}
const pagesKept = () => db.prepare('SELECT COUNT(*) AS n FROM reading_context').get()!.n;

let seq = 0;
const page = (chapter: number): ReadingContextUpdate => ({
  device_id: 'phone', device_label: 'iPhone', book: 43, chapter, translation: 'KJV', selected: [], app_state: 'foreground', opened_at: Date.now(), seen_at: Date.now(), seq: ++seq,
});
const read = (s: UserStore, chapter: number) => (s.putReadingContext('phone', page(chapter)) as { body: ReadingContextAck }).body;
const agree = (s: UserStore, yes: boolean) => expect(s.setConsentFromDevice('phone', yes, 'v').kind).toBe('ok');
const send = (s: UserStore) => (s.createShare('phone', { anchors: [{ start: 43015001, end: 43015001 }], translation: 'KJV', question: 'Who is the vine?', note: null, question_id: null, agent_id: null }) as { body: { share: Share } }).body.share.id;

let store: UserStore;
beforeEach(async () => {
  vi.useFakeTimers({ now: T, toFake: ['Date'] });
  db = new DatabaseSync(':memory:');
  alarm = null;
  store = await wake();
  store.registerDevice({ deviceId: 'phone', label: 'iPhone', tokenHash: 'phone', owner: true });
});
afterEach(() => void vi.useRealTimers());

describe('the page you’re on', () => {
  it('isn’t kept until you agree, even if a phone sends it', () => {
    expect(read(store, 15)).toMatchObject({ ok: true, accepted: false });
    expect(pagesKept()).toBe(0);
    agree(store, true);
    expect(read(store, 15).accepted).toBe(true);
    expect(store.currentReading()).toMatchObject({ status: 'live', ref: 'John 15' });
  });

  it('is cleared when you take your yes back', () => {
    agree(store, true);
    read(store, 15);
    agree(store, false);
    expect(pagesKept()).toBe(0);
    // agreeing again doesn't bring the old one back
    agree(store, true);
    expect(store.currentReading().status).toBe('none');
  });

  it('is cleared if it was kept before this rule and you never agreed', async () => {
    agree(store, true);
    read(store, 15);
    db.exec('DELETE FROM consent');
    expect(pagesKept()).toBe(1);
    await wake();
    expect(pagesKept()).toBe(0);
  });

  it('stays through a restart once you’ve agreed', async () => {
    agree(store, true);
    read(store, 15);
    expect((await wake()).currentReading()).toMatchObject({ ref: 'John 15' });
  });
});

describe('what you sent an agent', () => {
  it('is cleared after 30 days with no agent doing anything', async () => {
    const id = send(store);
    expect(alarm).toBe(T + 30 * DAY);
    vi.setSystemTime(T + 30 * DAY - 1);
    await store.alarm();
    expect(store.shareStatus('phone', id).kind).toBe('ok');
    expect(alarm).toBe(T + 30 * DAY);
    vi.setSystemTime(alarm!);
    await store.alarm();
    expect(store.shareStatus('phone', id).kind).toBe('missing');
    expect(db.prepare('SELECT COUNT(*) AS n FROM shares').get()!.n).toBe(0);
  });

  it('goes one at a time, each when it’s due', async () => {
    send(store);
    vi.setSystemTime(T + DAY);
    const later = send(store);
    expect(alarm).toBe(T + 30 * DAY);
    vi.setSystemTime(alarm!);
    await store.alarm();
    expect(store.shareStatus('phone', later).kind).toBe('ok');
    expect(alarm).toBe(T + 31 * DAY);
  });

  it('is cleared even if it was sent before there was an alarm for it', async () => {
    const id = send(store);
    alarm = null;
    vi.setSystemTime(T + 40 * DAY);
    const woken = await wake();
    expect(alarm).toBeLessThanOrEqual(Date.now());
    await woken.alarm();
    expect(woken.shareStatus('phone', id).kind).toBe('missing');
  });

  it('never holds up the card on the lock screen', async () => {
    store = await wake({ APNS_KEY: 'k', APNS_KEY_ID: 'i', APNS_TEAM_ID: 't' } as Partial<Env>);
    const claude = store.upsertOAuthAgent({ clientId: 'https://claude.example/id', displayName: 'Claude', mode: 'full' });
    store.putLive('phone', { start_token: 'a'.repeat(64) });
    store.logActivity(claude, 'search', 'ok');
    const card = alarm!;
    expect(card).toBeLessThan(T + DAY);
    send(store);
    expect(alarm).toBe(card);
  });
});

describe('a report an agent showed you that nobody kept', () => {
  it('is cleared after 7 days', async () => {
    const claude = store.upsertOAuthAgent({ clientId: 'https://claude.example/id', displayName: 'Claude', mode: 'full' });
    // they've turned off keeping every one
    store.putSettings('phone', { keep_reports: false });
    expect(store.keepReport(claude, { title: 'The vine', payload: {}, anchors: [], refs: [] })).toHaveProperty('draft_id');
    expect(alarm).toBe(T + 7 * DAY);
    vi.setSystemTime(alarm!);
    await store.alarm();
    expect(db.prepare('SELECT COUNT(*) AS n FROM drafts').get()!.n).toBe(0);
  });
});
