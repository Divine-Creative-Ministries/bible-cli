/// <reference types="node" />
/** The Bible dictionary for agents, and a name_lookup without the descriptions an AI wrote. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentContext } from '../src/user-store.ts';
import type { Env } from '../src/env.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));

const read: string[] = [];
let down: boolean;
const ASSETS = {
  fetch: async (url: string) => {
    if (down) return new Response('', { status: 500 });
    const file = new URL(url).pathname;
    read.push(file);
    return new Response(readFileSync(new URL(`../../../packages/dictionary/data/${file.replace('/dictionary/', '')}`, import.meta.url).pathname));
  },
};
const env = { PUBLIC_ORIGIN: 'https://my.example', UPSTREAM_MCP_URL: 'https://scripture.example/mcp', ASSETS } as unknown as Env;
let log: string[];
let upstream: object;

type Result = { content: Array<{ text: string }>; structuredContent?: unknown; isError?: boolean };
async function call(name: string, args: object = {}, agent: Partial<AgentContext> = {}): Promise<Result> {
  const { handleMcpPost } = await import('../src/mcp.ts');
  const request = new Request('https://my.example/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const store = { logActivity: async (_: string, tool: string, status: string) => void log.push(`${tool} ${status}`), logScripture: async (_: string, tool: string) => void log.push(`${tool} ok`) };
  const res = await handleMcpPost(request, env, { waitUntil: () => undefined } as unknown as ExecutionContext, { userId: 'u', agent: { agentId: 'a', displayName: 'Claude', mode: 'read_only', consent: false, mayChange: false, dataAccess: {}, ...agent } as AgentContext, store: store as never });
  return ((await res.json()) as { result: Result }).result;
}
const look = async (args: object) => (await call('bible_dictionary', args)).content[0]!.text;
const CREDIT = 'Adapted from Tyndale Open Bible Dictionary. The original work by Tyndale House Publishers is available for free at http://www.tyndaleopenresources.com.';

beforeEach(() => {
  down = false;
  log = [];
  read.length = 0;
  vi.resetModules();
  vi.stubGlobal('fetch', async (_: unknown, init: RequestInit) => {
    const { method } = JSON.parse(String(init.body)) as { method: string };
    return Response.json({ jsonrpc: '2.0', id: method === 'tools/list' ? 2 : 1, result: method === 'tools/list' ? { tools: [{ name: 'name_lookup', inputSchema: {} }] } : method === 'initialize' ? {} : upstream });
  });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('bible_dictionary', () => {
  it('reads an article, with whose it is, and needs nothing from the user', async () => {
    const text = await look({ topic: 'the Pharisees' });
    expect(text).toMatch(/^# Pharisees\n\n/);
    expect(text).toContain(CREDIT);
    expect(log).toEqual(['bible_dictionary ok']);
    // the index and the one file it's in
    expect(read).toHaveLength(2);
  });
  it('goes on to where a line sends its reader, and to the right part of it', async () => {
    const pig = await look({ topic: 'swine' });
    expect(pig).toContain('See Animals (Pig).');
    expect(pig).toContain('From its article on Animals (article: "Animals" has all of it):\n\n## Pig');
    expect(pig).not.toContain('## Bear');
    // it names two, and one of them has a part about it
    const talent = await look({ topic: 'talent' });
    expect(talent).toContain('From its article on Weights and Measures');
    expect(talent).toContain('- Coins (article: "Coins")');
    const feast = await look({ topic: 'Hanukkah' });
    expect(feast).toContain('- Judaism (article: "Judaism")');
  });
  it('gives a long one in parts, and says what’s in it', async () => {
    const one = await look({ topic: 'covenants' });
    expect(one).toMatch(/Part 1 of 3\. For more, ask again with topic: "covenants" and part: 2\. What’s in it: The Meaning of Covenant \(part 1\), .+ \(part 3\)/);
    const two = await look({ topic: 'covenants', part: 2 });
    expect(two).toContain('Part 2 of');
    expect(two.split('\n\n')[1]).not.toBe(one.split('\n\n')[1]);
    expect(await look({ article: 'Covenant', part: 2 })).toContain('ask again with article: "Covenant" and part: 3');
  });
  it('says what else fits, and lets the agent pick when nothing is called that', async () => {
    expect(await look({ topic: 'Dan' })).toContain('Others that fit:\n- Dan (Place) (article: "DanPlace")');
    const feasts = await look({ topic: 'Jewish calendar' });
    expect(feasts).toMatch(/^Nothing in the Tyndale Open Bible Dictionary is called exactly “Jewish calendar”/);
    expect(feasts).toContain('- The Hebrew Calendar (article: "TheHebrewCalendar")');
  });
  it.each([
    [{}, /'topic' needs a word or two/],
    [{ topic: 'xyzzy' }, /nothing called “xyzzy”/],
    [{ article: 'Nope' }, /no article with the id/],
    [{ topic: 'Dan', part: 0 }, /'part' is a number/],
    [{ topic: 'x'.repeat(81) }, /the limit is 80/],
  ])('says what’s wrong with %j', async (args, why) => {
    const { isError, content } = await call('bible_dictionary', args);
    expect(isError).toBe(true);
    expect(content[0]!.text).toMatch(why);
    expect(log).toEqual(['bible_dictionary invalid']);
  });
  it('says so when it can’t be read', async () => {
    down = true;
    const { isError, content } = await call('bible_dictionary', { topic: 'Passover' });
    expect(isError).toBe(true);
    expect(content[0]!.text).toMatch(/can’t be read right now/);
    expect(log).toEqual(['bible_dictionary error']);
  });
});

describe('name_lookup', () => {
  const AI = 'Leader of the half-tribe of Manasseh';
  const person = (unique_name: string, more = {}) => ({ name_id: 1, kind: 'person', unique_name, display_name: unique_name.split('@')[0], ustrong: 'H2148', description: AI, summary: `${AI}, says a machine.`, strongs: ['H2148'], occurrences: 3, first: null, last: null, ...more });
  const say = (...individuals: object[]) => (upstream = { content: [{ type: 'text', text: JSON.stringify({ query: 'x', count: individuals.length, individuals }) }], isError: false });
  const names = async () => {
    const result = await call('name_lookup', { query: 'x' });
    expect(JSON.stringify(result)).not.toContain(AI);
    return JSON.parse(result.content[0]!.text) as { individuals: Array<Record<string, unknown>>; count: number; note?: string };
  };

  it('has the dictionary’s words in place of the AI’s, about the same one', async () => {
    say(person('Zechariah@1Ch.27.21'), person('Junia@Rom.16.7'));
    const { individuals: [zechariah, junia], note, count } = await names();
    expect(zechariah).toMatchObject({ description: expect.stringMatching(/Iddo/), from: 'Tyndale Open Bible Dictionary', article: 'ZechariahPerson', ustrong: 'H2148', occurrences: 3 });
    expect(zechariah).not.toHaveProperty('summary');
    expect(junia).toMatchObject({ article: 'Junia' });
    expect(count).toBe(2);
    expect(note).toContain(CREDIT);
    expect(log).toEqual(['name_lookup ok']);
  });
  it('finds a place by its name and first verse', async () => {
    say(person('Antioch@Act.13.14-2Ti', { kind: 'place', first: 'Acts 13:14' }), person('Antioch@Act.6.5-Gal', { kind: 'place', first: 'Acts 6:5' }));
    const { individuals } = await names();
    expect(individuals.map((x) => x.article)).toEqual(['AntiochofPisidia', 'AntiochofSyria']);
  });
  it('says what the verses do where there’s no article, or nothing', async () => {
    say(person('Assir@1Ch.6.23'), person('Herodian@Mat.22.16-Mrk', { kind: 'other' }), person('Nobody@Gen.1.1'));
    const { individuals: [assir, herodian, nobody], note } = await names();
    expect(assir).toMatchObject({ description: expect.stringMatching(/^(Son|Father) of/) });
    expect(assir).not.toHaveProperty('article');
    expect([herodian!.description, nobody!.description]).toEqual([null, null]);
    expect(note).toBeUndefined();
  });
  it('never falls back on the AI’s when the dictionary can’t be read', async () => {
    down = true;
    say(person('Zechariah@1Ch.27.21'));
    expect((await names()).individuals[0]).toMatchObject({ description: 'Father of Iddo' });
  });
  it('leaves an answer that isn’t a list of names alone', async () => {
    upstream = { content: [{ type: 'text', text: JSON.stringify({ error: 'No person or place named x found.' }) }], isError: true };
    expect(await call('name_lookup', { query: 'x' })).toEqual(upstream);
    upstream = { content: [{ type: 'text', text: 'MCP error -32602' }], isError: true };
    expect(await call('name_lookup', {})).toEqual(upstream);
  });
});
