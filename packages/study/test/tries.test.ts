import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { didWhat, saves, USER_TOOLS, type ActivityEvent, type ActivityStatus, type Change, type ConnectedAgent } from '@bible-cli/api-schema';
import { applyChanges, blocked, hasDone, howItsGoing, madeBy, setHost, TRIES, tryById, type Try } from '../src/index.ts';
import { nodeHost } from '../src/node.ts';

/** Every tool an agent is really offered: the gateway's own, and the Scripture ones as they were last recorded. */
const recorded = JSON.parse(readFileSync(new URL('../../../apps/bible-cli/test/__snapshots__/mcp-tools.http.json', import.meta.url), 'utf8')) as { tools: Array<{ name: string }> };
const offered = new Set([...USER_TOOLS, ...recorded.tools].map((t) => t.name));
const get = (id: string): Try => tryById(id)!;

const ME = 'agt_1';
const log = (...events: Array<[tool: string, status?: ActivityStatus, agent?: string]>): ActivityEvent[] =>
  events.map(([tool, status = 'ok', agent_id = ME], i) => ({ seq: i + 1, ts: 1000 * (i + 1), agent_id, tool, status, count: null })).reverse();

const all = { current_reading: true, history: true, highlights: true, notes: true, research: true, plans: true, questions: true, shares: true, edits: true, open: true, history_window_days: 30 };
const agent = (over: Partial<Pick<ConnectedAgent, 'mode' | 'data_access'>> = {}): Pick<ConnectedAgent, 'mode' | 'data_access'> => ({ mode: 'full', data_access: all, ...over });
const you = { agreed: true, sharing: true, marks: 3, questions: 1 };

describe('things to try with an agent', () => {
  it('are about commands an agent really has, and that the app has words for', () => {
    expect(offered.size).toBeGreaterThan(40);
    for (const t of TRIES)
      for (const tool of t.watch) {
        expect(offered.has(tool), `${t.id}: ${tool}`).toBe(true);
        expect(didWhat({ tool, status: 'ok', count: 1 }).says, tool).not.toBe('Ran a command');
      }
  });
  it('say they save exactly when they do', () => {
    for (const t of TRIES) expect(t.watch.every((tool) => saves({ tool, status: 'saved' })), t.id).toBe(!!t.saves);
  });
  it('name Bible CLI, so the agent knows where to look, and fit in a link', () => {
    for (const t of TRIES) {
      expect(t.ask, t.id).toContain('Bible CLI');
      expect(t.ask.length, t.id).toBeLessThan(300);
    }
    expect(new Set(TRIES.map((t) => t.id)).size).toBe(TRIES.length);
  });
  it('begin with one that needs nothing from you, and one that leaves something for the next to find', () => {
    const first = TRIES.filter((t) => t.first);
    expect(first.map((t) => t.id)).toEqual(['word', 'save', 'kept']);
    expect(blocked(first[0]!, agent(), { agreed: false, sharing: false, marks: 0, questions: 0 })).toBeNull();
    expect(blocked(first[1]!, agent(), { agreed: false, sharing: false, marks: 0, questions: 0 })).toBeNull();
  });
});

describe('what stands in the way of one', () => {
  it('is your consent, for anything of yours', () => {
    for (const t of TRIES) expect(blocked(t, agent(), { ...you, agreed: false }), t.id).toBe(t.about ? 'consent' : null);
    for (const t of TRIES) expect(blocked(t, agent(), you), t.id).toBeNull();
  });
  it('is having nothing there yet, before it’s your consent', () => {
    expect(blocked(get('kept'), agent(), { ...you, marks: 0, agreed: false })).toBe('empty');
    expect(blocked(get('question'), agent(), { ...you, questions: 0 })).toBe('empty');
    expect(blocked(get('page'), agent(), { ...you, sharing: false, agreed: false })).toBe('paused');
  });
  it('is what you turned off for this agent', () => {
    expect(blocked(get('kept'), agent({ data_access: { ...all, highlights: false } }), you)).toBeNull();
    expect(blocked(get('kept'), agent({ data_access: { ...all, highlights: false, notes: false } }), you)).toBe('off');
    expect(blocked(get('page'), agent({ data_access: { ...all, current_reading: false } }), you)).toBe('off');
    for (const t of TRIES) expect(blocked(t, agent({ mode: 'read_only' }), you), t.id).toBe(t.saves ? 'readonly' : null);
    for (const t of TRIES) expect(blocked(t, agent({ mode: 'approval' }), you), t.id).toBeNull();
  });
});

describe('how one is going', () => {
  const word = get('word');
  it('waits, works, then is done, and only on what this agent ran since you asked', () => {
    expect(howItsGoing(word, [], ME, 0)).toEqual({ state: 'waiting', steps: [], waitsForYou: false });
    expect(howItsGoing(word, log(['word_study']), ME, 1).state).toBe('waiting');
    expect(howItsGoing(word, log(['word_study', 'ok', 'agt_2']), ME, 0).state).toBe('waiting');
    expect(howItsGoing(word, log(['passage']), ME, 0).state).toBe('working');
    const going = howItsGoing(word, log(['lemma'], ['passage'], ['word_study'], ['cross_references']), ME, 1);
    expect(going.state).toBe('done');
    expect(going.steps.map((s) => s.tool)).toEqual(['passage', 'word_study', 'cross_references']);
  });
  it('isn’t done when the agent was turned away', () => {
    const kept = get('kept');
    for (const no of ['consent_needed', 'access_off', 'error', 'invalid', 'denied'] as const) {
      expect(howItsGoing(kept, log(['list_highlights', no]), ME, 0).state, no).toBe('stopped');
      expect(hasDone(kept, log(['list_highlights', no]), ME), no).toBe(false);
    }
    expect(howItsGoing(kept, log(['list_highlights', 'access_off'], ['search_notes']), ME, 0).state).toBe('done');
  });
  it('isn’t done when it looked and found nothing', () => {
    const found = (count: number) => log(['list_highlights']).map((e) => ({ ...e, count }));
    expect(howItsGoing(get('kept'), found(0), ME, 0).state).toBe('stopped');
    expect(hasDone(get('kept'), found(0), ME)).toBe(false);
    expect(hasDone(get('kept'), found(2), ME)).toBe(true);
  });
  it('says when a save is waiting for you', () => {
    expect(howItsGoing(get('save'), log(['passage'], ['save_note', 'pending_approval']), ME, 0)).toMatchObject({ state: 'done', waitsForYou: true });
    expect(howItsGoing(get('save'), log(['save_note', 'saved']), ME, 0)).toMatchObject({ state: 'done', waitsForYou: false });
    expect(hasDone(get('save'), log(['save_note', 'saved']), ME)).toBe(true);
    expect(hasDone(get('save'), log(['save_note', 'saved']), 'agt_2')).toBe(false);
  });
});

describe('finding what it saved', () => {
  beforeAll(() => setHost(nodeHost(':memory:')));
  const source = (agent_id: string) => ({ kind: 'agent' as const, agent_id, display_name: agent_id === ME ? 'Claude' : 'ChatGPT' });
  const anchors = [{ start: 43015001, end: 43015008 }];
  const id = (n: number) => `01HZZZZZZZZZZZZZZZZZZZZZ${String(n).padStart(2, '0')}`;
  const note = (n: number, at: number, who = ME): Change => ({ rev: n, type: 'note', id: id(n), gone: false, note: { id: id(n), source: source(who), created_at: at, title: null, body_md: `Note ${n}`, type: 'observation', anchors } });
  beforeEach(async () => {
    await applyChanges([note(1, 1000), note(2, 3000, 'agt_2'), { rev: 3, type: 'plan', id: id(3), gone: false, plan: { id: id(3), source: source(ME), created_at: 2000, name: 'John', scope: 'John 1-21', pace: 1, start_date: '' } }]);
  });
  it('is the newest thing from that agent since you asked', async () => {
    expect(await madeBy(ME, 0)).toEqual({ kind: 'plan', id: id(3), title: 'John', agent: 'Claude', at: 2000 });
    expect(await madeBy(ME, 2001)).toBeNull();
    expect(await madeBy('agt_2', 0)).toMatchObject({ kind: 'note', title: 'Note 2', agent: 'ChatGPT' });
  });
  it('isn’t what you wrote yourself in its chat', async () => {
    const mine = note(5, 4000) as Extract<Change, { type: 'note' }>;
    await applyChanges([{ ...mine, note: { ...mine.note!, source: { ...source(ME), yours: true } } }]);
    expect(await madeBy(ME, 0)).toMatchObject({ kind: 'plan' });
  });
  it('isn’t something you’ve deleted', async () => {
    await applyChanges([{ rev: 4, type: 'plan', id: id(3), gone: true }]);
    expect(await madeBy(ME, 0)).toMatchObject({ kind: 'note', title: 'Note 1' });
  });
});
