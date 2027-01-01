/// <reference types="node" />
/** The study notes for agents: on a passage, on a book, and the essays. */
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
    const [, book, name] = file.split('/');
    return new Response(readFileSync(new URL(`../../../packages/${book}/data/${name}`, import.meta.url).pathname));
  },
};
const env = { PUBLIC_ORIGIN: 'https://my.example', UPSTREAM_MCP_URL: 'https://scripture.example/mcp', ASSETS } as unknown as Env;
let log: string[];

type Result = { content: Array<{ text: string }>; structuredContent?: unknown; isError?: boolean };
async function call(args: object): Promise<Result> {
  const { handleMcpPost } = await import('../src/mcp.ts');
  const request = new Request('https://my.example/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'study_bible', arguments: args } }) });
  const store = { logActivity: async (_: string, tool: string, status: string) => void log.push(`${tool} ${status}`), logScripture: async (_: string, tool: string) => void log.push(`${tool} ok`) };
  // the least an agent can be allowed: no consent, and nothing of the user's
  const agent = { agentId: 'a', displayName: 'Claude', mode: 'read_only', consent: false, mayChange: false, dataAccess: {} } as unknown as AgentContext;
  const res = await handleMcpPost(request, env, { waitUntil: () => undefined } as unknown as ExecutionContext, { userId: 'u', agent, store: store as never });
  return ((await res.json()) as { result: Result }).result;
}
/** The notes, as somebody who asked for them gets them. */
const look = async (args: object) => {
  const { content, isError } = await call({ asked_for_notes: true, ...args });
  expect(isError, content[0]!.text).toBe(false);
  return content[0]!.text;
};
const wrong = async (args: object): Promise<string> => {
  const { isError, content } = await call(args);
  expect(isError).toBe(true);
  return (JSON.parse(content[0]!.text) as { error: string }).error;
};
const CREDIT = 'Adapted from Tyndale Open Study Notes. The original work by Tyndale House Publishers is available for free at http://www.tyndaleopenresources.com.';

beforeEach(() => {
  down = false;
  log = [];
  read.length = 0;
  vi.resetModules();
  vi.stubGlobal('fetch', async () => {
    throw new Error('the study notes are read here, and nowhere else');
  });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('study_bible on a passage', () => {
  it('gives the notes on a verse, the closest first, with whose they are', async () => {
    const text = await look({ passage: 'John 4:11' });
    expect(text).toMatch(/^# Study notes on John 4:11\n\n### 4:11\n\nJacob’s \*\*well\*\* was more than 100 feet/);
    expect(text.indexOf('### 4:11')).toBeLessThan(text.indexOf('### 4:1-42'));
    expect(text).toContain('- Living Water, a theme in John (essay: "LivingWater")');
    expect(text).toContain('ask with book: "John"');
    expect(text).toContain('ask with passage: "John 4"');
    expect(text).toContain(CREDIT);
    expect(text).toContain('New Living Translation');
    expect(log).toEqual(['study_bible ok']);
    // only the book it's in
    expect(read.sort()).toEqual(['/footnotes/book-43-bsb.json', '/study-notes/book-43.json']);
  });
  it('gives a chapter in the order it stands, and none of the marks the notes are kept with', async () => {
    const text = await look({ passage: 'jn 4' });
    expect(text).toMatch(/^# Study notes on John 4\n/);
    expect(text.indexOf('### 4:1-42')).toBeLessThan(text.indexOf('### 4:11'));
    expect(text).not.toMatch(/\{(?:\d|note |theme |person |book )/);
    expect(text).not.toContain('All of the chapter');
  });
  it('gives a long one in parts that together have every note once', async () => {
    const notes = (t: string) => [...t.matchAll(/^### (.+)$/gm)].map((m) => m[1]);
    const one = await look({ passage: 'Mark 13' });
    const parts = Number(/Part 1 of (\d+)\. For more, ask again with passage: "Mark 13" and part: 2\./.exec(one)![1]);
    expect(parts).toBeGreaterThan(1);
    const all = [one];
    for (let part = 2; part <= parts; part++) all.push(await look({ passage: 'Mark 13', part }));
    const { notes: rows } = JSON.parse(readFileSync(new URL('../../../packages/study-notes/data/book-41.json', import.meta.url).pathname, 'utf8')) as { notes: Array<[number, number, string]> };
    // a note that's cut in two keeps its heading in the first of them
    expect(all.flatMap(notes)).toEqual(rows.filter(([from, to]) => from <= 41013999 && to >= 41013000).map((n) => n[2]));
    expect(all.at(-1)).toContain(`Part ${parts} of ${parts}.\n`);
  });
  it('reads across chapters, and a book of one chapter whole', async () => {
    expect(await look({ passage: 'Genesis 1:26-2:3' })).toMatch(/^# Study notes on Genesis 1:26–2:3/);
    const jude = await look({ passage: 'Jude' });
    expect(jude).toMatch(/^# Study notes on Jude\n/);
    expect(jude).toContain('### ');
  });
});

describe('the study notes on a passage', () => {
  const saw = 'Jesus asks for water in verse 7, and by verse 15 it’s the woman who asks. Nobody in the chapter is said to drink.';
  const quietly = async (args: object) => {
    const { content, isError } = await call(args);
    expect(isError, content[0]!.text).toBe(false);
    return content[0]!.text;
  };
  it('wait until the agent has said what it saw, and the translators’ don’t', async () => {
    const text = await quietly({ passage: 'John 4:1-15' });
    expect(text).toMatch(/^# John 4:1–15\n\n## The translators’ own notes/);
    expect(text).toContain('That is, about noon');
    expect(text).toContain('Read John 4 with the Scripture tools');
    expect(text).toContain('what_you_see');
    expect(text).toContain('asked_for_notes: true');
    // nothing the scholars say, not even what they'd call the theme
    expect(text).not.toContain('Jacob’s');
    expect(text).not.toContain('Living Water');
    expect(log).toEqual(['study_bible ok']);
  });
  it('come with what it saw above them, and what to do where they differ', async () => {
    const text = await quietly({ passage: 'John 4:1-15', what_you_see: saw });
    expect(text).toContain(`# Study notes on John 4:1–15\n\nWhat you saw first: ${saw}\n\n`);
    expect(text).toContain('### 4:11');
    expect(text).toContain('don’t drop it because it isn’t here');
    expect(text).toContain('Living Water');
  });
  it('take more than a word for it', async () => {
    for (const what_you_see of ['I read it.', 'Jesus speaks with a woman at a well about water and about worship.']) expect(await wrong({ passage: 'John 4', what_you_see })).toContain('in a few sentences with their verses');
    expect(await wrong({ passage: 'John 4', what_you_see: 'x'.repeat(2001) })).toContain('the limit is 2000');
    expect(await wrong({ passage: 'John 4', asked_for_notes: 'yes' })).toContain('true or false');
  });
  it('go on where they left off, without being asked for again', async () => {
    expect(await quietly({ passage: 'Mark 13', part: 2 })).toContain('### ');
  });
  it('aren’t what an introduction or an essay is, which are for before and after', async () => {
    expect(await quietly({ book: 'Ruth' })).toContain('- Purpose: ');
    expect(await quietly({ essay: 'Living Water' })).toContain('In Israel, a land that');
  });
});

describe('the translators’ own notes on a passage', () => {
  it('come first, each with its verse and the words it’s on, and with what their letters mean', async () => {
    const text = await look({ passage: 'John 4:1-6' });
    expect(text).toMatch(/^# Study notes on John 4:1–6\n\n## The translators’ own notes in the Berean Standard Bible\n\n- John 4:1, on “…Pharisees were aware He”: Literally _When therefore Jesus knew/);
    expect(text).toContain('- John 4:6, on “…about the sixth hour”: That is, about noon');
    expect(text).toContain('TR is the Textus Receptus');
    expect(text.indexOf('That is, about noon')).toBeLessThan(text.indexOf('## The study notes'));
    expect(text).not.toMatch(/\{\d/);
  });
  it('are the ones of the translation that was asked for', async () => {
    const text = await look({ passage: 'Genesis 1:6', translation: 'KJV' });
    expect(text).toContain('## The translators’ own notes in the King James Version\n\n- Genesis 1:6, on “firmament”: Heb. expansion\n');
    expect(text).not.toContain('canopy');
    expect(await wrong({ passage: 'Genesis 1:6', translation: 'NIV' })).toBe("'translation' is one of BSB, KJV, WEB, ASV.");
  });
  it('say whose they are when another version has to say that some early manuscripts don’t have a passage', async () => {
    expect(await look({ passage: 'John 8:1-11', translation: 'KJV' })).toContain('- John 7:52, on “…comes out of Galilee”, in the Berean Standard Bible: Some early manuscripts do not include John 7:53 through John 8:11.');
  });
});

describe('study_bible on a book', () => {
  it('says what it’s for, who wrote it and when, and then all of the introduction', async () => {
    for (const args of [{ book: 'Ruth' }, { passage: 'Ruth' }]) {
      const text = await look(args);
      expect(text).toMatch(/^# .*Ruth\n\n- Purpose: .+\n- Author: .+\n- Date: .+\n- Setting: .+\n\n/);
      expect(text).toContain('e.g. "Ruth 1"');
      expect(text).toContain(CREDIT);
    }
  });
});

describe('study_bible on a theme or a person', () => {
  it('finds an essay by its title or its id', async () => {
    const text = await look({ essay: 'living water' });
    expect(text).toMatch(/^# Living Water\n\nAn essay at John 4:10–14\.\n\nIn Israel, a land that/);
    expect(text).toContain('Read more about it in Leviticus 14:5–6;');
    expect(await look({ essay: 'LivingWater' })).toBe(text);
  });
  it('lets the agent pick when more than one could be meant', async () => {
    const text = await look({ essay: 'The Son of Man' });
    expect(text).toMatch(/^More than one/);
    const ids = [...text.matchAll(/essay: "(\w+)"/g)].map((m) => m[1]!);
    expect(ids).toHaveLength(2);
    for (const essay of ids) expect(await look({ essay })).toMatch(/^# The Son of Man\n/);
  });
});

describe('study_bible asked for something it can’t give', () => {
  it.each([
    [{}, /Give one of these: 'passage'/],
    [{ passage: 'Hezekiah 3' }, /Unknown book/],
    [{ passage: 'John 22' }, /John has 21 chapters/],
    [{ passage: 'John 4:99' }, /have nothing on John 4:99\. All of the chapter's: ask with passage: "John 4"/],
    [{ essay: 'quantum' }, /None of the Tyndale Open Study Notes' essays is on “quantum”/],
    [{ passage: 'John 4', part: 0 }, /'part' is a number/],
    [{ passage: 4 }, /'passage' must be text/],
    [{ book: 'x'.repeat(81) }, /the limit is 80/],
  ])('says what’s wrong with %j', async (args, why) => {
    expect(await wrong(args)).toMatch(why);
    expect(log).toEqual(['study_bible invalid']);
  });
  it('says so when they can’t be read, and reads them the next time', async () => {
    down = true;
    expect(await wrong({ passage: 'John 4' })).toBe('The study notes can’t be read right now. Try again in a minute.');
    expect(log).toEqual(['study_bible error']);
    down = false;
    expect(await look({ passage: 'John 4' })).toContain(CREDIT);
  });
});
