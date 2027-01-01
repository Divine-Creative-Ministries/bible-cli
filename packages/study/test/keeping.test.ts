/** Nothing you wrote is lost: two devices that changed the same thing, an editor that was open while it changed, and somebody else's login on the same computer. */
import { MAX_SYNC_BOX, type SyncPush, type SyncRecord } from '@bible-cli/api-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nodeHost } from '../src/node.ts';

type Study = typeof import('../src/index.ts');
/** A device of its own: the package keeps one database, so each gets its own copy of the package. */
async function device(): Promise<Study> {
  vi.resetModules();
  const s = await import('../src/index.ts');
  s.setHost(nodeHost(':memory:'));
  return s;
}
/** What the gateway does with the records: the later one stays, and each has a place in line. */
function gateway() {
  const has = new Map<string, SyncRecord & { rev: number }>();
  let rev = 0;
  const wire = async (push: SyncPush) => {
    for (const r of push.records) {
      if (r.box.length > MAX_SYNC_BOX) throw new Error('too big');
      if ((has.get(r.k)?.at ?? -1) < r.at) has.set(r.k, { ...r, rev: ++rev });
    }
    // a device that has had everything once isn't sent what it just said
    const its = new Set(push.mine ? [] : push.records.map((r) => `${r.k}/${r.at}`));
    return { records: [...has.values()].filter((r) => r.rev > push.after && !its.has(`${r.k}/${r.at}`)).sort((a, b) => a.rev - b.rev).map(({ rev: _, ...r }) => r), rev, more: false, now: Date.now(), epoch: 'e1' };
  };
  return { has, wire };
}
let g: ReturnType<typeof gateway>;
let key: string;
let phone: Study;
let laptop: Study;
const soon = () => vi.setSystemTime(Date.now() + 5000);
const step = async (d: Study) => (await d.syncNow(key, g.wire, { start: true }), soon());
/** Until neither has anything to say to the other. */
const settled = async () => {
  for (const d of [phone, laptop, phone, laptop, phone]) await step(d);
};
const write = (d: Study, body_md: string, more = {}) => d.saveNote({ body_md, type: 'journal', anchors: [], agent_visible: true, ...more });
const words = async (d: Study) => (await d.listNotes()).map((n) => n.body_md).sort();

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
  [phone, laptop] = [await device(), await device()];
  g = gateway();
  key = phone.newKey();
  return () => vi.useRealTimers();
});

describe('a note changed on two devices at once', () => {
  let id: string;
  beforeEach(async () => {
    id = await write(phone, 'Abide.');
    await settled();
  });
  const change = async (d: Study, body_md: string) => (await write(d, body_md, { id }), soon());

  it('is kept both ways, the same on both, and they stop talking about it', async () => {
    await change(phone, 'Abide. From the phone.');
    await change(laptop, 'Abide. From the laptop.');
    await settled();
    for (const d of [phone, laptop]) expect(await words(d)).toEqual(['Abide. From the laptop.', 'Abide. From the phone.']);
    expect((await phone.listNotes()).find((n) => n.id !== id)!.title).toBe('Abide. From the phone. (other version)');
    const size = g.has.size;
    await settled();
    expect([g.has.size, await phone.collectSync(key), await laptop.collectSync(key)]).toEqual([size, [], []]);
  });
  it('is one note when the later version has all of the other', async () => {
    await change(phone, 'Abide.\n\nRemain.');
    await change(laptop, 'Abide.\n\nRemain.\n\nStay.');
    await settled();
    for (const d of [phone, laptop]) expect(await words(d)).toEqual(['Abide.\n\nRemain.\n\nStay.']);
  });
  it('is only the later one when the other was there already', async () => {
    await change(phone, 'Remain.');
    await settled();
    await change(laptop, 'Stay.');
    await settled();
    for (const d of [phone, laptop]) expect(await words(d)).toEqual(['Stay.']);
  });
  it('stays hidden from agents when it was hidden on either', async () => {
    await phone.setNoteVisible(id, false);
    soon();
    await change(laptop, 'Abide. And more.');
    await settled();
    for (const d of [phone, laptop]) expect(await d.getNote(id)).toMatchObject({ body_md: 'Abide. And more.', agent_visible: false });
  });
});

describe('a record that only one of two devices wrote in', () => {
  let id: string;
  const prayer = { type: 'prayer' as const };
  const one = (d: Study) => d.getNote(id);

  it('has what was written there, when the other only put it in a folder', async () => {
    id = await write(phone, 'Abide.');
    const folder = (await phone.addFolder('John'))!;
    await settled();
    for (const later of [phone, laptop]) {
      const sooner = later === phone ? laptop : phone;
      const body = `Abide, from the ${later === phone ? 'laptop' : 'phone'}.`;
      await sooner.saveNote({ id, title: 'The vine', body_md: body, type: 'journal', anchors: [], agent_visible: true });
      soon();
      await write(later, (await one(later))!.body_md, { id, title: (await one(later))!.title, folder: (await one(later))!.folder ? null : folder });
      soon();
      await settled();
      for (const d of [phone, laptop]) expect([await words(d), (await one(d))!.title, !!(await one(d))!.folder]).toEqual([[body], 'The vine', later === phone]);
    }
  });
  it('keeps what was taken out of it, whichever change came last', async () => {
    id = await write(phone, 'Abide.\n\nRemain.');
    const folder = (await phone.addFolder('John'))!;
    await settled();
    await write(laptop, 'Abide.\n\nRemain.', { id, folder });
    soon();
    await write(phone, 'Abide.', { id });
    soon();
    await settled();
    for (const d of [phone, laptop]) expect(await words(d)).toEqual(['Abide.']);
  });
  it('isn’t answered again when you’re still praying for it', async () => {
    id = await write(phone, 'For rain.', prayer);
    await phone.setAnswered(id, { on: '2026-12-30', how: 'It rained.' });
    const folder = (await phone.addFolder('Prayers'))!;
    await settled();
    await write(laptop, 'For rain.', { ...prayer, id, folder });
    soon();
    await phone.setAnswered(id, null);
    soon();
    await settled();
    for (const d of [phone, laptop]) expect(await one(d)).toMatchObject({ answered_on: null, answer: null });
  });
  it('has the new answer to a question, and not the one it came instead of', async () => {
    const q = await phone.createQuestion({ text: 'Who is the vine?', anchors: [] });
    await phone.answerQuestion(q, { body_md: 'Israel.', refs: [] });
    await settled();
    for (const [sooner, later] of [[phone, laptop], [laptop, phone]] as const) {
      const is = `Jesus, says the ${sooner === phone ? 'phone' : 'laptop'}.`;
      await sooner.answerQuestion(q, { body_md: is, refs: [] });
      soon();
      await later.updateQuestion(q, { text: `Who is the true vine? ${is}`, anchors: [] });
      soon();
      await settled();
      for (const d of [phone, laptop]) expect((await d.getQuestion(q))!.answer!.body_md).toBe(is);
    }
  });
  it('shows up by itself when it’s kept as another version', async () => {
    id = await write(phone, 'Abide.');
    await settled();
    await write(phone, 'Abide. From the phone.', { id });
    soon();
    await write(laptop, 'Abide. From the laptop.', { id });
    soon();
    await step(phone);
    // what's open there goes by this
    const heard: string[] = [];
    laptop.setHost({ ...nodeHost(':memory:'), changed: (topic) => void heard.push(topic) });
    await step(laptop);
    expect(await words(laptop)).toHaveLength(2);
    expect(heard).toContain('notes');
  });
});

describe('an editor that was open meanwhile', () => {
  const from = { title: null, body_md: 'Abide.', type: 'journal' as const, anchors: [], agent_visible: true };
  let id: string;
  beforeEach(async () => void ((id = await write(phone, 'Abide.')), soon()));

  it('changes only what was changed in it', async () => {
    await phone.setNoteVisible(id, false);
    soon();
    expect(await phone.keepNote({ ...from, id, body_md: 'Abide. More.', from })).toEqual({ id, other: null });
    expect(await phone.getNote(id)).toMatchObject({ body_md: 'Abide. More.', agent_visible: false });
  });
  it('keeps what was written somewhere else, as a note of its own', async () => {
    await write(phone, 'Abide. Newer.', { id });
    soon();
    expect(await phone.keepNote({ ...from, id, body_md: 'Abide. Older.', from })).toEqual({ id, other: 'Abide. Newer. (other version)' });
    expect(await words(phone)).toEqual(['Abide. Newer.', 'Abide. Older.']);
  });
  it('doesn’t take a line you took out for one that somebody wrote', async () => {
    const two = { ...from, body_md: 'Abide.\nIn me.' };
    await write(phone, two.body_md, { id, title: 'The vine' });
    soon();
    await write(phone, 'Abide.\nIn me.', { id, title: 'Vine' });
    expect(await phone.keepNote({ ...two, id, title: null, body_md: 'Abide.', from: two })).toEqual({ id, other: null });
    expect(await phone.getNote(id)).toMatchObject({ title: 'Vine', body_md: 'Abide.' });
  });
  it('puts back what was deleted meanwhile, and starts again when that was for good', async () => {
    await phone.deleteNote(id);
    expect((await phone.keepNote({ ...from, id, body_md: 'Abide. Still.', from })).id).toBe(id);
    await phone.deleteNote(id);
    await phone.deleteForGood([{ kind: 'note', id }]);
    const made = await phone.keepNote({ ...from, id, body_md: 'Abide. Still.', from });
    expect(made.id).not.toBe(id);
    expect(await words(phone)).toEqual(['Abide. Still.']);
  });
});

describe('a note that’s too long for your other devices', () => {
  it('waits here, holds nothing else up, and isn’t taken for one they have', async () => {
    const long = 'word '.repeat(MAX_SYNC_BOX / 5);
    const id = await write(phone, long);
    expect([phone.tooLongToSend({ title: null, body_md: long }), phone.tooLongToSend({ title: null, body_md: 'word '.repeat(60_000) })]).toEqual([true, false]);
    soon();
    await write(phone, 'Short.');
    await settled();
    expect(await words(laptop)).toEqual(['Short.']);
    expect(await phone.everythingSent(key)).toBe(false);
    // shorter again, it goes
    await write(phone, 'Long once.', { id });
    await settled();
    expect(await words(laptop)).toEqual(['Long once.', 'Short.']);
  });
  it('isn’t written over by an earlier version that they do have', async () => {
    const id = await write(phone, 'Begun.');
    await settled();
    const long = `Begun. ${'word '.repeat(MAX_SYNC_BOX / 5)}`;
    await write(phone, long, { id });
    soon();
    await write(laptop, 'Begun on the laptop.', { id });
    await settled();
    expect(await words(phone)).toEqual(expect.arrayContaining([long, 'Begun on the laptop.']));
  });
});

describe('what was deleted for good', () => {
  it('isn’t brought back by a device that changed it out of touch, and that keeps what it wrote', async () => {
    const id = await write(phone, 'Gone.');
    await settled();
    await phone.deleteNote(id);
    await phone.deleteForGood([{ kind: 'note', id }]);
    soon();
    await write(laptop, 'Gone. But I added this.', { id });
    await settled();
    const gone = async (d: Study) => [await words(d), (await d.recentlyDeleted()).map((t) => t.title)];
    expect(await gone(phone)).toEqual([[], []]);
    expect(await gone(laptop)).toEqual([[], ['Gone. But I added this.']]);
  });
});

describe('a question answered on two devices at once', () => {
  it('has both answers', async () => {
    const id = await phone.createQuestion({ text: 'What is abiding?', anchors: [] });
    await settled();
    await phone.answerQuestion(id, { body_md: 'Staying.', refs: [{ start: 43015004, end: 43015004 }] });
    soon();
    await laptop.answerQuestion(id, { body_md: 'Remaining.', refs: [{ start: 43015007, end: 43015007 }] });
    await settled();
    for (const d of [phone, laptop]) {
      const { answer } = (await d.getQuestion(id))!;
      expect(answer!.body_md.split('\n\n').sort()).toEqual(['Remaining.', 'Staying.']);
      expect(answer!.refs).toHaveLength(2);
    }
  });
});

describe('a highlight that two devices took apart', () => {
  const shown = async (d: Study) => (await d.allHighlights()).map((h) => [h.verse_start % 1000, h.verse_end % 1000, h.color_key]).sort((a, b) => Number(a[0]) - Number(b[0]));
  const J = 43015000;
  it('has one color on each verse, and the same on both', async () => {
    await phone.setHighlight([1, 2, 3, 4, 5, 6, 7, 8].map((v) => J + v), 'amber');
    await settled();
    await phone.setHighlight([J + 3], 'rose');
    soon();
    await laptop.setHighlight([J + 6], 'sky');
    await settled();
    for (const d of [phone, laptop]) expect(await shown(d)).toEqual([[1, 2, 'amber'], [3, 3, 'rose'], [4, 5, 'amber'], [6, 6, 'sky'], [7, 8, 'amber']]);
    expect((await phone.allHighlights()).map((h) => h.id).sort()).toEqual((await laptop.allHighlights()).map((h) => h.id).sort());
  });
});

describe('somebody else’s login on the same device', () => {
  const ruth = { name: 'ruth@example.org', key_id: 'k_ruth' };
  const boaz = { name: 'boaz@example.org', key_id: 'k_boaz' };
  /** `d` leaves one account and comes in to another, which then says which key it has. */
  const moves = async (d: Study, from: typeof ruth | null, to: typeof ruth) => {
    if (from) await d.studyLeft(from);
    await d.settleStudy({ name: to.name, key_id: null });
    await d.backAgain(to);
  };
  const J = 43015000;
  beforeEach(async () => {
    await write(phone, 'Ruth wrote this.');
    await phone.setHighlight([J + 1], 'amber');
    await phone.keepPlaceHere({ book: 43, chapter: 15, verse: 4, translation: 'BSB' });
    await phone.addTime([{ day: '2026-12-31', book: 43, read_s: 60, heard_s: 0 }]);
  });

  it('puts the study away, and brings it back with its own', async () => {
    await moves(phone, ruth, boaz);
    expect([await words(phone), await phone.allHighlights(), await phone.kvGet('placeHere')]).toEqual([[], [], undefined]);
    expect(await phone.putAwayHere()).toEqual([{ id: 'k_ruth', name: 'ruth@example.org', notes: 1, highlights: 1 }]);
    await write(phone, 'Boaz wrote this.');
    await moves(phone, boaz, ruth);
    expect(await words(phone)).toEqual(['Ruth wrote this.']);
    expect(await phone.kvGet('placeHere')).toMatchObject({ verse: 4 });
    expect((await phone.putAwayHere()).map((a) => a.name)).toEqual(['boaz@example.org']);
  });
  it('sends none of it to the other account', async () => {
    await moves(phone, ruth, boaz);
    await step(phone);
    expect([...g.has.keys()].filter((k) => !k.startsWith('legend/'))).toEqual([]);
  });
  it('knows an account by its key when it goes by another name now', async () => {
    await moves(phone, ruth, { ...ruth, name: 'ruth@example.net' });
    expect([await words(phone), await phone.putAwayHere()]).toEqual([['Ruth wrote this.'], []]);
    // and by its name when it was started again with a new key
    await moves(phone, ruth, { ...ruth, key_id: 'k_new' });
    expect(await words(phone)).toEqual(['Ruth wrote this.']);
  });
  it('takes along what was never in an account', async () => {
    await moves(phone, null, boaz);
    expect([await words(phone), await phone.putAwayHere()]).toEqual([['Ruth wrote this.'], []]);
  });
  it('joins the two when it was yours too, and the later of two versions stands', async () => {
    await moves(phone, ruth, boaz);
    await write(phone, 'Boaz wrote this.');
    await phone.addTime([{ day: '2026-12-31', book: 43, read_s: 30, heard_s: 0 }]);
    await phone.bringAlong('k_ruth');
    expect(await words(phone)).toEqual(['Boaz wrote this.', 'Ruth wrote this.']);
    expect(await phone.putAwayHere()).toEqual([]);
    const db = await phone.userDb();
    expect(await db.getFirstAsync('SELECT read_s FROM reading_time')).toEqual({ read_s: 90 });
    // it's new to that account, so all of it goes up
    expect((await phone.collectSync(key)).filter((r) => r.k.startsWith('note/'))).toHaveLength(2);
  });
  it('brings its talks, recordings and links along to the ones that are here', async () => {
    const talk = (id: string, at: number) => ({ id, title: id, agent: 'Claude', at });
    const of = async () => [(await phone.talksHere()).map((t) => t.id), (await phone.toHear()).sort(), (await phone.kvGet<Array<{ id: string }>>('recentShares'))?.map((s) => s.id), Object.keys((await phone.kvGet<object>('keptLinks')) ?? {}).sort()];
    await phone.keepTalks([talk('hers', 1), talk('hers too', 3)]);
    await phone.waitToHear('v_hers');
    await phone.kvSet('recentShares', [{ id: 's_hers', at: 5 }]);
    await phone.kvSet('keptLinks', { hers: { plan: 'p' } });
    await moves(phone, ruth, boaz);
    await phone.keepTalks([talk('his', 2)]);
    await phone.waitToHear('v_his');
    await phone.kvSet('recentShares', [{ id: 's_his', at: 6 }]);
    await phone.kvSet('keptLinks', { his: { plan: 'q' } });
    await phone.bringAlong('k_ruth');
    expect(await of()).toEqual([['hers too', 'his', 'hers'], ['v_hers', 'v_his'], ['s_his'], ['hers', 'his']]);
  });
  it('stays when only the study that’s here is erased', async () => {
    await moves(phone, ruth, boaz);
    await phone.deleteAllLocalData({ mine: true });
    expect(await phone.putAwayHere()).toHaveLength(1);
    await phone.deleteAllLocalData();
    expect(await phone.putAwayHere()).toEqual([]);
  });
  it('covers every table there is', async () => {
    const all = (await (await phone.userDb()).getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")).map((t) => t.name);
    // settings of the device, and the ones that put the others away
    expect(all.sort()).toEqual([...Object.keys(phone.STUDY_TABLES), 'kv', 'aside', 'aside_of'].sort());
  });
});
