/// <reference types="node" />
/** A study that agents can use as a second memory: finding things by meaning, keeping every report, and laying out notes without touching the words. */
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { textMark, type Change, type Feed } from '@bible-cli/api-schema';
import { CONSENT_TEXT_VERSION } from '@bible-cli/study/consent';
import type { Env } from '../src/env.ts';
import { anyOf, AVERAGE, closeness, pack, pieces } from '../src/find.ts';
import { validateStudy } from '../src/study.ts';
import type { UserStore } from '../src/user-store.ts';
import { wordsChanged } from '../src/validate.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown, public env: unknown) {} } }));

const T = Date.UTC(2026, 11, 25, 12);
const DAY = 86_400_000;

let db: DatabaseSync;
let alarm: number | null;
/** every batch of texts the model was given */
let asked: string[][];
let down: boolean;

/** Stands in for the model: words that mean the same land in the same place, whatever they look like. */
const MEANINGS = [['forgive', 'forgiving', 'pardon', 'sorry', 'grudge', 'wronged'], ['rest', 'sabbath', 'tired', 'weary', 'sleep'], ['money', 'giving', 'tithe', 'generous'], ['fear', 'afraid', 'anxious', 'worry'], ['vine', 'branch', 'abide', 'fruit']];
/** Like the real one, it says the same of every text and then a little of its own. This is the vector that leaves `own` once the average is taken away. */
function withAverage(own: number[], average: readonly number[]): number[] {
  const far = Math.hypot(...own);
  const p = own.map((x) => x / far);
  const along = p.reduce((sum, x, i) => sum + x * average[i]!, 0);
  const more = -along + Math.sqrt(along ** 2 + 1 - Math.hypot(...average) ** 2);
  return average.map((x, i) => x + more * p[i]!);
}
const AI = {
  async run(_: string, { input, dimensions }: Record<string, unknown>) {
    if (down) throw new Error('not now');
    asked.push(input as string[]);
    return {
      data: (input as string[]).map((t) => {
        const v = new Array<number>(dimensions as number).fill(0);
        const said = t.toLowerCase().replace(/^.*?(text|query): /s, '');
        MEANINGS.forEach((words, i) => (v[i] = words.filter((w) => said.includes(w)).length));
        // what it knows nothing about lands somewhere of its own
        if (!v.some(Boolean)) v[10 + ([...said].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 240)] = 1;
        return { embedding: withAverage(v, t.startsWith('title: ') ? AVERAGE.note : AVERAGE.question) };
      }),
    };
  },
};

async function wake(env: Partial<Env> = { AI }): Promise<UserStore> {
  const { UserStore } = await import('../src/user-store.ts');
  const sql = {
    databaseSize: 0,
    exec(text: string, ...args: never[]) {
      const one = args.length || /^\s*(SELECT|DELETE|INSERT|UPDATE|PRAGMA)/.test(text);
      const rows = one ? db.prepare(text).all(...args) : (db.exec(text), []);
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
  const storage = { sql, transactionSync: <R>(f: () => R) => f(), setAlarm: async (at: number) => void (alarm = at) };
  return new UserStore({ storage } as never, { PUBLIC_ORIGIN: 'https://my.example', ...env } as Env);
}

let store: UserStore;
let claude: string;
let made = 0;
const note = (id: string, body_md: string, more: Record<string, unknown> = {}) => ({ type: 'note', id, updated_at: T + ++made, data: { title: null, body_md, type: 'journal', anchors: [], created_at: T - DAY, ...more } });
/** hidden or deleted, after everything else */
const takenDown = (id: string, more = {}) => ({ type: 'note', id, updated_at: T + ++made, data: null, ...more });
const push = (...records: unknown[]) => expect(store.putStudy('phone', validateStudy({ records }, Date.now() + DAY)).kind).toBe('ok');
const find = async (query: string, more: Partial<Parameters<UserStore['searchStudy']>[0]> = {}) => (await store.searchStudy({ query, kinds: [], limit: 15, ...more })).results;
const ids = async (query: string, more = {}) => (await find(query, more)).map((r) => r.id);
const count = (table: string) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n;
const changes = async (after = 0) => ((await store.feed('phone', { after: 0, changesAfter: after, syncAfter: null, waitMs: 0 })) as { body: Feed }).body.changes;

beforeEach(async () => {
  vi.useFakeTimers({ now: T, toFake: ['Date'] });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  db = new DatabaseSync(':memory:');
  alarm = null;
  asked = [];
  down = false;
  store = await wake();
  store.registerDevice({ deviceId: 'phone', label: 'iPhone', tokenHash: 'phone', owner: true });
  store.setConsentFromDevice('phone', true, CONSENT_TEXT_VERSION);
  claude = store.upsertOAuthAgent({ clientId: 'https://claude.example/id', displayName: 'Claude', mode: 'full' });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('cutting a text into pieces', () => {
  it('keeps every word, and stops where the text does', () => {
    const text = `${'One thought that goes on a little. '.repeat(60)}\n\n${'word '.repeat(900)}\n\nShort.`;
    const cut = pieces(text);
    expect(cut.length).toBeGreaterThan(4);
    for (const p of cut) expect(p.length).toBeLessThanOrEqual(1200);
    expect(cut.join(' ').split(/\s+/)).toEqual(text.trim().split(/\s+/));
  });
  it('manages a wall of letters with no spaces in it', () => {
    expect(pieces('x'.repeat(3000)).join('')).toBe('x'.repeat(3000));
  });
  it('has nothing to say about nothing', () => {
    expect(pieces(' \n\n ')).toEqual([]);
  });
});

describe('the parts of a search', () => {
  it('looks for the words that say something, and reads none of them as a command', () => {
    expect(anyOf('What did I write about the "vine" OR body:* NEAR(')).toBe('"write" OR "vine" OR "or" OR "body" OR "near"'.replace(' OR "or"', ''));
    expect(anyOf('what is it')).toBe('"what" OR "is" OR "it"');
    expect(anyOf('?!')).toBeNull();
  });
  it('still knows what’s close once the numbers are rounded', () => {
    const one = (...v: number[]) => new Int8Array(pack(v).buffer);
    expect(closeness(one(1, 0, 0), one(8, 0, 0))).toBeCloseTo(1, 5);
    expect(closeness(one(1, 0, 0), one(0, 1, 0))).toBe(0);
    expect(closeness(one(1, 1, 0), one(1, 0, 0))).toBeCloseTo(Math.SQRT1_2, 2);
  });
});

describe('searching everything', () => {
  it('finds what means the same, though it has none of the words', async () => {
    push(note('A', 'Pastor said to pardon him even before he asks.'), note('B', 'We are giving more this year.'));
    const [first, ...rest] = await find('letting go of a grudge');
    expect(first).toMatchObject({ kind: 'note', id: 'A', matched: 'meaning', excerpt: 'Pastor said to pardon him even before he asks.', read_with: 'get_note', source: { kind: 'user' } });
    expect(rest).toEqual([]);
  });

  it('finds the word itself, in another form too', async () => {
    push(note('A', 'We prayed for Hezekiah.'), note('B', 'Nothing to do with it.'));
    expect(await find('praying')).toMatchObject([{ id: 'A', matched: 'words' }]);
  });

  it('puts what fits both ways first', async () => {
    push(note('A', 'I am afraid of the dark.'), note('B', 'Worry and fear before the talk.'), note('C', 'The fear of the king.'));
    expect((await ids('fear and worry'))[0]).toBe('B');
  });

  it('looks through notes, reports and questions together, and each on its own', async () => {
    push(note('A', 'Rest on the sabbath.', { type: 'sermon', title: 'Hebrews 4' }), { type: 'question', id: 'Q', updated_at: T, data: { text: 'Why am I so tired?', status: 'inbox', anchors: [], position: 0, created_at: T } });
    const report = store.write(claude, { kind: 'research', tool: 'save_research', title: 'Weary', anchors: [], refs: [], payload: { title: 'Weary', body_md: 'Come to me, all who are weary.', summary: null } });
    expect((await ids('sleep')).sort()).toEqual(['A', 'Q', 'id' in report && report.id].sort());
    expect(await find('sleep', { kinds: ['question'] })).toMatchObject([{ kind: 'question', id: 'Q', title: 'Why am I so tired?', read_with: 'get_question' }]);
    expect(await find('sleep', { kinds: ['note'] })).toMatchObject([{ kind: 'note', type: 'sermon', title: 'Hebrews 4' }]);
  });

  it('reaches the oldest note among thousands', async () => {
    for (let i = 0; i < 30; i++) push(...Array.from({ length: 100 }, (_, j) => note(`N${i}x${j}`, `Page ${i} line ${j}`, { created_at: T - DAY + i * 100 + j })));
    push(note('OLD', 'The very first thing about the tithe.', { created_at: T - 900 * DAY }));
    expect((await ids('generous'))[0]).toBe('OLD');
    expect(store.ownNotes({ query: 'very first' }).map((n) => n.id)).toEqual(['OLD']);
  });

  it('can be about one passage, or since a day', async () => {
    push(note('A', 'fear', { anchors: [{ start: 43015001, end: 43015011 }] }), note('B', 'fear', { created_at: T - 90 * DAY }));
    expect(await ids('fear', { range: { start: 43015005, end: 43015005 } })).toEqual(['A']);
    expect(await ids('fear', { since: T - 2 * DAY })).toEqual(['A']);
  });

  it('shows only the newest version of a report', async () => {
    const save = (body_md: string, replaces: string | null) => store.write(claude, { kind: 'research', tool: 'save_research', title: 'Vine', anchors: [], refs: [], payload: { title: 'Vine', body_md, replaces } }) as { id: string };
    const one = save('The vine and the branch.', null);
    const two = save('The vine, the branch and the fruit.', one.id);
    expect(await ids('abide')).toEqual([two.id]);
  });

  it('follows a note as it changes, and reads again only what did', async () => {
    const long = `${'We talked about money. '.repeat(50)}\n\n${'Then about other things. '.repeat(45)}`;
    push(note('A', long));
    await find('tithe');
    const before = asked.flat().length;
    push(note('A', `${long}\n\n${'And at the end, about being afraid. '.repeat(30)}`));
    expect(await ids('worry')).toEqual(['A']);
    // the question, and the pieces at the end
    expect(asked.flat().length - before).toBeLessThanOrEqual(3);
  });
});

describe('what may be found', () => {
  it('leaves out what’s been hidden or deleted, and keeps none of its words', async () => {
    push(note('A', 'fear of flying'), note('B', 'fear of heights'));
    expect((await ids('afraid')).sort()).toEqual(['A', 'B']);
    push(takenDown('A'), takenDown('B', { deleted: true }));
    expect(count('find_words')).toBe(0);
    expect(count('find_pieces')).toBe(0);
    expect(await find('afraid')).toEqual([]);
  });

  it('forgets everything of yours when you take back your yes', async () => {
    push(note('A', 'fear of flying'));
    await find('afraid');
    store.setConsentFromDevice('phone', false, 'v');
    expect(count('find_words')).toBe(0);
    expect(count('find_pieces')).toBe(0);
  });

  it('gives the model nothing before you’ve agreed', async () => {
    db = new DatabaseSync(':memory:');
    store = await wake();
    store.registerDevice({ deviceId: 'phone', label: 'iPhone', tokenHash: 'phone', owner: true });
    claude = store.upsertOAuthAgent({ clientId: 'https://claude.example/id', displayName: 'Claude', mode: 'full' });
    alarm = null;
    store.write(claude, { kind: 'note', tool: 'save_note', title: 'x', anchors: [], refs: [], payload: { title: null, body_md: 'About fear.', type: 'journal' } });
    expect(alarm).toBeNull();
    await store.alarm();
    expect(asked).toEqual([]);
    store.setConsentFromDevice('phone', true, CONSENT_TEXT_VERSION);
    expect(await find('afraid')).toHaveLength(1);
  });

  it('gives the model nothing under wording that didn’t mention it, and everything once you’ve agreed to one that does', async () => {
    store.setConsentFromDevice('phone', true, 'v3-2026-09');
    push(note('A', 'fear of flying'), note('B', 'afraid of heights'));
    await store.alarm();
    expect(await store.searchStudy({ query: 'afraid', kinds: [], limit: 15 })).toMatchObject({ byMeaning: false });
    expect(await ids('afraid')).toEqual(['B']);
    expect(asked).toEqual([]);
    store.setConsentFromDevice('phone', true, CONSENT_TEXT_VERSION);
    expect((await ids('afraid')).sort()).toEqual(['A', 'B']);
  });
});

describe('reading what’s new', () => {
  it('happens a little after it arrives, without anyone searching', async () => {
    push(note('A', 'fear'));
    expect(asked).toEqual([]);
    expect(alarm).toBe(T + 20_000);
    vi.setSystemTime(alarm!);
    await store.alarm();
    expect(asked).toEqual([['title: none | text: fear']]);
    expect(db.prepare('SELECT v FROM find_pieces').get()!.v).toHaveLength(256);
  });

  it('includes everything from before there was a search', async () => {
    push(note('A', 'fear'));
    db.exec('DROP TABLE find_pieces; DROP TABLE find_words; DROP TABLE find_queue');
    for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all()) db.exec(`DROP TRIGGER ${name}`);
    store = await wake();
    expect(await ids('afraid')).toEqual(['A']);
  });

  it('still finds words when the model is down, says so, and tries again later', async () => {
    push(note('A', 'fear of flying'), note('B', 'anxious'));
    down = true;
    expect(await store.searchStudy({ query: 'fear', kinds: [], limit: 15 })).toMatchObject({ byMeaning: false, results: [{ id: 'A' }] });
    expect(alarm).toBe(T + 10 * 60_000);
    down = false;
    vi.setSystemTime(alarm!);
    await store.alarm();
    expect((await ids('fear')).sort()).toEqual(['A', 'B']);
  });

  it('works by word alone where there is no model', async () => {
    store = await wake({});
    push(note('A', 'fear'));
    expect(await store.searchStudy({ query: 'fear', kinds: [], limit: 15 })).toMatchObject({ byMeaning: false, results: [{ id: 'A' }] });
  });
});

const report = (title: string, text: string, more = {}) => ({ title, anchors: [], refs: [], payload: { title, body_md: text, blocks: [{ type: 'text', text }], replaces: null, question_id: null, ...more } });
describe('keeping every report', () => {
  it('is on until you turn it off', () => {
    expect(store.deviceStatus('phone', 'me')).toMatchObject({ body: { keep_reports: true } });
    expect(store.keepReport(claude, report('Vine', 'One.'))).toMatchObject({ status: 'saved', kind: 'research' });
    store.putSettings('phone', { keep_reports: false });
    expect(store.deviceStatus('phone', 'me')).toMatchObject({ body: { keep_reports: false } });
    expect(store.keepReport(claude, report('Vine', 'Two.'))).toHaveProperty('draft_id');
    expect(store.readItems('search_research', {})).toHaveLength(1);
  });

  it('goes to your phone like anything else an agent saves', async () => {
    const out = store.keepReport(claude, report('Vine', 'One.')) as { id: string };
    expect(await changes()).toMatchObject([{ type: 'research', id: out.id.slice(4), research: { title: 'Vine' } }]);
  });

  it('waits for your yes when that’s how the agent is set', () => {
    store.patchAgent('phone', claude, { mode: 'approval' });
    expect(store.keepReport(claude, report('Vine', 'One.'))).toMatchObject({ status: 'pending_approval', reason: 'mode' });
  });

  it('makes one report of the same one shown twice, and a new version of a changed one', () => {
    const one = store.keepReport(claude, report('Vine', 'One.')) as { id: string };
    expect(store.keepReport(claude, report('Vine', 'One.'))).toMatchObject({ id: one.id });
    const two = store.keepReport(claude, report('Vine', 'Better.')) as { id: string };
    expect(two.id).not.toBe(one.id);
    expect(store.readItems('search_research', {}).map((r) => r.id)).toEqual([two.id]);
    vi.setSystemTime(T + 3 * DAY);
    const later = store.keepReport(claude, report('Vine', 'Another study by the same name.')) as { id: string };
    expect(store.readItems('search_research', {}).map((r) => r.id)).toEqual([later.id, two.id]);
  });
});

describe('the words of a note', () => {
  const said = 'grace is not earned he said it three times 1 it is given 2 it is kept and then we sang';
  it('can be laid out any way at all', () => {
    expect(wordsChanged(said, '# Grace\n\n**Grace is not earned**, he said it three times:\n\n1. 1 It is *given*\n2. 2 It is kept\n\n> and then we sang')).toBeNull();
    expect(wordsChanged('- milk\n- [ ] eggs', '## To buy\n- [x] **Milk**\n- [ ] Eggs')).toBeNull();
    expect(wordsChanged("don't", 'Don’t')).toBeNull();
  });
  it('can have its spelling put right', () => {
    expect(wordsChanged('Mefibosheth ate at the kings table', "Mephibosheth ate at the king's table")).toBeNull();
  });
  it('can’t go missing', () => {
    expect(wordsChanged(said, '# Grace\n\nGrace is given, not earned.')).toMatch(/leaves out \d+ of the user's words, like ".*Keep everything/);
  });
  it('can’t be added to', () => {
    expect(wordsChanged(said, `${said}\n\n${'And furthermore here is my own opinion about it. '.repeat(8)}`)).toMatch(/adds \d+ words the user didn't write/);
  });
});

describe('laying out a note', () => {
  const body = 'rest is a gift first point stop second point trust';
  const better = '## Rest is a gift\n\n- first point: **stop**\n- second point: **trust**';
  const layOut = (id = 'A', more = {}) => store.layOutNote(claude, { id, title: 'Rest', body_md: better, ...more });

  it('sends it to your phone with a mark of the words it was made from', async () => {
    push(note('A', body));
    expect(layOut()).toMatchObject({ status: 'saved', note_id: 'A' });
    expect(store.ownNotes({ id: 'A' })).toMatchObject([{ title: 'Rest', body_md: better }]);
    const [change] = await changes();
    expect(change).toMatchObject({ type: 'layout', layout: { note_id: 'A', of: textMark(body), title: 'Rest', body_md: better, source: { display_name: 'Claude' } } });
  });

  it('leaves a title you gave it alone', async () => {
    push(note('A', body, { title: 'Sunday' }));
    layOut();
    expect(store.ownNotes({ id: 'A' })).toMatchObject([{ title: 'Sunday' }]);
    expect(((await changes())[0] as Extract<Change, { type: 'layout' }>).layout!.title).toBeNull();
  });

  it('is refused when words go missing, or there’s no such note', async () => {
    push(note('A', body));
    expect(layOut('A', { body_md: 'Rest.' })).toMatchObject({ status: 'invalid', message: expect.stringContaining('leaves out') });
    expect(layOut('Z')).toMatchObject({ status: 'invalid', message: expect.stringContaining('No note with id') });
    expect(await changes()).toEqual([]);
  });

  it('works on a note an agent wrote', async () => {
    const { id } = store.write(claude, { kind: 'note', tool: 'save_note', title: body, anchors: [], refs: [], payload: { title: null, body_md: body, type: 'journal' } }) as { id: string };
    expect(layOut(id)).toMatchObject({ status: 'saved', note_id: id });
    expect(store.readItems('get_note', { id })).toMatchObject([{ title: 'Rest', body_md: better }]);
    expect((await changes()).at(-1)).toMatchObject({ type: 'layout', layout: { note_id: id.slice(4) } });
  });

  it('waits for your yes when that’s how the agent is set, and lets go of a note you’ve changed since', async () => {
    push(note('A', body));
    store.patchAgent('phone', claude, { mode: 'approval' });
    const { id } = layOut() as { id: string };
    expect(store.pendingItems('phone')).toMatchObject({ body: { items: [{ id, kind: 'note', title: 'A new layout for “Rest”', body: better }] } });
    expect(await changes()).toEqual([]);
    push(note('A', `${body} and sleep`));
    expect(store.actOnItem('phone', id, 'approve')).toMatchObject({ kind: 'invalid', message: expect.stringContaining('changed that note since') });
    const again = store.layOutNote(claude, { id: 'A', title: null, body_md: `${better}\n- and sleep` }) as { id: string };
    expect(store.actOnItem('phone', again.id, 'approve').kind).toBe('ok');
    expect(await changes()).toHaveLength(1);
  });

  it('goes when the note does, or when you take back your yes', async () => {
    push(note('A', body), note('B', body));
    layOut('A');
    layOut('B');
    push(takenDown('A'));
    expect(await changes()).toHaveLength(1);
    store.setConsentFromDevice('phone', false, 'v');
    expect(await changes()).toEqual([]);
    expect(count("items WHERE kind = 'note_format'")).toBe(0);
  });
});
