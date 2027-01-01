import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildServer } from '../src/mcp/server.js';
import { mayCome, notLooking, withLinks } from '../src/wait.js';
import { ask, makeLittleBible, type Answer } from './fixtures/little-bible.js';

let dir: string;
let older: string;
const bible = (...args: string[]): Promise<Answer> => ask(dir, ...args);
beforeAll(() => {
  dir = makeLittleBible();
  older = makeLittleBible({ older: true });
});
afterAll(() => [dir, older].forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const refs = (parts: Array<{ ref: string }>): string[] => parts.map((p) => p.ref);

describe('reading by the scene', () => {
  it('marks where the text itself starts a paragraph, and says whose marks they are', async () => {
    const { data } = await bible('read', 'Genesis 9');
    expect(refs(data.chapters)).toEqual(['Genesis 9']);
    expect(data.chapters[0].text).toMatch(/^¶ \[9\] .*\n¶ \[15\] /);
    expect(data.chapters[0].text.match(/¶/g)).toHaveLength(2);
    expect(data.note).toContain('as the Hebrew text marks it');
    expect(data).not.toHaveProperty('scenes');
    expect((await bible('read', 'Matthew 1')).data.note).toContain('the SBL Greek New Testament, a modern edition,');
  });
  it('brings the rest of a scene that a chapter line cuts, from either side, and says why', async () => {
    const on = (await bible('read', 'Genesis 1')).data;
    expect(refs(on.chapters)).toEqual(['Genesis 1', 'Genesis 8:1']);
    expect(on.scenes).toEqual(['Genesis 1 ends inside a paragraph that the Hebrew text marks as one, Genesis 1:26–8:1, so the rest of it is here too.']);
    const back = (await bible('read', 'Genesis 8')).data;
    expect(refs(back.chapters)).toEqual(['Genesis 1:26–30', 'Genesis 8']);
    expect(back.scenes[0]).toContain('Genesis 8 starts inside a paragraph');
    // what was asked for is what it says it covers
    expect(back.nav.covers).toBe('Genesis 8');
  });
  it("doesn't bring a part of a chapter that's there already", async () => {
    const { data } = await bible('read', 'Genesis 1; Genesis 8');
    expect(refs(data.chapters)).toEqual(['Genesis 1', 'Genesis 8']);
    expect(data).not.toHaveProperty('scenes');
  });
  it('is by chapter in a book without marks, and with data from before them', async () => {
    const ruth = (await bible('read', 'Ruth 1')).data;
    expect(ruth.chapters[0].text).not.toContain('¶');
    expect(ruth.note).not.toContain('¶');
    const old = (await ask(older, 'read', 'Genesis 1')).data;
    expect(refs(old.chapters)).toEqual(['Genesis 1']);
    expect(old.chapters[0].text).not.toContain('¶');
  });
  it('says which paragraph a verse stands in', async () => {
    expect((await bible('passage', 'Genesis 9:16')).data.paragraph).toBe('Genesis 9:15–17, as the Hebrew text marks it');
    expect((await bible('passage', 'Genesis 9:16; Matthew 1:2')).data.paragraph).toBe('Genesis 9:15–17; Matthew 1:1–17, as the Hebrew text marks them in the Old Testament, and the SBL Greek New Testament, a modern edition, in the New');
    expect((await bible('passage', 'Ruth 1:8')).data).not.toHaveProperty('paragraph');
    expect((await ask(older, 'passage', 'Genesis 9:16')).data).not.toHaveProperty('paragraph');
  });
  it("lists a book by the text's own paragraphs, or says where they start in each chapter", async () => {
    const chapters = (await bible('outline', 'Genesis')).data;
    expect(chapters.chapters[0]).toMatchObject({ ref: 'Genesis 1', verses: 30, paragraphs_at: '6, 26' });
    const { data } = await bible('outline', 'Genesis', '--paragraphs');
    expect(refs(data.paragraphs)).toEqual(['Genesis 1:1–5', 'Genesis 1:6–25', 'Genesis 1:26–8:1', 'Genesis 9:9–14', 'Genesis 9:15–17', 'Genesis 12:8', 'Genesis 19:16', 'Genesis 35:1']);
    expect(data.paragraphs[3].distinctive).toContain('covenant');
    // asking for a part gives whole paragraphs
    expect(refs((await bible('outline', 'Genesis 8', '--paragraphs')).data.paragraphs)).toEqual(['Genesis 1:26–8:1']);
  });
  it('goes by chapter where there are no paragraphs to list, and says why', async () => {
    const ruth = (await bible('outline', 'Ruth', '--paragraphs')).data;
    expect(refs(ruth.chapters)).toEqual(['Ruth 1', 'Ruth 2']);
    expect(ruth.note).toContain('No paragraphs are marked here');
    expect((await ask(older, 'outline', 'Genesis', '--paragraphs')).data.note).toContain('bible db download');
  });
  it('gives the original words of several passages, each verse once', async () => {
    const { data } = await bible('original', 'Ruth 2:20; Genesis 9:17; Ruth 2:20');
    expect(refs(data.verses)).toEqual(['Ruth 2:20', 'Genesis 9:17']);
  });
});

describe('links that wait', () => {
  it('are counted and not given, and nothing from the text itself waits', async () => {
    const xref = (await bible('xref', 'Genesis 9:17', '--wait')).data;
    expect(xref).toEqual({ ref: 'Genesis 9:17', links_waiting: 4 });
    const before = (await bible('before', 'Hebrews 13:20', '--wait')).data;
    expect(before.words.length).toBeGreaterThan(0);
    const voted = (await bible('before', 'Matthew 27:46', '--wait')).data;
    expect(voted).toMatchObject({ earlier: [], links_waiting: 1 });
    expect(voted.note).not.toContain('votes');
    const quotes = (await bible('quotes', 'Matthew 27:46', '--wait')).data;
    expect(quotes.links_waiting).toBe(1);
    expect(quotes).not.toHaveProperty('also_linked_by_readers');
    const survey = (await bible('survey', 'Genesis 9', '--wait')).data;
    expect(survey.links_waiting).toBe(6);
    expect(survey).not.toHaveProperty('top_cross_refs');
    expect(JSON.stringify(survey)).not.toContain('votes');
  });
  it('come at once to somebody at the command line', async () => {
    expect((await bible('before', 'Matthew 27:46')).data.earlier).toHaveLength(1);
    expect((await bible('quotes', 'Matthew 27:46')).data.also_linked_by_readers).toHaveLength(1);
  });

  const saw = 'Verse 46 asks why, and nobody answers it. The words are the first line of Psalm 22, said out loud.';
  it('come once it says what it saw, or was asked for them', () => {
    expect(mayCome({})).toBe(false);
    expect(mayCome({ what_you_see: saw })).toBe(true);
    expect(mayCome({ asked_for_links: true })).toBe(true);
    expect(mayCome({ asked_for_links: false })).toBe(false);
  });
  it("don't come for a word that it was read", () => {
    expect(notLooking({ what_you_see: saw })).toBeUndefined();
    expect(notLooking({})).toBeUndefined();
    for (const nothing of ['', 'I have read it.', 'x'.repeat(200)]) expect(notLooking({ what_you_see: nothing })).toContain('asked_for_links');
  });
  it('say what to do for them, and nothing when none wait', () => {
    expect(JSON.parse(withLinks('{"ref":"Matthew 27:46","links_waiting":1}')).on_the_links).toMatch(/^1 link that readers voted for waits .* Read Matthew 27:46 with read, and what's around it, .* what_you_see/);
    expect(JSON.parse(withLinks('{"query":"Genesis 9","links_waiting":6}', 'ask cross_references')).on_the_links).toContain('then ask cross_references with what_you_see');
    for (const none of ['{"ref":"Ruth 1:8","links_waiting":0}', '{"ref":"Ruth 1:8"}']) expect(withLinks(none)).toBe(none);
  });
  it('are asked for by the tools that have them, and by no other', async () => {
    const [here, there] = InMemoryTransport.createLinkedPair();
    const server = buildServer();
    const client = new Client({ name: 'scenes-test', version: '0.0.0' });
    await server.connect(there);
    await client.connect(here);
    try {
      const { tools } = await client.listTools();
      expect(tools.filter((t) => 'what_you_see' in (t.inputSchema.properties ?? {})).map((t) => t.name).sort()).toEqual(['cross_references', 'earlier_mentions', 'quotations']);
      const said = await client.callTool({ name: 'cross_references', arguments: { ref: 'Matthew 27:46', what_you_see: 'I read it.' } });
      expect(said.isError).toBe(true);
      expect(JSON.stringify(said.content)).toContain('in a few sentences with their verses');
    } finally {
      await client.close();
      await server.close();
    }
  });
});
