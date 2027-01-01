/// <reference types="node" />
/** What a word means in a verse, for agents. */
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
    return new Response(readFileSync(new URL(`../../../packages/senses/data/${file.replace('/senses/', '')}`, import.meta.url).pathname));
  },
};
const env = { PUBLIC_ORIGIN: 'https://my.example', UPSTREAM_MCP_URL: 'https://scripture.example/mcp', ASSETS } as unknown as Env;
let log: string[];

type Result = { content: Array<{ text: string }>; structuredContent?: unknown; isError?: boolean };
async function call(args: object): Promise<Result> {
  const { handleMcpPost } = await import('../src/mcp.ts');
  const request = new Request('https://my.example/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'word_meanings', arguments: args } }) });
  const store = { logActivity: async (_: string, tool: string, status: string) => void log.push(`${tool} ${status}`), logScripture: async (_: string, tool: string) => void log.push(`${tool} ok`) };
  // the least an agent can be allowed: no consent, and nothing of the user's
  const agent = { agentId: 'a', displayName: 'Claude', mode: 'read_only', consent: false, mayChange: false, dataAccess: {} } as unknown as AgentContext;
  const res = await handleMcpPost(request, env, { waitUntil: () => undefined } as unknown as ExecutionContext, { userId: 'u', agent, store: store as never });
  return ((await res.json()) as { result: Result }).result;
}
const look = async (args: object) => {
  const { content, isError } = await call(args);
  expect(isError, content[0]!.text).toBe(false);
  return content[0]!.text;
};
const wrong = async (args: object): Promise<string> => {
  const { isError, content } = await call(args);
  expect(isError).toBe(true);
  return (JSON.parse(content[0]!.text) as { error: string }).error;
};

beforeEach(() => {
  down = false;
  log = [];
  read.length = 0;
  vi.resetModules();
  vi.stubGlobal('fetch', async () => {
    throw new Error('the meanings are read here, and nowhere else');
  });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('word_meanings', () => {
  it('says which meaning a verse has, then every other, with whose work it is', async () => {
    const text = await look({ strongs: 'G4151', ref: 'John 3:8' });
    const [first] = text.split('## Everything it can mean');
    // the wind blows, and then those born of the Spirit
    expect(first).toMatch(/^# What G4151 means in John 3:8\n\n- John 3:8: “wind[^”]*” \(\d+\)\n- John 3:8: “Spirit[^”]*” \(\d+\)/);
    expect(first).not.toContain('either could be meant');
    expect(text).toMatch(/\d+\. \*\*breath\*\*/);
    expect(text).toMatch(/United Bible Societies 2023.*CC BY-SA 4\.0/);
    expect(read).toEqual(['/senses/G41.json']);
    expect(log).toEqual(['word_meanings ok']);
  });

  it('gives both where either could be meant, and says so', async () => {
    const text = await look({ strongs: 'g2638', ref: 'John 1:5' });
    expect(text).toMatch(/- John 1:5: “to understand[^”]*” \(\d\) or “to overcome[^”]*” \(\d\)\n\nWhere it gives two, either could be meant\./);
  });

  it('lists every verse that has one of them, a part of a long list at a time', async () => {
    const wind = /(\d+)\. \*\*wind/.exec(await look({ strongs: 'G4151' }))![1];
    expect(await look({ strongs: 'G4151', meaning: Number(wind) })).toContain('Everywhere it means this, 2 times in all: John 3:8; Hebrews 1:7.');
    expect(await look({ strongs: 'G4151', meaning: Number(wind), ref: 'John 3' })).toContain('In John 3: John 3:8.');
    expect(await look({ strongs: 'G4151', meaning: Number(wind), ref: 'John 4' })).toContain('It doesn\'t mean this anywhere in John 4.');
    // "son", thousands of times
    const long = await look({ strongs: 'H1121', meaning: 1 });
    const next = /Part 1 of (\d+)\. For more, ask again with (strongs: "H1121", meaning: 1) and part: 2\./.exec(long)!;
    expect(Number(next[1])).toBeGreaterThan(1);
    const second = await look({ strongs: 'H1121', meaning: 1, part: 2 });
    expect(second).toContain('Part 2 of');
    expect(second).not.toContain(/: ([A-Z][^,;]+),/.exec(long.split('in all')[1]!)![1]);
  });

  it('says so when the dictionary doesn’t, and doesn’t pick one', async () => {
    expect(await look({ strongs: 'G4151', ref: 'Genesis 1:1' })).toContain("The dictionary doesn't say which one it has there");
  });

  it.each([
    [{}, /'strongs' is required/],
    [{ strongs: 'pneuma' }, /not a Strong's number/],
    [{ strongs: 'G4151', ref: 'Hezekiah 3' }, /not a Bible reference/],
    [{ strongs: 'G4151', meaning: 99 }, /Give a number from 1 to \d+/],
    [{ strongs: 'G4151', meaning: 0 }, /'meaning' is a number from 1/],
    // Peter
    [{ strongs: 'G4074' }, /name_lookup/],
  ])('says what’s wrong with %j', async (args, why) => {
    expect(await wrong(args)).toMatch(why);
    expect(log).toEqual(['word_meanings invalid']);
  });

  it('says it can’t be read when it can’t, and keeps that to itself', async () => {
    down = true;
    expect(await wrong({ strongs: 'G4151' })).toMatch(/can’t be read right now/);
    expect(log).toEqual(['word_meanings error']);
  });
});
