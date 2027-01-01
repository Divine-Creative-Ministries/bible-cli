/// <reference types="node" />
/** What an assistant really read, said in the study it made: from what came through here, and not from its own word for it. */
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseRef } from '@divine-creative-ministries/bible-core';
import type { ShownReport } from '@bible-cli/api-schema';
import type { Env } from '../src/env.ts';
import { chaptersInWords, readWhole } from '../src/studied.ts';
import type { UserStore as Store } from '../src/user-store.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown, public env: unknown) {} } }));

let db: DatabaseSync;
let store: Store;
let agent: string;
let alarm: number | null;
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
  return { sql, transactionSync: <T>(f: () => T) => f(), setAlarm: async (at: number) => void (alarm = at) } as unknown as DurableObjectStorage;
}
const env = { PUBLIC_ORIGIN: 'https://my.example', UPSTREAM_MCP_URL: 'https://scripture.example/mcp' } as Env;

/** The Scripture server: whole chapters from read, with the end of Isaiah 52 brought along for 53, and the verses asked for from passage. */
let links = false;
async function scripture(_: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const { method, params } = JSON.parse(String(init!.body)) as { method: string; params: { name: string; arguments: Record<string, string> } };
  const say = (result: object) => Response.json({ jsonrpc: '2.0', id: 1, result });
  if (method === 'initialize') return say({ instructions: '' });
  if (method === 'tools/list') return say({ tools: ['read', 'passage', 'word_study', 'compare', 'cross_references', 'check_study', 'parse_reference'].map((name) => ({ name, inputSchema: { type: 'object' } })) });
  const { name, arguments: args } = params;
  const text = (body: object) => say({ content: [{ type: 'text', text: JSON.stringify(body) }] });
  if (name === 'read') return text({ chapters: args.scope!.split('; ').flatMap((ref) => [...(ref === 'Isaiah 53' ? [{ ref: 'Isaiah 52:13–15', text: '¶' }] : []), { ref, text: 'x' }]) });
  if (name === 'passage') {
    const { start, end } = parseRef(args.ref!);
    return text({ passages: [{ translation: 'BSB', verses: Array.from({ length: Math.min(end - start + 1, 40) }, (_x, i) => ({ verse_id: start + i, text: `Words of ${start + i}.` })) }] });
  }
  if (name === 'cross_references') return text(links ? { cross_references: [] } : { ref: args.ref!, links_waiting: 9 });
  return text({});
}

type Said = { content: Array<{ text: string }>; structuredContent: ShownReport & Record<string, unknown>; isError: boolean };
const later: Array<Promise<unknown>> = [];
async function call(name: string, args: object = {}, by = agent): Promise<Said> {
  const { handleMcpPost } = await import('../src/mcp.ts');
  const request = new Request('https://my.example/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const res = await handleMcpPost(request, env, { waitUntil: (p: Promise<unknown>) => later.push(p) } as unknown as ExecutionContext, { userId: 'u', agent: store.getAgentContext(by)!, store: store as never });
  await Promise.all(later.splice(0));
  return ((await res.json()) as { result: Said }).result;
}
const report = (refs: string[], more: object = {}) => call('show_report', { title: 'The servant', refs, blocks: [{ type: 'text', text: 'What the text says.' }], ...more });
const madeFrom = async (refs: string[], more: object = {}) => (await report(refs, more)).structuredContent.report.sources;
const minutes = (n: number) => vi.setSystemTime(Date.now() + n * 60_000);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T12:00:00Z') });
  links = false;
  alarm = null;
  db = new DatabaseSync(':memory:');
  vi.stubGlobal('fetch', scripture);
  const { UserStore } = await import('../src/user-store.ts');
  store = new UserStore({ storage: storage() } as never, env);
  store.setConsent(true, 'app:v5-2026-12');
  agent = store.upsertOAuthAgent({ clientId: 'https://claude.example/id', displayName: 'Claude', mode: 'full' });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('which chapters came whole', () => {
  const passage = (from: number, to: number, first = 1) => JSON.stringify({ passages: [{ verses: Array.from({ length: to - first + 1 }, (_, i) => ({ verse_id: from + first + i })) }] });
  const whole = (chapter: number) => ({ start: chapter * 1000, end: chapter * 1000 + 999 });
  it('is what read gives by the chapter, with the part of a scene that came along', () => {
    expect(readWhole('read', JSON.stringify({ chapters: [{ ref: 'Isaiah 52:13–15' }, { ref: 'Isaiah 53' }, { ref: 'Jude 1' }] }))).toEqual([{ start: 23052013, end: 23052015 }, whole(23053), whole(65001)]);
  });
  it('is a passage only when it has the chapter from end to end', () => {
    expect(readWhole('passage', passage(19_023_000, 6))).toEqual([whole(19023)]);
    expect(readWhole('passage', passage(19_023_000, 6, 0))).toEqual([whole(19023)]);
    expect(readWhole('passage', passage(23_053_000, 6))).toEqual([]);
  });
  it('is nothing for any other tool, or for an answer that isn’t one', () => {
    expect(readWhole('search', '{"chapters":[{"ref":"Isaiah 53"}]}')).toEqual([]);
    for (const odd of [undefined, 'no', '{}', '{"chapters":[{}]}', '{"passages":[]}']) expect(readWhole('read', odd)).toEqual([]);
  });
  it('is said in the Bible’s order, together where they follow on', () => {
    expect(chaptersInWords([40001, 23053, 23052, 1002, 23052])).toBe('Genesis 2, Isaiah 52–53, Matthew 1');
    expect(chaptersInWords(Array.from({ length: 14 }, (_, i) => 1001 + i * 2))).toMatch(/ and 2 more$/);
  });
});

describe('a report', () => {
  it('says what was read whole, what wasn’t, and what was checked, before the assistant’s own list', async () => {
    await call('read', { scope: 'Isaiah 53; Psalm 22' });
    await call('word_study', { query: 'H5650' });
    await call('word_study', { query: 'H7200' });
    await call('compare', { ref: 'Isaiah 53:5' });
    await call('check_study', { notes: [] });
    await call('parse_reference', { text: 'Isa 53' });
    expect(await madeFrom(['Isaiah 52:13-53:12', 'Acts 8:32'], { sources: ['BDB', 'Seen by Bible CLI. Read whole: everything.'] })).toEqual([
      'Seen by Bible CLI. Read whole: Isaiah 53. Not read whole: Acts 8. Also read: Psalm 22. Checks: studied a word ×2, compared translations, checked its study against the text.',
      'BDB',
    ]);
  });
  it('takes a scene that runs over a chapter line for read, and not the rest of that chapter', async () => {
    await call('read', { scope: 'Isaiah 53' });
    expect(await madeFrom(['Isaiah 52:13-53:12'])).toEqual(['Seen by Bible CLI. Read whole: Isaiah 53.']);
    expect(await madeFrom(['Isaiah 52:7', 'Isaiah 53:1'])).toEqual(['Seen by Bible CLI. Read whole: Isaiah 53. Not read whole: Isaiah 52.']);
  });
  it('tells the assistant what it didn’t read, so that it can', async () => {
    expect((await report(['Acts 8:32'])).content[0]!.text).toContain("you haven't read all of Acts 8 here");
    await call('read', { scope: 'Acts 8' });
    expect((await report(['Acts 8:32'])).content[0]!.text).not.toContain("haven't read");
  });
  it('keeps the line in the journal, where the phone shows it', async () => {
    await call('read', { scope: 'Acts 8' });
    const { id } = (await report(['Acts 8:32'])).structuredContent;
    const [kept] = store.readItems('get_research', { id: id! }) as unknown as Array<{ method: string }>;
    expect(kept!.method).toBe('Seen by Bible CLI. Read whole: Acts 8.');
    expect((await call('open_report', { id })).structuredContent.report.sources).toEqual([kept!.method]);
  });
  it('doesn’t call it following the links when they were only counted', async () => {
    await call('cross_references', { ref: 'Acts 8:32' });
    expect(await madeFrom(['Acts 8:32'])).toEqual(['Seen by Bible CLI. Not read whole: Acts 8.']);
    links = true;
    await call('cross_references', { ref: 'Acts 8:32', what_you_see: 'x' });
    expect((await madeFrom(['Acts 8:32']))[0]).toContain('Checks: followed cross-references.');
  });
  it('leaves out what belongs to an earlier study, except the chapters this one stands on', async () => {
    await call('read', { scope: 'Acts 8; Ruth 1' });
    await call('compare', { ref: 'Ruth 1:16' });
    minutes(90);
    await call('read', { scope: 'Isaiah 53' });
    expect(await madeFrom(['Acts 8:32', 'Isaiah 53:7'])).toEqual(['Seen by Bible CLI. Read whole: Isaiah 53, Acts 8.']);
  });
  it('is about the assistant that made it, and nobody else', async () => {
    const other = store.upsertOAuthAgent({ clientId: 'https://chatgpt.example/id', displayName: 'ChatGPT', mode: 'full' });
    await call('read', { scope: 'Acts 8' }, other);
    expect((await madeFrom(['Acts 8:32']))[0]).toBe('Seen by Bible CLI. Not read whole: Acts 8.');
  });
  it('never says what an assistant read of the person’s own, since a study can be shared', async () => {
    await call('list_highlights', {});
    await call('search_notes', { query: 'x' });
    expect(await madeFrom(['Acts 8:32'])).toEqual(['Seen by Bible CLI. Not read whole: Acts 8.']);
  });
});

describe('research and answers saved in words', () => {
  it('have the line too', async () => {
    await call('read', { scope: 'Acts 8' });
    const { id } = (await call('save_research', { title: 'The eunuch', body_md: 'Philip asks him a question.', refs: ['Acts 8:30'], method: 'read Acts 8\nword_study G1097' })).structuredContent;
    expect((store.readItems('get_research', { id: id! }) as unknown as Array<{ method: string }>)[0]!.method).toBe('Seen by Bible CLI. Read whole: Acts 8.\nread Acts 8\nword_study G1097');
    const asked = store.questionWrite(agent, { tool: 'create_question', kind: 'question', text: 'Who is he reading about?', anchors: [], refs: [] } as never) as unknown as { question_id: string };
    await call('answer_question', { id: asked.question_id, answer: 'The servant of Isaiah 53.', refs: ['Acts 8:32'], sources: ['read Acts 8'] });
    const row = db.prepare('SELECT payload FROM items WHERE kind = ?').get('question_answer') as { payload: string };
    expect(JSON.parse(row.payload).sources).toEqual(['Seen by Bible CLI. Read whole: Acts 8.', 'read Acts 8']);
  });
});

describe('the record', () => {
  const rows = () => (db.prepare('SELECT COUNT(*) n FROM studied').get() as { n: number }).n;
  it('is let go after a week, even when nobody comes back', async () => {
    await call('read', { scope: 'Acts 8; Ruth 1' });
    expect(rows()).toBe(2);
    expect(alarm).toBeLessThanOrEqual(Date.now() + 7 * 86_400_000);
    minutes(7 * 24 * 60);
    await store.alarm();
    expect(rows()).toBe(0);
  });
  it('keeps no words, only the tool and the chapter', async () => {
    await call('word_study', { query: 'H5650' });
    expect(db.prepare('SELECT * FROM studied').all().map((r) => ({ ...r }))).toEqual([{ agent_id: agent, at: Date.now(), tool: 'word_study', start: null, end: null }]);
  });
});
