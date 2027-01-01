/// <reference types="node" />
/** Pages of the app in a chat: what each one holds, and what an agent that wasn't let in doesn't get. */
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppPage, ShownPage } from '@bible-cli/api-schema';
import type { Env } from '../src/env.ts';
import type { UserStore as Store } from '../src/user-store.ts';
import { validateStudy } from '../src/study.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown, public env: unknown) {} } }));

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

/** public/, with the scholars' books where they're copied from. */
const ASSETS = { fetch: async (url: string) => new Response(readFileSync(new URL(`../../../packages/${/study-notes|dictionary|senses/.exec(url)![0]}/data/${new URL(url).pathname.split('/').pop()}`, import.meta.url).pathname)) };
const env = { PUBLIC_ORIGIN: 'https://my.example', UPSTREAM_MCP_URL: 'https://scripture.example/mcp', ASSETS } as Env;
let store: Store;
let agent: string;
let asked: string[];
/** whether the website has its chapters */
let site: boolean;
/** how many verses one search gives */
let most: number;

const VERSES: Record<number, string> = { 1: '“I am the true vine.', 2: 'He prunes it.', 3: 'You are clean.', 4: 'Remain in Me.', 5: 'I am the vine.', 6: 'If anyone does not remain.' };
const LAID_OUT = ['Jesus the True Vine', ['p', [1, 1, VERSES[1]], [2, 1, VERSES[2]], [3, 1, VERSES[3]], [4, 1, VERSES[4]]], ['p', [5, 1, VERSES[5]], [6, 1, VERSES[6]]]];
/** Chapters that name somebody, by the number of their book. */
const NAMING: Record<string, unknown> = {
  '42 10': [['p', [39, 1, 'She had a sister named Mary, who sat at the Lord’s feet.'], [42, 1, 'Mary has chosen the good portion.']]],
  '44 12': [['p', [13, 1, 'He knocked, and a servant girl named Rhoda came to answer it.']]],
  '66 1': [['p', [9, 1, 'I was on the island of Patmos.']]],
  // with the website's line over a passage that some early manuscripts don't have, which isn't a part of the chapter
  '41 16': [['p', [8, 1, 'They fled.']], { says: 'Some early manuscripts end the Gospel of Mark after verse 8.' }, 'Jesus Appears to Mary Magdalene', ['p', [9, 1, 'Early on the first day.']]],
  '19 3': [['p', [1, 1, 'A Psalm of David. ']], ['q1', [1, 0, 'How my foes have increased!']], ['b'], ['q1', [2, 1, 'Many say of me,']], ['q2', [2, 0, 'God will not deliver him.']], ['b'], ['q1', [3, 1, 'You are a shield.']]],
};
/** What each translation says, for a search. */
const SAID: Record<string, Array<[verse: number, text: string]>> = {
  BSB: [[1_029_020, 'because of his love for her'], [19_003_001, 'He loved him.'], [43_015_001, 'I am the true vine.'], [43_015_004, 'Remain in Me.'], [43_015_005, 'I am the vine.'], [62_004_007, 'let us love, for love is of God'], [62_004_008, 'God is love.']],
  KJV: [[43_015_004, 'Abide in me.'], [62_002_006, 'He that saith he abideth']],
};
const WORD = { word_num: 1, part_num: 1, lang: 'H', surface: 'בָּרָא', translit: 'bara', lemma: 'בָּרָא', strongs: 'H1254A', gloss: 'he created', morph: 'HVqp3ms', morph_raw: 'HVqp3ms', is_default: true };

/** The website, and the Scripture server behind the gateway. */
async function world(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input);
  if (url.startsWith('https://biblecli.org/bible/')) {
    asked.push(url);
    return site ? Response.json(Array.from({ length: 21 }, (_, i) => NAMING[`${/(\d+)\D*$/.exec(url)?.[1]} ${i + 1}`] ?? (i === 14 ? LAID_OUT : [['p', [1, 1, 'x']]]))) : new Response('', { status: 503 });
  }
  const { params } = JSON.parse(String(init!.body)) as { params: { name: string; arguments: Record<string, string> } };
  const { name, arguments: args } = params;
  asked.push(name);
  const say = (body: object) => Response.json({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(body) }] } });
  const { parseRef } = await import('@divine-creative-ministries/bible-core');
  switch (name) {
    case 'passage': {
      const { start, end } = parseRef(args.ref!);
      const verses = Object.entries(VERSES).map(([v, text]) => ({ verse_id: Math.floor(start / 1000) * 1000 + Number(v), text })).filter((v) => v.verse_id >= start && v.verse_id <= end);
      return say({ passages: args.translation!.split(',').map((translation) => ({ translation, verses })) });
    }
    case 'interlinear':
      return say({ words: [{ ...WORD, verse_id: 1_001_001 }] });
    case 'cross_references':
      // an assistant has to look at the verse first, and a card for a person doesn't
      return say(args.asked_for_links ? { cross_references: [{ to: '1 John 2:6–1 John 2:7', text: 'Walk as Jesus walked.' }, { to: 'John 8:31' }] } : { ref: args.ref!, links_waiting: 2 });
    case 'word_study':
      return say({ results: [{ lexicon_entries: [{ lemma: 'בָּרָא', translit: 'bara', short_gloss: 'create' }] }] });
    case 'frequency':
      return say(args.strongs === 'H1254' ? { total: 55, distribution: [{ group: 'Genesis', count: 11 }] } : { total: 0 });
    case 'lemma': {
      const { start, end } = parseRef(args.book!);
      const occurrences = [[1_015_001, 'בָּרָ֣א'], [1_015_005, 'בָּרָא׃'], [1_015_005, 'וַיִּבְרָא']].map(([verse_id, surface]) => ({ verse_id, surface })).filter((o) => Number(o.verse_id) >= start && Number(o.verse_id) <= end);
      return say({ total: occurrences.length, truncated: false, occurrences });
    }
    case 'search': {
      // a verse for each book it's in, as often as SAID has it, and four in Psalm 3 so there's a title to leave off
      const inOne = (SAID[args.translation!] ?? []).filter(([, text]) => new RegExp(args.stem ? `${args.query}[a-z]*` : `\\b${args.query}\\b`, 'i').test(text)).filter(([v]) => !args.book || (v >= parseRef(args.book).start && v <= parseRef(args.book).end));
      if (args.count) return say({ matching_verses: inOne.length });
      const some = inOne.slice(0, Math.min(Number(args.limit), most));
      return say({ truncated: some.length < inOne.length, results: some.map(([verse_id, text]) => ({ verse_id, snippet: text.replace(new RegExp(args.stem ? `\\b${args.query}[a-z]*` : `\\b${args.query}\\b`, 'gi'), '>>$&<<') })) });
    }
    default:
      throw new Error(`nobody expected ${name}`);
  }
}

type Result = { content: Array<{ text: string }>; structuredContent: ShownPage & Record<string, any>; isError: boolean };
/** One tool call, the way a chat makes it. */
async function call(name: string, args: object = {}, by = agent): Promise<Result> {
  const { handleMcpPost } = await import('../src/mcp.ts');
  const request = new Request('https://my.example/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;
  const res = await handleMcpPost(request, env, ctx, { userId: 'u', agent: store.getAgentContext(by)!, store: store as never });
  return ((await res.json()) as { result: Result }).result;
}
const open = async <K extends AppPage['kind']>(kind: K, args: object = {}, tool = 'open_page') => {
  const { structuredContent } = await call(tool, { page: kind, ...args });
  expect(structuredContent.page.kind).toBe(kind);
  return structuredContent.page as Extract<AppPage, { kind: K }>;
};
const log = () => (store as unknown as { sql: SqlStorage }).sql.exec<{ tool: string; status: string }>('SELECT tool, status FROM activity ORDER BY ts, rowid').toArray().map((r) => `${r.tool} ${r.status}`);

beforeEach(async () => {
  asked = [];
  site = true;
  most = 500;
  vi.stubGlobal('fetch', world);
  const { UserStore } = await import('../src/user-store.ts');
  store = new UserStore({ storage: storage() } as never, env);
  store.setConsent(true, 'test');
  agent = store.upsertOAuthAgent({ clientId: 'https://claude.example/id', displayName: 'Claude', mode: 'full' });
});
afterEach(() => vi.unstubAllGlobals());

describe('the Bible in a chat', () => {
  it('has the whole chapter, laid out, and knows which verses were asked for', async () => {
    const { structuredContent, content } = await call('open_page', { ref: 'John 15:4-5' });
    expect(structuredContent).toMatchObject({ agent: 'Claude', can_save: true, app_url: expect.stringMatching(/^https:\/\/biblecli\.org\//) });
    expect(structuredContent.page).toMatchObject({ kind: 'bible', book: 43, chapter: 15, translation: 'BSB', verses: [4, 5], parts: LAID_OUT });
    // an app with no pages to show still has the words, and only the ones asked for
    expect(content[0]!.text).toContain('Remain in Me.');
    expect(content[0]!.text).not.toContain('He prunes it.');
  });

  it('has a chapter that some manuscripts end sooner, and a poem with its stanzas', async () => {
    expect((await open('bible', { ref: 'Mark 16' })).parts).toEqual([['p', [8, 1, 'They fled.']], 'Jesus Appears to Mary Magdalene', ['p', [9, 1, 'Early on the first day.']]]);
    expect((await open('card', { ref: 'Mark 16:9' }, 'show_verse')).passages[0]!.chapters[0]!.parts).toEqual([['p', [9, 1, 'Early on the first day.']]]);
    const psalm = async (ref: string) => (await open('card', { ref }, 'show_verse')).passages[0]!.chapters[0]!.parts.map((p) => p[0]);
    expect(await psalm('Psalm 3:1-3')).toEqual(['p', 'q1', 'b', 'q1', 'q2', 'b', 'q1']);
    // a space is between two stanzas, so one that's cut out goes without
    expect(await psalm('Psalm 3:2')).toEqual(['q1', 'q2']);
    expect(await psalm('Psalm 3:2-3')).toEqual(['q1', 'q2', 'b', 'q1']);
  });

  it('is every verse when nothing in particular was asked for', async () => {
    expect((await open('bible', { ref: 'John 15' })).verses).toEqual([]);
  });

  it('comes from the Scripture server when the website can’t be reached', async () => {
    site = false;
    const { parts } = await open('bible', { ref: 'John 15', translation: 'kjv' });
    expect(parts).toEqual([['p', ...Object.entries(VERSES).map(([v, text]) => [Number(v), 1, text])]]);
    expect(asked).toEqual(['https://biblecli.org/bible/KJV/43.json', 'passage']);
  });

  it('starts at John 1 for someone who hasn’t read yet', async () => {
    expect(await open('bible')).toMatchObject({ book: 43, chapter: 1 });
  });

  it('marks what the user kept there, for an agent that may see it and no other', async () => {
    await call('save_note', { title: 'Staying', text: 'It stays.', refs: ['John 15:4'] });
    expect((await open('bible', { ref: 'John 15' })).notes).toMatchObject([{ title: 'Staying', start: 43015004, end: 43015004 }]);
    store.setConsent(false, 'test');
    const { structuredContent, content } = await call('open_page', { ref: 'John 15' });
    expect(structuredContent.page).toMatchObject({ kind: 'bible', notes: [], highlights: [] });
    expect(content[0]!.text).not.toContain('Staying');
  });

  it('looks at a verse up close, and at no more than four', async () => {
    const page = await open('verse', { ref: 'John 15:1-6' });
    expect(page).toMatchObject({ ref: 'John 15:1–4', connections: [{ ref: '1 John 2:6–7', text: 'Walk as Jesus walked.' }] });
    expect(page.versions.map((v) => v.translation)).toEqual(['BSB', 'KJV', 'WEB', 'ASV']);
    // the number a word is counted by, not the one that tells its senses apart
    expect(page.words).toMatchObject([{ surface: 'בָּרָא', strongs: 'H1254' }]);
  });

  it('finds a word by the number the interlinear gives it', async () => {
    expect((await open('word', { strongs: 'H1254A' })).word).toMatchObject({ strongs: 'H1254', total: 55, lemma: 'בָּרָא' });
  });

  it.each([
    [{ page: 'settings' }, /'page' must be one of/],
    [{ page: 'report', id: 'x' }, /'page' must be one of/],
    [{ ref: 'Hezekiah 3' }, /not a Bible reference/],
    [{ ref: 'John 15', translation: 'NIV' }, /isn't here/],
    [{ page: 'verse' }, /'ref' is required/],
    [{ page: 'note' }, /'id' is required/],
    [{ page: 'word', strongs: 'H9999' }, /isn't used/],
  ])('says what’s wrong with %j', async (args, why) => {
    const { isError, content } = await call('open_page', args);
    expect(isError).toBe(true);
    expect(content[0]!.text).toMatch(why);
  });
});

describe('a card in an answer', () => {
  const show = async (args: object, tool = 'show_verse') => {
    const { structuredContent, content, isError } = await call(tool, args);
    expect(isError, content[0]!.text).toBe(false);
    return { ...structuredContent, page: structuredContent.page as Extract<AppPage, { kind: 'card' }>, words: content[0]!.text };
  };

  it('has the verse that was asked for and nothing around it', async () => {
    const { page, app_url, words } = await show({ refs: ['John 15:4-5'], mark: ['Remain in Me'] });
    expect(page).toMatchObject({ kind: 'card', mark: ['Remain in Me'], open: null, close: null });
    // the heading over a verse isn't Scripture, so a quote goes without it
    expect(page.passages).toEqual([{ ref: 'John 15:4–5', start: 43015004, end: 43015005, translation: 'BSB', url: 'https://biblecli.org/read/bsb/john/15/4-5', chapters: [{ book: 43, chapter: 15, parts: [['p', [4, 1, VERSES[4]]], ['p', [5, 1, VERSES[5]]]], highlights: [], notes: [], sound: { url: 'https://audio.biblecli.org/hays/BSB_43_Jhn_015_H.mp3', by: 'Barry Hays', at: [[4, 25.4], [5, 40.7]], end: 53.5 } }] }]);
    expect(app_url).toBe('https://biblecli.org/read/bsb/john/15/4-5');
    // an app with no cards still has the words
    expect(words).toContain('**John 15:4–5** (BSB): 4 Remain in Me.');
    expect(words).not.toContain('He prunes it.');
  });

  it('takes one verse given by itself, several side by side, and a passage that runs on into the next chapter', async () => {
    expect((await show({ refs: 'John 15:4' })).page.passages.map((p) => p.ref)).toEqual(['John 15:4']);
    expect((await show({ ref: 'John 15:4' })).page.passages.map((p) => p.ref)).toEqual(['John 15:4']);
    expect((await show({ refs: ['John 15:4', 'Genesis 15:1'], translation: 'kjv' })).page.passages).toMatchObject([{ ref: 'John 15:4', translation: 'KJV' }, { ref: 'Genesis 15:1', url: 'https://biblecli.org/read/kjv/genesis/15/1' }]);
    expect((await show({ refs: ['John 14:1-15:2'] })).page.passages[0]!.chapters.map((c) => [c.chapter, c.parts])).toEqual([[14, [['p', [1, 1, 'x']]]], [15, [['p', [1, 1, VERSES[1]], [2, 1, VERSES[2]]]]]]);
    // and a book is fetched once, however many of its chapters are on the card
    expect(asked.filter((a) => a.endsWith('BSB/43.json'))).toHaveLength(3);
  });

  it('can be listened to when somebody reads that very translation', async () => {
    const heard = async (args: object, tool = 'show_verse') => (await show(args, tool)).page.passages.map((p) => p.chapters.map((c) => c.sound));
    expect(await heard({ refs: ['John 14:1-15:2'], translation: 'KJV' })).toMatchObject([[{ url: 'https://audio.biblecli.org/david/KJV_43_Jhn_014.mp3', by: 'David, likely a computer', at: [[1, expect.any(Number)]] }, { url: 'https://audio.biblecli.org/david/KJV_43_Jhn_015.mp3', at: [[1, 5.9], [2, 10.2]], end: 20 }]]);
    for (const translation of ['ASV', 'WEB']) expect(await heard({ refs: ['John 15:4'], translation }), translation).toEqual([[undefined]]);
    // the last verse of a chapter goes on to the end of the recording
    const { page } = (await call('open_page', { ref: 'John 1' })).structuredContent;
    expect(page).toMatchObject({ kind: 'bible', sound: { url: 'https://audio.biblecli.org/hays/BSB_43_Jhn_001_H.mp3', at: [[1, expect.any(Number)]] } });
    expect(((await call('practice', { learn: 'John 15:4' })).structuredContent.page as Extract<AppPage, { kind: 'learn' }>).passage.chapters[0]!.sound).toMatchObject({ at: [[4, 25.4]], end: 40.6 });
  });

  it('marks what they kept on it, for an agent that may see it and no other', async () => {
    await call('save_note', { title: 'Staying', text: 'It stays.', refs: ['John 15:4'] });
    await call('save_note', { title: 'Pruned', text: 'He cuts.', refs: ['John 15:2'] });
    expect((await show({ refs: ['John 15:4'] })).page.passages[0]!.chapters[0]!.notes).toMatchObject([{ title: 'Staying' }]);
    store.setConsent(false, 'test');
    const { page, words } = await show({ refs: ['John 15:4'] });
    expect(page.passages[0]!.chapters[0]).toMatchObject({ notes: [], highlights: [] });
    expect(JSON.stringify([page, words])).not.toContain('Staying');
  });

  it('can start with one of its looks open', async () => {
    const { page, words } = await show({ refs: ['John 15:4'], open: 'interlinear' });
    expect(page).toMatchObject({ open: 'interlinear', close: { kind: 'verse', ref: 'John 15:4', words: [{ strongs: 'H1254' }] } });
    expect(words).toContain('Word by word');
    expect((await show({ refs: ['John 15:4'], open: 'compare' })).words).toContain('- KJV: Remain in Me.');
  });

  it('draws a verse to where it leads: the strongest ones, or the ones the agent chose', async () => {
    const { page: strongest } = await show({ ref: 'John 15:4' }, 'show_connections');
    expect(strongest).toMatchObject({ open: 'cross_references', close: { connections: [{ ref: '1 John 2:6–7', start: 62002006, end: 62002007 }] } });
    expect(strongest.close!.connections[0]).not.toHaveProperty('why');
    const { page, words } = await show({ ref: 'John 15:4', to: [{ ref: 'John 15:1', why: 'the same vine' }, { ref: 'Genesis 15:5' }] }, 'show_connections');
    expect(page.close!.connections).toEqual([{ ref: 'John 15:1', start: 43015001, end: 43015001, text: VERSES[1], why: 'the same vine' }, { ref: 'Genesis 15:5', start: 1015005, end: 1015005, text: VERSES[5] }]);
    expect(words).toContain('(the same vine)');
  });

  it('shows a word with the verses it’s in, starting from the one in question', async () => {
    const word = async (args: object) => (await call('show_word', args)).structuredContent;
    const { page, app_url } = await word({ strongs: 'H1254', ref: 'Genesis 15:5' });
    expect(page).toMatchObject({ kind: 'word', word: { total: 55 }, uses: { book: 1, more: false, verses: [{ ref: 'Genesis 15:5', forms: ['בָּרָא', 'וַיִּבְרָא'], text: VERSES[5], here: true }, { ref: 'Genesis 15:1', forms: ['בָּרָא'] }] } });
    expect(app_url).toBe('https://biblecli.org/read/bsb/genesis/15/5?look=interlinear&word=H1254');
    // without a verse, or from a book that doesn't have it, it's the book that uses it most
    for (const args of [{}, { ref: 'John 15:4' }, { ref: 'Genesis' }]) expect((await word({ strongs: 'H1254', ...args })).page, JSON.stringify(args)).toMatchObject({ uses: { book: 1, verses: [{ ref: 'Genesis 15:1' }, { ref: 'Genesis 15:5' }] } });
  });

  it('says what the word means in that verse, by whose work, and only when the dictionary does', async () => {
    const { structuredContent, content } = await call('show_word', { strongs: 'H1254', ref: 'Genesis 1:1' });
    expect(structuredContent.page).toMatchObject({ means: { ref: 'Genesis 1:1', says: [[expect.stringMatching(/^to create/)]], credit: expect.stringMatching(/United Bible Societies.*CC BY-SA 4\.0/) } });
    expect(content[0]!.text).toMatch(/In Genesis 1:1 it means “to create[^”]*”\. Meanings by verse adapted from/);
    // a whole chapter, a verse without the word, and no verse at all
    for (const ref of ['Genesis 1', 'John 15:4', undefined]) expect((await call('show_word', { strongs: 'H1254', ref })).structuredContent.page, ref).not.toHaveProperty('means');
  });

  it('still shows the word when the meanings can’t be read', async () => {
    const down = vi.spyOn(ASSETS, 'fetch').mockResolvedValue(new Response('', { status: 500 }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.resetModules();
    const { isError, structuredContent } = await call('show_word', { strongs: 'H1254', ref: 'Genesis 1:1' });
    down.mockRestore();
    expect(isError).toBe(false);
    expect(structuredContent.page).toMatchObject({ kind: 'word', word: { total: 55 } });
    expect(structuredContent.page).not.toHaveProperty('means');
  });

  it('looks up only the facts of a word that’s touched in a verse', async () => {
    expect((await call('turn_page', { page: 'word', strongs: 'H1254' })).structuredContent.page).toMatchObject({ uses: null });
    expect(asked).not.toContain('lemma');
    expect((await call('turn_page', { page: 'word', strongs: 'H1254', ref: 'Genesis' })).structuredContent.page).toMatchObject({ uses: { book: 1 } });
  });

  it('turns to another passage, and to the reader when that’s more than a card holds', async () => {
    expect((await call('turn_page', { page: 'card', ref: 'John 15:4' })).structuredContent.page).toMatchObject({ kind: 'card', passages: [{ ref: 'John 15:4' }], close: null });
    expect((await call('turn_page', { page: 'card', ref: 'John 1-15' })).structuredContent.page).toMatchObject({ kind: 'bible', chapter: 1 });
  });

  it.each([
    ['show_verse', {}, /refs\[0\] is required/],
    ['show_verse', { refs: [] }, /needs a verse/],
    ['show_verse', { refs: ['Hezekiah 3'] }, /not a Bible reference/],
    ['show_verse', { refs: ['John 3-9'] }, /too long for a card/],
    ['show_verse', { refs: Array.from({ length: 6 }, () => 'John 15') }, /36 verses, and a card holds 30/],
    ['show_verse', { refs: Array.from({ length: 7 }, () => 'John 15:1') }, /the limit is 6/],
    ['show_verse', { refs: ['John 15:9'] }, /isn't a passage we have/],
    ['show_verse', { refs: ['John 15:4'], open: 'hologram' }, /'open' must be one of/],
    ['show_verse', { refs: ['John 15:4'], translation: 'NIV' }, /isn't here/],
    ['show_connections', { to: [{ ref: 'John 15:1' }] }, /'ref' is required/],
    ['show_connections', { ref: 'John 15:4', to: [{ why: 'x' }] }, /to\[0\]\.ref is required/],
    ['show_connections', { ref: 'John 15:4', to: [{ ref: 'John 15:9' }] }, /isn't a passage we have/],
    ['show_word', {}, /'strongs' is required/],
    ['show_word', { strongs: 'H9999' }, /isn't used/],
  ])('%s says what’s wrong with %j', async (tool, args, why) => {
    const { isError, content } = await call(tool, args);
    expect(isError).toBe(true);
    expect(content[0]!.text).toMatch(why);
    expect(log()).toEqual([`${tool} invalid`]);
  });
});

describe('everywhere the Bible says something', () => {
  type Everywhere = Extract<AppPage, { kind: 'everywhere' }>;
  const everywhere = async (args: object, tool = 'show_everywhere') => {
    const { structuredContent, content } = await call(tool, args);
    return { page: structuredContent.page as Everywhere, url: structuredContent.app_url, words: content[0]!.text };
  };
  const counts = (page: Everywhere) => Object.fromEntries(page.books.flatMap((n, i) => (n ? [[i + 1, n]] : [])));

  it('counts the verses in each book, and starts with the one that says it most', async () => {
    const { page, url, words } = await everywhere({ words: ' “vine,” ' });
    expect(page).toMatchObject({ words: 'vine', translation: 'BSB', forms: null, total: 2, uses: { book: 43, more: false } });
    expect(counts(page)).toEqual({ 43: 2 });
    // the whole verse, from the chapter and not from the search
    expect(page.uses!.verses).toEqual([{ ref: 'John 15:1', start: 43015001, text: VERSES[1], forms: ['vine'] }, { ref: 'John 15:5', start: 43015005, text: VERSES[5], forms: ['vine'] }]);
    expect(url).toBe('https://my.example/app/search/vine');
    expect(words).toContain('“vine” in the BSB: 2 verses');
    expect(words).toContain('In each book: John 2');
  });

  it('counts the other forms only when that was asked for, and says which', async () => {
    expect((await everywhere({ words: 'love' })).page).toMatchObject({ total: 3, forms: null });
    const { page } = await everywhere({ words: 'love', forms: true });
    expect(page).toMatchObject({ total: 4, forms: ['love', 'loved'] });
    expect(counts(page)).toEqual({ 1: 1, 19: 1, 62: 2 });
  });

  it('remembers that other forms count when there’s only one, or none', async () => {
    expect((await everywhere({ words: 'vine', forms: true })).page).toMatchObject({ total: 2, forms: ['vine'] });
    const { page, words } = await everywhere({ words: 'Trinity', forms: true });
    expect(page).toMatchObject({ total: 0, forms: [] });
    expect(words).not.toContain('counting');
  });

  it('starts in the book it was asked from, with that verse first', async () => {
    const { page } = await everywhere({ words: 'vine', ref: 'John 15:5' });
    expect(page.uses!.verses.map((v) => [v.start, v.here])).toEqual([[43015005, true], [43015001, undefined]]);
    expect((await everywhere({ page: 'everywhere', words: 'love', forms: true, ref: 'Genesis' }, 'turn_page')).page.uses).toMatchObject({ book: 1, verses: [{ start: 1029020 }] });
    // a book that never says it isn't one to start in
    expect((await everywhere({ words: 'vine', ref: 'Genesis' })).page.uses!.book).toBe(43);
  });

  it('counts every book right when there are more verses than one search gives', async () => {
    most = 3;
    const { page } = await everywhere({ words: 'love', forms: true });
    expect(counts(page)).toEqual({ 1: 1, 19: 1, 62: 2 });
    expect(page.total).toBe(4);
    expect(page.uses).toMatchObject({ book: 62, more: false, verses: [{ start: 62004007 }, { start: 62004008 }] });
  });

  it('says so when it’s nowhere, and who does say it', async () => {
    const { page, words } = await everywhere({ words: 'abide' });
    expect(page).toMatchObject({ total: 0, uses: null, elsewhere: [{ translation: 'KJV', total: 1 }] });
    expect(words).toMatch(/doesn't say “abide” anywhere.* the KJV \(1 verse\)/);
    expect((await everywhere({ words: 'Trinity' })).words).toContain('None of the other translations');
  });

  it.each([
    [{}, /'words' is required/],
    [{ words: '“ ”' }, /needs a word/],
    [{ words: 'λόγος' }, /use show_word/],
    [{ words: 'x'.repeat(81) }, /the limit is 80/],
    [{ words: 'vine', translation: 'NIV' }, /isn't here/],
  ])('says what’s wrong with %j', async (args, why) => {
    const { isError, content } = await call('show_everywhere', args);
    expect(isError).toBe(true);
    expect(content[0]!.text).toMatch(why);
  });
});

describe('someone or somewhere the Bible names', () => {
  type Named = Extract<AppPage, { kind: 'named' }>;
  const named = async (args: object, tool = 'show_person_or_place') => {
    const { structuredContent, content, _meta } = (await call(tool, args)) as Result & { _meta?: Record<string, any> };
    return { page: structuredContent.page as Named, url: structuredContent.app_url, words: content[0]!.text, map: _meta?.['org.biblecli/map'] };
  };

  it('is the one the passage names, and offers the others of the name', async () => {
    const { page, url, words, map } = await named({ name: 'Mary', ref: 'Luke 10:42' });
    expect(page).toMatchObject({ name: 'Mary', line: 'Sister of Martha', total: 11, facts: { what: 'person', family: [{ title: 'Brothers and sisters', who: [{ name: 'Martha', ref: 'John 11:1' }, { name: 'Lazarus' }] }] } });
    // the verse it was asked about comes first, from the chapter, with the name to underline
    expect(page.uses).toMatchObject({ book: 42, verses: [{ ref: 'Luke 10:42', here: true, forms: ['Mary'] }, { ref: 'Luke 10:39', forms: ['Mary'] }] });
    expect(page.others[0]).toMatchObject({ name: 'Mary', line: 'Mother of Jesus' });
    // the dictionary's entry about this Mary, out of the six in one article
    expect(page.about).toMatchObject({ from: 'Tyndale Open Bible Dictionary', article: 'Mary', short: expect.stringMatching(/^Mary of Bethany\./) });
    expect(page.source).toContain('Adapted from Tyndale Open Bible Dictionary. The original work by Tyndale House Publishers is available for free at http://www.tyndaleopenresources.com.');
    expect(words).toContain(`> ${page.about!.long}`);
    expect(url).toBe('https://my.example/app/search/Mary');
    expect(map).toBeUndefined();
    expect(words).toContain('Mary, mother of Jesus (first in Matthew 1:16), which: "');
    expect(log()).toEqual(['show_person_or_place ok']);
    // and going to one of them from the card
    expect((await named({ page: 'named', which: page.others[0]!.id, ref: 'Luke' }, 'turn_page')).page).toMatchObject({ line: 'Mother of Jesus', uses: { book: 42 } });
  });
  it('puts a place on a map that only the page gets, and says in words how sure anyone is', async () => {
    const { page, words, map } = await named({ name: 'Patmos' });
    expect(page).toMatchObject({ name: 'Patmos', line: 'Island', total: 1, facts: { what: 'place', sure: 3, spots: [] }, uses: { verses: [{ ref: 'Revelation 1:9', forms: ['Patmos'] }] } });
    expect(map.levels[map.start].then.map((l: { text: string }) => l.text)).toContain('Patmos');
    expect(words).toContain('How sure: We know where it was.');
    expect(JSON.stringify(page)).not.toContain('levels');
    expect((await named({ page: 'named', which: page.id }, 'turn_page')).map).toEqual(map);
    // nobody is sure of this one, so where it is today isn't said as if somebody were
    const eden = await named({ name: 'the garden of Eden' });
    expect(eden.page.facts).toMatchObject({ sure: 0, today: null, spots: expect.arrayContaining(['In Babylon, now in Iraq']) });
    expect(eden.words).toContain('Nobody knows where it was.');
  });
  it('has somebody’s family tree where only the page gets it, and the years they lived in', async () => {
    const { structuredContent, content, _meta } = (await call('show_person_or_place', { name: 'David' })) as Result & { _meta: Record<string, any> };
    const { tree, line } = _meta['org.biblecli/family'];
    expect(tree.me).toMatchObject({ name: 'David' });
    expect(tree.up[0].main).toMatchObject({ p: { name: 'Jesse' }, kin: 'father' });
    // who of them is in the line to Jesus
    expect(line).toEqual(expect.arrayContaining([tree.me.id, tree.up[0].main.p.id]));
    expect(JSON.stringify(structuredContent)).not.toContain('"homes"');
    expect((structuredContent.page as Named).facts).toMatchObject({ when: expect.stringMatching(/BC$/) });
    expect(content[0]!.text).toContain('show_timeline');
    // nobody knows of any family of hers, so there's nothing to draw
    expect(((await call('show_person_or_place', { name: 'Rhoda' })) as { _meta?: Record<string, unknown> })._meta?.['org.biblecli/family']).toBeUndefined();
  });
  it('needs no consent, because nothing of theirs is on it', async () => {
    store.setConsent(false, 'test');
    expect((await named({ name: 'Rhoda' })).page).toMatchObject({ name: 'Rhoda', line: null, total: 1, facts: { family: [] } });
  });
  it.each([
    [{}, /'name' needs a person, a people or a place/],
    [{ name: 'Zaphod' }, /Nobody and nowhere here goes by “Zaphod”/],
    [{ name: 'Bethlehm' }, /It could be one of these:.*- Bethlehem, city or town in Judah/],
    [{ which: 'nobody@Gen.1.1' }, /isn't anyone or anywhere here/],
    [{ name: 'Mary', ref: 'Hezekiah 3' }, /not a Bible reference/],
  ])('says what’s wrong with %j', async (args, why) => {
    const { isError, content } = await call('show_person_or_place', args);
    expect(isError).toBe(true);
    expect(content[0]!.text).toMatch(why);
  });
});

describe('when something was', () => {
  type Time = Extract<AppPage, { kind: 'time' }>;
  const time = async (args: object, tool = 'show_timeline') => {
    const { structuredContent, content, isError } = await call(tool, args);
    return { page: structuredContent?.page as Time, url: structuredContent?.app_url, words: content[0]!.text, isError };
  };

  it('has the years of a chapter, who they cross, and where the date was read', async () => {
    const { page, url, words } = await time({ ref: 'Isaiah 7:14' });
    expect(page).toMatchObject({ kind: 'time', of: 'Isaiah 7', about: null, chapter: 23007, why: null, years: { chart: 'kings', from: -734, to: -734 } });
    expect(page.source).toMatch(/^These years: the study note on Isaiah 7:\d+/);
    expect(page.source).toContain('available for free at http://www.tyndaleopenresources.com');
    expect(words).toContain('# Isaiah 7: about 734 BC');
    expect(words).toMatch(/- Judah: Ahaz \(735–715 BC\)\n- Israel: Pekah \(740–732 BC\)\n/);
    // where it was read is in the source, and the list it came from isn't on the page
    expect(page.years).not.toHaveProperty('seen');
    expect(url).toBe('https://biblecli.org/read/bsb/isaiah/7');
    expect(log()).toEqual(['show_timeline ok']);
  });
  it('has the years of somebody, and everybody of their time', async () => {
    const { page, words, url } = await time({ name: 'Isaiah' });
    expect(page).toMatchObject({ of: 'Isaiah', chapter: null, why: null, about: expect.stringMatching(/^Isaiah@/) });
    // who was king when Isaiah spoke
    for (const king of ['Uzziah', 'Jotham', 'Ahaz', 'Hezekiah']) expect(words).toContain(king);
    expect(url).toBe('https://my.example/app/search/Isaiah');
    // and from their card, by who they are
    expect((await time({ page: 'time', which: page.about }, 'turn_page')).page).toEqual(page);
  });
  it('says so when the years are only the ones of the chapter somebody is in', async () => {
    const { page, words } = await time({ name: 'Naaman' });
    expect(page.why).toBe('Nobody knows Naaman’s own years. These are the ones of 2 Kings 5.');
    expect(words).toContain(page.why);
  });
  it('gives both dates for the Exodus', async () => {
    const { page, words } = await time({ ref: 'Exodus 14' });
    expect(page.years.chart).toBe('exodus');
    expect(words).toMatch(/If the Exodus was early: .*BC\. If it was late: .*BC\./);
  });
  it('is of a year by itself, or stands at one', async () => {
    expect((await time({ year: '701 BC' })).page).toMatchObject({ of: '701 BC', years: { from: -701, to: -701 }, about: null, chapter: null });
    expect((await time({ year: 'about 701 B.C.' })).page.years).toMatchObject({ from: -701 });
    const { page, words } = await time({ name: 'Isaiah', year: '701 BC' });
    expect(page).toMatchObject({ of: 'Isaiah', years: { at: -701 } });
    expect(words).toContain('opens at 701 BC');
  });
  it('needs no consent, because nothing of theirs is on it', async () => {
    store.setConsent(false, 'test');
    expect((await time({ ref: 'Romans 8' })).page.years.chart).toBe('church');
  });
  it.each([
    [{}, /Give one of these: 'ref'/],
    [{ year: '701' }, /whether it's BC or AD/],
    [{ year: '3000 BC' }, /isn't on them/],
    [{ ref: 'Isaiah 7', year: 'AD 49' }, /AD 49 isn't on the timeline of Isaiah 7/],
    [{ ref: 'Job 3' }, /Nobody can say when Job 3 is from/],
    [{ name: 'Bethlehem' }, /Bethlehem is a place/],
    [{ name: 'Hezekia' }, /It could be one of these:.*- Hezekiah/],
  ])('says what’s wrong with %j', async (args, why) => {
    const { isError, words } = await time(args);
    expect(isError).toBe(true);
    expect(words).toMatch(why);
  });
});

describe('the way somebody went', () => {
  type Way = Extract<AppPage, { kind: 'journey' }>;
  const way = async (args: object, tool = 'show_journey') => {
    const { structuredContent, content, isError, _meta } = (await call(tool, args)) as Result & { _meta?: Record<string, any> };
    return { page: structuredContent?.page as Way, url: structuredContent?.app_url, words: content[0]!.text, map: _meta?.['org.biblecli/map'], isError };
  };

  it('finds the journey a passage is on, and opens where the passage takes it up', async () => {
    const { page, words, map, url } = await way({ ref: 'Acts 16' });
    expect(page).toMatchObject({ kind: 'journey', id: 'paul-2', name: 'Paul’s second journey', ref: 'Acts 15:36–18:22', when: 'About AD 49–52', at: 1, here: { ref: 'Acts 16', stops: [1, 2, 3, 4, 5, 6] }, also: [], more: expect.stringContaining('Timothy joined them in Lystra') });
    expect(page.stops).toHaveLength(18);
    expect(page.stops[6]).toMatchObject({ name: 'Philippi', ref: 'Acts 16:12', start: 44016012, text: expect.any(String) });
    expect(page.who.map((w) => w.name)).toEqual(['Paul', 'Silas', 'Timothy']);
    expect(words).toContain('Acts 16 has stops 2 to 7 of 18.');
    // the stand-in for the Scripture tools has only the first verse of a chapter. Only the part that was asked about has its verses, and the map is for the page alone
    expect(words).toContain('2. Derbe, Acts 16:1: I am the true vine.');
    expect(words).toMatch(/8\. Amphipolis, Acts 17:1\n/);
    expect(words.length).toBeLessThan(6000);
    expect(map).toMatchObject({ start: 0, levels: [{ routes: [{ loose: false }] }, { routes: [{ loose: false }] }] });
    expect(JSON.stringify(page)).not.toContain('"routes"');
    expect(url).toBe('https://biblecli.org/read/bsb/acts/16/1');
    expect(log()).toEqual(['show_journey ok']);
  });
  it('is a whole one by itself, from where it starts or at a stop', async () => {
    const { page, map, words } = await way({ journey: 'exodus' });
    expect(page).toMatchObject({ at: 0, here: null, when: expect.stringMatching(/^Either 14\d\d–14\d\d BC or 12\d\d–12\d\d BC$/) });
    expect(map.start).toBe(1);
    expect(map.levels[1].routes[0].loose).toBe(true);
    expect(words).toContain('Nobody can draw this way for certain.');
    expect(words).toContain('10. Mount Sinai (nobody is sure where), Exodus 19:2');
    expect((await way({ journey: 'exodus', stop: 'Mt. Sinai' })).page.at).toBe(9);
    expect((await way({ journey: 'exodus', stop: 'the Red Sea' })).page.at).toBe(4);
    expect((await way({ journey: 'paul-3', stop: 'Corinth' })).page).toMatchObject({ at: 2, stops: expect.arrayContaining([expect.objectContaining({ name: 'Greece', stands: 'Corinth' })]) });
    expect((await way({ page: 'journey', journey: 'paul-3', stop: '4' }, 'turn_page')).page.at).toBe(3);
  });
  it('knows which time they came somewhere twice, and one Antioch from the other', async () => {
    expect((await way({ journey: 'paul-1', stop: 'Lystra' })).page.at).toBe(7);
    expect((await way({ ref: 'Acts 14:21-28', stop: 'Lystra' })).page.at).toBe(9);
    const { page } = await way({ ref: 'Acts 13:14' });
    expect(page.stops.filter((s) => s.name.startsWith('Antioch')).map((s) => s.name)).toEqual(['Antioch in Syria', 'Antioch in Pisidia', 'Antioch in Pisidia', 'Antioch in Syria']);
    expect(page.stops[page.at]!.name).toBe('Antioch in Pisidia');
  });
  it('has the one a chapter tells more of, and says it’s on another as well', async () => {
    const { page, words } = await way({ ref: 'Acts 18' });
    expect(page).toMatchObject({ id: 'paul-2', also: [{ id: 'paul-3', name: 'Paul’s third journey' }] });
    expect(words).toContain('Acts 18 is also on Paul’s third journey (journey: "paul-3").');
    expect((await way({ ref: 'Acts 18', journey: 'paul-3' })).page).toMatchObject({ id: 'paul-3', here: { ref: 'Acts 18' }, also: [{ id: 'paul-2' }] });
  });
  it('is on the pages of who went and where they came', async () => {
    const page = async (name: string) => (await call('show_person_or_place', { name })).structuredContent.page as Extract<AppPage, { kind: 'named' }>;
    expect((await page('Philippi')).journeys).toEqual([{ id: 'paul-2', name: 'Paul’s second journey', stop: 7 }, { id: 'paul-3', name: 'Paul’s third journey', stop: 4 }]);
    expect((await page('Barnabas')).journeys).toEqual([{ id: 'paul-1', name: 'Paul’s first journey' }]);
    expect(await page('Rhoda')).not.toHaveProperty('journeys');
  });
  it('needs no consent, because nothing of theirs is on it', async () => {
    store.setConsent(false, 'test');
    expect((await way({ journey: 'paul-rome' })).page.stops.at(-1)!.name).toBe('Rome');
  });
  it.each([
    [{}, /Give 'ref', .*Acts 16.*, or 'journey'\..*exodus \(From Egypt to the Jordan, Exodus 12:37 to Joshua 4:19\)/],
    [{ journey: 'abraham' }, /'journey' must be one of: exodus, paul-1/],
    [{ ref: 'John 3' }, /John 3 isn't on any of the journeys/],
    [{ ref: 'Acts 16', journey: 'paul-1' }, /Acts 16 isn't part of Paul’s first journey, which is told in Acts 13:4–14:28/],
    [{ journey: 'paul-2', stop: 'Rome' }, /“Rome” isn't a stop on this journey\. Its stops: 1\. Antioch, 2\. Derbe/],
    [{ journey: 'paul-2', stop: '19' }, /“19” isn't a stop/],
  ])('says what’s wrong with %j', async (args, why) => {
    const { isError, words } = await way(args);
    expect(isError).toBe(true);
    expect(words).toMatch(why);
  });
});

describe('something dug up', () => {
  type Find = Extract<AppPage, { kind: 'find' }>;
  const dug = async (args: object, tool = 'show_find') => {
    const { structuredContent, content, isError } = (await call(tool, args)) as Result;
    return { page: structuredContent?.page as Find, url: structuredContent?.app_url, words: content[0]!.text, isError };
  };

  it('is found by the name somebody gives it', async () => {
    const { page, words, url } = await dug({ name: 'pilate stone' });
    expect(page).toMatchObject({ kind: 'find', id: 'pilate-stone', name: 'The Pilate Stone', translation: 'BSB', photo: { src: expect.stringMatching(/^https?:\/\/[^/]+\/finds\/pilate-stone\.webp$/), page: expect.stringMatching(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/) } });
    expect(page.who.map((w) => w.name)).toContain('Pilate');
    expect(words).toContain('# The Pilate Stone: ');
    expect(words).toContain(page.photo.by);
    expect(words).toContain('Its passages (BSB):\n- ');
    expect(url).toMatch(/^https:\/\/biblecli\.org\/read\/bsb\//);
    expect(log()).toEqual(['show_find ok']);
  });
  it('is what a passage has, with that passage first and what else it has', async () => {
    const { page, words } = await dug({ ref: '2 Kings 20:20' });
    const all = [page, ...page.also];
    expect(all.map((f) => f.id)).toEqual(['siloam-tunnel', 'siloam-inscription']);
    expect(page.verses[0]!.ref).toBe('2 Kings 20:20');
    expect(words).toContain(`Others: ${page.also[0]!.name} (which: "${page.also[0]!.id}")`);
    // and one of the others opens from the card
    const { page: next } = await dug({ page: 'find', which: page.also[0]!.id }, 'turn_page');
    expect(next).toMatchObject({ kind: 'find', id: page.also[0]!.id });
  });
  it('is on the pages of who and where it’s about', async () => {
    const page = async (name: string) => (await call('show_person_or_place', { name })).structuredContent.page as Extract<AppPage, { kind: 'named' }>;
    expect((await page('Pilate')).finds).toContainEqual({ id: 'pilate-stone', name: 'The Pilate Stone' });
    expect((await page('Lachish')).finds!.map((f) => f.id)).toEqual(['lachish-reliefs', 'lachish-letters']);
    expect(await page('Rhoda')).not.toHaveProperty('finds');
  });
  it('needs no consent, because nothing of theirs is on it', async () => {
    store.setConsent(false, 'test');
    expect((await dug({ name: 'Pilate Stone' })).page.id).toBe('pilate-stone');
  });
  it.each([
    [{}, /Give 'name', .* or 'ref', .*These are here: .*Pilate Stone/],
    [{ name: 'the holy grail' }, /No find here is called “the holy grail”/],
    [{ which: 'holy-grail' }, /No find has the id “holy-grail”/],
    [{ ref: 'Ruth 1' }, /Nothing here was found that has to do with Ruth 1\./],
  ])('says what’s wrong with %j', async (args, why) => {
    const { isError, words } = await dug(args);
    expect(isError).toBe(true);
    expect(words).toMatch(why);
  });
});

describe('where else a chapter is heard', () => {
  type Echoes = Extract<AppPage, { kind: 'echoes' }>;
  it('has every passage two sources agree on, with what both say picked out', async () => {
    const { structuredContent, content } = await call('show_echoes', { ref: 'John 15' });
    const page = structuredContent.page as Echoes;
    expect(page).toMatchObject({ kind: 'echoes', ref: 'John 15', book: 43, chapter: 15, translation: 'BSB' });
    expect(page.verses.map((v) => v.ref)).toEqual(['John 15:1', 'John 15:5', 'John 15:25']);
    expect(page.verses[0]!.heard.map((h) => h.ref)).toEqual(expect.arrayContaining(['Isaiah 5:1', 'Jeremiah 2:21', 'Hosea 10:1', 'Psalm 80:8']));
    expect(page.verses[0]!.heard.find((h) => h.ref === 'Isaiah 5:1')!.words.some((w) => w.both && w.s.includes('vine'))).toBe(true);
    expect(page.lit).toBeLessThan(page.verses.reduce((n, v) => n + v.heard.length, 0));
    expect(content[0]!.text).toMatch(/- Isaiah 5:1: .*\(both have: .*vine/);
    expect(structuredContent.app_url).toBe('https://biblecli.org/read/bsb/john/15');
  });
  it('is only the verses that were asked for', async () => {
    const { structuredContent } = await call('show_echoes', { ref: 'John 15:5', translation: 'KJV' });
    expect(structuredContent.page).toMatchObject({ ref: 'John 15:5', translation: 'KJV', verses: [{ ref: 'John 15:5', heard: [{ ref: 'Galatians 5:22' }] }] });
  });
  it.each([
    [{}, /'ref'/],
    [{ ref: 'John 15:2' }, /Nothing is known to echo John 15:2 itself\. In that chapter it's John 15:1; John 15:5; John 15:25/],
    [{ ref: 'Hezekiah 3' }, /not a Bible reference/],
  ])('says what’s wrong with %j', async (args, why) => {
    const { isError, content } = await call('show_echoes', args);
    expect(isError).toBe(true);
    expect(content[0]!.text).toMatch(why);
  });
});

describe('what an agent is told', () => {
  const ask = async (method: string) => {
    const { handleMcpPost } = await import('../src/mcp.ts');
    vi.stubGlobal('fetch', async (_: unknown, init: RequestInit) => {
      const { method: m } = JSON.parse(String(init.body)) as { method: string };
      return Response.json({ jsonrpc: '2.0', id: 1, result: m === 'initialize' ? { instructions: 'READ THE TEXT.\n\n## Which tool\n- passage', capabilities: {} } : { tools: [{ name: 'passage', description: 'Reads a passage.', inputSchema: {} }, { name: 'outline', description: 'The shape of a book.', inputSchema: {} }] } });
    });
    const request = new Request('https://my.example/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: {} }) });
    const res = await handleMcpPost(request, env, { waitUntil: () => undefined } as unknown as ExecutionContext, { userId: 'u', agent: store.getAgentContext(agent)!, store: store as never });
    return ((await res.json()) as { result: { instructions: string; serverInfo: { icons: Array<{ src: string }> }; tools: Array<{ name: string; description: string; _meta?: object }> } }).result;
  };

  it('starts with how to study, and then with showing verses, because some apps cut the end off', async () => {
    const { instructions } = await ask('initialize');
    const order = ['READ THE TEXT.', '## Show Scripture', '## Which tool', '## Which card', '## The user\'s own'].map((what) => instructions.indexOf(what));
    expect(order[0]).toBe(0);
    expect(order).toEqual([...order].sort((a, z) => a - z));
  });

  it('has room for both before the cut, with the words the Scripture server really says', async () => {
    const { instructionsFor } = await import('../src/mcp.ts');
    // it's text in the source, and importing the server would bring a database with it
    const source = readFileSync(new URL('../../bible-cli/src/mcp/server.ts', import.meta.url).pathname, 'utf8');
    const theirs = /export const INSTRUCTIONS = `([^`]+)`/.exec(source)![1]!;
    const all = instructionsFor(theirs);
    expect(all.startsWith(theirs.slice(0, 200))).toBe(true);
    expect(all.indexOf('## Which tool')).toBeGreaterThan(0);
    expect(all.indexOf('## Which tool')).toBeLessThan(2048);
    expect(all.length).toBeLessThan(9000);
  });

  it('keeps every tool’s own description short enough to be read whole', async () => {
    const { USER_TOOLS } = await import('@bible-cli/api-schema');
    for (const { name, description } of USER_TOOLS) expect(description.length, name).toBeLessThan(2048);
  });

  it('has a picture to put next to the name, and it’s there', async () => {
    const { serverInfo } = await ask('initialize');
    expect(serverInfo.icons.length).toBeGreaterThan(0);
    for (const { src } of serverInfo.icons) {
      expect(src.startsWith(`${env.PUBLIC_ORIGIN}/`)).toBe(true);
      expect(existsSync(new URL(`../public${new URL(src).pathname}`, import.meta.url).pathname)).toBe(true);
    }
  });

  it('is pointed from the tools it reads with to the ones that show', async () => {
    const { tools } = await ask('tools/list');
    const about = (name: string) => tools.find((t) => t.name === name)!;
    expect(about('passage').description).toMatch(/^Reads a passage\. .*show_verse/);
    expect(about('outline').description).toBe('The shape of a book.');
    for (const name of ['show_verse', 'show_connections', 'show_word']) expect(about(name)._meta).toMatchObject({ ui: { resourceUri: 'ui://bible-cli/card' } });
  });
});

describe('something they kept, on a card', () => {
  type Kept = Extract<AppPage, { kind: 'kept' }>;
  let n = 0;
  beforeEach(() => void store.registerDevice({ deviceId: 'phone', label: 'Phone', tokenHash: 'phone', owner: true }));
  /** Something of the user's own, as their phone sends it up. */
  const send = (type: string, data: object) => {
    const id = `01HZZZZZZZZZZZZZZZZZZZZZ${String(++n).padStart(2, '0')}`;
    expect(store.putStudy('phone', validateStudy({ records: [{ type, id, updated_at: Date.now(), data }] })).kind).toBe('ok');
    return id;
  };
  const write = (note: { body_md: string; title?: string; type?: string }) => send('note', { title: null, type: 'journal', anchors: [{ start: 43015004, end: 43015005 }], created_at: Date.now(), ...note });
  const mark = (from: number, to: number, color: string) => send('highlight', { verse_start: 43015000 + from, verse_end: 43015000 + to, color_key: color, tags: [] });
  const setting = (what: string, on: boolean) => (store as unknown as { sql: SqlStorage }).sql.exec(`UPDATE agents SET data_access = json_set(data_access, '$.${what}', json(?)) WHERE id = ?`, String(on), agent);
  const kept = async (...items: object[]) => {
    const { structuredContent, content, isError } = await call('show_kept', { items });
    return { page: structuredContent?.page as Kept, url: structuredContent?.app_url, words: content[0]!.text, isError };
  };
  const NOTE = 'The branch doesn’t **work** at fruit. It stays.\n\n- It hurts\n- It’s near: the knife is in His hand\n\nThen the rest of it.';

  it('has the words the way the note has them, and not the way the agent gave them', async () => {
    const id = write({ title: 'Abiding', type: 'sermon', body_md: NOTE });
    const { page, url, words } = await kept({ id, quote: '"the branch doesn\'t work at fruit"' });
    expect(page).toMatchObject({ kind: 'kept', things: [{ of: 'note', id, title: 'Abiding', type: 'sermon', text: 'The branch doesn’t work at fruit.', more: true, by: null }] });
    expect(url).toBe(`https://my.example/app/note/${id}`);
    expect(words).toContain(`From their own sermon note “Abiding” (${id})`);
    const said = async (quote: string) => ((await kept({ id, quote })).page?.things[0] as { text: string } | undefined)?.text;
    expect(await said('It hurts\n- It\'s near')).toBe('It hurts\n- It’s near');
    expect(await said('It stays... the knife is in His hand')).toBe('It stays. … the knife is in His hand');
  });

  it('won’t say they wrote what they didn’t', async () => {
    const id = write({ body_md: NOTE });
    // the last three have something of it, but not whole words, or not in that order
    for (const quote of ['The branch works hard at fruit.', 'ranch doesn’t work', 'The rest of it … It hurts', '…']) {
      const { isError, words } = await kept({ id, quote });
      expect([quote, isError]).toEqual([quote, true]);
      expect(words).toContain('word for word');
    }
    expect((await kept({ id: 'nte_01JZZZZZZZZZZZZZZZZZZZZZZZ' })).words).toContain('no note');
    expect((await kept()).isError).toBe(true);
    expect((await kept({ quote: 'It hurts' })).words).toContain('items[0]');
  });

  it('shows a short note whole, and how a long one starts', async () => {
    const short = write({ body_md: NOTE });
    expect((await kept({ id: short })).page.things[0]).toMatchObject({ text: NOTE, more: false });
    const long = write({ body_md: `# One\n\n${'Word after word. '.repeat(20)}\n\n## Two\n\n${'And on it goes. '.repeat(30)}` });
    const [thing] = (await kept({ id: long })).page.things as Array<{ text: string; more: boolean }>;
    expect(thing).toMatchObject({ more: true });
    expect(thing!.text).toMatch(/^# One\n\n[\s\S]*Word after word\.$/);
    const unbroken = write({ body_md: 'Words without an end '.repeat(60) });
    expect(((await kept({ id: unbroken })).page.things[0] as { text: string }).text).toMatch(/^Words[\s\S]{300,360}\w…$/);
  });

  it('is a highlight with all of its verses, in its color and by its name', async () => {
    mark(4, 5, 'amber');
    mark(2, 2, 'rose');
    const { page, url, words } = await kept({ ref: 'John 15:5' });
    expect(page.things).toMatchObject([{ of: 'highlight', color: 'amber', meaning: 'Promise', passage: { ref: 'John 15:4–5', chapters: [{ highlights: [{ color: 'amber' }] }] } }]);
    expect(url).toContain('biblecli.org');
    expect(words).toContain('They highlighted **John 15:4–5**');
    // a chapter brings each of them, in order
    expect((await kept({ ref: 'John 15' })).page.things.map((t) => t.of === 'highlight' && t.passage.ref)).toEqual(['John 15:2', 'John 15:4–5']);
    expect((await kept({ ref: 'John 3' })).words).toContain('haven\'t highlighted anything in John 3');
  });

  it('is all of one that was colored a verse at a time, and never more than a card holds', async () => {
    const at = async (ref: string) => (await kept({ ref })).page.things.map((t) => t.of === 'highlight' && t.passage.ref);
    for (const v of [2, 3, 4, 6]) mark(v, v, 'amber');
    expect(await at('John 15:2')).toEqual(['John 15:2–4']);
    expect(await at('John 15:4-6')).toEqual(['John 15:2–4', 'John 15:6']);
    mark(1, 40, 'sky');
    expect(await at('John 15:5')).toEqual(['John 15:5']);
  });

  it('goes by what this agent may see', async () => {
    const id = write({ body_md: NOTE });
    mark(4, 5, 'amber');
    setting('notes', false);
    expect((await kept({ id })).page).toEqual({ kind: 'closed', of: 'notes' });
    expect((await kept({ ref: 'John 15:4' })).page.kind).toBe('kept');
    expect((await kept({ ref: 'John 15:4' }, { id })).page).toEqual({ kind: 'closed', of: 'notes' });
    setting('highlights', false);
    expect((await kept({ ref: 'John 15:4' })).page).toEqual({ kind: 'closed', of: 'highlights' });
  });
});

describe('something to do in the chat', () => {
  const VINE = { text: 'Who is the vine?', options: ['Israel', 'Jesus'], right: 'Jesus', explain: 'He says so twice.', ref: 'John 15:5' };
  const practice = async (args: object) => {
    const { structuredContent, content, isError } = await call('practice', args);
    return { page: structuredContent?.page, url: structuredContent?.app_url, words: content[0]!.text, isError };
  };

  it('is a quiz with the passage behind each answer, and the agent isn’t handed the answers to read out', async () => {
    const { page, words, isError } = await practice({ title: 'John 15', questions: [VINE, { text: 'What does it mean to remain?', ref: 'John 15' }], translation: 'kjv' });
    expect(isError, words).toBe(false);
    expect(page).toMatchObject({ kind: 'quiz', title: 'John 15', questions: [{ right: 'Jesus', at: { ref: 'John 15:5', start: 43015005 } }, { at: { ref: 'John 15' } }] });
    // a whole chapter is too much to print under an answer, so it stays a reference
    expect((page as Extract<AppPage, { kind: 'quiz' }>).passages).toEqual({ 'John 15:5': { ref: 'John 15:5', translation: 'KJV', verses: [{ id: 43015005, text: VERSES[5] }] } });
    expect(words).toContain('1. Who is the vine? (Israel / Jesus)');
    expect(words).not.toMatch(/He says so twice|→|answer: /);
  });

  it('is a verse to learn, with nothing on it but the verse', async () => {
    await call('save_note', { title: 'Staying', text: 'It stays.', refs: ['John 15:4'] });
    const { page, url, words } = await practice({ learn: 'John 15:4' });
    expect(page).toMatchObject({ kind: 'learn', passage: { ref: 'John 15:4', chapters: [{ parts: [['p', [4, 1, 'Remain in Me.']]], notes: [], highlights: [] }] } });
    expect(url).toBe('https://biblecli.org/read/bsb/john/15/4');
    expect(words).toContain('Remain in Me.');
    expect(JSON.stringify([page, words])).not.toContain('Staying');
  });

  it('leaves out the title a psalm has in its first verse', async () => {
    const laid = [['p', [1, 1, 'A Psalm of David. ']], ['q1', [1, 0, 'The LORD is my shepherd; ']], ['q2', [1, 0, 'I shall not want.']], ['q1', [2, 1, 'He makes me lie down.']]];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => (String(input).endsWith('/19.json') ? Response.json(Array.from({ length: 150 }, (_, i) => (i === 22 ? laid : []))) : world(input, init)));
    const parts = async (args: object) => ((await practice(args)).page as Extract<AppPage, { kind: 'learn' }>).passage.chapters[0]!.parts;
    expect(await parts({ learn: 'Psalm 23:1-2', translation: 'BSB' })).toEqual([['q1', [1, 1, 'The LORD is my shepherd; ']], ['q2', [1, 0, 'I shall not want.']], ['q1', [2, 1, 'He makes me lie down.']]]);
    expect(await parts({ learn: 'Psalm 23:2', translation: 'BSB' })).toEqual([['q1', [2, 1, 'He makes me lie down.']]]);
  });

  it('needs no yes to anything, and is written down as practice', async () => {
    store.setConsent(false, 'test');
    expect((await practice({ learn: 'John 15:4' })).isError).toBe(false);
    expect(log()).toContain('practice ok');
  });

  it.each([
    [{}, /'questions' for a quiz, or 'learn'/],
    [{ questions: [VINE], learn: 'John 15:4' }, /not both at once/],
    [{ questions: [] }, /questions is required/],
    [{ questions: [{ ...VINE, right: 'Moses' }] }, /"questions\[0\]\.right must be one of its options/],
    [{ questions: [VINE, VINE] }, /This asks “Who is the vine\?” twice/],
    [{ questions: [{ ...VINE, ref: 'John 15:90' }] }, /John 15:90/],
    [{ learn: 'John 15' }, /'learn'.*too long to remember/],
  ])('refuses what it can’t show: %j', async (args, why) => {
    const { words, isError } = await practice(args);
    expect(isError).toBe(true);
    expect(words).toMatch(why);
  });
});

describe('what the user has kept', () => {
  const OWN = ['highlights', 'notes', 'research', 'questions', 'plans'] as const;

  it('opens each kind, with nothing in it yet', async () => {
    for (const kind of OWN) await open(kind);
  });

  it('stays closed until they agree, and says so without giving anything away', async () => {
    const { structuredContent: saved } = await call('save_note', { title: 'Staying', text: 'It stays.', refs: ['John 15:4'] });
    store.setConsent(false, 'test');
    for (const kind of [...OWN, 'note', 'question', 'plan'] as const) {
      for (const tool of ['open_page', 'turn_page']) {
        const { structuredContent, content, isError } = await call(tool, { page: kind, id: saved.id });
        expect(isError).toBe(false);
        expect(structuredContent).toMatchObject({ page: { kind: 'closed', of: kind }, app_url: null });
        expect(JSON.stringify([structuredContent, content])).not.toMatch(/Staying|It stays/);
      }
    }
  });

  it('goes by each agent’s own switches', async () => {
    const other = store.upsertOAuthAgent({ clientId: 'https://other.example/id', displayName: 'Other', mode: 'full' });
    (store as unknown as { sql: SqlStorage }).sql.exec("UPDATE agents SET data_access = json_set(data_access, '$.notes', json('false')) WHERE id = ?", other);
    expect((await call('open_page', { page: 'notes' }, other)).structuredContent.page).toEqual({ kind: 'closed', of: 'notes' });
    expect((await call('open_page', { page: 'plans' }, other)).structuredContent.page.kind).toBe('plans');
    expect((await call('open_page', { page: 'notes' })).structuredContent.page.kind).toBe('notes');
  });

  it('says when something isn’t there', async () => {
    for (const kind of ['note', 'question', 'plan'] as const) expect((await call('open_page', { page: kind, id: 'nope' })).structuredContent.page).toEqual({ kind: 'missing', of: kind });
    expect((await call('turn_page', { page: 'report', id: 'nope' })).structuredContent.page).toEqual({ kind: 'missing', of: 'report' });
  });

  it('shows a plan with its days, what goes with them, and the parts the app breaks it into', async () => {
    const { structuredContent: week } = await call('save_plan', { name: 'Three days', about: 'Slowly.', after: [{ type: 'verse', ref: 'Jonah 2:9' }], days: [{ day: 1, read: 'Jonah 1', title: 'Running', note: 'Look at the sailors.' }, { day: 2, read: 'Jonah 2' }, { day: 3, read: 'Jonah 3:1-4:11', after: [{ type: 'question', text: 'Who is it about?' }] }] });
    const { plan } = await open('plan', { id: week.id });
    expect(plan).toMatchObject({ name: 'Three days', goes: 'One reading a day', by: 'Claude', day: 1, days: 3, today: ['Jonah 1'], about: 'Slowly.', parts: [{ name: '', from: 1, to: 3 }] });
    expect(plan.every_day).toEqual(['Remember Jonah 2:9']);
    expect(plan.schedule[0]).toEqual({ day: 1, read: ['Jonah 1'], title: 'Running', note: 'Look at the sailors.' });
    expect(plan.schedule[2]!.after).toEqual([expect.stringContaining('Who is it about?')]);
    // and it's the same page the chat had when it was saved
    expect(week.page).toEqual({ kind: 'plan', plan });

    // one the app has ready says where it's from, until an agent says something of its own
    const { structuredContent: psalms } = await call('save_plan', { name: 'Psalms', ready: 'psalms_in_a_month' });
    expect((await open('plan', { id: psalms.id })).plan).toMatchObject({ goes: 'Two readings a day', days: 30, today: ['Psalms 1–5', 'Psalms 6–8'], about: expect.stringContaining('Book of Common Prayer') });
    await call('add_to_plan', { id: psalms.id, about: 'Sing them.' });
    expect((await open('plan', { id: psalms.id })).plan.about).toBe('Sing them.');

    const { structuredContent: nt } = await call('save_plan', { name: 'All of it', scope: 'nt', pace: 1 });
    expect((await open('plan', { id: nt.id })).plan).toMatchObject({ goes: 'New Testament · 1 chapter/day', days: 260, parts: expect.arrayContaining([{ name: 'Matthew', from: 1, to: 28 }]) });
  });
});

describe('one story in several places', () => {
  type Beside = Extract<AppPage, { kind: 'beside' }>;
  // every book says the same in its chapter 15
  const passages = ['Matthew 15:1-4', 'Mark 15:1-4'];

  it('has the words of each passage, and tells the agent what’s the same', async () => {
    const { structuredContent, content } = await call('show_side_by_side', { title: 'The vine', passages, translation: 'BSB' });
    const page = structuredContent.page as Beside;
    expect(page).toMatchObject({ kind: 'beside', title: 'The vine', translation: 'BSB', passages: [{ ref: 'Matthew 15:1–4' }, { ref: 'Mark 15:1–4' }], parts: [{ title: null, at: [{ ref: 'Matthew 15:1–4' }, { ref: 'Mark 15:1–4' }] }] });
    expect(page.parts[0]!.at[1]!.chapters[0]!.parts).toEqual([['p', [1, 1, VERSES[1]], [2, 1, VERSES[2]], [3, 1, VERSES[3]], [4, 1, VERSES[4]]]]);
    expect(structuredContent.app_url).toBeNull();
    expect(content[0]!.text).toContain('- in both: “I am the true vine');
    expect(log()).toEqual(['show_side_by_side ok']);
  });

  it('lines them up scene by scene, and doesn’t take it that one leaves out what it says elsewhere', async () => {
    const parts = [{ title: 'The vine', refs: ['Matthew 15:1', 'Mark 15:1-2'] }, { title: 'Pruned', refs: ['Matthew 15:2', ''] }];
    const { structuredContent, content } = await call('show_side_by_side', { passages, parts });
    expect((structuredContent.page as Beside).parts.map((p) => p.at.map((x) => x?.ref ?? null))).toEqual([['Matthew 15:1', 'Mark 15:1–2'], ['Matthew 15:2', null]]);
    expect(content[0]!.text).toContain('Mark 15:1–4: nothing was given for it here, but it has some of the same words in Mark 15:2');
  });

  it.each([
    [{ passages: ['Mark 15:1'] }, 'two or more'],
    [{ passages, parts: [{ refs: ['Matthew 15:1'] }] }, 'parts[0].refs needs 2 passages'],
    [{ passages, parts: [{ refs: ['Mark 15:1', 'Matthew 15:1'] }] }, 'isn\'t in Matthew 15:1–4'],
    [{ passages, parts: [{ refs: ['', ''] }] }, 'has no passage in it'],
    [{ passages, translation: 'NIV' }, 'isn\'t here'],
  ])('says what’s wrong with %j', async (args, why) => {
    const { isError, content } = await call('show_side_by_side', args);
    expect(isError).toBe(true);
    expect(content[0]!.text).toContain(why);
  });

  it('is open to an agent that sees nothing of theirs', async () => {
    store.setConsent(false, 'test');
    expect((await call('show_side_by_side', { passages })).structuredContent.page.kind).toBe('beside');
  });
});

describe('what’s next in a plan', () => {
  type Today = Extract<AppPage, { kind: 'today' }>;
  // marking a day read is a change, and they've said yes to those
  beforeEach(() => store.setConsent(true, 'app:v5-2026-12'));
  const today = async (args: object = {}, tool = 'show_today') => {
    const { structuredContent, content } = await call(tool, args);
    expect(structuredContent.page.kind).toBe('today');
    return { page: structuredContent.page as Today, shown: structuredContent, words: content[0]!.text };
  };
  const make = async (args: object) => String((await call('save_plan', args)).structuredContent.id);

  it('has the day they’re on, with what goes with it and somebody reading it', async () => {
    const id = await make({ name: 'Three days', after: [{ type: 'verse', ref: 'Jonah 2:9' }], days: [{ day: 1, read: 'Jonah 1', title: 'Running', note: 'Look at the sailors.' }, { day: 2, read: 'Jonah 2:1-6' }, { day: 3, read: 'Jonah 3:4-4:11', after: [{ type: 'question', text: 'Who is it about?' }] }] });
    const { page, shown, words } = await today();
    expect(page).toMatchObject({ more: 0, over: 0, one: false, plans: [{ id, name: 'Three days', day: 1, days: 3, title: 'Running', note: 'Look at the sailors.', after: ['Remember Jonah 2:9'] }] });
    // a whole chapter is played from its name on
    expect(page.plans[0]!.reads).toEqual([{ ref: 'Jonah 1', start: 32001000, end: 32001999, url: 'https://biblecli.org/read/bsb/jonah/1', sounds: [{ url: expect.stringContaining('/hays/'), by: 'Barry Hays', at: [], end: expect.any(Number) }] }]);
    expect(shown).toMatchObject({ app_url: `https://my.example/app/plan/${id}`, can_edit: { plans: true, colors: [] } });
    expect(words).toContain('Day 1 of 3, “Running”: Jonah 1');

    await call('update_plan', { id, day: 2 });
    const [two] = (await today({ id })).page.plans[0]!.reads;
    expect(two).toMatchObject({ ref: 'Jonah 2:1–6', url: 'https://biblecli.org/read/bsb/jonah/2/1-6' });
    expect(two!.sounds![0]!.at.map(([v]) => v)).toEqual([1, 2, 3, 4, 5, 6]);

    // one that runs on into the next chapter is read out to the end of it
    await call('update_plan', { id, day: 3 });
    const last = (await today({ id })).page.plans[0]!;
    expect(last).toMatchObject({ after: ['Remember Jonah 2:9', expect.stringContaining('Who is it about?')], reads: [{ ref: 'Jonah 3:4–4:11', url: 'https://biblecli.org/read/bsb/jonah/3' }] });
    expect(last.reads[0]!.sounds!.map((s) => s.at.map(([v]) => v))).toEqual([[4, 5, 6, 7, 8, 9, 10], []]);

    await call('update_plan', { id, day: 4 });
    expect((await today({ id })).page).toMatchObject({ one: true, plans: [{ id, day: null, read: 3, length: 3, reads: [], after: [] }] });
    expect(await today()).toMatchObject({ page: { plans: [], over: 1 }, words: expect.stringContaining('finished every plan') });
  });

  it('reads chapters that follow each other as one, and has no more than three plans', async () => {
    expect(await today()).toMatchObject({ page: { plans: [], over: 0 }, shown: { app_url: null }, words: expect.stringContaining('no reading plan') });
    for (const name of ['One', 'Two', 'Three', 'Four']) await make({ name, scope: 'Genesis', pace: 3 });
    const { page, shown, words } = await today();
    expect(page).toMatchObject({ more: 1, plans: Array.from({ length: 3 }, () => ({ day: 1, reads: [{ ref: 'Genesis 1–3', start: 1001000, end: 1003999, url: 'https://biblecli.org/read/bsb/genesis/1' }] })) });
    expect(page.plans[0]!.reads[0]!.sounds).toHaveLength(3);
    expect(shown.app_url).toBeNull();
    expect(words).toContain('1 more');
    // the oldest comes first once it's the one they're reading
    await call('update_plan', { id: (await call('list_plans')).structuredContent.plans.find((p: { name: string }) => p.name === 'One').id, day: 2 });
    expect((await today()).page.plans[0]).toMatchObject({ name: 'One', day: 2, reads: [{ ref: 'Genesis 4–6' }] });
  });

  it('stands under the chapter where the day’s reading ends, and nowhere else', async () => {
    const id = await make({ name: 'John, slowly', days: [{ day: 1, read: 'John 14-15' }, { day: 2, read: 'John 15:2-5', after: [{ type: 'reflect', text: 'Sit with it.' }] }] });
    const foot = async (ref: string) => (await open('bible', { ref })).foot;
    expect(await foot('John 14')).toBeUndefined();
    expect(await foot('John 15')).toEqual({ id, name: 'John, slowly', day: 1, days: 2, ref: 'John 14–15', next: 'John 15:2–5', after: [] });
    // some verses of it aren't the reading
    expect(await foot('John 15:1-3')).toBeUndefined();
    await call('update_plan', { id, day: 2 });
    expect(await foot('John 15:2-5')).toMatchObject({ day: 2, ref: 'John 15:2–5', next: null, after: [expect.stringContaining('Sit with it.')] });
    expect(await foot('John 15:4')).toBeUndefined();
    await call('update_plan', { id, day: 3 });
    expect(await foot('John 15')).toBeUndefined();
  });

  it('reads all of a book with one chapter, and not only its first verse', async () => {
    const id = await make({ name: 'Short letters', scope: 'Jude', pace: 1 });
    const { page } = await today({ id });
    expect(page.plans[0]).toMatchObject({ today: ['Jude'], reads: [{ ref: 'Jude', start: 65001000, end: 65001999, url: 'https://biblecli.org/read/bsb/jude/1' }] });
    const chapter = (await call('open_page', { ref: page.plans[0]!.reads[0]!.ref })).structuredContent.page;
    expect(chapter).toMatchObject({ kind: 'bible', book: 65, chapter: 1, verses: [], foot: { id, day: 1, ref: null } });
  });

  it('is there for an agent that may see their plans, and turns by hand', async () => {
    const id = await make({ name: 'John', scope: 'John 15', pace: 1 });
    expect((await today({ page: 'today', id }, 'turn_page')).page.one).toBe(true);
    expect((await call('show_today', { id: 'nope' })).structuredContent.page).toEqual({ kind: 'missing', of: 'today' });
    (store as unknown as { sql: SqlStorage }).sql.exec("UPDATE agents SET data_access = json_set(data_access, '$.plans', json('false')) WHERE id = ?", agent);
    expect((await call('show_today')).structuredContent.page).toEqual({ kind: 'closed', of: 'today' });
    expect((await open('bible', { ref: 'John 15' })).foot).toBeUndefined();
  });

  it('still opens the chapter when a day is called something nobody can read', async () => {
    const units = [{ label: 'The first bit', start: 43015000, end: 43015999 }, { label: 'John 16', start: 43016000, end: 43016999 }];
    store.registerDevice({ deviceId: 'a', label: 'a', tokenHash: 'a', owner: true });
    store.putStudy('a', validateStudy({ records: [{ type: 'plan', id: 'mine', updated_at: 5, data: { name: 'Bits', scope: 'Bits', pace: 1, start_date: '2026-12-01', cursor: 0, length: 2, units, created_at: 5 } }] }));
    expect(await open('bible', { ref: 'John 15' })).toMatchObject({ chapter: 15 });
    expect((await today()).page.plans).toMatchObject([{ name: 'Bits', day: 1, days: 2, reads: [] }]);
  });
});

describe('turning a page', () => {
  it('is for the page in the chat, and the agent’s app is told so', async () => {
    const { userToolDefinitions } = await import('../src/mcp.ts');
    const tool = (name: string) => userToolDefinitions('full').find((t) => t.name === name)!;
    expect(tool('turn_page')._meta).toEqual({ ui: { visibility: ['app'] } });
    for (const name of ['open_page', 'save_note', 'format_note', 'save_research', 'save_plan', 'answer_question']) expect(tool(name)._meta).toMatchObject({ ui: { resourceUri: 'ui://bible-cli/page' } });
    for (const name of ['show_report', 'open_report', 'show_widget', 'save_widget']) expect(tool(name)._meta).toMatchObject({ ui: { resourceUri: 'ui://bible-cli/report' } });
    expect(tool('get_note')._meta).toBeUndefined();
  });

  it('writes down that something of theirs was opened, and not that they read on', async () => {
    await call('open_page', { ref: 'John 15' });
    await call('turn_page', { ref: 'John 14' });
    await call('turn_page', { page: 'notes' });
    expect(log()).toEqual(['open_page ok', 'turn_page ok']);
  });

  it('says little to the agent, because the user is the one reading', async () => {
    expect((await call('turn_page', { ref: 'John 15' })).content[0]!.text).not.toContain('Remain');
  });
});

describe('what an agent has just saved', () => {
  it('comes back as its page, without the words the chat already has', async () => {
    const { structuredContent: note, content } = await call('save_note', { title: 'Staying', text: 'It **stays**.', refs: ['Psalm 80:8'], type: 'sermon' });
    expect(note).toMatchObject({ status: 'saved', agent: 'Claude', page: { kind: 'note', note: { id: note.id, title: 'Staying', type: 'sermon', refs: ['Psalm 80:8'], by: 'Claude', body_md: '' } } });
    // the page is for drawing, so the agent isn't handed it to read
    expect(JSON.parse(content[0]!.text)).not.toHaveProperty('page');
    const { structuredContent: made } = await call('save_research', { title: 'The vine', body_md: 'OBSERVED: It is Israel.', refs: ['John 15:1'] });
    expect(made.page).toMatchObject({ kind: 'report', id: made.id, by: 'Claude', report: { title: 'The vine', refs: ['John 15:1'], blocks: [] } });
  });

  it('is shown the same way while it waits for their OK', async () => {
    const slow = store.upsertOAuthAgent({ clientId: 'https://slow.example/id', displayName: 'Slow', mode: 'approval' });
    const { structuredContent } = await call('save_note', { text: 'Wait for me.' }, slow);
    expect(structuredContent).toMatchObject({ status: 'pending_approval', page: { kind: 'note' } });
  });

  it('has the question an answer is to, only for an agent that may read questions', async () => {
    const ask = async () => (await call('create_question', { text: 'Why the vine?', refs: ['John 15:1'] })).structuredContent.question_id as string;
    const answer = { answer: 'Because of Psalm 80.', refs: ['Psalm 80:8'], sources: ['cross_references'] };
    const { structuredContent } = await call('answer_question', { id: await ask(), ...answer });
    expect(structuredContent.page).toMatchObject({ kind: 'question', question: { text: 'Why the vine?', status: 'answered', answer: { body_md: '', refs: ['Psalm 80:8'], by: 'Claude' } }, passage: { ref: 'John 15:1' } });
    const id = await ask();
    store.setConsent(false, 'test');
    const shut = await call('answer_question', { id, ...answer });
    expect(shut.structuredContent).toMatchObject({ status: 'saved' });
    expect(shut.structuredContent).not.toHaveProperty('page');
  });
});

describe('what an agent has changed', () => {
  const V5 = 'app:v5-2026-12';
  beforeEach(() => store.setConsent(true, V5));
  const changed = (r: Result) => (r.structuredContent.page as Extract<AppPage, { kind: 'change' }>).change;
  const setting = (what: string, on: boolean, id = agent) => (store as unknown as { sql: SqlStorage }).sql.exec(`UPDATE agents SET data_access = json_set(data_access, '$.${what}', json(?)) WHERE id = ?`, String(on), id);

  it('is a card with the verses in their new color, and is drawn by a view of its own', async () => {
    const r = await call('highlight', { highlights: [{ ref: 'John 15:4-5', color: 'sage' }] });
    expect(r.structuredContent).toMatchObject({ status: 'saved', agent: 'Claude', app_url: 'https://biblecli.org/read/bsb/john/15/4-5', can_edit: { colors: expect.arrayContaining([{ key: 'sage', label: 'Insight' }]), plans: true } });
    expect(changed(r)).toMatchObject({ id: r.structuredContent.change_id, of: 'highlight', title: 'Highlighted John 15:4–5', by: 'Claude', state: 'done', undo: true, lines: [] });
    expect(changed(r).passages).toMatchObject([{ ref: 'John 15:4–5', chapters: [{ highlights: [{ color: 'sage', meaning: 'Insight' }] }] }]);
    // the card is for drawing, so the agent isn't handed it to read
    expect(JSON.parse(r.content[0]!.text)).not.toHaveProperty('page');
    const { CHANGE_VIEW_URI, USER_TOOLS } = await import('@bible-cli/api-schema');
    expect(USER_TOOLS.filter((t) => t.view === 'change').map((t) => t.name).sort()).toEqual(['delete_items', 'edit_folder', 'edit_note', 'edit_question', 'highlight', 'mark_report', 'name_color', 'undo_change', 'update_plan']);
    expect(CHANGE_VIEW_URI).toBe('ui://bible-cli/change');
  });

  it('knows how it stands when it’s asked again: undone, or changed since', async () => {
    const first = (await call('highlight', { highlights: [{ ref: 'John 15:4', color: 'sage' }] })).structuredContent.change_id;
    const then = (await call('highlight', { highlights: [{ ref: 'John 15:4', color: 'rose' }] })).structuredContent.change_id;
    expect((await open('change', { id: first }, 'turn_page')).change).toMatchObject({ state: 'over', undo: false });
    await call('undo_change', { change_id: then });
    const back = (await open('change', { id: then }, 'turn_page')).change;
    expect(back).toMatchObject({ state: 'undone', undo: false });
    // the verses are the way they are now
    expect(back.passages[0]!.chapters[0]!.highlights).toMatchObject([{ color: 'sage' }]);
  });

  it('shows what would be while it waits, opens where it’s answered, and is gone when the answer is no', async () => {
    const slow = store.upsertOAuthAgent({ clientId: 'https://slow.example/id', displayName: 'Slow', mode: 'approval' });
    const r = await call('highlight', { highlights: [{ ref: 'John 15:4', color: 'sky' }] }, slow);
    const { id } = changed(r);
    expect(r.structuredContent).toMatchObject({ status: 'pending_approval', app_url: `https://my.example/app/waiting/${id}` });
    expect(changed(r)).toMatchObject({ title: 'Highlight John 15:4', state: 'waiting', undo: false, passages: [{ chapters: [{ highlights: [{ color: 'sky' }] }] }] });
    expect((await call('turn_page', { page: 'bible', ref: 'John 15' }, slow)).structuredContent.page).toMatchObject({ highlights: [] });
    store.registerDevice({ deviceId: 'phone', label: 'Phone', tokenHash: 'phone', owner: true });
    expect(store.actOnItem('phone', id, 'reject')).toMatchObject({ kind: 'ok' });
    expect((await call('turn_page', { page: 'change', id }, slow)).structuredContent.page).toEqual({ kind: 'missing', of: 'change' });
  });

  it('opens the thing itself, or where it went', async () => {
    const { id: plan } = (await call('save_plan', { name: 'John', scope: 'John 14-16', pace: 1 })).structuredContent;
    const day = await call('update_plan', { id: plan, day: 2 });
    expect(day.structuredContent.app_url).toBe(`https://my.example/app/plan/${plan.slice(4)}`);
    expect(changed(day)).toMatchObject({ of: 'plan', plan: { day: 2, days: 3 } });
    const named = await call('name_color', { color: 'sky', name: 'Praise' });
    expect(named.structuredContent.app_url).toMatch(/\/app\/colors\//);
    expect(changed(named)).toMatchObject({ color: { key: 'sky', name: 'Praise' }, lines: ['Before: Question'] });
    const gone = await call('delete_items', { ids: [plan] });
    expect(gone.structuredContent.app_url).toMatch(/\/app\/deleted\//);
    expect((await call('undo_change', { change_id: gone.structuredContent.change_id })).isError).toBe(false);
    expect((await call('turn_page', { page: 'change', id: gone.structuredContent.change_id })).structuredContent).toMatchObject({ app_url: null, page: { change: { state: 'undone' } } });
  });

  it('is for the agent that did it, while it may see such things', async () => {
    const note = (await call('save_note', { title: 'Staying', text: 'It stays.' })).structuredContent.id;
    const { change_id: id } = (await call('edit_note', { id: note, add: 'SECRET' })).structuredContent;
    const other = store.upsertOAuthAgent({ clientId: 'https://other.example/id', displayName: 'Other', mode: 'full' });
    expect((await call('turn_page', { page: 'change', id }, other)).structuredContent.page).toEqual({ kind: 'missing', of: 'change' });
    setting('notes', false);
    const shut = await call('turn_page', { page: 'change', id });
    expect(shut.structuredContent.page).toEqual({ kind: 'closed', of: 'change' });
    expect(JSON.stringify(shut)).not.toMatch(/SECRET|Staying/);
  });

  it('says what can be changed by hand only when this agent may', async () => {
    const may = async (page = 'bible', by = agent) => (await call('turn_page', { page, ...(page === 'bible' ? { ref: 'John 15' } : {}) }, by)).structuredContent.can_edit;
    const { change_id: did } = (await call('name_color', { color: 'sky', name: 'Praise' })).structuredContent;
    expect((await open('change', { id: did }, 'turn_page')).change).toMatchObject({ state: 'done', undo: true });
    expect(await may()).toMatchObject({ colors: { length: 5 }, plans: true });
    expect(await may('notes')).toBeUndefined();
    setting('highlights', false);
    expect(await may()).toEqual({ colors: [], plans: true });
    setting('edits', false);
    expect(await may()).toBeUndefined();
    // and then it can't be taken back from here either
    setting('highlights', true);
    expect((await open('change', { id: did }, 'turn_page')).change).toMatchObject({ state: 'done', undo: false });
    expect(await may('bible', store.upsertOAuthAgent({ clientId: 'https://r.example/id', displayName: 'Reader', mode: 'read_only' }))).toBeUndefined();
    setting('edits', true);
    store.setConsent(true, 'app:v4-2026-12');
    expect(await may()).toBeUndefined();
  });
});
