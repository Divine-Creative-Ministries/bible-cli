/** Prayers: the days you prayed one, when it was answered, the same on all your devices, and what agents see and do with them. */
import type { Change, EditOp, EditWas, StudyEdit, SyncRecord } from '@bible-cli/api-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nodeHost } from '../src/node.ts';

type Study = typeof import('../src/index.ts');
async function device(): Promise<Study> {
  vi.resetModules();
  const s = await import('../src/index.ts');
  s.setHost(nodeHost(':memory:'));
  return s;
}
let s: Study;
beforeEach(async () => {
  s = await device();
});
afterEach(() => void vi.useRealTimers());

const pray = (d: Study, body_md = 'For Rosa’s visa', more: object = {}) => d.saveNote({ body_md, type: 'prayer', anchors: [], agent_visible: true, ...more });
const days = async (d: Study, id: string) => (await d.getNote(id))?.prayed;
const [D3, D5, D9] = ['2026-12-03', '2026-12-05', '2026-12-09'];

describe('a prayer', () => {
  it('keeps the days you prayed it, each of them once', async () => {
    const [id, other] = [await pray(s), await pray(s, 'For rain')];
    expect(await s.getNote(id)).toMatchObject({ prayed: [], answered_on: null, answer: null });
    for (const d of [D9, D3, D3]) await s.setPrayed(id, d, true);
    expect(await days(s, id)).toEqual([D3, D9]);
    await s.setPrayed(id, D9, false);
    await s.setPrayed(id, D5, false);
    expect(await days(s, id)).toEqual([D3]);
    await s.setPrayed(id, D9, true);
    expect(await days(s, id)).toEqual([D3, D9]);
    expect((await s.listNotes()).map((n) => [n.id, n.prayed]).sort()).toEqual([[id, [D3, D9]], [other, []]].sort());
  });

  it('is answered on a day, with what happened, and not after all', async () => {
    const id = await pray(s);
    const written = (await s.getNote(id))!.written_at;
    await s.setAnswered(id, { on: D9, how: '  It came through.  ' });
    expect(await s.getNote(id)).toMatchObject({ answered_on: D9, answer: 'It came through.', body_md: 'For Rosa’s visa', written_at: written });
    // changing its words leaves that as it is
    await s.saveNote({ id, body_md: 'For Rosa', type: 'prayer', anchors: [], agent_visible: true });
    expect(await s.getNote(id)).toMatchObject({ body_md: 'For Rosa', answered_on: D9, answer: 'It came through.' });
    await s.setAnswered(id, { on: D5, how: ' ' });
    expect(await s.getNote(id)).toMatchObject({ answered_on: D5, answer: null });
    await s.setAnswered(id, null);
    expect(await s.getNote(id)).toMatchObject({ answered_on: null, answer: null });
  });

  it('says none of that about a note that isn’t one', async () => {
    const id = await s.saveNote({ body_md: 'A note', type: 'journal', anchors: [], agent_visible: true });
    expect(await s.getNote(id)).not.toHaveProperty('prayed');
    expect(await s.getNote(id)).not.toHaveProperty('answered_on');
  });

  it('is in a backup with its days, and its days go when it’s deleted for good', async () => {
    const id = await pray(s);
    await s.setPrayed(id, D3, true);
    await s.setAnswered(id, { on: D9, how: 'Yes' });
    expect(await s.exportAll()).toMatchObject({ notes: [{ answered_on: D9, answer: 'Yes' }], days_prayed: [{ note_id: id, day: D3 }] });
    await s.deleteNote(id);
    await s.putBackDeleted('note', id);
    expect(await s.getNote(id)).toMatchObject({ prayed: [D3], answered_on: D9, answer: 'Yes' });
    await s.deleteNote(id);
    await s.deleteForGood([{ kind: 'note', id }]);
    const db = await s.userDb();
    expect(await db.getAllAsync('SELECT answered_on, answer FROM notes')).toEqual([{ answered_on: null, answer: null }]);
    expect(await db.getAllAsync('SELECT * FROM prayed WHERE deleted_at IS NULL')).toEqual([]);
  });
});

describe('what a page says', () => {
  it('about the days you prayed', () => {
    expect(s.prayedLine([], D9)).toBeNull();
    expect(s.prayedLine(undefined, D9)).toBeNull();
    expect(s.prayedLine([D9], D9)).toBe('Prayed today');
    expect(s.prayedLine(['2026-12-08'], D9)).toBe('Prayed yesterday');
    expect(s.prayedLine([D3], D9)).toBe('Prayed on December 3');
    expect(s.prayedLine([D3, D5, D9], D9)).toBe('Prayed 3 times since December 3');
    expect(s.prayedLine(['2025-12-31', D5], D9)).toBe('Prayed 2 times since December 31, 2025');
    expect(s.prayedMonths([D3, D9, '2025-12-30', '2026-11-08', D5], D9)).toEqual([{ month: 'December', days: [3, 5, 9] }, { month: 'November', days: [8] }, { month: 'December 2025', days: [30] }]);
    // the day before, whatever month or year that's in
    expect(s.onDay('2026-12-31', '2027-01-01')).toBe('yesterday');
    expect(s.onDay('2028-02-29', '2028-03-01')).toBe('yesterday');
    expect(s.answeredLine(D5, D9)).toBe('Answered on December 5');
  });

  it('keeps what you’re praying for in one order, and what was answered by the day it was', () => {
    const p = (id: string, created_at: number, answered_on: string | null = null, type: 'prayer' | 'journal' = 'prayer') => ({ id, created_at, answered_on, type, prayed: [] });
    const { open, answered } = s.prayersIn([p('a', 1), p('b', 3), p('c', 2, D3), p('d', 1, D9), p('e', 9, D3), p('f', 9, null, 'journal')]);
    expect(open.map((n) => n.id)).toEqual(['b', 'a']);
    expect(answered.map((n) => n.id)).toEqual(['d', 'e', 'c']);
  });
});

describe('two devices', () => {
  function gateway() {
    const boxes: Array<SyncRecord & { rev: number }> = [];
    let rev = 0;
    return async ({ after, records }: { after: number; records: SyncRecord[] }) => {
      const out = boxes.filter((b) => b.rev > after);
      for (const r of records) {
        const had = boxes.findIndex((b) => b.k === r.k);
        if (had >= 0 && boxes[had]!.at >= r.at) continue;
        if (had >= 0) boxes.splice(had, 1);
        boxes.push({ ...r, rev: ++rev });
      }
      return { epoch: 'e', rev, records: out, more: false, now: Date.now() + 3000 } as never;
    };
  }
  async function pair() {
    const [a, b] = [await device(), await device()];
    const wire = gateway() as never;
    const key = a.newKey();
    return { a, b, key, settle: async () => { for (const d of [a, b, a, b]) await d.syncNow(key, wire); } };
  }

  it('that each marked a day while they were apart both keep both, and what was written', async () => {
    const { a, b, settle } = await pair();
    const id = await pray(a);
    await settle();
    await a.setPrayed(id, D3, true);
    await a.setPrayed(id, D9, true);
    await b.setPrayed(id, D5, true);
    await b.setPrayed(id, D9, true);
    await b.saveNote({ id, body_md: 'For Rosa and her visa', type: 'prayer', anchors: [], agent_visible: true });
    await settle();
    for (const d of [a, b]) expect(await d.getNote(id)).toMatchObject({ body_md: 'For Rosa and her visa', prayed: [D3, D5, D9] });
    vi.setSystemTime(Date.now() + 1000);
    await b.setPrayed(id, D9, false);
    await b.setAnswered(id, { on: D9, how: 'It came.' });
    await settle();
    for (const d of [a, b]) expect(await d.getNote(id)).toMatchObject({ prayed: [D3, D5], answered_on: D9, answer: 'It came.' });
  });

  /** What a version from before there was any of this sends when a prayer is changed there. */
  const old = (d: Study, key: string, note: string, at: number, body_md: string): SyncRecord => ({ k: `note/${note}`, at, box: d.lock(key, `note/${note}`, at, { title: null, body_md, type: 'prayer', anchors: '[]', agent_visible: 1, source: '{"kind":"user"}', created_at: 5, folder_id: null }) });

  it('keep an answered prayer answered when an older version changes it, and say so to the others', async () => {
    const key = s.newKey();
    const id = await pray(s);
    await s.setAnswered(id, { on: D9, how: 'It came.' });
    const later = Date.now() + 5000;
    await s.applySync(key, [old(s, key, id, later, 'Changed there')], later);
    expect(await s.getNote(id)).toMatchObject({ body_md: 'Changed there', answered_on: D9, answer: 'It came.' });
    const other = await device();
    await other.applySync(key, [old(s, key, id, later, 'Changed there')], later);
    await other.applySync(key, await s.collectSync(key), later + 1000);
    expect(await other.getNote(id)).toMatchObject({ body_md: 'Changed there', answered_on: D9, answer: 'It came.' });
  });

  it('keep it answered when it was changed here by an older version, before this one read of any answer', async () => {
    const key = s.newKey();
    const id = await pray(s);
    await s.setAnswered(id, { on: D9, how: 'It came.' });
    const there = await s.collectSync(key);
    const other = await device();
    const later = Date.now() + 5000;
    await other.applySync(key, [old(s, key, id, later, 'Changed here')], later);
    await other.applySync(key, there, later + 1000, true);
    expect(await other.getNote(id)).toMatchObject({ body_md: 'Changed here', answered_on: D9, answer: 'It came.' });
  });

  it('refuse a day there isn’t', async () => {
    const key = s.newKey();
    const id = await pray(s);
    const box = (k: string, data: object): SyncRecord => ({ k, at: 9, box: s.lock(key, k, 9, { created_at: 5, ...data }) });
    const day = (n: number, data: object) => box(`prayed/01KDAAAAAAAAAAAAAAAAAAAAA${n}`, data);
    await s.applySync(key, [day(1, { note_id: id, day: '2026-02-30' }), day(2, { note_id: 'nonsense', day: D3 }), day(3, { note_id: id, day: 'Tuesday' }), day(4, { note_id: id, day: D3 })]);
    expect(await days(s, id)).toEqual([D3]);
  });
});

describe('what agents get', () => {
  const sent = async (id: string, since: number | null = null) => (await s.collectStudy(since)).find((r) => r.id === id);

  it('is the days and the answer, for a prayer they may read', async () => {
    const id = await pray(s);
    expect((await sent(id))!.data).toMatchObject({ answered_on: null, answer: null, prayed: [] });
    await s.setPrayed(id, D3, true);
    await s.setAnswered(id, { on: D9, how: 'It came.' });
    expect((await sent(id))!.data).toMatchObject({ answered_on: D9, answer: 'It came.', prayed: [D3] });
    const plain = await s.saveNote({ body_md: 'A note', type: 'journal', anchors: [], agent_visible: true });
    expect((await sent(plain))!.data).not.toHaveProperty('prayed');
  });

  it('is sent again when all you did was mark a day, dated then', async () => {
    const now = new Date(2026, 11, 9, 9).getTime();
    vi.useFakeTimers({ now });
    const id = await pray(s);
    vi.setSystemTime(now + 5000);
    await s.setPrayed(id, D9, true);
    expect(await sent(id, now + 1000)).toMatchObject({ updated_at: now + 5000, data: { prayed: [D9] } });
    expect(await sent(id, now + 6000)).toBeUndefined();
    // so hiding it, on a device whose clock runs behind, isn't taken for something older
    vi.setSystemTime(now + 2000);
    await s.setNoteVisible(id, false);
    expect(await sent(id, now + 1000)).toEqual({ type: 'note', id, updated_at: now + 5000, data: null });
  });

  it('is nothing of a prayer you’ve hidden, whatever you mark on it', async () => {
    const id = await pray(s, 'A private prayer', { agent_visible: false });
    await s.setPrayed(id, D3, true);
    await s.setAnswered(id, { on: D9, how: 'A private answer' });
    for (const since of [null, 0]) {
      const all = JSON.stringify(await s.collectStudy(since));
      for (const word of ['private', D3, D9]) expect(all).not.toContain(word);
    }
  });
});

describe('what agents change', () => {
  let id: string;
  const agent = { kind: 'agent', agent_id: 'agt_1', display_name: 'Claude' } as const;
  const T = new Date(2026, 11, 9, 9).getTime();
  let n = 0;
  type NoteOp = Extract<EditOp, { do: 'note' }>;
  const change = (set: NoteOp['set'], was: Extract<EditWas, { do: 'note' }>['set'], more: Partial<StudyEdit> = {}): Change & { edit: StudyEdit } => {
    const edit: StudyEdit = { id: `01KDCHANGE0000000000000${String(++n).padStart(3, '0')}`, source: agent, created_at: T + 1000, upto: T + 1000, title: 'Marked it', op: { do: 'note', id, set }, was: { do: 'note', set: was }, ...more };
    return { rev: n, type: 'edit', id: edit.id, gone: false, edit };
  };
  beforeEach(async () => {
    vi.useFakeTimers({ now: T });
    id = await pray(s);
    await s.setPrayed(id, D3, true);
    vi.setSystemTime(T + 2000);
  });

  it('marks a day or an answer, and can be undone', async () => {
    const [day, answer] = [change({ prayed: { [D5]: true } }, { prayed: { [D5]: false } }), change({ answered_on: D9, answer: 'It came.' }, { answered_on: null, answer: null })];
    expect(await s.applyChanges([day, answer])).toEqual([expect.objectContaining({ kind: 'edit', where: { to: 'note', id } }), expect.objectContaining({ kind: 'edit' })]);
    expect(await s.getNote(id)).toMatchObject({ prayed: [D3, D5], answered_on: D9, answer: 'It came.' });
    expect(await s.undoEdit(day.id)).toBe(true);
    expect(await s.undoEdit(answer.id)).toBe(true);
    expect(await s.getNote(id)).toMatchObject({ prayed: [D3], answered_on: null, answer: null });
  });

  it('keeps a day it marked when you’ve written in the prayer since, and leaves what you wrote', async () => {
    vi.setSystemTime(T + 5000);
    await s.saveNote({ id, body_md: 'For Rosa', type: 'prayer', anchors: [], agent_visible: true });
    await s.applyChanges([change({ prayed: { [D5]: true }, body_md: 'Other words' }, { prayed: { [D5]: false }, body_md: 'For Rosa’s visa' })]);
    expect(await s.getNote(id)).toMatchObject({ body_md: 'For Rosa', prayed: [D3, D5] });
  });

  it('leaves a day you’ve said something else about since', async () => {
    vi.setSystemTime(T + 5000);
    await s.setPrayed(id, D3, false);
    await s.applyChanges([change({ prayed: { [D3]: true } }, { prayed: { [D3]: false } })]);
    expect(await days(s, id)).toEqual([]);
  });

  it('stays answered when you’ve put the answer in your own words, even if the change is undone', async () => {
    const answer = change({ answered_on: D9, answer: 'It came.' }, { answered_on: null, answer: null });
    await s.applyChanges([answer]);
    vi.setSystemTime(T + 5000);
    await s.setAnswered(id, { on: D9, how: 'It came, a week early.' });
    expect(await s.undoEdit(answer.id)).toBe(false);
    expect(await s.getNote(id)).toMatchObject({ answered_on: D9, answer: 'It came, a week early.' });
  });

  it('does nothing to one you’ve hidden', async () => {
    await s.setNoteVisible(id, false);
    await s.applyChanges([change({ prayed: { [D5]: true }, answered_on: D9 }, { prayed: { [D5]: false }, answered_on: null }, { upto: T + 9000 })]);
    expect(await s.getNote(id)).toMatchObject({ prayed: [D3], answered_on: null });
  });

  it('comes with a prayer it saved, when this device hears of it late', async () => {
    const made: Change = { rev: 1, type: 'note', id: '01KDAAAAAAAAAAAAAAAAAAAAA1', gone: false, note: { id: '01KDAAAAAAAAAAAAAAAAAAAAA1', created_at: T, updated_at: T + 500, source: agent, title: null, body_md: 'For rain', type: 'prayer', anchors: [], folder: null, prayed: [D3, 'nonsense'], answered_on: D9, answer: 'It rained.' } };
    await s.applyChanges([made]);
    expect(await s.getNote(made.id)).toMatchObject({ prayed: [D3], answered_on: D9, answer: 'It rained.' });
  });
});
