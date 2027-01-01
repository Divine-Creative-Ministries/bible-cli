/// <reference types="node" />
/** An agent, the gateway's own store, and phones with real databases: what goes with a reading plan, from being made to being taken out. */
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ask, Feed, PendingItem } from '@bible-cli/api-schema';
import type { Env } from '../src/env.ts';
import type { UserStore as Store } from '../src/user-store.ts';
import { validateStudy } from '../src/study.ts';
import { validateWrite } from '../src/validate.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown, public env: unknown) {} } }));

type Study = typeof import('@bible-cli/study');

/** Enough of a Durable Object's storage for UserStore. */
function storage(): DurableObjectStorage {
  const db = new DatabaseSync(':memory:');
  const sql = {
    databaseSize: 0,
    exec(text: string, ...args: never[]) {
      const one = args.length || /^\s*(SELECT|DELETE|INSERT|UPDATE|PRAGMA)/.test(text);
      const rows = one ? db.prepare(text).all(...args) : (db.exec(text), []);
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
  return { sql, transactionSync: <T>(f: () => T) => f(), setAlarm: async () => undefined } as unknown as DurableObjectStorage;
}

const env = { PUBLIC_ORIGIN: 'https://my.example' } as Env;
let store: Store;
let agent: string;

/** One tool call, the way an agent makes it. */
async function call(name: string, args: object = {}, by = agent): Promise<Record<string, any> & { isError: boolean }> {
  const { handleMcpPost } = await import('../src/mcp.ts');
  const request = new Request('https://my.example/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;
  const res = await handleMcpPost(request, env, ctx, { userId: 'u', agent: store.getAgentContext(by)!, store: store as never });
  const { result } = (await res.json()) as { result: { structuredContent: object; isError: boolean } };
  return { ...result.structuredContent, isError: result.isError };
}

/** A phone with nothing on it yet. */
async function phone(hash: string) {
  store.registerDevice({ deviceId: hash, label: hash, tokenHash: hash, owner: true });
  vi.resetModules();
  const study = (await import('@bible-cli/study')) as Study;
  const { nodeHost } = await import('@bible-cli/study/node');
  study.setHost(nodeHost(':memory:'));
  let told: number | null = null;
  return {
    ...study,
    feed: async (after?: number) => ((await store.feed(hash, { after: 0, changesAfter: after ?? (await study.feedPlace()), syncAfter: null, waitMs: 0 })) as { body: Feed }).body,
    /** hears what's new, then tells the gateway what changed here */
    async step() {
      const feed = await this.feed();
      const news = await study.applyChanges(JSON.parse(JSON.stringify(feed.changes)));
      await study.kvSet('feedAt', feed.rev);
      const now = Date.now();
      const out = store.putStudy(hash, validateStudy({ records: JSON.parse(JSON.stringify(await (store.isConsentGranted() ? study.collectStudy(told, now) : study.collectTakedowns(told ?? 0)))) }, now));
      expect(out.kind).toBe('ok');
      told = now;
      return news;
    },
    pending: () => (store.pendingItems(hash) as { body: { items: PendingItem[] } }).body.items,
    act: (id: string, action: 'approve' | 'reject') => store.actOnItem(hash, id, action),
  };
}

const GOSPELS = { name: 'The Four Gospels', scope: 'Matthew-John', pace: 2 };
const LEARN = { type: 'question', text: 'What do you learn about Jesus here?' } as const;

beforeEach(async () => {
  const { UserStore } = await import('../src/user-store.ts');
  store = new UserStore({ storage: storage() } as never, env);
  store.setConsent(true, 'test');
  agent = store.upsertOAuthAgent({ clientId: 'https://claude.example/id', displayName: 'Claude', mode: 'full' });
});

describe('a plan with more to it', () => {
  it('reaches the phone in one piece, and is one piece of news', async () => {
    const mine = await phone('a');
    const made = await call('save_plan', { ...GOSPELS, about: 'All four, one after another.\n\nTake your time.', after: [LEARN], days: [{ day: 1, title: 'A family tree', note: 'Look for the women in it.' }] });
    expect(made).toMatchObject({ isError: false, status: 'saved', kind: 'plan' });
    expect(await mine.step()).toMatchObject([{ kind: 'plan', title: 'The Four Gospels', agent: 'Claude' }]);
    const [plan] = await mine.listPlans();
    expect(plan!.units).toHaveLength(89);
    expect(await mine.getGuide(plan!.id)).toEqual({ by: 'Claude', guide: { about: 'All four, one after another.\n\nTake your time.', after: [LEARN], days: [{ day: 1, title: 'A family tree', note: 'Look for the women in it.' }] } });
    // hearing it all again changes nothing
    expect(await mine.applyChanges((await mine.feed(0)).changes)).toEqual([]);
  });

  it('still takes a plan with nothing more to it, exactly as before', async () => {
    const v = validateWrite('save_plan', { name: 'Comfort', scope: 'Isaiah 40-55', unit: 'chapter', pace: 1 });
    expect(v.payload).toEqual({ name: 'Comfort', scope: 'Isaiah 40-55', unit: 'chapter', pace: 1, start_date: null, chapter_count: 16 });
    const mine = await phone('a');
    await call('save_plan', { name: 'Comfort', scope: 'Isaiah 40-55', unit: 'chapter', pace: 1 });
    expect((await mine.feed()).changes.map((c) => c.type)).toEqual(['plan']);
    await mine.step();
    expect(await mine.getGuide((await mine.listPlans())[0]!.id)).toBeNull();
  });

  it('lets an agent choose the passage for each day', async () => {
    const mine = await phone('a');
    const days = [{ day: 2, read: 'Jude' }, { day: 1, read: 'Psalm 63:1-8', title: 'Thirsty' }, { day: 3, read: 'John 14-17' }];
    expect(await call('save_plan', { name: 'A few days on prayer', days })).toMatchObject({ status: 'saved', refs: ['Psalms', 'Jude', 'John'] });
    await mine.step();
    const [plan] = await mine.listPlans();
    expect(plan).toMatchObject({ pace: 1, cursor: 0, units: [{ label: 'Psalm 63:1–8', start: 19063001, end: 19063008 }, { label: 'Jude', start: 65001000, end: 65001999 }, { label: 'John 14–17', start: 43014000, end: 43017999 }] });
    expect(mine.handPicked(plan!)).toBe(true);
    expect(mine.portionName(plan!.units.slice(0, 2))).toBe('Psalm 63:1–8, Jude 1');
    expect(await mine.getGuide(plan!.id)).toMatchObject({ guide: { days: [{ day: 1, title: 'Thirsty' }] } });
    // and reading on doesn't lose them at the gateway
    await mine.advancePlan(plan!.id, 1);
    await mine.step();
    const { plans } = await call('list_plans');
    expect(plans[0]).toMatchObject({ cursor: 1, day: 2, days: 3, today: ['Jude'] });
  });

  it('starts one of the plans the app has ready, with its readings', async () => {
    const mine = await phone('a');
    expect(await call('save_plan', { name: 'The Bible in 2027', ready: 'mcheyne', start: '2027-01-01', days: [{ day: 365, title: 'The last day' }] })).toMatchObject({ isError: false, status: 'saved' });
    await mine.step();
    const [plan] = await mine.listPlans();
    expect(plan).toMatchObject({ name: 'The Bible in 2027', pace: 4, cursor: 0, start_date: '2027-01-01' });
    expect(plan!.units).toEqual(mine.readyPlan('mcheyne').units());
    expect(plan!.units.slice(0, 4).map((u) => u.label)).toEqual(['Genesis 1', 'Matthew 1', 'Ezra 1', 'Acts 1']);
    expect(await mine.getGuide(plan!.id)).toMatchObject({ guide: { days: [{ day: 365, title: 'The last day' }] } });
    // a chapter at a time, and the gateway still knows the day
    await mine.advancePlan(plan!.id, 6);
    await mine.step();
    expect((await call('list_plans')).plans[0]).toMatchObject({ cursor: 6, day: 2, days: 365, today: ['Genesis 2', 'Matthew 2', 'Ezra 2', 'Acts 2'] });

    // one that's only a book and a pace is the same as asking for them
    expect(validateWrite('save_plan', { name: 'John', ready: 'john' })).toEqual(validateWrite('save_plan', { name: 'John', scope: 'John', pace: 1 }));
  });

  it('says a day a line when one waits for a yes', async () => {
    const mine = await phone('a');
    const asks = store.upsertOAuthAgent({ clientId: 'https://asks.example/id', displayName: 'Careful', mode: 'approval' });
    await call('save_plan', { name: 'Psalms', ready: 'psalms_in_a_month' }, asks);
    const [waits] = mine.pending();
    expect(waits!.body!.split('\n').slice(0, 2)).toEqual(['Day 1: Psalms 1–5, Psalms 6–8', 'Day 2: Psalms 9–11, Psalms 12–14']);
  });

  it('knows where they are in passages somebody else chose for them', async () => {
    const mine = await phone('a');
    const units = [{ label: 'Jonah 1', start: 32001000, end: 32001999 }, { label: 'Jonah 2', start: 32002000, end: 32002999 }, { label: 'Jonah 3:1–4:11', start: 32003001, end: 32004011 }];
    await mine.step();
    // whether a person or their agent made it
    const shared = (scope: string, by: string | null = null) => ({ kind: 'plan', by, name: 'Jonah, slowly', scope, unit: 'chapter', units, pace: 1, guide: null }) as unknown as Parameters<typeof mine.keepShared>[1];
    const whole = await mine.keepShared('one', shared('Chosen: Jonah 1; Jonah 2; Jonah 3:1–4:11', 'Claude'), true);
    const cut = await mine.keepShared('two', shared('Jonah 1; Jonah 2; Jon…'), true);
    await mine.advancePlan(cut.id, 3);
    await mine.step();
    const plans = async () => Object.fromEntries((await call('list_plans')).plans.map((p: { id: string }) => [p.id, p]));
    expect(await plans()).toMatchObject({ [whole.id]: { day: 1, days: 3, today: ['Jonah 1'] }, [cut.id]: { days: 3, finished: true } });

    // an app from before this sends the scope and how many there are, and never the readings
    const old = (id: string, scope: string, cursor: number) => ({ type: 'plan', id, updated_at: 5, data: { name: 'Jonah', scope, pace: 1, start_date: '2026-12-01', cursor, length: 3, created_at: 5 } });
    store.putStudy('a', validateStudy({ records: [old('plan-a', 'Chosen: Jonah 1; Jonah 2; Jonah 3:1–4:11', 2), old('plan-b', 'Jonah 1; Jonah 2; Jon…', 1), old('plan-c', 'Chosen: Jonah 1; Jonah 2', 1)] }));
    const all = await plans();
    expect(all['plan-a']).toMatchObject({ day: 3, days: 3, today: ['Jonah 3:1–4:11'] });
    // when what each day reads can't be told, where they are still can
    for (const id of ['plan-b', 'plan-c']) {
      expect(all[id]).toMatchObject({ day: 2, days: 3 });
      expect(all[id]).not.toHaveProperty('today');
      expect(all[id]).not.toHaveProperty('finished');
    }
    expect(() => validateStudy({ records: [{ ...old('plan-d', 'x', 0), data: { ...old('plan-d', 'x', 0).data, units: [{ label: 'Jonah 9', start: 32009000, end: 32009999 }] } }] })).toThrow(/isn't a reading/);
  });

  it.each([
    [{ ...GOSPELS, days: [{ day: 46, title: 'x' }] }, /this plan has 45 days/],
    [{ ...GOSPELS, days: [{ day: 1, title: 'x' }, { day: 1, note: 'y' }] }, /there twice/],
    [{ ...GOSPELS, days: [{ day: 1, read: 'John 1' }] }, /not both/],
    [{ name: 'x', days: [{ day: 1, read: 'John 1' }, { day: 3, read: 'John 2' }] }, /Day 2 has no reading/],
    [{ name: 'x', days: [{ day: 1, read: 'Hezekiah 3' }] }, /not a Bible reference/],
    [{ name: 'x' }, /'scope' is required/],
    [{ name: 'x', ready: 'horner' }, /must be one of: john, .*mcheyne/],
    [{ name: 'x', ready: 'john', pace: 2 }, /leave out 'scope', 'pace' and 'read'/],
    [{ name: 'x', ready: 'john', days: [{ day: 1, read: 'John 1' }] }, /leave out 'scope', 'pace' and 'read'/],
    [{ name: 'x', ready: 'john', days: [{ day: 22, title: 'x' }] }, /this plan has 21 days/],
    [{ ...GOSPELS, after: [{ type: 'tick', text: 'Done?' }] }, /must be one of: question, reflect, pray, verse/],
    [{ ...GOSPELS, after: [{ type: 'verse', ref: 'John 15' }] }, /too long to remember/],
    [{ ...GOSPELS, after: [LEARN, LEARN, LEARN, LEARN] }, /the limit is 3/],
    [{ ...GOSPELS, about: 'a'.repeat(1201) }, /the limit is 1200/],
    [{ ...GOSPELS, after: [{ type: 'quiz' }] }, /questions is required/],
    [{ ...GOSPELS, after: [{ type: 'quiz', questions: [{ text: 'Who?', options: ['Mary'], right: 'Mary' }] }] }, /at least two/],
    [{ ...GOSPELS, after: [{ type: 'quiz', questions: [{ text: 'Who?', options: ['Mary', 'Ruth'], right: 'Martha' }] }] }, /must be one of its options/],
    [{ ...GOSPELS, after: [{ type: 'quiz', questions: [{ text: 'Who?', options: ['Mary', 'Ruth'] }] }] }, /right is required/],
    [{ ...GOSPELS, after: [{ type: 'quiz', questions: [{ text: 'Who?', options: ['Mary', 'mary'], right: 'Mary' }] }] }, /same answer twice/],
    [{ ...GOSPELS, after: [{ type: 'quiz', questions: [{ text: 'Who?', options: ['Mary', 'All of the above'], right: 'Mary' }] }] }, /mixes the order/],
    [{ ...GOSPELS, after: [{ type: 'quiz', questions: [{ text: 'Who?', right: 'Mary' }] }] }, /only goes with options/],
    [{ ...GOSPELS, after: [{ type: 'quiz', questions: [{ text: 'Who?' }, { text: 'who?' }] }] }, /twice/],
    [{ ...GOSPELS, after: [{ type: 'quiz', questions: [{ text: 'Who?', ref: 'Hezekiah 3' }] }] }, /not a Bible reference/],
    [{ ...GOSPELS, after: [{ type: 'quiz', questions: Array.from({ length: 11 }, (_, i) => ({ text: `Q${i}` })) }] }, /the limit is 10/],
    [{ ...GOSPELS, after: [{ ...LEARN, voice: 'yes' }] }, /must be true or false/],
  ])('refuses %j', async (args, why) => {
    const r = await call('save_plan', args);
    expect(r.isError).toBe(true);
    expect(r.error).toMatch(why);
  });
});

describe('add_to_plan', () => {
  it('adds to a plan the user made, and leaves the readings, the place and their words alone', async () => {
    const mine = await phone('a');
    const id = await mine.createPlan({ name: 'John', scope: 'John', pace: 1, start_date: '2026-12-23' });
    await mine.advancePlan(id, 3);
    await mine.step();
    const { plan } = await call('list_plans', { id });
    expect(plan).toMatchObject({ id, name: 'John', day: 4, days: 21, today: ['John 4'], guide: null });
    expect(plan.schedule[20]).toEqual({ day: 21, read: ['John 21'] });

    expect(await call('add_to_plan', { id, days: [{ day: 4, note: 'She came at noon.', after: [LEARN] }] })).toMatchObject({ status: 'saved', plan_id: id });
    expect(await mine.step()).toMatchObject([{ kind: 'guide', id, title: 'John', agent: 'Claude' }]);
    expect(await mine.getPlan(id)).toMatchObject({ cursor: 3, source: { kind: 'user' } });
    expect(await mine.getGuide(id)).toEqual({ by: 'Claude', guide: { days: [{ day: 4, note: 'She came at noon.', after: [LEARN] }] } });
    // the plan itself is never sent back as something an agent made, or as deleted
    expect((await mine.feed(0)).changes.map((c) => [c.type, c.gone])).toEqual([['guide', false]]);
  });

  it('puts later ones on top, a day at a time, and can take something out', async () => {
    const mine = await phone('a');
    const { id } = await call('save_plan', { ...GOSPELS, about: 'One', after: [LEARN], days: [{ day: 1, title: 'First' }, { day: 2, title: 'Second' }] });
    await call('add_to_plan', { id, days: [{ day: 2, note: 'Instead' }, { day: 5, title: 'Fifth' }] });
    await call('add_to_plan', { id, about: 'Two', after: [], days: [{ day: 1 }] });
    await mine.step();
    const { guide } = (await mine.getGuide((await mine.listPlans())[0]!.id))!;
    expect(guide).toEqual({ about: 'Two', days: [{ day: 2, note: 'Instead' }, { day: 5, title: 'Fifth' }] });
    expect((await call('list_plans', { id })).plan.guide).toEqual(guide);
    expect((await call('list_plans')).plans[0]).toMatchObject({ has: { about: true, after_every_day: 0, days_with_something: 2 } });
    expect((await call('list_plans')).plans[0]).not.toHaveProperty('guide');
  });

  it('says what’s wrong', async () => {
    const { id } = await call('save_plan', GOSPELS);
    expect((await call('add_to_plan', { about: 'x' })).error).toMatch(/'id' is required/);
    expect((await call('add_to_plan', { id })).error).toMatch(/at least one of/);
    expect((await call('add_to_plan', { id: 'pln_nope', about: 'x' })).error).toMatch(/no plan with id/);
    expect((await call('add_to_plan', { id, days: [{ day: 1, read: 'John 1' }] })).error).toMatch(/can’t be changed/);
    expect((await call('add_to_plan', { id, days: [{ day: 90, note: 'x' }] })).error).toMatch(/45 days/);
  });

  it('doesn’t let on about a plan it may not see, and an agent that only reads can’t add', async () => {
    const mine = await phone('a');
    const own = await mine.createPlan({ name: 'John', scope: 'John', pace: 1, start_date: '2026-12-23' });
    await mine.step();
    const { id } = await call('save_plan', GOSPELS);
    const other = store.upsertOAuthAgent({ clientId: 'https://other.example/id', displayName: 'Other', mode: 'full', dataAccess: { plans: false } });
    expect((await call('add_to_plan', { id: own, about: 'x' }, other)).error).toMatch(/no plan with id/);
    expect((await call('add_to_plan', { id, about: 'x' }, other)).error).toMatch(/no plan with id/);
    const reader = store.upsertOAuthAgent({ clientId: 'https://reader.example/id', displayName: 'Reader', mode: 'read_only' });
    expect(await call('add_to_plan', { id, about: 'x' }, reader)).toMatchObject({ isError: true, status: 'read_only' });
    // consent withdrawn: only what it made itself
    store.setConsent(false, 'test');
    expect((await call('add_to_plan', { id: own, about: 'x' })).error).toMatch(/no plan with id/);
    expect(await call('add_to_plan', { id, about: 'x' })).toMatchObject({ status: 'saved' });
  });

  it('waits for a yes when it has to, in words an app from before this can show', async () => {
    const mine = await phone('a');
    const { id } = await call('save_plan', GOSPELS);
    await mine.step();
    const asks = store.upsertOAuthAgent({ clientId: 'https://asks.example/id', displayName: 'Careful', mode: 'approval' });
    await call('add_to_plan', { id, after: [{ type: 'pray', text: 'Pray for them by name', people: ['Ruth', 'Sam'] }], days: [{ day: 3 }] }, asks);
    await call('add_to_plan', { id, about: 'No thanks' }, asks);
    expect(await mine.step()).toEqual([]);
    const [no, yes] = ['No thanks', 'After every day'].map((says) => mine.pending().find((p) => p.body!.startsWith(says)));
    expect(yes).toMatchObject({ kind: 'plan', title: 'More for “The Four Gospels”', body: 'After every day. Pray for them by name (Ruth, Sam)\nTakes out what’s with day 3' });
    mine.act(no!.id, 'reject');
    mine.act(yes!.id, 'approve');
    expect(await mine.step()).toMatchObject([{ kind: 'guide', agent: 'Careful' }]);
    expect((await mine.getGuide((await mine.listPlans())[0]!.id))!.guide).toEqual({ after: [{ type: 'pray', text: 'Pray for them by name', people: ['Ruth', 'Sam'] }] });
    // one that waited for a plan that's gone has nothing to go with
    await call('add_to_plan', { id, about: 'Later' }, asks);
    await mine.deletePlan((await mine.listPlans())[0]!.id);
    await mine.step();
    expect(mine.pending()).toEqual([]);
  });
});

describe('taking it out', () => {
  it('leaves the plan and what you wrote, on every phone, and an agent can add again', async () => {
    const [a, b] = [await phone('a'), await phone('b')];
    const { id } = await call('save_plan', { ...GOSPELS, after: [LEARN] });
    await a.step();
    await b.step();
    const plan = (await a.listPlans())[0]!;
    await a.writeForPlan(plan, LEARN, { id: null, day: 1, text: 'He comes for sinners.', visible: true });
    await a.removeGuide(plan.id);
    await a.step();
    await b.step();
    for (const p of [a, b]) {
      expect(await p.getGuide(plan.id)).toBeNull();
      expect(await p.getPlan(plan.id)).not.toBeNull();
      // the feed from the beginning doesn't bring it back
      await p.applyChanges((await p.feed(0)).changes);
      expect(await p.getGuide(plan.id)).toBeNull();
    }
    expect(await a.notesForPlan(plan.id)).toMatchObject([{ body_md: 'He comes for sinners.' }]);
    expect((await call('list_plans', { id })).plan.guide).toBeNull();
    await call('add_to_plan', { id, about: 'Again' });
    await b.step();
    expect((await b.getGuide(plan.id))!.guide).toEqual({ about: 'Again' });
  });

  it('goes with the plan, even one you made, and without consent', async () => {
    const mine = await phone('a');
    const id = await mine.createPlan({ name: 'John', scope: 'John', pace: 1, start_date: '2026-12-23' });
    await mine.step();
    await call('add_to_plan', { id, about: 'x' });
    await mine.step();
    store.setConsent(false, 'test');
    await mine.deletePlan(id);
    await mine.step();
    expect((await mine.feed(0)).changes).toMatchObject([{ type: 'guide', id, gone: true }]);
  });
});

describe('what you write', () => {
  const asks: Ask[] = [LEARN, { type: 'reflect', text: 'What stayed with you?' }, { type: 'pray', text: 'Pray for them', people: ['Ruth'] }];

  it('is your own note, tied to the day, and an agent sees which one when you let it', async () => {
    const mine = await phone('a');
    await call('save_plan', { ...GOSPELS, after: asks });
    await mine.step();
    const plan = (await mine.listPlans())[0]!;
    const [q, , pray] = asks as [typeof LEARN, Ask, Extract<Ask, { type: 'pray' }>];
    const id = await mine.writeForPlan(plan, q, { id: null, day: 2, text: ' A star, and a flight. ', visible: true });
    await mine.writeForPlan(plan, pray, { id: null, day: null, text: 'Ruth\nDad', visible: false });
    const notes = await mine.notesForPlan(plan.id);
    expect(notes).toMatchObject([
      { title: q.text, body_md: 'A star, and a flight.', type: 'observation', source: { kind: 'user' }, plan_day: 2, anchors: [{ start: 40003000, end: 40003999 }, { start: 40004000, end: 40004999 }] },
      { type: 'prayer', agent_visible: false, plan_day: null, anchors: [] },
    ]);
    expect(mine.writtenFor(notes, q, 2)!.id).toBe(id);
    expect(mine.writtenFor(notes, q, 1)).toBeNull();
    expect(mine.peopleIn(mine.writtenFor(notes, pray, null)!)).toEqual(['Ruth', 'Dad']);

    await mine.step();
    const { notes: seen } = await call('search_notes');
    expect(seen).toMatchObject([{ id, plan_id: plan.id, plan_day: 2 }]);
    expect(seen).toHaveLength(1);

    // the same note after that, and gone when there's nothing left of it
    expect(await mine.writeForPlan(plan, q, { id, day: 2, text: 'A star.', visible: false })).toBe(id);
    expect(await mine.notesForPlan(plan.id)).toHaveLength(2);
    expect(await mine.writeForPlan(plan, q, { id, day: 2, text: '  ', visible: false })).toBeNull();
    expect(await mine.notesForPlan(plan.id)).toHaveLength(1);
  });

  it('stays when the plan is deleted', async () => {
    const mine = await phone('a');
    const id = await mine.createPlan({ name: 'John', scope: 'John', pace: 1, start_date: '2026-12-23' });
    await mine.writeForPlan((await mine.getPlan(id))!, LEARN, { id: null, day: 1, text: 'The Word.', visible: true });
    await mine.deletePlan(id);
    expect(await mine.listNotes()).toMatchObject([{ body_md: 'The Word.' }]);
  });
});

describe('a quiz', () => {
  const RAN = { text: 'Who ran to meet him?', options: ['His brother', 'His father', 'A servant'], right: 'His father', explain: 'He saw him from far off.', ref: 'Luke 15:20' };
  const OWN = { text: 'What does the father give him back?', explain: 'A robe, a ring, sandals, and his place as a son.', voice: true };
  const LOST = { name: 'Lost and found', scope: 'Luke 15', pace: 1, days: [{ day: 1, after: [{ type: 'quiz', title: 'The two sons', questions: [RAN, OWN] }] }] };

  it('reaches the phone with its passages looked up, and goes back to the agent the way it was given', async () => {
    const mine = await phone('a');
    const { id } = await call('save_plan', LOST);
    await mine.step();
    const plan = (await mine.listPlans())[0]!;
    const { ref: _, ...ran } = RAN;
    expect((await mine.getGuide(plan.id))!.guide.days).toEqual([{ day: 1, after: [{ type: 'quiz', title: 'The two sons', questions: [{ ...ran, at: { ref: 'Luke 15:20', start: 42015020, end: 42015020 } }, OWN] }] }]);
    expect((await call('list_plans', { id })).plan.guide.days).toEqual(LOST.days);
  });

  it('asks for a yes with its questions and not their answers', async () => {
    const mine = await phone('a');
    const asks = store.upsertOAuthAgent({ clientId: 'https://asks.example/id', displayName: 'Careful', mode: 'approval' });
    await call('save_plan', LOST, asks);
    expect(mine.pending()[0]!.body).toBe('Luke 15 · 1 a day\nAfter day 1. Quiz: The two sons\n1. Who ran to meet him? (His brother / His father / A servant)\n2. What does the father give him back?');
  });

  it('tells an agent how you did only while you let it', async () => {
    const mine = await phone('a');
    const { id } = await call('save_plan', LOST);
    await mine.step();
    const plan = (await mine.listPlans())[0]!;
    const quiz = (await mine.getGuide(plan.id))!.guide.days![0]!.after![0] as Extract<Ask, { type: 'quiz' }>;
    const [ran, own] = quiz.questions;
    const shown = async () => (await call('list_plans', { id })).plan.quiz_answers;
    expect(await shown()).toBeUndefined();
    await mine.saveAnswer(plan.id, 1, ran!, 'His brother', true);
    await mine.step();
    expect(await shown()).toEqual([{ day: 1, question: RAN.text, picked: 'His brother', correct: false, tries: 1 }]);
    await new Promise((r) => setTimeout(r, 3));
    await mine.saveAnswer(plan.id, 1, ran!, 'His father', true);
    // the one in your own words is a note like any other
    const said = await mine.writeForPlan(plan, mine.inOwnWords(own!)!, { id: null, day: 1, text: 'His place.', visible: true });
    await mine.step();
    expect(await shown()).toEqual([{ day: 1, question: RAN.text, picked: 'His father', correct: true, tries: 2 }]);
    expect((await call('get_note', { id: said })).item).toMatchObject({ body_md: 'His place.', title: OWN.text, plan_day: 1 });
    // a list of plans stays short
    expect((await call('list_plans')).plans[0]).not.toHaveProperty('answers');

    await new Promise((r) => setTimeout(r, 3));
    await mine.setAnswersVisible(plan.id, 1, false);
    await mine.step();
    expect(await shown()).toBeUndefined();
    // and reading on doesn't tell on you
    await mine.advancePlan(plan.id, 1);
    await mine.step();
    expect(await shown()).toBeUndefined();
  });

  it('works the same on a plan you made, by the id either side uses', async () => {
    const mine = await phone('a');
    const id = await mine.createPlan({ name: 'Luke', scope: 'Luke 15', pace: 1, start_date: '2026-12-23' });
    await mine.step();
    await call('add_to_plan', { id, days: LOST.days });
    await mine.step();
    const q = ((await mine.getGuide(id))!.guide.days![0]!.after![0] as Extract<Ask, { type: 'quiz' }>).questions[0]!;
    await mine.saveAnswer(id, 1, q, 'A servant', false);
    await mine.step();
    expect((await call('list_plans', { id })).plan).not.toHaveProperty('quiz_answers');
    await new Promise((r) => setTimeout(r, 3));
    await mine.setAnswersVisible(id, 1, true);
    await mine.step();
    expect((await call('list_plans', { id })).plan.quiz_answers).toMatchObject([{ picked: 'A servant', correct: false }]);
    await mine.deletePlan(id);
    expect(await mine.answersFor(id)).toEqual([]);

    // a plan an agent made goes by a longer name with it than on the phone
    const made = await call('save_plan', GOSPELS);
    await mine.step();
    const short = (await mine.listPlans())[0]!.id;
    expect(made.id).toBe(`pln_${short}`);
    expect((await call('list_plans', { id: short })).plan.id).toBe(made.id);
    expect(await call('add_to_plan', { id: short, about: 'Slowly.' })).toMatchObject({ status: 'saved', plan_id: made.id });
    expect((await call('list_plans', { id: made.id })).plan.guide).toEqual({ about: 'Slowly.' });
  });
});

describe('what you do with a report', () => {
  const REPORT = { title: 'Abide', body_md: 'Remain in him. Bear fruit.', refs: ['John 15:4'] };
  it('reaches an agent by the switch for each part', async () => {
    const mine = await phone('a');
    const { id } = await call('save_research', REPORT);
    await mine.step();
    const report = (await mine.listResearch())[0]!;
    await mine.changeKind('sky', { label: 'Ask about this' });
    await mine.markReport(report.id, ['Bear fruit.'], 'sky');
    const said = await mine.saveNote({ body_md: 'What if it’s winter?', type: 'question', anchors: [], agent_visible: true, spoken: true, report: { id: report.id, quote: 'Bear fruit.' } });
    const hidden = await mine.saveNote({ body_md: 'Not for anyone.', type: 'journal', anchors: [], agent_visible: false, report: { id: report.id, quote: null } });
    await mine.step();
    const got = await call('get_research', { id });
    expect(got).toMatchObject({ count: 1, item: { title: 'Abide' }, highlights: [{ quote: 'Bear fruit.', color: 'sky', meaning: 'Ask about this' }], comments: [{ id: said, about: 'Bear fruit.', text: 'What if it’s winter?', spoken: true }] });
    expect(JSON.stringify(got)).not.toContain(hidden);
    expect(got.item).not.toHaveProperty('marks');
    expect((await call('search_research')).research[0]).not.toHaveProperty('marks');
    expect((await call('search_notes')).notes).toMatchObject([{ id: said, research_id: id, quote: 'Bear fruit.', spoken: true }]);

    const some = store.upsertOAuthAgent({ clientId: 'https://some.example/id', displayName: 'Some', mode: 'full', dataAccess: { notes: false, highlights: false } });
    const less = await call('get_research', { id }, some);
    expect(less).toMatchObject({ count: 1, item: { title: 'Abide' } });
    for (const part of ['highlights', 'comments']) expect(less).not.toHaveProperty(part);

    // a new version carries both along, as far as it still says so
    const next = store.write(agent, { kind: 'research', tool: 'save_report', title: 'Abide, again', anchors: [{ start: 43015004, end: 43015004 }], refs: ['John 15:4'], payload: { title: 'Abide, again', body_md: 'Bear fruit. In winter, wait.', replaces: id } } as never) as unknown as { id: string };
    await mine.step();
    await new Promise((r) => setTimeout(r, 3));
    await mine.markReport(report.id, ['Remain in him.'], 'amber');
    await mine.step();
    const later = await call('get_research', { id: next.id });
    expect(later.highlights.map((h: { quote: string }) => h.quote)).toEqual(['Bear fruit.']);
    expect(later.comments).toMatchObject([{ id: said }]);
    expect((await call('get_research', { id })).highlights).toHaveLength(2);
  });
});
