/// <reference types="node" />
/** An agent designs a widget and shows it: what the chat is given to draw, what's kept until they say yes, and what an agent that wasn't let in doesn't get. */
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drawShown, WIDGET_LIMITS, type AgentMode, type Feed, type ShownWidget, type WidgetPart } from '@bible-cli/api-schema';
import type { Env } from '../src/env.ts';
import type { UserStore as Store } from '../src/user-store.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown, public env: unknown) {} } }));

let db: DatabaseSync;
let store: Store;
let agent: string;
/** Enough of a Durable Object's storage for UserStore. */
function storage(): DurableObjectStorage {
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
const env = { PUBLIC_ORIGIN: 'https://my.example', UPSTREAM_MCP_URL: 'https://scripture.example/mcp' } as Env;

/** The Scripture server behind the gateway: every verse says which it is, and there's one Greek word. */
async function scripture(_: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const { params: { name, arguments: args } } = JSON.parse(String(init!.body)) as { params: { name: string; arguments: Record<string, string> } };
  const say = (body: object) => Response.json({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(body) }] } });
  const { parseRef } = await import('@divine-creative-ministries/bible-core');
  const known = (args.query ?? args.strongs) === 'G3306';
  switch (name) {
    case 'passage': {
      const { start, end } = parseRef(args.ref!);
      return say({ passages: [{ translation: args.translation, verses: Array.from({ length: end - start + 1 }, (_x, i) => ({ verse_id: start + i, text: `Words of ${start + i}.` })) }] });
    }
    case 'word_study':
      return say({ results: known ? [{ lexicon_entries: [{ lemma: 'μένω', translit: 'menō', short_gloss: 'I remain, abide' }] }] : [] });
    case 'frequency':
      return say(known ? { total: 118, distribution: [{ group: 'John', count: 40 }] } : { total: 0 });
    default:
      throw new Error(`nobody expected ${name}`);
  }
}

type Said = { content: Array<{ text: string }>; structuredContent: ShownWidget & Record<string, any>; isError: boolean };
async function call(name: string, args: object = {}, by = agent): Promise<Said> {
  const { handleMcpPost } = await import('../src/mcp.ts');
  const request = new Request('https://my.example/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const res = await handleMcpPost(request, env, { waitUntil: () => undefined } as unknown as ExecutionContext, { userId: 'u', agent: store.getAgentContext(by)!, store: store as never });
  return ((await res.json()) as { result: Said }).result;
}
const connect = (mode: AgentMode, name = 'Claude') => store.upsertOAuthAgent({ clientId: `https://${name.toLowerCase()}.example/id`, displayName: name, mode });
const allow = (what: string, on: boolean) => db.prepare(`UPDATE agents SET data_access = json_set(data_access, '$.${what}', json(?)) WHERE id = ?`).run(String(on), agent);
const show = async (blocks: object[], more: object = {}, by = agent) => (await call('show_widget', { name: 'A widget', blocks, ...more }, by)).structuredContent;
const draw = (s: ShownWidget): WidgetPart => drawShown(s).parts[0]!;
/** Everything a phone would hear it has now. */
const kept = () => {
  if (!db.prepare("SELECT 1 FROM devices WHERE token_hash = 'p'").all().length) store.registerDevice({ deviceId: 'p', label: 'p', tokenHash: 'p', owner: true });
  return (store.feed('p', { after: 0, changesAfter: 0, syncAfter: null, waitMs: 0 }) as unknown as Promise<{ body: Feed }>).then((f) => f.body.changes.filter((c) => c.type === 'widget' && !c.gone));
};
const said = (r: Said) => r.content[0]!.text;

beforeEach(async () => {
  db = new DatabaseSync(':memory:');
  vi.stubGlobal('fetch', scripture);
  const { UserStore } = await import('../src/user-store.ts');
  store = new UserStore({ storage: storage() } as never, env);
  store.setConsent(true, 'app:v5-2026-12');
  agent = connect('full');
});
afterEach(() => vi.unstubAllGlobals());

const VINE = { type: 'verse', ref: 'John 15:5' };

describe('showing a widget', () => {
  it('draws it, and puts nothing in the app', async () => {
    const r = await call('show_widget', { name: 'The vine', look: 'sage', blocks: [VINE] });
    expect(r.structuredContent).toMatchObject({ widget: { name: 'The vine', look: 'sage' }, status: 'draft', id: '', app_url: '', draft_id: expect.stringMatching(/^drf_/) });
    expect(draw(r.structuredContent)).toMatchObject({ kind: 'verse', text: 'Words of 43015005.', ref: 'John 15:5' });
    expect(said(r)).toContain(r.structuredContent.draft_id!);
    expect(await kept()).toEqual([]);
  });

  it('adds it when they say so, in the color they picked', async () => {
    const { draft_id } = await show([VINE], { look: 'sage' });
    const { structuredContent: added } = await call('save_widget', { draft_id, look: 'sky' });
    expect(added).toMatchObject({ widget: { name: 'A widget', look: 'sky' }, status: 'saved', id: expect.stringMatching(/^wgt_/), app_url: `https://my.example/app/widget/${added.id}` });
    expect(await kept()).toMatchObject([{ widget: { name: 'A widget', look: 'sky', blocks: [{ type: 'verse', at: { ref: 'John 15:5' } }], replaces: null } }]);
    // the button and the agent may both ask
    const { structuredContent: again } = await call('save_widget', { draft_id });
    expect(again).toMatchObject({ id: added.id, widget: { look: 'sky' }, status: 'saved' });
    expect(await kept()).toHaveLength(1);
  });

  it('takes the place of an earlier one only once it’s added', async () => {
    const { id: first } = (await call('save_widget', { name: 'One', blocks: [VINE] })).structuredContent;
    const { draft_id } = await show([{ type: 'verse', ref: 'John 15:9' }], { replaces: first });
    expect(await kept()).toHaveLength(1);
    await call('save_widget', { draft_id });
    expect((await kept()).map((c) => c.type === 'widget' && c.widget?.replaces)).toEqual(expect.arrayContaining([null, first.replace('wgt_', '')]));
    expect(said(await call('show_widget', { name: 'x', blocks: [VINE], replaces: 'wgt_none' }))).toContain('replaces');
  });

  it('waits for an OK when the agent has to ask first', async () => {
    const asks = connect('approval', 'ChatGPT');
    const { draft_id } = await show([VINE], {}, asks);
    const r = await call('save_widget', { draft_id }, asks);
    expect(r.structuredContent.status).toBe('pending_approval');
    expect(await kept()).toEqual([]);
  });

  it('is only for looking with an agent that can read and nothing more', async () => {
    const reads = connect('read_only', 'Reader');
    const r = await call('show_widget', { name: 'x', blocks: [VINE] }, reads);
    expect(r.structuredContent).toMatchObject({ status: 'draft', draft_id: null });
    expect(said(r)).toContain('read-only');
    const { draft_id } = await show([VINE]);
    expect((await call('save_widget', { draft_id }, reads)).isError).toBe(true);
  });

  it('is for the agent that showed it, and a report isn’t a widget', async () => {
    const { draft_id } = await show([VINE]);
    const other = await call('save_widget', { draft_id }, connect('full', 'ChatGPT'));
    expect(other.isError).toBe(true);
    expect(said(other)).toContain('show_widget');
    expect(said(await call('save_report', { draft_id }))).toContain('show_report');
    expect(said(await call('save_widget', { draft_id: 'drf_none' }))).toContain('a week');
    expect(said(await call('save_widget', { draft_id, blocks: [VINE] }))).toContain('Give either');
    expect(said(await call('save_widget', { draft_id, look: 'hotpink' }))).toContain("'look'");
    expect(await kept()).toEqual([]);
  });

  it('says so when there’s no room for another, and still shows it', async () => {
    for (let i = 0; i < WIDGET_LIMITS.widgets; i++) await call('save_widget', { name: `w${i}`, blocks: [VINE] });
    const { draft_id } = await show([VINE]);
    const r = await call('save_widget', { draft_id });
    expect(r).toMatchObject({ isError: true, structuredContent: { status: 'full' } });
    expect(said(r)).toContain('delete some');
  });
});

describe('what it shows of theirs', () => {
  it('is a highlight of theirs, with its color and what they call it', async () => {
    await call('highlight', { highlights: [{ ref: 'John 15:4', color: 'rose' }] });
    const s = await show([{ type: 'highlight' }]);
    expect(draw(s)).toMatchObject({ kind: 'verse', text: 'Words of 43015004.', ref: 'John 15:4', mark: '#ef9a7d' });
    expect(draw(await show([{ type: 'highlight', color: 'sky' }]))).toMatchObject({ kind: 'question', text: 'Nothing in this color yet' });
    // a chat that's opened again next year still draws the one from then
    expect(drawShown(s, 30_000).parts[0]).toMatchObject({ kind: 'verse', text: 'Words of 43015004.' });
  });

  it('is a note, or their newest one', async () => {
    const { id } = (await call('save_note', { title: 'Staying', text: '# Staying\n\nIt **stays** in the vine.' })).structuredContent;
    expect(draw(await show([{ type: 'note' }]))).toMatchObject({ kind: 'note', title: 'Staying', text: expect.stringContaining('It stays in the vine.') });
    const { draft_id } = await show([{ type: 'note', note_id: id }]);
    await call('save_widget', { draft_id });
    // the phone knows it by its own id for it
    expect(await kept()).toMatchObject([{ widget: { blocks: [{ type: 'note', note_id: id.replace('nte_', '') }] } }]);
    expect(said(await call('show_widget', { name: 'x', blocks: [{ type: 'note', note_id: 'nte_none' }] }))).toContain('search_notes');
  });

  it('passes over a recording nobody has written about', async () => {
    const wrote = (id: string, body_md: string, created_at: number) => db.prepare("INSERT INTO study (type, id, data, updated_at) VALUES ('note', ?, ?, ?)").run(id, JSON.stringify({ title: null, body_md, type: 'journal', anchors: [], created_at }), created_at);
    wrote('01A', 'He said remain.', 1_000);
    wrote('01B', '', 2_000);
    expect(draw(await show([{ type: 'note' }]))).toMatchObject({ kind: 'note', text: 'He said remain.' });
    expect(draw(await show([{ type: 'note', note_id: '01B' }]))).toMatchObject({ kind: 'question', text: 'Nothing is written in this note yet' });
  });

  it('is a button that says what’s next, for an agent that may see it', async () => {
    await call('save_plan', { name: 'Mark', scope: 'Mark', pace: 1 });
    const button = async (does: string) => ((draw(await show([{ type: 'buttons', buttons: [{ does }] }])) as Extract<WidgetPart, { kind: 'buttons' }>).items[0]!.line);
    expect(await button('plans')).toBe('Day 1: Mark 1');
    expect(await button('journal')).toBe('');
    allow('plans', false);
    expect(await button('plans')).toBe('');
    // it isn't sent what no part of it shows
    allow('plans', true);
    expect((await show([{ type: 'buttons', buttons: [{ does: 'search' }] }])).yours).toEqual({});
  });

  it('is what’s next in a plan', async () => {
    expect(draw(await show([{ type: 'plan' }]))).toMatchObject({ kind: 'question', text: 'No plan yet' });
    await call('save_plan', { name: 'Mark', scope: 'Mark', pace: 2 });
    expect(draw(await show([{ type: 'plan' }]))).toMatchObject({ kind: 'place', top: 'Mark', big: 'Mark 1–2', line: 'Day 1 / 8', share: 0 });
  });

  it('isn’t handed to an agent that may not see it, which can still design with it', async () => {
    await call('highlight', { highlights: [{ ref: 'John 15:4', color: 'rose' }] });
    await call('save_note', { title: 'Staying', text: 'It stays.' });
    await call('save_plan', { name: 'Mark', scope: 'Mark', pace: 2 });
    const { id } = (await call('save_note', { title: 'Another’s', text: 'Kept by another.' }, connect('full', 'ChatGPT'))).structuredContent;
    for (const what of ['highlights', 'notes', 'plans', 'current_reading']) allow(what, false);
    for (const type of ['highlight', 'note', 'plan', 'resume']) {
      const r = await call('show_widget', { name: 'x', blocks: [{ type }] });
      expect(r.structuredContent.yours).toEqual({});
      expect(draw(r.structuredContent)).toMatchObject({ kind: 'question', line: 'It’s filled in on your phone' });
      expect(JSON.stringify(r)).not.toMatch(/stays|Mark 1|15:4/);
    }
    expect((await call('show_widget', { name: 'x', blocks: [{ type: 'note', note_id: id }] })).isError).toBe(true);
  });

  it('isn’t handed over at all without their agreement', async () => {
    await call('highlight', { highlights: [{ ref: 'John 15:4', color: 'rose' }] });
    store.setConsent(false, 'app:v5-2026-12');
    expect((await show([{ type: 'highlight' }, { type: 'note' }, { type: 'plan' }])).yours).toEqual({});
  });
});

describe('a word on a widget', () => {
  it('is what our lexicon says, whatever the agent says', async () => {
    const { structuredContent: s } = await call('show_widget', { blocks: [{ type: 'word', strongs: 'g3306', ref: 'John 15:4', word: 'wrong', means: 'wrong' }] });
    expect(s.widget).toMatchObject({ name: 'menō', blocks: [{ type: 'word', strongs: 'G3306', word: 'μένω', say: 'menō', means: 'I remain, abide', at: { ref: 'John 15:4' } }] });
    expect(draw(s)).toMatchObject({ kind: 'word', word: 'μένω', url: 'biblecli://read/43015004?to=43015004&look=interlinear&word=G3306' });
  });
  it('has to be one that’s written somewhere', async () => {
    expect(said(await call('show_widget', { name: 'x', blocks: [{ type: 'word', strongs: 'G9999' }] }))).toContain('G9999');
  });
});
