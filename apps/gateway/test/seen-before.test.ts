/// <reference types="node" />
/** check_study, with whether scholars tie a finding's passages together too. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { passagesOf } from '../src/seen-before.ts';
import type { AgentContext } from '../src/user-store.ts';
import type { Env } from '../src/env.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));

let read: string[];
let down: boolean;
const ASSETS = {
  fetch: async (url: string) => {
    if (down) return new Response('', { status: 500 });
    const file = new URL(url).pathname;
    read.push(file);
    return new Response(readFileSync(new URL(`../../../packages/study-notes/data/${file.replace('/study-notes/', '')}`, import.meta.url).pathname));
  },
};
const env = { PUBLIC_ORIGIN: 'https://my.example', UPSTREAM_MCP_URL: 'https://scripture.example/mcp', ASSETS } as unknown as Env;

type Result = { content: Array<{ type: string; text: string }>; isError?: boolean };
type Note = { type: string; text: string; refs: string; already_linked?: { by_readers: object[]; by_wording: object[]; not_linked: string[] } };
type Shown = Note & { already_linked?: { by_scholars?: Array<{ note_on: string; to: string[] }> } };
let upstream: Result;
let log: string[];
async function call(args: object): Promise<Result> {
  const { handleMcpPost } = await import('../src/mcp.ts');
  const request = new Request('https://my.example/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_study', arguments: args } }) });
  const store = { logActivity: async (_: string, tool: string, status: string) => void log.push(`${tool} ${status}`), logScripture: async (_: string, tool: string) => void log.push(`${tool} ok`) };
  const agent = { agentId: 'a', displayName: 'Claude', mode: 'read_only', consent: false, mayChange: false, dataAccess: {} } as unknown as AgentContext;
  const res = await handleMcpPost(request, env, { waitUntil: () => undefined } as unknown as ExecutionContext, { userId: 'u', agent, store: store as never });
  return ((await res.json()) as { result: Result }).result;
}
/** What the Scripture server says of a notebook. It has `already_linked` on a finding with more than one passage. */
async function check(...notes: Note[]): Promise<{ notes: Shown[]; still_to_do: string[]; about_by_scholars?: string }> {
  upstream = { content: [{ type: 'text', text: JSON.stringify({ still_to_do: ['Read Jonah 3.'], notes: notes.map((n, i) => ({ id: i + 1, ...n })) }) }], isError: false };
  return JSON.parse((await call({ notes: [] })).content[0]!.text);
}
const finding = (refs: string, not_linked = refs.split(', ')): Note => ({ type: 'pattern', text: 'x', refs, already_linked: { by_readers: [], by_wording: [], not_linked } });

beforeEach(() => {
  down = false;
  log = [];
  read = [];
  vi.resetModules();
  vi.stubGlobal('fetch', async (_: string, init: { body: string }) => {
    const { method } = JSON.parse(init.body) as { method: string };
    return Response.json({ jsonrpc: '2.0', id: method === 'tools/list' ? 2 : 1, result: method === 'tools/list' ? { tools: [{ name: 'check_study', inputSchema: {} }] } : method === 'initialize' ? {} : upstream });
  });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('whether scholars tie a finding together too', () => {
  it('says which note does, and that it is no evidence', async () => {
    const { notes, about_by_scholars, still_to_do } = await check(finding('Exodus 34:6–7, Jonah 4:2'));
    expect(notes[0]!.already_linked).toEqual({ by_readers: [], by_wording: [], by_scholars: [{ note_on: 'Jonah 4:2', to: ['Exodus 34:6–7'] }], not_linked: [] });
    expect(about_by_scholars).toContain("It isn't evidence");
    expect(about_by_scholars).toContain('Tyndale Open Study Notes');
    expect(still_to_do).toEqual(['Read Jonah 3.']);
    expect(log).toEqual(['check_study ok']);
  });
  it('never hands over what the note says', async () => {
    const text = JSON.stringify(await check(finding('Exodus 34:6–7, Jonah 4:2')));
    expect(text).not.toContain('quotes');
    expect(text).not.toContain('covenant');
  });
  it('leaves alone the passage no note leads to or from', async () => {
    const { notes } = await check(finding('Genesis 3:21, Exodus 34:6, Jonah 4:2, Jonah 4:6', ['Genesis 3:21']));
    expect(notes[0]!.already_linked).toMatchObject({ by_scholars: [{ note_on: 'Jonah 4:2', to: ['Exodus 34:6'] }], not_linked: ['Genesis 3:21'] });
    expect((await check(finding('Genesis 3:21, Jonah 4:6'))).notes[0]!.already_linked).toMatchObject({ by_scholars: [], not_linked: ['Genesis 3:21', 'Jonah 4:6'] });
  });
  it('reads no notes for a study with nothing to link', async () => {
    const { notes, ...rest } = await check({ type: 'observation', text: 'Jonah is angry', refs: 'Jonah 4:1' }, { type: 'pattern', text: 'Jonah is angry', refs: 'Jonah 4:1, Jonah 4:4' });
    for (const n of notes) expect(n).not.toHaveProperty('already_linked');
    expect(rest).not.toHaveProperty('about_by_scholars');
    expect(read).toEqual([]);
  });
  it('is the check by itself when the notes can’t be read, and an error is left alone', async () => {
    down = true;
    expect((await check(finding('Exodus 34:6–7, Jonah 4:2'))).notes[0]!.already_linked).not.toHaveProperty('by_scholars');
    expect(log).toEqual(['check_study ok']);
    upstream = { content: [{ type: 'text', text: JSON.stringify({ error: 'Note #1 has no verses.' }) }], isError: true };
    expect(await call({ notes: [] })).toEqual(upstream);
  });
});

describe('the verses of a finding', () => {
  it('are a passage for each chapter, and what isn’t a verse is left out', () => {
    expect(passagesOf('Genesis 3:21, Jonah 4:2, Jonah 4:6–8, Nowhere 1:1')).toEqual([{ start: 1003021, end: 1003021 }, { start: 32004002, end: 32004008 }]);
  });
});
