/// <reference types="node" />
/** Agents changing what's there: the tools, the gateway's own copy, and phones with real databases that make the same change on theirs. */
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LEGEND, PAGE_KEY, plainKey, type AgentMode, type Feed, type PendingItem } from '@bible-cli/api-schema';
import type { Env } from '../src/env.ts';
import type { UserStore as Store } from '../src/user-store.ts';
import { validateStudy } from '../src/study.ts';
import { validateEdit } from '../src/validate.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown, public env: unknown) {} } }));

type Study = typeof import('@bible-cli/study');
type Said = Record<string, any> & { isError: boolean };

let db: DatabaseSync;
let alarm: number | null = null;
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
/** Every word the gateway has, wherever it's kept. */
const everything = () =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as Array<{ name: string }>).map(({ name }) => JSON.stringify(db.prepare(`SELECT * FROM "${name}"`).all(), (_k, v: unknown) => (v instanceof Uint8Array ? null : v))).join('\n');

const env = { PUBLIC_ORIGIN: 'https://my.example' } as Env;
const V5 = 'app:v5-2026-12';
let store: Store;
let agent: string;
/** A few milliseconds later, so what comes next is later than what came before. The clock here only moves when it's told to. */
const tick = async () => {
  await new Promise((r) => setTimeout(r, 3));
  if (vi.isFakeTimers()) vi.advanceTimersByTime(3);
};

type Whole = { content: Array<{ text: string }>; structuredContent: Record<string, any>; _meta?: Record<string, string>; isError: boolean };
/** One tool call, the way an agent makes it, and everything that comes back. */
async function whole(name: string, args: object = {}, by = agent): Promise<Whole> {
  await tick();
  const { handleMcpPost } = await import('../src/mcp.ts');
  const request = new Request('https://my.example/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;
  const res = await handleMcpPost(request, env, ctx, { userId: 'u', agent: store.getAgentContext(by)!, store: store as never });
  return ((await res.json()) as { result: Whole }).result;
}
const call = async (name: string, args: object = {}, by = agent): Promise<Said> => {
  const { structuredContent, isError } = await whole(name, args, by);
  return { ...structuredContent, isError };
};
const connect = (mode: AgentMode, name = 'Claude') => store.upsertOAuthAgent({ clientId: `https://${name.toLowerCase()}.example/id`, displayName: name, mode });
const allow = (what: string, on: boolean) => db.prepare(`UPDATE agents SET data_access = json_set(data_access, '$.${what}', json(?)) WHERE id = ?`).run(String(on), agent);

/** A phone with nothing on it yet. */
async function phone(hash: string) {
  store.registerDevice({ deviceId: hash, label: hash, tokenHash: hash, owner: true });
  vi.resetModules();
  const study = (await import('@bible-cli/study')) as Study;
  const { nodeHost } = await import('@bible-cli/study/node');
  study.setHost(nodeHost(':memory:'));
  const feed = async (after?: number) => ((await store.feed(hash, { after: 0, changesAfter: after ?? (await study.feedPlace()), syncAfter: null, waitMs: 0 })) as { body: Feed }).body;
  return {
    ...study,
    feed,
    /** hears what's new */
    async hear() {
      await tick();
      const { changes, rev } = await feed();
      const news = await study.takeChanges(JSON.parse(JSON.stringify(changes)), null);
      await study.kvSet('feedAt', rev);
      return news;
    },
    /** tells the gateway what changed here, the way the app does */
    async tell() {
      await tick();
      const now = Date.now();
      const mark = store.isConsentGranted() ? 'studySince' : 'takedownsSince';
      const last = (await study.kvGet<number>(mark)) ?? null;
      const records = store.isConsentGranted() ? await study.collectStudy(last, now) : await study.collectTakedowns(last ?? 0);
      expect(store.putStudy(hash, validateStudy({ records: JSON.parse(JSON.stringify(records)) }, now)).kind).toBe('ok');
      await study.sentUpTo(mark, last, now);
    },
    async step() {
      const news = await this.hear();
      await this.tell();
      return news;
    },
    /** what each verse of John 15 shows here */
    async colors() {
      return Object.fromEntries((await study.highlightsInRange(J, J + 176)).sort((a, b) => a.updated_at - b.updated_at).flatMap((h) => Array.from({ length: h.verse_end - h.verse_start + 1 }, (_, i) => [h.verse_start - J + i, h.color_key])));
    },
    pending: () => (store.pendingItems(hash) as { body: { items: PendingItem[] } }).body.items,
    act: (id: string, action: 'approve' | 'reject') => store.actOnItem(hash, id, action),
  };
}
type Phone = Awaited<ReturnType<typeof phone>>;
const J = 43015000;
const note = (body_md: string, more: object = {}) => ({ body_md, type: 'journal' as const, anchors: [{ start: J + 4, end: J + 5 }], agent_visible: true, ...more });
/** What the gateway has highlighted in John 15, a run at a time. */
const lit = async () => ((await call('list_highlights', { ref: 'John 15' })).highlights as Array<{ start: number; end: number; color: string }>).map((h) => [h.start - J, h.end - J, h.color]);
const body = async (id: string) => (await call('get_note', { id })).item?.body_md as string | undefined;

beforeEach(async () => {
  // the days in here are in 2026, and a day is only said without its year while that year lasts
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 1, 18), toFake: ['Date'] });
  db = new DatabaseSync(':memory:');
  const { UserStore } = await import('../src/user-store.ts');
  store = new UserStore({ storage: storage() } as never, env);
  store.setConsent(true, V5);
  agent = connect('full');
});
afterEach(() => void vi.useRealTimers());

describe('highlighting', () => {
  it('colors verses here and on the phone the same way, and says who did it', async () => {
    const mine = await phone('a');
    await mine.setHighlight([J + 1, J + 2, J + 3, J + 4, J + 5, J + 6, J + 7, J + 8], 'rose');
    await mine.step();
    const did = await call('highlight', { highlights: [{ ref: 'John 15:4-5', color: 'amber' }, { ref: 'John 15:8', color: 'none' }] });
    expect(did).toMatchObject({ isError: false, status: 'saved', changed: 'Highlighted John 15:4–5', details: ['John 15:4–5: gold (Promise)', 'John 15:8: no color'] });
    expect(did.change_id).toMatch(/^edt_/);
    expect(await lit()).toEqual([[1, 3, 'rose'], [4, 5, 'amber'], [6, 7, 'rose']]);
    expect(await mine.step()).toMatchObject([{ kind: 'edit', title: 'Highlighted John 15:4–5', agent: 'Claude', where: { to: 'verses', start: J + 4, end: J + 5 } }]);
    expect(await mine.colors()).toEqual({ 1: 'rose', 2: 'rose', 3: 'rose', 4: 'amber', 5: 'amber', 6: 'rose', 7: 'rose' });
    // and once the phone has said so, there's still one of each
    expect(await lit()).toEqual([[1, 3, 'rose'], [4, 5, 'amber'], [6, 7, 'rose']]);
    expect(await call('highlight', { highlights: [{ ref: 'John 15:5', color: 'amber' }] })).toMatchObject({ isError: false, status: 'unchanged' });
  });

  it('is taken back by the agent, or on the phone', async () => {
    const mine = await phone('a');
    await mine.setHighlight([J + 4, J + 5], 'rose');
    await mine.step();
    await call('highlight', { highlights: [{ ref: 'John 15:4', color: 'amber' }] });
    expect(await call('undo_change')).toMatchObject({ status: 'saved', changed: 'Undid a change: highlighted John 15:4' });
    expect(await mine.step()).toMatchObject([{ kind: 'edit' }, { kind: 'edit', undid: true }]);
    expect(await mine.colors()).toEqual({ 4: 'rose', 5: 'rose' });
    expect(await call('undo_change')).toMatchObject({ isError: true, error: expect.stringContaining('no change of yours') });

    const again = await call('highlight', { highlights: [{ ref: 'John 15:5', color: 'sky' }] });
    await mine.step();
    const [e] = await mine.editsHere(agent);
    expect(await mine.undoEdit(e!.id)).toBe(true);
    await mine.step();
    expect(await lit()).toEqual([[4, 4, 'rose'], [5, 5, 'rose']]);
    expect(await call('undo_change', { change_id: again.change_id })).toMatchObject({ status: 'unchanged' });
  });

  it('knows how long a chapter is, and splits what runs into the next', () => {
    const at = (ref: string) => (validateEdit('highlight', { highlights: [{ ref, color: 'sage' }] }) as { at: Array<{ start: number; end: number }> }).at.map((a) => [a.start, a.end]);
    expect(at('John 15')).toEqual([[J + 1, J + 27]]);
    expect(at('Psalm 117')).toEqual([[19117001, 19117002]]);
    expect(at('John 15:26-16:2')).toEqual([[J + 26, J + 27], [43016001, 43016002]]);
    expect(at('Ruth')).toHaveLength(4);
    for (const ref of ['John 15:28', 'John 15:20-30']) expect(() => at(ref)).toThrow(/27 verses/);
    expect(() => at('Genesis')).toThrow(/more than 12 chapters/);
    // which colors there are is up to the user, so a name nobody has is turned down later, with theirs beside it
    for (const color of ['', ' ', undefined, 5, 'x'.repeat(200)]) expect(() => validateEdit('highlight', { highlights: [{ ref: 'John 15:4', color }] })).toThrow(/one of the colors in list_highlights/);
    expect(() => validateEdit('highlight', { highlights: [] })).toThrow(/at least one/);
  });

  it('comes out the same on two phones that heard at different times', async () => {
    const [a, b] = [await phone('a'), await phone('b')];
    await a.setHighlight([J + 4, J + 5, J + 6], 'rose');
    await a.step();
    await call('highlight', { highlights: [{ ref: 'John 15:5', color: 'amber' }] });
    await b.step();
    await a.step();
    await b.step();
    expect(await a.colors()).toEqual({ 4: 'rose', 5: 'amber', 6: 'rose' });
    // nobody told the second one what was there, so it has what the gateway said was
    expect(await b.colors()).toEqual(await a.colors());
    expect((await b.allHighlights()).map((h) => h.id).sort()).toEqual((await a.allHighlights()).map((h) => h.id).sort());
  });

  it('renames a color', async () => {
    const mine = await phone('a');
    await mine.step();
    expect(await call('name_color', { color: 'rose', name: 'Commands' })).toMatchObject({ status: 'saved', changed: 'Named the scarlet color “Commands”' });
    await mine.step();
    expect((await mine.colorLegend()).find((l) => l.key === 'rose')!.label).toBe('Commands');
    expect((await call('list_highlights')).color_legend).toContainEqual({ key: 'rose', label: 'Commands' });
    await call('undo_change');
    await mine.step();
    expect((await mine.colorLegend()).find((l) => l.key === 'rose')!.label).toBe('Command');
  });

  it('makes a kind of the user’s own, and marks with it by its name', async () => {
    const mine = await phone('a');
    await mine.step();
    const made = await call('name_color', { name: 'Names of God', hex: '#7a3fa0' });
    expect(made).toMatchObject({ status: 'saved', changed: 'Made a highlight called “Names of God”', color: expect.stringMatching(/^lilac\.[a-z0-9]{8}$/) });
    // the same name twice would be two of a kind
    expect(await call('name_color', { name: 'names of god', hex: '#112233' })).toMatchObject({ status: 'unchanged', message: expect.stringContaining(made.color) });
    expect(await call('highlight', { highlights: [{ ref: 'John 15:1', color: 'names of God' }, { ref: 'John 15:2', color: 'purple' }] })).toMatchObject({ status: 'saved', details: ['John 15:1: “Names of God”', 'John 15:2: purple (Prayer)'] });
    expect(await lit()).toEqual([[1, 1, made.color], [2, 2, 'lilac']]);
    await mine.step();
    expect(await mine.colors()).toEqual({ 1: made.color, 2: 'lilac' });
    expect((await mine.colorLegend()).at(-1)).toMatchObject({ key: made.color, label: 'Names of God' });
    // it's in the list with the color it is, and by itself when it's asked for
    const listed = await call('list_highlights', { color: 'Names of God' });
    expect(listed).toMatchObject({ count: 1, highlights: [{ color: made.color, meaning: 'Names of God' }] });
    expect(listed.color_legend.at(-1)).toEqual({ key: made.color, label: 'Names of God', hex: expect.stringMatching(/^#[0-9a-f]{6}$/) });
    expect(listed.highlights[0]).not.toHaveProperty('hue');
    // and changing it, on both sides, leaves the highlights where they are
    expect(await call('name_color', { color: 'Names of God', name: 'His names', hex: '#1d7a3a' })).toMatchObject({ changed: 'Renamed a highlight “His names” and gave it another color', color: made.color });
    await mine.step();
    expect((await mine.colorLegend()).at(-1)).toMatchObject({ key: made.color, label: 'His names' });
    await call('undo_change');
    await mine.step();
    expect((await mine.colorLegend()).at(-1)).toMatchObject({ key: made.color, label: 'Names of God' });
    expect(await mine.colors()).toEqual({ 1: made.color, 2: 'lilac' });
  });

  it('puts a kind it made away again when that’s undone, and what’s marked with it keeps its name', async () => {
    const mine = await phone('a');
    await mine.step();
    const made = await call('name_color', { name: 'Covenant', hex: '#c0392b' });
    await call('highlight', { highlights: [{ ref: 'John 15:1', color: made.color }] });
    await mine.step();
    await call('undo_change', { change_id: made.change_id });
    await mine.step();
    expect((await mine.colorLegend()).at(-1)).toMatchObject({ key: made.color, label: 'Covenant', hidden: true });
    const listed = await call('list_highlights');
    expect(listed.color_legend.at(-1)).toMatchObject({ key: made.color, put_away: true });
    expect(listed.highlights[0].meaning).toBe('Covenant');
  });

  it('keeps a kind of the user’s own when a phone with an older version says what it knows', async () => {
    const mine = await phone('a');
    const key = await mine.addKind({ label: 'Covenant', page: 18, shade: 1 });
    await mine.changeKind('sage', { page: 60, shade: 2 });
    await mine.setHighlight([J + 1], key);
    await mine.setHighlight([J + 2], key);
    await mine.step();
    const theirs = await mine.allHighlights();
    const near = plainKey(key);
    /** the five by name, and a highlight in the nearest of them */
    const old = (at: number, color_key = near) => expect(store.putStudy('a', validateStudy({ records: [
      { type: 'legend', id: 'legend', updated_at: at, data: { entries: DEFAULT_LEGEND.map(({ key: k, label }) => ({ key: k, label: k === 'rose' ? 'Do this' : label })) } },
      ...theirs.map((h) => ({ type: 'highlight', id: h.id, updated_at: Math.max(at, h.updated_at), data: { verse_start: h.verse_start, verse_end: h.verse_end, color_key, tags: [] } })),
    ] }, at)).kind).toBe('ok');
    await tick();
    old(Date.now());
    const listed = await call('list_highlights');
    expect(listed.highlights).toMatchObject([{ color: key, meaning: 'Covenant' }, { color: key, meaning: 'Covenant' }]);
    expect(listed.color_legend).toContainEqual({ key: 'rose', label: 'Do this' });
    expect(listed.color_legend.at(-1)).toMatchObject({ key, label: 'Covenant' });
    expect(listed.color_legend.find((l: { key: string }) => l.key === 'sage')).toHaveProperty('hex');
    // another of the five is another color, though
    await tick();
    old(Date.now(), 'sky');
    expect((await call('list_highlights')).highlights).toMatchObject([{ color: 'sky' }, { color: 'sky' }]);
    // and so is the nearest of the five, from a version that knows them all
    await mine.setHighlight([J + 1], key);
    await mine.step();
    await tick();
    await mine.setHighlight([J + 1], near);
    await mine.step();
    expect((await call('list_highlights', { ref: 'John 15:1' })).highlights).toMatchObject([{ color: near }]);
  });

  it('doesn’t give two of them the same name', async () => {
    const mine = await phone('a');
    await mine.addKind({ label: 'Covenant', page: 18, shade: 1 });
    await mine.step();
    expect(await call('name_color', { color: 'Covenant', name: 'promise' })).toMatchObject({ error: expect.stringContaining('another one called “Promise”') });
    expect(await call('name_color', { color: 'rose', name: 'Covenant' })).toMatchObject({ error: expect.stringContaining('another one called “Covenant”') });
    // the same one written another way is only its own name
    expect(await call('name_color', { color: 'Covenant', name: 'COVENANT' })).toMatchObject({ status: 'saved' });
  });

  it('says which ones there are when it’s asked for one there isn’t', async () => {
    const mine = await phone('a');
    await mine.step();
    expect(await call('highlight', { highlights: [{ ref: 'John 15:1', color: 'teal' }] })).toMatchObject({ error: expect.stringMatching(/no highlight called “teal”.*amber.*rose.*sage.*sky.*lilac/) });
    expect(await call('highlight', { highlights: [{ ref: 'John 15:1', color: 'Covenant' }] })).toMatchObject({ error: expect.stringMatching(/no highlight called “Covenant”.*amber \(Promise\).*name_color/) });
    expect(await call('name_color', { name: 'Covenant' })).toMatchObject({ error: expect.stringContaining('hex') });
    expect(await call('name_color', { name: 'Covenant', hex: 'purple' })).toMatchObject({ error: expect.stringContaining('#7a3fa0') });
    expect(await lit()).toEqual([]);
  });

  it('knows a color a phone picked by what the user calls it', async () => {
    const mine = await phone('a');
    const key = await mine.addKind({ label: 'Kingdom', page: 34, shade: 1 });
    await mine.changeKind('sky', { page: 60, shade: 2 });
    await mine.setHighlight([J + 4], key);
    await mine.step();
    expect((await call('list_highlights')).highlights).toMatchObject([{ color: key, meaning: 'Kingdom' }]);
    // blue isn't blue any more, so the word finds nothing
    expect(await call('highlight', { highlights: [{ ref: 'John 15:1', color: 'blue' }] })).toHaveProperty('error');
    await call('highlight', { highlights: [{ ref: 'John 15:4', color: 'none' }, { ref: 'John 15:5', color: 'kingdom' }] });
    await mine.step();
    expect(await mine.colors()).toEqual({ 5: key });
  });
});

describe('notes', () => {
  it('are rewritten, with how they were kept on the phone', async () => {
    const mine = await phone('a');
    const id = await mine.saveNote(note('Abide in the vine', { title: 'Vine' }));
    await mine.step();
    expect(await call('edit_note', { id, body_md: 'Stay in the vine.', refs: ['John 15'] })).toMatchObject({ status: 'saved', changed: 'Edited “Vine”', id, app_url: `https://my.example/app/note/${id}` });
    expect(await body(id)).toBe('Stay in the vine.');
    await mine.step();
    expect(await mine.getNote(id)).toMatchObject({ title: 'Vine', body_md: 'Stay in the vine.', anchors: [{ start: J, end: J + 999 }], earlier: { body_md: 'Abide in the vine', by: 'Claude' } });
    await mine.undoEdit((await mine.editsHere())[0]!.id);
    await mine.step();
    expect(await body(id)).toBe('Abide in the vine');
  });

  it('are added to under whatever is there, even what the gateway hasn’t heard', async () => {
    const mine = await phone('a');
    const id = await mine.saveNote(note('One.'));
    await mine.step();
    await mine.saveNote({ id, ...note('One. Two.') });
    expect(await call('edit_note', { id, add: 'Three.' })).toMatchObject({ changed: 'Added to “One.”', details: ['Three.'] });
    expect(await body(id)).toBe('One.\n\nThree.');
    // the phone hasn't heard yet and tells first: older than the change, so it doesn't stand here
    await mine.tell();
    expect(await body(id)).toBe('One.\n\nThree.');
    await mine.step();
    expect((await mine.getNote(id))!.body_md).toBe('One. Two.\n\nThree.');
    expect(await body(id)).toBe('One. Two.\n\nThree.');
  });

  it('keep what you wrote since, when an agent rewrites what it read before that', async () => {
    const mine = await phone('a');
    const id = await mine.saveNote(note('One.'));
    await mine.step();
    await mine.saveNote({ id, ...note('One. And mine.') });
    await call('edit_note', { id, body_md: 'Rewritten.' });
    expect(await mine.step()).toEqual([]);
    expect((await mine.getNote(id))!.body_md).toBe('One. And mine.');
    expect(await body(id)).toBe('One. And mine.');
  });

  it('that an agent made can be changed by it, by you, and heard of by a phone that comes later', async () => {
    const mine = await phone('a');
    const { id } = await call('save_note', { text: 'First.', title: 'Mine', refs: ['John 15:4'] });
    await mine.step();
    await call('edit_note', { id, body_md: 'Second.', title: '' });
    await mine.step();
    const bare = String(id).slice(4);
    expect(await mine.getNote(bare)).toMatchObject({ title: null, body_md: 'Second.' });
    await tick();
    await mine.saveNote({ id: bare, ...note('Third, by me.') });
    await mine.step();
    expect(await body(id)).toBe('Third, by me.');
    await call('edit_note', { id, add: 'Fourth.' });
    await tick();
    const late = await phone('b');
    // it has how the note is, not the changes that made it so
    expect(await late.step()).toMatchObject([{ kind: 'note' }]);
    expect((await late.getNote(bare))!.body_md).toBe('Third, by me.\n\nFourth.');
    await mine.step();
    expect((await mine.getNote(bare))!.body_md).toBe('Third, by me.\n\nFourth.');
  });

  it.each([
    [{}, /'id' is required|Say what to change/],
    [{ id: 'x' }, /Say what to change/],
    [{ id: 'x', add: 'a', body_md: 'b' }, /not both/],
    [{ id: 'x', add: 'a' }, /No note with id/],
    [{ id: 'x', refs: ['Hezekiah 3'] }, /not a Bible reference/],
    [{ id: 'x', add: 'a', type: 'poem' }, /'type' must be one of/],
  ])('can’t be changed with %j', async (args, why) => {
    expect(await call('edit_note', args)).toMatchObject({ isError: true, error: expect.stringMatching(why) });
  });
});

describe('prayers', () => {
  const [D3, D5, D9] = ['2026-01-03', '2026-01-05', '2026-01-09'];
  const prayer = (body_md: string, more: object = {}) => note(body_md, { type: 'prayer' as const, anchors: [], ...more });
  const listed = async (args: object) => (await call('search_notes', args)).notes as Array<Record<string, any>>;

  it('are marked as prayed and answered, the same on the phone, and it can all be taken back', async () => {
    const mine = await phone('a');
    const id = await mine.saveNote(prayer('For Rosa’s visa'));
    await mine.setPrayed(id, D3, true);
    await mine.step();
    expect(await call('edit_note', { id, prayed_on: [D9] })).toMatchObject({ status: 'saved', changed: 'Marked “For Rosa’s visa” as prayed on January 9' });
    expect(await call('edit_note', { id, prayed_on: [D9, D3, D5], answered_on: 'NONE' })).toMatchObject({ changed: 'Marked “For Rosa’s visa” as prayed on January 5' });
    expect(await call('edit_note', { id, prayed_on: [D5] })).toMatchObject({ status: 'unchanged', message: 'The note is like that already.' });
    const answered = await call('edit_note', { id, answered_on: D9, answer: 'It came, a week early.' });
    expect(answered).toMatchObject({ changed: 'Marked “For Rosa’s visa” as answered', details: ['Answered: January 9, 2026', 'It came, a week early.'] });
    expect((await call('get_note', { id })).item).toMatchObject({ prayed: { times: 3, first: D3, last: D9, days: [D3, D5, D9] }, answered_on: D9, answer: 'It came, a week early.' });
    await mine.step();
    expect(await mine.getNote(id)).toMatchObject({ body_md: 'For Rosa’s visa', prayed: [D3, D5, D9], answered_on: D9, answer: 'It came, a week early.' });
    await call('undo_change', { change_id: answered.change_id });
    expect(await call('edit_note', { id, not_prayed_on: [D3, D5] })).toMatchObject({ changed: 'Marked “For Rosa’s visa” as not prayed on 2 days', details: ['Not prayed: January 3, January 5'] });
    await mine.step();
    expect(await mine.getNote(id)).toMatchObject({ prayed: [D9], answered_on: null, answer: null });
    expect((await call('get_note', { id })).item).toMatchObject({ prayed: { days: [D9] }, answered_on: null });
  });

  it('are told apart by whether they were answered, and found by what happened', async () => {
    const mine = await phone('a');
    const [open, answered] = [await mine.saveNote(prayer('For rain')), await mine.saveNote(prayer('For Rosa'))];
    const plain = await mine.saveNote(note('Not a prayer'));
    await mine.setPrayed(open, D3, true);
    await mine.setPrayed(open, D5, true);
    await mine.setAnswered(answered, { on: D9, how: 'The embassy called.' });
    await mine.step();
    const { id: made } = await call('save_note', { text: 'For work', type: 'prayer' });
    await call('edit_note', { id: made, answered_on: D5, answer: 'Hired at the bakery.' });
    const ids = async (args: object) => (await listed(args)).map((n) => n.id).sort();
    expect(await ids({ answered: false })).toEqual([open]);
    expect(await ids({ answered: true })).toEqual([answered, made].sort());
    expect(await ids({ query: 'embassy' })).toEqual([answered]);
    expect(await ids({ query: 'bakery' })).toEqual([made]);
    expect((await call('search_my_study', { query: 'embassy' })).results).toMatchObject([{ id: answered, type: 'prayer', answered_on: D9 }]);
    // a list says how often, and nothing of any of it about another kind of note
    const all = await listed({});
    expect(all.find((n) => n.id === open)).toMatchObject({ prayed: { times: 2, first: D3, last: D5 }, answered_on: null });
    expect(all.find((n) => n.id === open)!.prayed).not.toHaveProperty('days');
    for (const key of ['prayed', 'answered_on', 'answer']) expect(all.find((n) => n.id === plain)).not.toHaveProperty(key);
    // and the page of them, the latest answered first
    const { page } = (await whole('open_page', { page: 'prayers' })).structuredContent;
    expect(page).toMatchObject({
      kind: 'prayers', more: false, open: [{ id: open, prayer: { times: 2, first: D3, answered_on: null, answer: null } }],
      answered: [{ id: answered, prayer: { times: 0, answered_on: D9, answer: 'The embassy called.' } }, { id: made, by: 'Claude', prayer: { answered_on: D5 } }],
    });
    // so the page of notes is for the others, whoever wrote them
    expect((await whole('open_page', { page: 'notes' })).structuredContent.page.notes.map((n: { id: string }) => n.id)).toEqual([plain]);
  });

  it('that an agent saved keep what you mark on them, and come whole to a phone that’s new', async () => {
    const mine = await phone('a');
    const { id } = await call('save_note', { text: 'For work', type: 'prayer' });
    await mine.step();
    const bare = String(id).slice(4);
    await mine.setPrayed(bare, D3, true);
    await mine.setAnswered(bare, { on: D9, how: 'Hired.' });
    await mine.step();
    expect((await call('get_note', { id })).item).toMatchObject({ prayed: { days: [D3] }, answered_on: D9, answer: 'Hired.' });
    const late = await phone('b');
    await late.step();
    expect(await late.getNote(bare)).toMatchObject({ prayed: [D3], answered_on: D9, answer: 'Hired.' });
    // a version from before any of this changes the words, and what it never knew of stays
    const old = { type: 'note', id: bare, updated_at: Date.now() + 5, data: { title: null, body_md: 'For work, soon', type: 'prayer', anchors: [], created_at: 5, folder_id: null } };
    await tick();
    await tick();
    store.putStudy('a', validateStudy({ records: [old] }));
    expect((await call('get_note', { id })).item).toMatchObject({ body_md: 'For work, soon', prayed: { days: [D3] }, answered_on: D9, answer: 'Hired.' });
    // it isn't a prayer any more, so nobody is told it was answered
    await call('edit_note', { id, type: 'journal' });
    expect((await call('get_note', { id })).item).not.toHaveProperty('answered_on');
    expect((await call('search_notes', { answered: true })).count).toBe(0);
  });

  it('leave nothing here of what was answered once they’re hidden', async () => {
    const mine = await phone('a');
    const id = await mine.saveNote(prayer('SECRETPRAYER'));
    await mine.step();
    await call('edit_note', { id, prayed_on: [D3], answered_on: D9, answer: 'SECRETANSWER' });
    await mine.step();
    expect(everything()).toContain('SECRETANSWER');
    await mine.setNoteVisible(id, false);
    await mine.step();
    for (const word of ['SECRETPRAYER', 'SECRETANSWER', D3, D9]) expect(everything()).not.toContain(word);
  });

  it('aren’t what every note is, and need a day that has been', async () => {
    const mine = await phone('a');
    const [id, plain] = [await mine.saveNote(prayer('For rain')), await mine.saveNote(note('Vine'))];
    await mine.step();
    const no = async (args: object, why: RegExp) => expect(await call('edit_note', args)).toMatchObject({ isError: true, error: expect.stringMatching(why) });
    await no({ id: plain, prayed_on: [D3] }, /isn’t a prayer/);
    await no({ id: plain, answered_on: D3 }, /isn’t a prayer/);
    await no({ id, answer: 'It rained.' }, /when it was answered/);
    await no({ id, answered_on: '2026-02-30' }, /isn't one/);
    await no({ id, prayed_on: ['yesterday'] }, /YYYY-MM-DD/);
    await no({ id, prayed_on: ['2099-01-01'] }, /hasn't come yet/);
    await no({ id, prayed_on: [D3], not_prayed_on: [D3] }, /both/);
    await no({ id, answered_on: 'none', answer: 'It rained.' }, /leave it out/);
    // unless it's said to be one at the same time
    expect(await call('edit_note', { id: plain, type: 'prayer', prayed_on: [D3] })).toMatchObject({ changed: 'Edited “Vine”', details: ['Kind: prayer', 'Prayed: January 3'] });
    await mine.step();
    expect(await mine.getNote(plain)).toMatchObject({ type: 'prayer', prayed: [D3] });
  });
});

describe('folders', () => {
  /** the folders on a phone, and how many notes are in each */
  const has = async (p: Phone) => (await p.listFolders()).map((f) => `${f.name} ${f.notes}`);
  /** the same as an agent is told */
  const told = async () => ((await call('search_notes')).folders ?? []).map((f: { name: string; notes: number }) => `${f.name} ${f.notes}`);
  const where = async (id: string) => (await call('get_note', { id })).item?.folder as string | undefined;
  const inside = async (p: Phone, id: string) => (await p.getNote(id.replace(/^nte_/, '')))?.folder?.name;

  it('are known to an agent by name, and it can look in one', async () => {
    const mine = await phone('a');
    const f = await mine.addFolder('Sermons');
    await mine.addFolder('Empty');
    const id = await mine.saveNote(note('Abide', { folder: f }));
    await mine.saveNote(note('Loose'));
    const hidden = await mine.addFolder('Confession');
    await mine.saveNote(note('Between us', { folder: hidden, agent_visible: false }));
    await mine.step();
    const all = await call('search_notes');
    expect(all).toMatchObject({ count: 2, folders: [{ name: 'Empty', notes: 0 }, { name: 'Sermons', notes: 1 }] });
    // by its name and nothing else
    expect(JSON.stringify(all)).not.toContain(f);
    expect(JSON.stringify(all)).not.toContain('folder_id');
    expect(everything()).not.toContain('Confession');
    expect((await call('search_notes', { folder: 'sermons' })).notes).toMatchObject([{ id, folder: 'Sermons' }]);
    expect((await call('search_notes', { folder: 'none' })).notes).toMatchObject([{ excerpt: 'Loose' }]);
    expect(await call('search_notes', { folder: 'Talks' })).toMatchObject({ count: 0, message: expect.stringContaining('no folder called “Talks”'), folders: [{ name: 'Empty' }, { name: 'Sermons' }] });
    expect(await where(id)).toBe('Sermons');
    expect((await call('search_my_study', { query: 'Abide' })).results).toMatchObject([{ id, folder: 'Sermons' }]);
    expect((await whole('open_page', { page: 'note', id })).structuredContent.page.note.folder).toBe('Sermons');
  });

  it('take a note an agent saves, whether or not there was one by that name', async () => {
    const mine = await phone('a');
    const f = await mine.addFolder('Sermons');
    await mine.step();
    const one = await call('save_note', { text: 'One', folder: 'sermons' });
    expect(one).toMatchObject({ status: 'saved', message: expect.stringContaining('in the folder “sermons”') });
    const two = await call('save_note', { text: 'Two', folder: ' Small   group ' });
    const three = await call('save_note', { text: 'Three', folder: 'small group' });
    expect(await told()).toEqual(['Sermons 1', 'Small group 2']);
    expect(await Promise.all([one, two, three].map((n) => where(n.id)))).toEqual(['Sermons', 'Small group', 'Small group']);
    await mine.step();
    expect(await has(mine)).toEqual(['Sermons 1', 'Small group 2']);
    expect((await mine.getNote(one.id.slice(4)))!.folder!.id).toBe(f);
    // and once the phone has said how things are, it's the same here
    expect(await told()).toEqual(['Sermons 1', 'Small group 2']);
    // a phone that comes later has it too
    const late = await phone('b');
    await late.step();
    expect(await inside(late, two.id)).toBe('Small group');
  });

  it('are made for a note when it’s said yes to, not before', async () => {
    const asks = connect('approval', 'Grok');
    const mine = await phone('a');
    await mine.step();
    await call('save_note', { text: 'Later', folder: 'Talks' }, asks);
    expect(await told()).toEqual([]);
    // the user makes it themselves in the meantime
    const f = await mine.addFolder('Talks');
    await mine.step();
    const [waiting] = mine.pending();
    expect(waiting).toMatchObject({ kind: 'note', folder: 'Talks' });
    expect(mine.act(waiting!.id, 'approve').kind).toBe('ok');
    await mine.step();
    expect(await mine.listFolders()).toMatchObject([{ id: f, name: 'Talks', notes: 1 }]);
    expect(await told()).toEqual(['Talks 1']);
  });

  it('take notes without anyone having agreed to anything, and the phone keeps them in one', async () => {
    store.setConsent(false, V5);
    const mine = await phone('a');
    await mine.addFolder('Sermons');
    await call('save_note', { text: 'One', folder: 'Sermons' });
    await call('save_note', { text: 'Two', folder: 'Sermons' });
    await mine.step();
    expect(await has(mine)).toEqual(['Sermons 2']);
    expect(db.prepare("SELECT COUNT(*) AS n FROM study WHERE type = 'folders'").get()).toEqual({ n: 0 });
  });

  it('can be made with notes in them, yours and an agent’s, and that can be undone', async () => {
    const mine = await phone('a');
    const own = await mine.saveNote(note('Mine', { title: 'The vine' }));
    const { id } = await call('save_note', { text: 'Claude’s' });
    await mine.step();
    const did = await call('edit_folder', { folder: 'John 15', add: [own, id] });
    expect(did).toMatchObject({ status: 'saved', changed: 'Made a folder called “John 15” with 2 notes in it', details: ['The vine', 'Claude’s'] });
    expect(did.app_url).toMatch(/^https:\/\/\S+\/app\/folder\/[0-9A-Z]{26}$/);
    expect(await told()).toEqual(['John 15 2']);
    expect(await mine.step()).toMatchObject([{ kind: 'edit', where: { to: 'folder', id: did.app_url.split('/').pop() } }]);
    expect(await has(mine)).toEqual(['John 15 2']);
    expect(await told()).toEqual(['John 15 2']);
    expect(await call('undo_change')).toMatchObject({ status: 'saved', changed: 'Undid a change: made a folder called “John 15” with 2 notes in it' });
    expect(await told()).toEqual([]);
    await mine.step();
    expect(await has(mine)).toEqual([]);
    expect(await inside(mine, own)).toBeUndefined();
    expect((await mine.listNotes())).toHaveLength(2);
    expect(await told()).toEqual([]);
  });

  it('say what was done in them', async () => {
    const mine = await phone('a');
    const [a, b, c] = [await mine.saveNote(note('Aa')), await mine.saveNote(note('Bb')), await mine.saveNote(note('Cc'))];
    await mine.step();
    const go = async (args: object) => {
      const did = await call('edit_folder', { folder: 'Talks', ...args });
      return [did.changed ?? did.message ?? did.error, ...(did.details ?? [])];
    };
    expect(await go({})).toEqual(['Made a folder called “Talks”']);
    expect(await go({})).toEqual(['They already have a folder called “Talks”.']);
    expect(await go({ add: [a] })).toEqual(['Put “Aa” in “Talks”']);
    expect(await go({ add: [a] })).toEqual(['It’s like that already.']);
    // the one that's there already isn't said again
    expect(await go({ add: [a, b, `nte_${b}`, c] })).toEqual(['Put 2 notes in “Talks”', 'Bb', 'Cc']);
    expect(await go({ take_out: [b, c] })).toEqual(['Took 2 notes out of “Talks”', 'Bb', 'Cc']);
    expect(await go({ rename_to: 'Sermons', add: [b], take_out: [a] })).toEqual(['Changed the folder “Talks”', 'Name: Sermons', 'In: Bb', 'Out: Aa']);
    expect(await go({ folder: 'sermons', rename_to: 'Preaching' })).toEqual(['Renamed the folder “Sermons” to “Preaching”']);
    expect(await go({ folder: 'Preaching', delete: true })).toEqual(['Deleted the folder “Preaching”', 'The note in it stays in the journal']);
    expect(await told()).toEqual([]);
    await mine.step();
    expect(await has(mine)).toEqual([]);
    expect(await mine.listNotes()).toHaveLength(3);
  });

  it('come back with their notes when deleting one is undone', async () => {
    const mine = await phone('a');
    const f = await mine.addFolder('Sermons');
    const id = await mine.saveNote(note('Abide', { folder: f }));
    await mine.step();
    await call('edit_folder', { folder: 'Sermons', delete: true });
    expect(await where(id)).toBeUndefined();
    await mine.step();
    expect(await inside(mine, id)).toBeUndefined();
    expect(await call('undo_change')).toMatchObject({ status: 'saved' });
    expect(await where(id)).toBe('Sermons');
    await mine.step();
    expect(await inside(mine, id)).toBe('Sermons');
    expect(await told()).toEqual(['Sermons 1']);
  });

  it('lose only the note that’s hidden or erased from a change that filed several', async () => {
    const mine = await phone('a');
    const f = await mine.addFolder('Talks');
    const [a, b, c] = [await mine.saveNote(note('Aa')), await mine.saveNote(note('Bb')), await mine.saveNote(note('Cc'))];
    await mine.step();
    const did = await call('edit_folder', { folder: 'Talks', rename_to: 'Sermons', add: [a, b, c] });
    expect(did.details).toEqual(['Name: Sermons', 'Aa', 'Bb', 'Cc']);
    // before any device has made the change
    const { payload: before } = db.prepare("SELECT payload FROM items WHERE kind = 'edit'").get() as { payload: string };
    expect(before).toContain('Bb');
    await tick();
    await mine.setNoteVisible(b, false);
    await mine.tell();
    const { payload } = db.prepare("SELECT payload FROM items WHERE kind = 'edit'").get() as { payload: string };
    expect(payload).not.toContain(b);
    expect(JSON.parse(payload)).toMatchObject({ lines: ['Name: Sermons', 'Aa', 'Cc'], touches: [a, c], op: { set: { name: 'Sermons' }, notes: { [a]: f, [c]: f } }, was: { notes: { [a]: null, [c]: null } } });
    await mine.step();
    expect(await has(mine)).toEqual(['Sermons 2']);
    expect(await inside(mine, b)).toBeUndefined();
    expect(await told()).toEqual(['Sermons 2']);
    expect(await call('undo_change', { change_id: did.change_id })).toMatchObject({ status: 'saved' });
    await mine.step();
    expect(await has(mine)).toEqual(['Talks 0']);
    // one that was only about that note is gone with it
    const alone = await call('edit_folder', { folder: 'Talks', add: [a] });
    await mine.step();
    await mine.setNoteVisible(a, false);
    await mine.tell();
    expect(await call('undo_change', { change_id: alone.change_id })).toMatchObject({ isError: true, error: expect.stringContaining('No change of yours') });
  });

  it('stay as the user has them since', async () => {
    const mine = await phone('a');
    const f = await mine.addFolder('Sermons');
    const [a, b] = [await mine.saveNote(note('Aa')), await mine.saveNote(note('Bb'))];
    await mine.step();
    const first = await call('edit_folder', { folder: 'Talks', add: [a, b] });
    await mine.step();
    await mine.putInFolder(a, f);
    await mine.step();
    // the user moved one, so only the other goes back. Nothing's left in the folder after that
    expect(await call('undo_change', { change_id: first.change_id })).toMatchObject({ status: 'saved' });
    await mine.step();
    expect(await has(mine)).toEqual(['Sermons 1']);
    // one of theirs with something else in it since stays
    await call('edit_folder', { folder: 'Talks', add: [b] });
    await mine.step();
    await mine.putInFolder(a, (await mine.listFolders()).find((x) => x.name === 'Talks')!.id);
    await mine.step();
    await call('undo_change');
    await mine.step();
    expect(await has(mine)).toEqual(['Sermons 0', 'Talks 1']);
    expect(await told()).toEqual(['Sermons 0', 'Talks 1']);
    // and once they've deleted a folder, there's nothing of it to take back
    const last = await call('edit_folder', { folder: 'Sermons', add: [b] });
    await mine.step();
    await mine.deleteFolder(f);
    await mine.step();
    expect(await call('undo_change', { change_id: last.change_id })).toMatchObject({ status: 'unchanged' });
  });

  it('are still there when the phone tells before it has heard', async () => {
    const mine = await phone('a');
    const own = await mine.saveNote(note('Mine'));
    await mine.step();
    await call('edit_folder', { folder: 'Talks', add: [own] });
    await call('save_note', { text: 'One', folder: 'Prayer' });
    await tick();
    await mine.addFolder('Sermons');
    await mine.tell();
    await mine.step();
    expect(await has(mine)).toEqual(['Prayer 1', 'Sermons 0', 'Talks 1']);
    expect(await told()).toEqual(['Prayer 1', 'Sermons 0', 'Talks 1']);
  });

  it('that the user and an agent each made with one name are one', async () => {
    const mine = await phone('a');
    const own = await mine.saveNote(note('Mine'));
    await mine.step();
    await mine.addFolder('sermons');
    const did = await call('edit_folder', { folder: 'Sermons', add: [own] });
    await mine.step();
    expect((await mine.listFolders()).map((f) => f.notes)).toEqual([1]);
    expect(await told()).toHaveLength(1);
    // theirs was there first, so taking it back leaves it
    await call('undo_change', { change_id: did.change_id });
    await mine.step();
    expect(await has(mine)).toEqual(['sermons 0']);
    expect(await told()).toEqual(['sermons 0']);
  });

  it('wait for a yes from an agent that asks first', async () => {
    const mine = await phone('a');
    const own = await mine.saveNote(note('Mine'));
    await mine.step();
    db.prepare("UPDATE agents SET mode = 'approval' WHERE id = ?").run(agent);
    expect(await call('edit_folder', { folder: 'Talks', add: [own] })).toMatchObject({ status: 'pending_approval', waiting: 'Make a folder called “Talks” with a note in it' });
    expect(await told()).toEqual([]);
    const [waiting] = mine.pending();
    expect(waiting).toMatchObject({ kind: 'edit', title: 'Make a folder called “Talks” with a note in it', body: 'Mine' });
    expect(mine.act(waiting!.id, 'approve').kind).toBe('ok');
    await mine.step();
    expect(await has(mine)).toEqual(['Talks 1']);
    // one for a folder that's been deleted since comes to nothing
    await call('edit_folder', { folder: 'Talks', take_out: [own] });
    await mine.deleteFolder((await mine.listFolders())[0]!.id);
    await mine.step();
    expect(mine.act(mine.pending()[0]!.id, 'approve')).toMatchObject({ kind: 'invalid', message: expect.stringContaining('nothing was changed') });
  });

  it('keep a note where it is when a phone with an older version changes it', async () => {
    const mine = await phone('a');
    const id = await mine.saveNote(note('One', { folder: await mine.addFolder('Sermons') }));
    const made = await call('save_note', { text: 'Two', folder: 'Sermons' });
    await mine.step();
    await tick();
    const old = (x: string, body_md: string) => ({ type: 'note', id: x, updated_at: Date.now(), data: { title: null, body_md, type: 'journal', anchors: [], created_at: Date.now() } });
    store.putStudy('a', validateStudy({ records: [old(id, 'One.'), old(made.id.slice(4), 'Two.')] }));
    expect([await body(id), await where(id), await body(made.id), await where(made.id)]).toEqual(['One.', 'Sermons', 'Two.', 'Sermons']);
  });

  it('are let go of with the change when a note in it is hidden, and all of them with consent', async () => {
    const mine = await phone('a');
    const own = await mine.saveNote(note('SECRETNOTE'));
    await mine.step();
    await call('edit_folder', { folder: 'SECRETFOLDER', add: [own] });
    await mine.step();
    await mine.setNoteVisible(own, false);
    await mine.step();
    expect(everything().match(/SECRET\w+/g)).toBeNull();
    await mine.setNoteVisible(own, true);
    await mine.step();
    expect(await told()).toEqual(['SECRETFOLDER 1']);
    store.setConsent(false, V5);
    expect(everything().match(/SECRET\w+/g)).toBeNull();
  });

  it.each([
    [{}, /'folder' is required/],
    [{ folder: '   ' }, /'folder' is required/],
    [{ folder: 'x'.repeat(61) }, /limit is 60/],
    [{ folder: 'Nope', delete: true }, /no folder called “Nope”. They have “Sermons”/],
    [{ folder: 'Nope', rename_to: 'Talks' }, /no folder called “Nope”/],
    [{ folder: 'Sermons', delete: true, add: ['x'] }, /on its own/],
    [{ folder: 'Sermons', add: ['x'] }, /No note with id "x".*nothing was changed/],
    [{ folder: 'Sermons', add: ['x'], take_out: ['x'] }, /both/],
    [{ folder: 'Sermons', add: 'x' }, /array of strings/],
  ])('can’t be changed with %j', async (args, why) => {
    const mine = await phone('a');
    await mine.addFolder('Sermons');
    await mine.step();
    expect(await call('edit_folder', args)).toMatchObject({ isError: true, error: expect.stringMatching(why) });
    expect(await told()).toEqual(['Sermons 0']);
  });

  it('can’t be given a name another one has', async () => {
    const mine = await phone('a');
    await mine.addFolder('Sermons');
    await mine.addFolder('Talks');
    await mine.step();
    expect(await call('edit_folder', { folder: 'Talks', rename_to: 'sermons' })).toMatchObject({ isError: true, error: expect.stringContaining('another folder called “Sermons”') });
    expect(await call('edit_folder', { folder: 'talks', rename_to: 'TALKS' })).toMatchObject({ status: 'saved' });
    allow('notes', false);
    expect(await call('edit_folder', { folder: 'Talks', delete: true })).toMatchObject({ status: 'access_off' });
  });
});

describe('plans, questions and reports', () => {
  it('marks days read in a plan of yours, and in one an agent made', async () => {
    const mine = await phone('a');
    const own = await mine.createPlan({ name: 'Mark', scope: 'Mark', pace: 2, start_date: '2026-12-01' });
    const { id } = await call('save_plan', { name: 'John', scope: 'John', unit: 'chapter', pace: 1 });
    await mine.step();
    expect(await call('update_plan', { id: own, day: 3 })).toMatchObject({ status: 'saved', changed: 'Marked days 1–2 read in “Mark”', details: ['Read: Mark 1–4', 'Next: day 3, Mark 5, Mark 6'] });
    expect(await call('update_plan', { id, day: 2, pace: 2, name: 'The Gospel of John' })).toMatchObject({ changed: 'Changed “John”' });
    const { plans } = await call('list_plans');
    expect(plans.map((p: Said) => [p.name, p.day, p.today])).toEqual(expect.arrayContaining([['Mark', 3, ['Mark 5', 'Mark 6']], ['The Gospel of John', 2, ['John 3', 'John 4']]]));
    await mine.step();
    expect((await mine.listPlans()).map((p) => [p.name, p.pace, p.cursor]).sort()).toEqual([['Mark', 2, 4], ['The Gospel of John', 2, 2]]);
    expect(await call('update_plan', { id: own, day: 3 })).toMatchObject({ status: 'unchanged' });
    expect(await call('update_plan', { id: own, day: 1 })).toMatchObject({ changed: 'Went back to day 1 in “Mark”' });
    expect(await call('update_plan', { id: own, day: 9 })).toMatchObject({ changed: 'Finished “Mark”' });
    expect(await call('update_plan', { id: own, day: 10 })).toMatchObject({ isError: true, error: expect.stringContaining('has 8 days') });
    await call('undo_change');
    await mine.step();
    expect((await mine.listPlans()).find((p) => p.name === 'Mark')!.cursor).toBe(0);
  });

  it('lets your own reading stand', async () => {
    const mine = await phone('a');
    const own = await mine.createPlan({ name: 'Mark', scope: 'Mark', pace: 1, start_date: '2026-12-01' });
    await mine.step();
    await mine.advancePlan(own, 5);
    await call('update_plan', { id: own, day: 2 });
    await mine.step();
    expect((await mine.listPlans())[0]!.cursor).toBe(5);
    expect((await call('list_plans', { id: own })).plan.cursor).toBe(5);
  });

  it('won’t put what’s written for a day with another reading', async () => {
    const days = [{ day: 1, title: 'A family tree' }];
    const { id } = await call('save_plan', { name: 'Gospels', scope: 'Matthew-John', pace: 2, days });
    expect(await call('update_plan', { id, pace: 3 })).toMatchObject({ isError: true, error: expect.stringContaining('written for certain days') });
    const chosen = await call('save_plan', { name: 'Prayer', days: [{ day: 1, read: 'Jude' }, { day: 2, read: 'Psalm 63' }] });
    expect(await call('update_plan', { id: chosen.id, pace: 2 })).toMatchObject({ isError: true, error: expect.stringContaining('no pace to change') });
  });

  it('edits a question of yours and one of its own', async () => {
    const mine = await phone('a');
    const own = await mine.createQuestion({ text: 'Who is teh vine?', anchors: [] });
    const { question_id } = await call('create_question', { text: 'What is pruning?' });
    await mine.step();
    expect(await call('edit_question', { id: own, text: 'Who is the vine?', refs: ['John 15:1'] })).toMatchObject({ changed: 'Edited a question: “Who is the vine?”' });
    await call('edit_question', { id: question_id, text: 'What does pruning do?' });
    await mine.step();
    expect(Object.values(await mine.listQuestions()).flat().map((q) => q.text).sort()).toEqual(['What does pruning do?', 'Who is the vine?']);
    expect((await call('get_question', { id: own })).question).toMatchObject({ text: 'Who is the vine?', refs: ['John 15:1'] });
  });

  it('marks sentences of a report where the phone finds them', async () => {
    const mine = await phone('a');
    const { id } = await call('save_research', { title: 'Abide', body_md: '## First\n\n- **OBSERVED** The verb is *repeated* ten times. It is a command.\n- Another thing here.', refs: ['John 15'] });
    await mine.step();
    expect(await call('mark_report', { id, marks: [{ sentence: 'The verb is *repeated* ten times.', color: 'amber' }, { sentence: 'Another thing', color: 'sky' }] })).toMatchObject({ isError: true });
    expect(await call('mark_report', { id, marks: [{ sentence: 'The verb is *repeated* ten times.', color: 'amber' }, { sentence: '- Another thing here.', color: 'sky' }] })).toMatchObject({ status: 'saved', changed: 'Highlighted 2 sentences in “Abide”' });
    await mine.step();
    expect((await mine.marksOn(String(id).slice(4))).map((m) => [m.quote, m.color_key]).sort()).toEqual([['Another thing here.', 'sky'], ['The verb is repeated ten times.', 'amber']]);
    expect((await call('get_research', { id })).highlights).toHaveLength(2);
    await call('undo_change');
    await mine.step();
    expect(await mine.marksOn(String(id).slice(4))).toEqual([]);
    expect((await call('get_research', { id })).highlights).toBeUndefined();
  });
});

describe('deleting', () => {
  /** One of each, yours and an agent's, on a phone and here. */
  async function full(mine: Phone) {
    const own = { note: await mine.saveNote(note('SECRETNOTE')), question: await mine.createQuestion({ text: 'SECRETQUESTION', anchors: [] }), plan: await mine.createPlan({ name: 'SECRETPLAN', scope: 'Mark', pace: 1, start_date: '2026-12-01' }) };
    const made = { note: (await call('save_note', { text: 'SECRETMADE' })).id, research: (await call('save_research', { title: 'SECRETREPORT', body_md: 'Words of it.' })).id, plan: (await call('save_plan', { name: 'SECRETJOHN', scope: 'John', pace: 1, about: 'SECRETGUIDE' })).id, question: (await call('create_question', { text: 'SECRETASKED' })).question_id };
    await mine.step();
    await call('add_to_plan', { id: own.plan, about: 'SECRETMORE' });
    await mine.step();
    return { own, made, ids: [...Object.values(own), ...Object.values(made)] as string[] };
  }
  const left = async () => [(await call('search_notes')).count, (await call('search_research')).count, (await call('list_plans')).count, (await call('list_questions')).count];

  it('takes them away from agents and puts them in Recently Deleted, all of which can be undone', async () => {
    const mine = await phone('a');
    const { ids, own } = await full(mine);
    expect(await left()).toEqual([2, 1, 2, 2]);
    const did = await call('delete_items', { ids });
    expect(did).toMatchObject({ status: 'saved', changed: 'Deleted “SECRETNOTE” and 6 more', message: expect.stringContaining('Recently Deleted') });
    expect(did.details).toContain('Note: SECRETNOTE');
    expect(await left()).toEqual([0, 0, 0, 0]);
    expect(await mine.step()).toMatchObject([{ kind: 'edit', title: 'Deleted “SECRETNOTE” and 6 more', where: { to: 'deleted' } }]);
    expect(await mine.recentlyDeleted()).toHaveLength(7);
    expect(await left()).toEqual([0, 0, 0, 0]);
    expect(await call('undo_change')).toMatchObject({ status: 'saved', changed: 'Undid a change: deleted “SECRETNOTE” and 6 more' });
    expect(await left()).toEqual([2, 1, 2, 2]);
    await mine.step();
    expect(await mine.recentlyDeleted()).toEqual([]);
    expect(await mine.getGuide(own.plan)).toMatchObject({ guide: { about: 'SECRETMORE' } });
    expect((await call('list_plans', { id: own.plan })).plan.guide).toMatchObject({ about: 'SECRETMORE' });
    expect(await left()).toEqual([2, 1, 2, 2]);
  });

  it('is put back on the phone, one at a time, and agents have it again', async () => {
    const mine = await phone('a');
    const { ids, made, own } = await full(mine);
    await call('delete_items', { ids });
    await mine.step();
    for (const d of await mine.recentlyDeleted()) expect(await mine.putBackDeleted(d.kind, d.id)).toBe(true);
    await mine.step();
    expect(await left()).toEqual([2, 1, 2, 2]);
    // still the agent's own, not one of yours
    expect((await call('get_note', { id: made.note })).item.source).toMatchObject({ kind: 'agent' });
    expect((await call('list_plans', { id: own.plan })).plan.guide).toMatchObject({ about: 'SECRETMORE' });
    expect((await call('list_plans', { id: made.plan })).plan.guide).toMatchObject({ about: 'SECRETGUIDE' });
  });

  it('leaves none of the words here once it’s for good', async () => {
    const mine = await phone('a');
    const { ids, made } = await full(mine);
    await call('edit_note', { id: made.note, body_md: 'SECRETAGAIN' });
    await mine.step();
    await call('delete_items', { ids });
    await mine.step();
    expect(everything()).toContain('SECRET');
    await mine.deleteForGood(await mine.recentlyDeleted());
    await mine.step();
    // the change that deleted them named them, so it's gone as well
    expect(everything().match(/SECRET\w+/g)).toBeNull();
    expect(await call('undo_change')).toMatchObject({ isError: true });
  });

  it('lets go by itself after 30 days, and knows when that is', async () => {
    const mine = await phone('a');
    const { ids } = await full(mine);
    await call('delete_items', { ids });
    await mine.step();
    expect(alarm! - Date.now()).toBeLessThan(30 * 86_400_000 + 1000);
    vi.useFakeTimers({ now: Date.now() + 29 * 86_400_000 });
    await store.alarm();
    expect(everything()).toContain('SECRETNOTE');
    vi.setSystemTime(Date.now() + 2 * 86_400_000);
    await store.alarm();
    vi.useRealTimers();
    expect(everything().match(/SECRET\w+/g)).toBeNull();
  });

  it('keeps what you’ve written in since, and gives back the rest', async () => {
    const mine = await phone('a');
    const [a, b] = [await mine.saveNote(note('One')), await mine.saveNote(note('Two'))];
    await mine.step();
    await mine.saveNote({ id: a, ...note('One, and more') });
    await call('delete_items', { ids: [a, b] });
    await mine.step();
    expect((await mine.listNotes()).map((n) => n.body_md)).toEqual(['One, and more']);
    expect(await body(a)).toBe('One, and more');
    expect(await body(b)).toBeUndefined();
  });

  it('deletes nothing when one of them isn’t there', async () => {
    const mine = await phone('a');
    const id = await mine.saveNote(note('One'));
    await mine.step();
    expect(await call('delete_items', { ids: [id, 'nope'] })).toMatchObject({ isError: true, error: expect.stringContaining('Nothing was deleted') });
    expect(await body(id)).toBe('One');
    expect(await call('delete_items', { ids: ['wgt_1'] })).toMatchObject({ isError: true, error: expect.stringContaining('My widgets') });
  });

  it('what you delete yourself can be put back the same way', async () => {
    const mine = await phone('a');
    const { made } = await full(mine);
    const bare = String(made.research).slice(4);
    await mine.deleteResearch(bare);
    await mine.step();
    expect((await call('search_research')).count).toBe(0);
    await tick();
    await mine.putBackDeleted('research', bare);
    await mine.step();
    expect((await call('get_research', { id: made.research })).item).toMatchObject({ title: 'SECRETREPORT', body_md: 'Words of it.' });
  });
});

describe('what you do yourself on a page in the chat', () => {
  beforeEach(() => void (env.SESSION_SECRET = 'for-tests'));
  afterEach(() => {
    delete env.SESSION_SECRET;
    vi.useRealTimers();
  });
  /** The key a page comes with. */
  const pageKey = async () => (await whole('open_page', { page: 'notes' }))._meta?.[PAGE_KEY];

  it('is yours: the note, the highlight and taking it back', async () => {
    const mine = await phone('a');
    // an id as the phone has it
    const here = (id: string) => id.replace(/^\w+_/, '');
    const made = await whole('save_note', { text: 'What Claude wrote.' });
    const key = made._meta![PAGE_KEY]!;
    // the key is for the page, so what the model reads doesn't have it
    expect(JSON.stringify([made.content, made.structuredContent])).not.toContain(key);
    const { id, page } = await call('save_note', { text: 'What I wrote.', refs: ['John 15:4'], page_key: key });
    expect(page.note.by).toBeNull();
    expect(made.structuredContent.page.note.by).toBe('Claude');
    const lit = await call('highlight', { highlights: [{ ref: 'John 15:5', color: 'amber' }], page_key: key });
    expect(lit.status).toBe('saved');

    // only the agent's note is news
    expect(await mine.step()).toMatchObject([{ kind: 'note', id: here(made.structuredContent.id) }]);
    expect((await mine.getNote(here(id)))!.source).toEqual({ kind: 'user' });
    expect((await mine.getNote(here(made.structuredContent.id)))!.source).toMatchObject({ kind: 'agent', display_name: 'Claude' });
    expect(await mine.colors()).toEqual({ 5: 'amber' });
    expect((await mine.editsHere(agent)).map((e) => e.source)).toEqual([{ kind: 'user' }]);

    // an agent hears whose it is, and doesn't take it for its own
    expect((await call('get_note', { id })).item.source).toEqual({ kind: 'user', via: 'Claude' });
    expect(everything()).not.toContain(key);

    // and it's still the same one everywhere, so it can be changed and taken back
    await call('undo_change', { change_id: lit.change_id, page_key: key });
    expect(await mine.step()).toEqual([]);
    expect(await mine.colors()).toEqual({});
    await mine.saveNote({ id: here(id), ...note('What I wrote, and more.') });
    await mine.step();
    expect(await body(id)).toBe('What I wrote, and more.');
    await mine.deleteNote(here(id));
    await mine.step();
    expect(await body(id)).toBeUndefined();
  });

  it('is the agent’s without the page’s key, or with one that isn’t good here', async () => {
    const key = (await pageKey())!;
    const [until, sig] = key.split('.') as [string, string];
    const others = connect('full', 'Grok');
    const whoseIs = async (page_key: unknown, by = agent) => (await call('save_note', { text: 'Who wrote this?', page_key }, by)).page.note.by;
    expect(await whoseIs(key)).toBeNull();
    for (const bad of [undefined, null, 7, '', '.', sig, `${until}.`, `${until}.${sig.slice(0, -1)}`, `${Number(until) + 1}.${sig}`, `${key}.${sig}`, `NaN.${sig}`]) expect(await whoseIs(bad)).toBe('Claude');
    // one agent's key is no good to another
    expect(await whoseIs(key, others)).toBe('Grok');
    // and it runs out
    vi.useFakeTimers({ now: Date.now() + 31 * 86_400_000, toFake: ['Date'] });
    expect(await whoseIs(key)).toBe('Claude');
  });

  it('is found by what it says, and not by how it’s kept', async () => {
    const key = (await pageKey())!;
    const { id } = await call('save_note', { text: 'The vine and "the branches".', page_key: key });
    await call('save_note', { text: 'It is true.' });
    const found = async (query: string) => (await call('search_notes', { query })).notes.map((n: { id: string }) => n.id);
    for (const query of ['your', 'yours', 'body_md']) expect(await found(query), query).toEqual([]);
    expect(await found('true')).toHaveLength(1);
    expect(await found('"The Branches"')).toEqual([id]);
  });

  it('still goes by what the agent may do', async () => {
    const mine = await phone('a');
    const key = (await pageKey())!;
    await mine.step();
    agent = connect('approval');
    expect(await call('save_note', { text: 'Mine, waiting.', page_key: key })).toMatchObject({ status: 'pending_approval' });
    expect(await mine.step()).toEqual([]);
    const [waiting] = mine.pending();
    expect(mine.act(waiting!.id, 'approve')).toMatchObject({ kind: 'ok' });
    await mine.step();
    expect((await mine.listNotes()).find((n) => n.body_md === 'Mine, waiting.')!.source).toEqual({ kind: 'user' });

    agent = connect('read_only', 'Reader');
    const read = await whole('open_page', { page: 'notes' });
    expect(read).toMatchObject({ isError: false });
    expect(read._meta).toBeUndefined();
  });
});

describe('who may', () => {
  it('waits for a yes when it’s set to ask first, and is worked out again then', async () => {
    const mine = await phone('a');
    const id = await mine.saveNote(note('One', { title: 'Vine' }));
    await mine.step();
    agent = connect('approval');
    expect(await call('edit_note', { id, body_md: 'Two' })).toMatchObject({ status: 'pending_approval', reason: 'mode', waiting: 'Rewrite “Vine”' });
    await call('highlight', { highlights: [{ ref: 'John 15:4', color: 'amber' }] });
    expect(await mine.step()).toEqual([]);
    expect(mine.pending()).toMatchObject([{ kind: 'edit', title: 'Highlight John 15:4', body: 'Gold (Promise)' }, { kind: 'edit', title: 'Rewrite “Vine”', body: 'Two' }]);
    const [lights, words] = mine.pending();
    await mine.setHighlight([J + 4, J + 5], 'sky');
    await mine.step();
    expect(mine.act(lights!.id, 'approve')).toMatchObject({ kind: 'ok' });
    await mine.step();
    expect(await mine.colors()).toEqual({ 4: 'amber', 5: 'sky' });
    await mine.saveNote({ id, ...note('One, mine', { title: 'Vine' }) });
    await mine.step();
    expect(mine.act(words!.id, 'approve')).toMatchObject({ kind: 'invalid', message: expect.stringContaining('nothing was changed') });
    expect(await body(id)).toBe('One, mine');
    expect(mine.pending()).toEqual([]);
  });

  it('is nobody, until you’ve agreed to wording that says so', async () => {
    store.setConsent(true, 'app:v4-2026-12');
    expect(await call('highlight', { highlights: [{ ref: 'John 15:4', color: 'amber' }] })).toMatchObject({ status: 'consent_needed', message: expect.stringContaining('new wording') });
    store.setConsent(false, 'app:v5-2026-12');
    expect(await call('delete_items', { ids: ['x'] })).toMatchObject({ status: 'consent_needed' });
    expect(everything()).not.toContain('edt_');
  });

  it('goes by each switch', async () => {
    const mine = await phone('a');
    const id = await mine.saveNote(note('One'));
    await mine.step();
    allow('notes', false);
    expect(await call('edit_note', { id, add: 'x' })).toMatchObject({ status: 'access_off' });
    expect(await call('delete_items', { ids: [id] })).toMatchObject({ isError: true, error: expect.stringContaining('turned off notes access') });
    allow('notes', true);
    allow('edits', false);
    for (const [tool, args] of [['edit_note', { id, add: 'x' }], ['delete_items', { ids: [id] }], ['undo_change', {}]] as const) expect(await call(tool, args)).toMatchObject({ status: 'access_off', message: expect.stringContaining('change what') });
    expect((await call('save_note', { text: 'Still can' })).status).toBe('saved');
    agent = connect('read_only', 'Reader');
    expect(await call('edit_note', { id, add: 'x' })).toMatchObject({ isError: true, status: 'read_only' });
    expect(await body(id)).toBe('One');
  });

  it('an agent undoes only what it did itself', async () => {
    const first = agent;
    const did = await call('highlight', { highlights: [{ ref: 'John 15:4', color: 'amber' }] });
    agent = connect('full', 'Grok');
    expect(await call('undo_change')).toMatchObject({ isError: true });
    expect(await call('undo_change', { change_id: did.change_id })).toMatchObject({ isError: true });
    expect(await lit()).toEqual([[4, 4, 'amber']]);
    // nor what it may not see any more
    agent = first;
    allow('highlights', false);
    expect(await call('undo_change', { change_id: did.change_id })).toMatchObject({ isError: true, error: expect.stringContaining('turned off highlights access') });
  });

  it('keeps nothing of how things were once you hide it, or take the agreement back', async () => {
    const mine = await phone('a');
    const id = await mine.saveNote(note('SECRETBEFORE'));
    const other = await mine.saveNote(note('SECRETOTHER'));
    await mine.step();
    await call('edit_note', { id, body_md: 'SECRETAFTER' });
    await call('edit_note', { id: other, body_md: 'SECRETNEXT' });
    await mine.step();
    await tick();
    await mine.setNoteVisible(id, false);
    await mine.step();
    expect(everything().match(/SECRET\w+/g)!.every((w) => ['SECRETOTHER', 'SECRETNEXT'].includes(w))).toBe(true);
    store.setConsent(false, V5);
    expect(everything()).not.toContain('SECRET');
    // the phone is none the worse for it
    expect(await mine.step()).toEqual([]);
    expect((await mine.getNote(other))!.body_md).toBe('SECRETNEXT');
  });

  it('counts towards the day', async () => {
    db.prepare('UPDATE agents SET daily_limit = 1').run();
    expect((await call('highlight', { highlights: [{ ref: 'John 15:4', color: 'amber' }] })).status).toBe('saved');
    expect(await call('highlight', { highlights: [{ ref: 'John 15:5', color: 'amber' }] })).toMatchObject({ status: 'pending_approval', reason: 'daily_limit' });
  });

  it('works on an account from before any of this', async () => {
    const { id } = await call('save_note', { text: 'From before.' });
    db.exec('DROP INDEX items_edits; DROP INDEX items_gone; ALTER TABLE items DROP COLUMN edited_at; ALTER TABLE items DROP COLUMN gone_at');
    const { UserStore } = await import('../src/user-store.ts');
    store = new UserStore({ storage: storage() } as never, env);
    expect(await call('edit_note', { id, add: 'And after.' })).toMatchObject({ status: 'saved' });
    expect(await body(id)).toBe('From before.\n\nAnd after.');
  });
});
