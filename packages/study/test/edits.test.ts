/** Changes agents make to what's there: worked out, made on each device, kept the same between them, and taken back. */
import { textMark, type Change, type EditOp, type EditWas, type StudyEdit, type SyncRecord } from '@bible-cli/api-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { idFrom, noteAfter, paint, planAfter, unpaint, whereOf, type Lit } from '../src/edits.ts';
import { nodeHost } from '../src/node.ts';

type Study = typeof import('../src/index.ts');
/** A device of its own: the package keeps one database, so each gets its own copy of the package. */
async function device(): Promise<Study> {
  vi.resetModules();
  const s = await import('../src/index.ts');
  s.setHost(nodeHost(':memory:'));
  return s;
}
const claude = { kind: 'agent', agent_id: 'agt_1', display_name: 'Claude' } as const;
const J = 43015000; // John 15
let n = 0;
let s: Study;
beforeEach(async () => {
  s = await device();
});
const EDIT = '01KDAAAAAAAAAAAAAAAAAAAA';
/** A change as the gateway sends it, from a moment after everything so far. */
const change = (op: EditOp, was: EditWas, more: Partial<StudyEdit> = {}): Change & { edit: StudyEdit } => {
  const id = `edt_${EDIT}${String(++n).padStart(2, '0')}`;
  return { rev: n, type: 'edit', id, gone: false, edit: { id, source: claude, created_at: Date.now(), upto: Date.now() + 1000, title: 'Changed it', op, was, ...more } };
};
const lit = (id: string, start: number, end: number, color: Lit['color'], updated_at = 1): Lit => ({ id, start: J + start, end: J + end, color, tags: [], updated_at });
const at = (start: number, end: number, color: Lit['color'] | null) => ({ start: J + start, end: J + end, color });
/** What color each verse shows here. */
const colors = async (d: Study) => Object.fromEntries((await d.highlightsInRange(J, J + 176)).sort((a, b) => a.updated_at - b.updated_at).flatMap((h) => Array.from({ length: h.verse_end - h.verse_start + 1 }, (_, i) => [h.verse_start - J + i, h.color_key])));
const highlight = (cells: ReturnType<typeof at>[], more: Partial<Extract<EditOp, { do: 'highlight' }>> = {}): EditOp => ({ do: 'highlight', at: cells, made: [], over: [], ...more });

describe('painting verses', () => {
  it('splits what was there, and says what each verse had', () => {
    const p = paint([lit('a', 1, 8, 'rose'), lit('b', 9, 9, 'sky')], [at(4, 5, 'amber'), at(9, 9, null)], EDIT);
    expect(p.drop).toEqual(['a', 'b']);
    expect(p.make.map((h) => [h.start - J, h.end - J, h.color])).toEqual([[1, 3, 'rose'], [4, 5, 'amber'], [6, 8, 'rose']]);
    expect(p.was).toEqual([at(4, 5, 'rose'), at(9, 9, 'sky')]);
  });
  it('gives the same ids wherever it’s worked out, all of them real ones', () => {
    const ids = [1, 2].map(() => paint([lit(Math.random().toString(), 1, 8, 'rose')], [at(4, 5, 'amber')], `edt_${EDIT}ZZ`).make.map((h) => h.id));
    expect(ids[0]).toEqual(ids[1]);
    expect(new Set(ids[0]).size).toBe(3);
    for (const id of ids[0]!) expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(idFrom(`${EDIT}01`, 1)).not.toBe(idFrom(`${EDIT}02`, 1));
  });
  it('leaves alone what already has that color, and what you’ve done since', () => {
    expect(paint([lit('a', 4, 5, 'amber')], [at(4, 5, 'amber')], EDIT)).toEqual({ drop: [], make: [], was: [] });
    const p = paint([lit('a', 4, 4, 'sky', 50), lit('b', 5, 5, 'sky', 10)], [at(4, 5, 'amber')], EDIT, 50);
    expect([p.drop, p.was]).toEqual([['b'], [at(5, 5, 'sky')]]);
  });
  it('takes the later of two that overlap, as the page does', () => {
    const p = paint([lit('a', 1, 4, 'rose', 1), lit('b', 3, 6, 'sky', 2)], [at(4, 4, null)], EDIT);
    expect(p.make.map((h) => [h.start - J, h.end - J, h.color])).toEqual([[1, 2, 'rose'], [3, 3, 'sky'], [5, 6, 'sky']]);
  });
  it('won’t color past a chapter', () => {
    expect(paint([], [{ start: J + 1, end: 43016003, color: 'amber' }, { start: J + 1, end: J + 999, color: 'amber' }], EDIT).make).toEqual([]);
  });
  it('is taken back only where it still shows', () => {
    // 4 was recolored since
    expect(unpaint([lit('a', 4, 4, 'lilac'), lit('b', 5, 6, 'amber')], [at(4, 6, 'amber')], [at(4, 5, 'rose'), at(6, 6, null)])).toEqual([at(5, 5, 'rose'), at(6, 6, null)]);
  });
});

describe('working out the rest', () => {
  const note = { title: null, body_md: 'Abide.', type: 'journal' as const, anchors: [], answered_on: null, answer: null, prayed: [] };
  it('adds under whatever is there, and rewrites only what the agent read', () => {
    expect(noteAfter(note, { do: 'note', id: 'x', add: ' More. ', set: {} })!.body_md).toBe('Abide.\n\nMore.');
    expect(noteAfter(note, { do: 'note', id: 'x', of: textMark('Abide.'), set: { body_md: 'Remain.', title: 'Vine' } })).toEqual({ ...note, title: 'Vine', body_md: 'Remain.' });
    expect(noteAfter(note, { do: 'note', id: 'x', of: textMark('Abide'), set: { body_md: 'Remain.' } })).toBeNull();
    const plan = { cursor: 3, pace: 1, name: 'John', start_date: '2026-01-01' };
    expect(planAfter(plan, { do: 'plan', id: 'x', from: 2, set: { cursor: 3 } })).toBeNull();
    expect(planAfter(plan, { do: 'plan', id: 'x', set: { name: 'Mark' } })).toEqual({ ...plan, name: 'Mark' });
  });
  it('knows where a change shows', () => {
    expect(whereOf(highlight([at(9, 9, null), at(4, 5, 'amber')]))).toEqual({ to: 'verses', start: J + 4, end: J + 5 });
    expect(whereOf({ do: 'restore', items: [{ kind: 'plan', id: 'p' }] })).toEqual({ to: 'plan', id: 'p' });
    expect(whereOf({ do: 'delete', items: [{ kind: 'plan', id: 'p' }] })).toEqual({ to: 'deleted' });
  });
});

describe('a change made on this device', () => {
  const write = (body_md: string, more = {}) => s.saveNote({ body_md, type: 'journal', anchors: [], agent_visible: true, ...more });
  const soon = () => vi.setSystemTime(Date.now() + 5000);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    return () => vi.useRealTimers();
  });

  it('highlights, says so, happens once, and can be undone', async () => {
    await s.setHighlight([J + 4, J + 5, J + 6], 'rose');
    const c = change(highlight([at(4, 5, 'amber')]), { do: 'highlight', at: [at(4, 5, 'rose')] }, { title: 'Highlighted John 15:4–5' });
    expect(await s.applyChanges([c])).toEqual([{ kind: 'edit', id: c.id, title: 'Highlighted John 15:4–5', agent: 'Claude', at: c.edit.created_at, where: { to: 'verses', start: J + 4, end: J + 5 } }]);
    expect(await colors(s)).toEqual({ 4: 'amber', 5: 'amber', 6: 'rose' });
    expect(await s.applyChanges([c])).toEqual([]);
    expect(await s.editsHere('agt_1')).toMatchObject([{ id: c.id, undone: false, title: 'Highlighted John 15:4–5' }]);
    expect(await s.editsHere('agt_2')).toEqual([]);
    soon();
    // one verse recolored since stays how you left it
    await s.setHighlight([J + 5], 'sky');
    expect(await s.undoEdit(c.id)).toBe(true);
    expect(await colors(s)).toEqual({ 4: 'rose', 5: 'sky', 6: 'rose' });
    expect(await s.undoEdit(c.id)).toBe(false);
    expect(await s.editsHere()).toMatchObject([{ undone: true }]);
  });

  it('rewrites a note, keeps how it was, and gives it back', async () => {
    const id = await write('Abide.', { title: 'Vine' });
    const c = change({ do: 'note', id, of: textMark('Abide.'), set: { body_md: 'Remain.', type: 'observation' } }, { do: 'note', set: { body_md: 'Abide.', type: 'journal' } });
    await s.applyChanges([c]);
    expect(await s.getNote(id)).toMatchObject({ title: 'Vine', body_md: 'Remain.', type: 'observation', earlier: { title: 'Vine', body_md: 'Abide.', by: 'Claude' } });
    soon();
    const { title, anchors } = (await s.getNote(id))!;
    await s.saveNote({ id, title, body_md: 'Remain.', type: 'prayer', anchors, agent_visible: true });
    // the kind is yours by now, and the words are still the agent's
    expect(await s.undoEdit(c.id)).toBe(true);
    expect(await s.getNote(id)).toMatchObject({ body_md: 'Abide.', type: 'prayer', earlier: null });
  });

  it('leaves words the agent never saw, and sends them up again', async () => {
    await s.kvSet('studySince', Date.now() - 1);
    const id = await write('Abide. And mine.');
    const hidden = await write('Mine alone.', { agent_visible: false });
    const c = change({ do: 'note', id, of: textMark('Abide.'), set: { body_md: 'Remain.' } }, { do: 'note', set: { body_md: 'Abide.' } });
    const h = change({ do: 'note', id: hidden, add: 'More.', set: {} }, { do: 'note', set: { body_md: 'Mine alone.' } });
    expect(await s.applyChanges([c, h])).toEqual([]);
    expect((await s.getNote(id))!.body_md).toBe('Abide. And mine.');
    expect((await s.getNote(hidden))!.body_md).toBe('Mine alone.');
    expect(await s.editsHere()).toEqual([]);
    vi.setSystemTime(c.edit.upto + 60_000);
    const up = await s.collectStudy((await s.kvGet<number>('studySince'))!);
    // later than the gateway's own copy of the change, so it stands there too
    expect(up.find((r) => r.id === id)).toMatchObject({ updated_at: c.edit.upto + 1, data: { body_md: 'Abide. And mine.' } });
    expect(up.find((r) => r.id === hidden)).toMatchObject({ data: null });
  });

  it('adds to a note you’ve written in since', async () => {
    const id = await write('Abide. And mine.');
    const c = change({ do: 'note', id, add: 'More.', set: {} }, { do: 'note', set: { body_md: 'Abide.' } });
    await s.applyChanges([c]);
    expect((await s.getNote(id))!.body_md).toBe('Abide. And mine.\n\nMore.');
    soon();
    expect(await s.undoEdit(c.id)).toBe(true);
    expect((await s.getNote(id))!.body_md).toBe('Abide. And mine.');
  });

  it('marks a plan’s day read, unless you’ve read on', async () => {
    const plan = () => s.createPlan({ name: 'John', scope: 'John 1-6', pace: 2, start_date: '2026-12-01' });
    const [a, b] = [await plan(), await plan()];
    await s.advancePlan(b, 2);
    const go = (id: string) => change({ do: 'plan', id, from: 0, set: { cursor: 2 } }, { do: 'plan', set: { cursor: 0 } });
    const [x, y] = [go(a), go(b)];
    await s.applyChanges([x, y]);
    expect((await s.getPlan(a))!.cursor).toBe(2);
    expect(await s.lastPlanDone()).toMatchObject({ plan: a, from: 0, to: 2 });
    // it had been read here already, and the gateway hadn't heard
    expect((await s.getPlan(b))!.cursor).toBe(2);
    soon();
    expect(await s.undoEdit(x.id)).toBe(true);
    expect((await s.getPlan(a))!.cursor).toBe(0);
    const over = change({ do: 'plan', id: a, from: 0, set: { cursor: 99, pace: 3 } }, { do: 'plan', set: { cursor: 0, pace: 2 } });
    await s.applyChanges([over]);
    expect(await s.getPlan(a)).toMatchObject({ cursor: 6, pace: 3 });
  });

  it('edits a question, names a color and marks a report', async () => {
    const q = await s.createQuestion({ text: 'Who is the vine', anchors: [] });
    const r = { rev: ++n, type: 'research', id: '01KDAAAAAAAAAAAAAAAAAAAAAR', gone: false, research: { id: '01KDAAAAAAAAAAAAAAAAAAAAAR', source: claude, created_at: Date.now() - 9, title: 'Abide', summary: null, body_md: 'One. Two.', anchors: [], tags: [], method: null, conversation_url: null, question_id: null } } as Change;
    const edits = [
      change({ do: 'question', id: q, of: textMark('Who is the vine'), set: { text: 'Who is the vine?', anchors: [{ start: J + 1, end: J + 1 }] } }, { do: 'question', set: { text: 'Who is the vine', anchors: [] } }),
      change({ do: 'name_color', color: 'rose', label: 'Do this' }, { do: 'name_color', label: 'Command' }),
      change({ do: 'mark', research_id: r.id, at: [{ quote: 'One.', color: 'sky' }] }, { do: 'mark', at: [{ quote: 'One.', color: null }] }),
    ];
    expect((await s.applyChanges([r, ...edits])).map((a) => a.kind)).toEqual(['research', 'edit', 'edit', 'edit']);
    expect(await s.getQuestion(q)).toMatchObject({ text: 'Who is the vine?', anchors: [{ start: J + 1, end: J + 1 }] });
    expect((await s.colorLegend()).find((l) => l.key === 'rose')!.label).toBe('Do this');
    expect(await s.marksOn(r.id)).toMatchObject([{ quote: 'One.', color_key: 'sky' }]);
    soon();
    for (const e of edits) expect(await s.undoEdit(e.id)).toBe(true);
    expect(await s.getQuestion(q)).toMatchObject({ text: 'Who is the vine', anchors: [] });
    expect((await s.colorLegend()).find((l) => l.key === 'rose')!.label).toBe('Command');
    expect(await s.marksOn(r.id)).toEqual([]);
  });

  it('deletes what it was asked to, which can be put back one by one or all at once', async () => {
    const [a, b, c] = [await write('One'), await write('Two'), await write('Three, and more')];
    const p = await s.createPlan({ name: 'John', scope: 'John 1-3', pace: 1, start_date: '2026-12-01' });
    const items = [{ kind: 'note', id: a, of: textMark('One') }, { kind: 'note', id: b }, { kind: 'note', id: c, of: textMark('Three') }, { kind: 'plan', id: p }] as const;
    const upto = Date.now() + 1000;
    const d = change({ do: 'delete', items: [...items] }, { do: 'items', at: { [a]: upto, [b]: upto, [c]: upto, [p]: upto } }, { title: 'Deleted 4 things' });
    expect(await s.applyChanges([d])).toMatchObject([{ where: { to: 'deleted' } }]);
    // the third says more than the agent saw
    expect((await s.listNotes()).map((x) => x.id)).toEqual([c]);
    soon();
    const bin = await s.recentlyDeleted();
    expect(bin.map((x) => [x.kind, x.title, x.by, x.left]).sort()).toEqual([['note', 'One', 'Claude', 30], ['note', 'Two', 'Claude', 30], ['plan', 'John', 'Claude', 30]]);
    expect(await s.putBackDeleted('note', a)).toBe(true);
    await s.deleteNote(a); // by you, this time
    soon();
    expect(await s.undoEdit(d.id)).toBe(true);
    expect((await s.listNotes()).map((x) => x.id).sort()).toEqual([b, c].sort());
    expect(await s.getPlan(p)).not.toBeNull();
    expect((await s.recentlyDeleted()).map((x) => [x.id, x.by])).toEqual([[a, null]]);
  });

  it('goes by what the agent undid', async () => {
    const id = await write('Abide.');
    const c = change({ do: 'note', id, add: 'More.', set: {} }, { do: 'note', set: { body_md: 'Abide.' } });
    await s.applyChanges([c]);
    soon();
    const back = change({ do: 'note', id, of: textMark('Abide.\n\nMore.'), set: { body_md: 'Abide.' } }, { do: 'note', set: { body_md: 'Abide.\n\nMore.' } }, { undoes: c.id });
    expect(await s.applyChanges([back])).toMatchObject([{ kind: 'edit', undid: true }]);
    expect(await s.getNote(id)).toMatchObject({ body_md: 'Abide.', earlier: null });
    expect(await s.editsHere()).toMatchObject([{ id: c.id, undone: true }]);
  });

  it('is in no backup, and goes with everything else', async () => {
    const id = await write('Abide.');
    await s.applyChanges([change({ do: 'note', id, add: 'More.', set: {} }, { do: 'note', set: { body_md: 'Abide.' } })]);
    expect(Object.keys(await s.exportAll())).not.toContain('edits');
    await s.deleteAllLocalData();
    expect(await s.editsHere()).toEqual([]);
  });
});

describe('what was deleted', () => {
  it('is cleared for good when you say so, with what an agent changed in it', async () => {
    const id = await s.saveNote({ body_md: 'Private words', type: 'prayer', anchors: [], agent_visible: true });
    await s.applyChanges([change({ do: 'note', id, add: 'More.', set: {} }, { do: 'note', set: { body_md: 'Private words' } })]);
    await s.deleteNote(id);
    await s.deleteForGood([{ kind: 'note', id }]);
    const db = await s.userDb();
    expect(JSON.stringify([await db.getAllAsync('SELECT * FROM notes'), await db.getAllAsync('SELECT * FROM edits')])).not.toContain('Private');
    expect(await s.recentlyDeleted()).toEqual([]);
    expect(await s.putBackDeleted('note', id)).toBe(false);
    expect((await s.collectStudy(1)).find((r) => r.id === id)).toMatchObject({ data: null, deleted: true, erased: true });
  });
  it('is no longer named among the things an agent deleted with it, which can still be undone', async () => {
    const [a, b] = [await s.createQuestion({ text: 'Private question', anchors: [] }), await s.createQuestion({ text: 'The other one', anchors: [] })];
    const both = change({ do: 'delete', items: [{ kind: 'question', id: a }, { kind: 'question', id: b }] }, { do: 'items', at: {} });
    await s.applyChanges([{ ...both, edit: { ...both.edit, title: 'Deleted “Private question” and “The other one”' } } as typeof both]);
    await s.deleteForGood([{ kind: 'question', id: a }]);
    expect(await s.editsHere()).toMatchObject([{ title: 'Deleted the question “The other one”' }]);
    expect(await s.recentlyDeleted()).toMatchObject([{ id: b, by: 'Claude' }]);
    expect(await s.undoEdit((await s.editsHere())[0]!.id)).toBe(true);
    expect([await s.getQuestion(a), (await s.getQuestion(b))?.text]).toEqual([null, 'The other one']);
    await s.deleteQuestion(b);
    await s.deleteForGood([{ kind: 'question', id: b }]);
    expect(await s.editsHere()).toEqual([]);
  });
  it('is cleared by itself after 30 days, and what isn’t deleted never is', async () => {
    const [a, b] = [await s.createQuestion({ text: 'Old', anchors: [] }), await s.createQuestion({ text: 'Still here', anchors: [] })];
    await s.deleteQuestion(a);
    expect((await s.recentlyDeleted(Date.now() + 29.5 * 86_400_000)).map((x) => x.left)).toEqual([1]);
    await s.clearOldDeleted(Date.now() + 31 * 86_400_000);
    expect(await s.recentlyDeleted()).toEqual([]);
    expect(await s.getQuestion(b)).toMatchObject({ text: 'Still here' });
  });
});

describe('two devices', () => {
  /** A gateway that only keeps boxes, as the real one does. */
  function gateway() {
    const boxes: Array<SyncRecord & { rev: number }> = [];
    let rev = 0;
    return async ({ after, records }: { after: number; records: SyncRecord[] }) => {
      const out = boxes.filter((b) => b.rev > after);
      for (const r of records) {
        const had = boxes.findIndex((b) => b.k === r.k);
        if (had >= 0 && boxes[had]!.at > r.at) continue;
        if (had >= 0) boxes.splice(had, 1);
        boxes.push({ ...r, rev: ++rev });
      }
      return { epoch: 'e', rev, records: out, more: false, now: Date.now() + 3000 } as never;
    };
  }
  const live = async (d: Study) => (await d.allHighlights()).map((h) => [h.id, h.verse_start, h.verse_end, h.color_key]).sort();
  async function pair() {
    const [a, b] = [await device(), await device()];
    const wire = gateway() as never;
    const key = a.newKey();
    const step = (d: Study) => d.syncNow(key, wire);
    return { a, b, step, settle: async () => { for (const d of [a, b, a, b]) await step(d); } };
  }

  it('come to the same highlights, whichever hears of it first', async () => {
    const { a, b, settle, step } = await pair();
    await a.setHighlight([J + 4, J + 5, J + 6], 'rose');
    await settle();
    const c = change(highlight([at(5, 5, 'amber')]), { do: 'highlight', at: [at(5, 5, 'rose')] });
    await a.applyChanges([c]);
    await step(a);
    // it has the result from the other one before it hears of the change
    await step(b);
    expect(await b.applyChanges([c])).toHaveLength(1);
    await settle();
    expect(await live(a)).toEqual(await live(b));
    expect(await colors(b)).toEqual({ 4: 'rose', 5: 'amber', 6: 'rose' });
    // and either one can undo it for both
    await b.undoEdit(c.id);
    await settle();
    expect(await colors(a)).toEqual({ 4: 'rose', 5: 'rose', 6: 'rose' });
    expect(await live(a)).toEqual(await live(b));
  });

  it('keep what one of them never heard was there', async () => {
    const { a, b, settle } = await pair();
    await settle();
    await b.setHighlight([J + 4, J + 5, J + 6], 'rose');
    const [h] = await b.allHighlights();
    // the first hasn't had it yet, and is the first to hear of the change
    const over = [{ id: h!.id, start: J + 4, end: J + 6, color: 'rose' as const, tags: [] }];
    const id = `edt_${EDIT}QQ`;
    const made = [4, 5, 6].map((v) => idFrom(id, J + v));
    const c = change(highlight([at(5, 5, 'amber')], { over, made }), { do: 'highlight', at: [at(5, 5, 'rose')] }, { id });
    await a.applyChanges([c]);
    await b.applyChanges([c]);
    await settle();
    expect(await colors(a)).toEqual({ 4: 'rose', 5: 'amber', 6: 'rose' });
    expect(await live(a)).toEqual(await live(b));
  });

  it('don’t bring back a highlight you’ve taken off since, on one that hears of it all at once', async () => {
    const { a, b, step } = await pair();
    const id = `edt_${EDIT}RR`;
    const c = change(highlight([at(5, 5, 'amber')], { made: [idFrom(id, J + 5)] }), { do: 'highlight', at: [at(5, 5, null)] }, { id, upto: Date.now() - 5000 });
    await a.applyChanges([c]);
    await a.setHighlight([J + 5], null);
    await step(a);
    await b.takeChanges([c], () => step(b));
    expect(await colors(b)).toEqual({});
  });

  it('let what you did since stand, on both', async () => {
    const { a, b, settle } = await pair();
    await settle();
    const c = change(highlight([at(5, 5, 'amber')]), { do: 'highlight', at: [at(5, 5, null)] }, { upto: Date.now() - 5000 });
    (c.edit.op as Extract<EditOp, { do: 'highlight' }>).made = [idFrom(c.id, J + 5)];
    await a.setHighlight([J + 5], 'sky');
    await b.applyChanges([c]);
    await a.applyChanges([c]);
    await settle();
    expect(await colors(b)).toEqual({ 5: 'sky' });
    expect(await live(a)).toEqual(await live(b));
  });

  it('both have words one of them hadn’t sent, with what was added under them', async () => {
    const { a, b, settle } = await pair();
    const id = await a.saveNote({ body_md: 'Abide.', type: 'journal', anchors: [], agent_visible: true });
    await settle();
    await a.saveNote({ id, body_md: 'Abide. And mine.', type: 'journal', anchors: [], agent_visible: true });
    const c = change({ do: 'note', id, add: 'More.', set: {} }, { do: 'note', set: { body_md: 'Abide.' } });
    await b.applyChanges([c]);
    await a.applyChanges([c]);
    await settle();
    for (const d of [a, b]) expect((await d.getNote(id))!.body_md).toBe('Abide. And mine.\n\nMore.');
  });

  it('both lose what’s deleted for good, and both have back what’s put back', async () => {
    const { a, b, settle } = await pair();
    const keep = await a.saveNote({ body_md: 'Keep me', type: 'journal', anchors: [], agent_visible: true });
    const lose = await a.saveNote({ body_md: 'Lose me', type: 'journal', anchors: [], agent_visible: true });
    await settle();
    await a.deleteNote(keep);
    await a.deleteNote(lose);
    await settle();
    expect((await b.recentlyDeleted()).map((x) => x.title).sort()).toEqual(['Keep me', 'Lose me']);
    await b.putBackDeleted('note', keep);
    await b.deleteForGood([{ kind: 'note', id: lose }]);
    await settle();
    expect((await a.listNotes()).map((x) => x.body_md)).toEqual(['Keep me']);
    expect(await a.recentlyDeleted()).toEqual([]);
    expect(JSON.stringify(await (await a.userDb()).getAllAsync('SELECT * FROM notes'))).not.toContain('Lose me');
  });
});

describe('something an agent made, deleted by an agent', () => {
  const note = (gone: boolean, more: object = {}): Change => ({ rev: 1, type: 'note', id: 'N1', gone, ...(gone ? {} : { note: { id: 'N1', title: 'Vine', body_md: 'Abide.', type: 'journal', anchors: [], source: claude, created_at: 1000 } }), ...more }) as Change;
  const deleted = (upto: number) => change({ do: 'delete', items: [{ kind: 'note', id: 'N1', of: textMark('Abide.') }] }, { do: 'items', at: { N1: upto } }, { upto, created_at: upto });

  it('is dated when it went, and comes back with a put back', async () => {
    await s.applyChanges([note(false)]);
    await s.applyChanges([deleted(5000), note(true, { at: 5000 })]);
    expect((await s.recentlyDeleted()).map((d) => d.id)).toEqual([]);
    const upto = Date.now() - 1000;
    await s.putBackDeleted('note', 'N1');
    expect(await s.getNote('N1')).not.toBeNull();
    // you've had it back since, so hearing the same thing again changes nothing
    await s.applyChanges([note(true, { at: upto })]);
    expect(await s.getNote('N1')).not.toBeNull();
  });
  it.each([['change first', false], ['change last', true]])('stays when you’ve written in it since, with the %s', async (_order, last) => {
    await s.applyChanges([note(false)]);
    await s.saveNote({ id: 'N1', title: 'Vine', body_md: 'Abide. And mine.', type: 'journal', anchors: [], agent_visible: true });
    const upto = Date.now() + 1000;
    const news = [deleted(upto), note(true, { at: upto })];
    await s.takeChanges(last ? news.reverse() : news, async () => undefined);
    expect((await s.getNote('N1'))!.body_md).toBe('Abide. And mine.');
  });
});

describe('what has gone up to the gateway', () => {
  it('isn’t counted as sent when an agent changed something further back while it was going', async () => {
    await s.kvSet('studySince', 100);
    await s.sentUpTo('studySince', 100, 200);
    expect(await s.kvGet('studySince')).toBe(200);
    await s.sentUpTo('studySince', 100, 300);
    expect(await s.kvGet('studySince')).toBe(200);
    await s.kvSet('studySince', null);
    await s.sentUpTo('studySince', null, 400);
    expect(await s.kvGet('studySince')).toBe(400);
    await s.sentUpTo('takedownsSince', null, 5);
    expect(await s.kvGet('takedownsSince')).toBe(5);
  });
});
