/// <reference types="node" />
/** Two or three devices with real databases, and the gateway's own code between them. */
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncPage } from '@bible-cli/api-schema';
import { SYNC_SCHEMA, SyncCopy, validateSync } from '../src/sync.ts';

type Study = typeof import('@bible-cli/study');

/** How big the gateway says its copy is. */
let size = 0;
/** Enough of a Durable Object's SQLite for SyncCopy. */
function durable(db: DatabaseSync): SqlStorage {
  return {
    get databaseSize() { return size; },
    exec(sql: string, ...args: never[]) {
      const rows = args.length || /^\s*(SELECT|DELETE|INSERT)/.test(sql) ? db.prepare(sql).all(...args) : (db.exec(sql), []);
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  } as unknown as SqlStorage;
}

let server: DatabaseSync;
let copy: SyncCopy;
let key: string;

/** Another phone or computer, with nothing on it yet. */
async function device(name: string): Promise<Study & { sync(start?: boolean): Promise<{ got: number; sent: number }>; pages: SyncPage[] }> {
  vi.resetModules();
  const study = await import('@bible-cli/study');
  const { nodeHost } = await import('@bible-cli/study/node');
  study.setHost(nodeHost(':memory:'));
  const pages: SyncPage[] = [];
  return {
    ...study,
    pages,
    sync: (start = false) =>
      study.syncNow(
        key,
        async (push) => {
          const page = copy.exchange(name, validateSync(JSON.parse(JSON.stringify(push))));
          if (typeof page === 'string') throw new Error(page);
          pages.push(page);
          return page;
        },
        { start },
      ),
  };
}

const JOHN = [{ start: 43015004, end: 43015005 }];
const note = (body_md: string, more = {}) => ({ body_md, type: 'journal' as const, anchors: JOHN, agent_visible: true, ...more });

beforeEach(async () => {
  size = 0;
  server = new DatabaseSync(':memory:');
  server.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  server.exec(SYNC_SCHEMA);
  copy = new SyncCopy(durable(server), (f) => f());
  key = randomBytes(32).toString('base64url');
});

describe('study on every device', () => {
  it('carries everything across, and what the gateway holds can’t be read', async () => {
    const phone = await device('phone');
    await phone.setHighlight([43015004, 43015005], 'amber');
    await phone.changeKind('amber', { label: 'Promises' });
    await phone.saveNote(note('Remaining comes before fruit.', { title: 'Abide' }));
    await phone.saveNote(note('Lord, help my brother.', { type: 'prayer', agent_visible: false }));
    await phone.createQuestion({ text: 'What is the vine?', anchors: JOHN });
    await phone.recordRead(43, 15, 'BSB');
    const plan = await phone.createPlan({ name: 'Isaiah', scope: 'Isaiah 40-55', pace: 2, start_date: '2026-12-23' });
    await phone.advancePlan(plan, 2);
    await expect(phone.sync()).rejects.toThrow('sync_off');
    expect(await phone.sync(true)).toMatchObject({ got: 0, sent: 7 });

    // it sees which record and when, and nothing in it
    const held = server.prepare('SELECT * FROM sync ORDER BY rev').all() as Array<{ k: string; box: string }>;
    expect(held.map((r) => r.k.replace(/[0-9A-Z]{26}$/, '…'))).toEqual(['highlight/…', 'note/…', 'note/…', 'question/…', 'plan/…', 'read/…', 'legend/amber']);
    expect(Object.keys(held[0]!)).toEqual(['rev', 'k', 'at', 'device', 'box']);
    const boxes = held.map((r) => r.box).join(' ') + held.map((r) => Buffer.from(r.box, 'base64url').toString('latin1')).join(' ');
    for (const word of ['Remaining', 'brother', 'vine', 'Promises', 'Isaiah', 'amber', 'prayer', 'body_md']) expect(boxes).not.toContain(word);

    const mac = await device('mac');
    expect(await mac.sync()).toMatchObject({ got: 7, sent: 0 });
    const notes = await mac.listNotes();
    expect(notes.map((n) => [n.title, n.body_md, n.type, n.agent_visible])).toEqual(expect.arrayContaining([['Abide', 'Remaining comes before fruit.', 'journal', true], [null, 'Lord, help my brother.', 'prayer', false]]));
    expect(await mac.listNotes()).toEqual(await phone.listNotes());
    expect(await mac.allHighlights()).toEqual(await phone.allHighlights());
    expect(await mac.listPlans()).toEqual(await phone.listPlans());
    expect((await mac.listPlans())[0]!.units).toHaveLength(16);
    expect((await mac.colorLegend())[0]!.label).toBe('Promises');
    expect(await mac.history()).toEqual(await phone.history());
    expect((await mac.listQuestions()).inbox[0]!.text).toBe('What is the vine?');
    // nothing to say the second time
    expect(await mac.sync()).toEqual({ got: 0, sent: 0 });
    expect(await phone.sync()).toEqual({ got: 0, sent: 0 });
  });

  it('lists things kept in the same instant in the same order on both', async () => {
    const phone = await device('phone');
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      for (let n = 1; n <= 8; n++) {
        await phone.saveNote(note(`Note ${n}`));
        await phone.createPlan({ name: `Plan ${n}`, scope: 'John', pace: 1, start_date: '2026-12-23' });
        await phone.recordRead(43, n, 'BSB');
      }
    } finally {
      clock.mockRestore();
    }
    await phone.sync(true);
    const mac = await device('mac');
    await mac.sync(true);
    expect((await mac.listNotes()).map((n) => n.body_md)).toEqual((await phone.listNotes()).map((n) => n.body_md));
    expect((await mac.notesInRange(43015001, 43015010)).map((n) => n.body_md)).toEqual((await phone.notesInRange(43015001, 43015010)).map((n) => n.body_md));
    expect((await mac.listPlans()).map((p) => p.name)).toEqual((await phone.listPlans()).map((p) => p.name));
    expect((await mac.history()).map((r) => r.chapter)).toEqual((await phone.history()).map((r) => r.chapter));
    // and that's the order they were kept in, newest first
    expect((await mac.listNotes()).map((n) => n.body_md)).toEqual([8, 7, 6, 5, 4, 3, 2, 1].map((n) => `Note ${n}`));
  });

  it('carries what an agent put with a plan, and what you wrote for it', async () => {
    const phone = await device('phone');
    const plan = await phone.createPlan({ name: 'John', scope: 'John', pace: 1, start_date: '2026-12-23' });
    const guide = { about: 'Slowly, on purpose.', days: [{ day: 3, title: 'Born again', after: [{ type: 'pray' as const, text: 'Pray for them', people: ['Daniel'] }] }] };
    const made = Date.now();
    await phone.applyChanges([{ rev: 1, type: 'guide', id: plan, gone: false, guide: { id: plan, guide, source: { kind: 'agent', agent_id: 'agt_1', display_name: 'Claude' }, created_at: made, at: made } }]);
    const ask = guide.days[0]!.after[0]!;
    const p = (await phone.getPlan(plan))!;
    await phone.writeForPlan(p, ask, { id: null, day: 3, text: 'Keep Daniel close.', visible: false });
    await phone.writeForPlan(p, ask, { id: null, day: null, text: 'Daniel\nMom', visible: false });
    expect(await phone.sync(true)).toMatchObject({ sent: 4 });
    const held = (server.prepare('SELECT box FROM sync').all() as Array<{ box: string }>).map((r) => Buffer.from(r.box, 'base64url').toString('latin1')).join(' ');
    for (const word of ['Daniel', 'Born again', 'Slowly']) expect(held).not.toContain(word);

    const mac = await device('mac');
    await mac.sync();
    expect(await mac.getGuide(plan)).toEqual({ guide, by: 'Claude' });
    const there = await mac.notesForPlan(plan);
    expect(mac.writtenFor(there, ask, 3)).toMatchObject({ body_md: 'Keep Daniel close.', type: 'prayer', agent_visible: false });
    expect(mac.peopleIn(mac.writtenFor(there, ask, null)!)).toEqual(['Daniel', 'Mom']);
    // taken out on one, it's gone from the other, and what you wrote is still there
    await mac.removeGuide(plan);
    await mac.sync();
    await phone.sync();
    expect(await phone.getGuide(plan)).toBeNull();
    expect(await phone.notesForPlan(plan)).toHaveLength(2);
  });

  it('keeps a note with its plan when a device that doesn’t know about that edits it', async () => {
    const phone = await device('phone');
    const plan = await phone.createPlan({ name: 'John', scope: 'John', pace: 1, start_date: '2026-12-23' });
    const ask = { type: 'question', text: 'What is new?' } as const;
    const id = await phone.writeForPlan((await phone.getPlan(plan))!, ask, { id: null, day: 1, text: 'The light', visible: true });
    await phone.sync(true);
    // the same note, edited on a version from before plans had notes
    const { plan_id: _a, plan_day: _b, plan_ask: _c, id: _d, updated_at, ...old } = (await phone.getNote(id!))!;
    const at = updated_at + 10;
    const box = phone.lock(key, `note/${id}`, at, { ...old, anchors: JSON.stringify(old.anchors), source: JSON.stringify(old.source), agent_visible: 1, body_md: 'The light, still shining' });
    expect(await phone.applySync(key, [{ k: `note/${id}`, at, box }])).toBe(1);
    expect(phone.writtenFor(await phone.notesForPlan(plan), ask, 1)?.body_md).toBe('The light, still shining');
  });

  it('lets the later change win, whichever device sends first', async () => {
    const phone = await device('phone');
    const mac = await device('mac');
    const id = await phone.saveNote(note('First.'));
    await phone.sync(true);
    await mac.sync();
    await phone.saveNote({ id, ...note('From the phone.') });
    await new Promise((r) => setTimeout(r, 3));
    await mac.saveNote({ id, ...note('From the Mac, later.') });
    await mac.sync();
    await phone.sync();
    expect((await phone.getNote(id))!.body_md).toBe('From the Mac, later.');
    await mac.sync();
    expect(await mac.getNote(id)).toEqual(await phone.getNote(id));
  });

  it('agrees even when a clock is wrong', async () => {
    const phone = await device('phone');
    const mac = await device('mac');
    const id = await phone.saveNote(note('First.'));
    await phone.sync(true);
    await mac.sync();
    // a day slow: an edit still counts as later than what it edits
    vi.useFakeTimers({ now: Date.now() - 86_400_000, toFake: ['Date'] });
    await mac.saveNote({ id, ...note('Edited on a slow clock.') });
    vi.useRealTimers();
    await mac.sync();
    await phone.sync();
    expect((await phone.getNote(id))!.body_md).toBe('Edited on a slow clock.');
    // a day fast: it can't outrank everything until tomorrow
    vi.useFakeTimers({ now: Date.now() + 86_400_000, toFake: ['Date'] });
    await mac.saveNote({ id, ...note('Edited on a fast clock.') });
    vi.useRealTimers();
    await mac.sync();
    await phone.sync();
    await phone.saveNote({ id, ...note('And then on the phone.') });
    await phone.sync();
    await mac.sync();
    expect((await mac.getNote(id))!.body_md).toBe('And then on the phone.');
  });

  it('takes a deletion along, and leaves none of its words behind', async () => {
    const phone = await device('phone');
    const mac = await device('mac');
    const id = await phone.saveNote(note('Gone soon.'));
    const before = await phone.saveNote(note('Never left this phone.'));
    await phone.deleteNote(before);
    expect(await phone.sync(true)).toMatchObject({ sent: 1 });
    await mac.sync();
    await mac.deleteNote(id);
    await mac.sync();
    const left = server.prepare('SELECT box, at FROM sync').get() as { box: string; at: number };
    expect(phone.unlock(key, `note/${id}`, left.at, left.box)).toEqual({ deleted: true });
    await phone.sync();
    expect(await phone.getNote(id)).toBeNull();
  });

  it('keeps hidden what was hidden on any device, even under a later edit', async () => {
    const phone = await device('phone');
    const mac = await device('mac');
    const id = await phone.saveNote(note('Shared at first.'));
    await phone.sync(true);
    await mac.sync();
    await phone.setNoteVisible(id, false);
    await new Promise((r) => setTimeout(r, 3));
    await mac.saveNote({ id, ...note('Edited, not knowing.') });
    await phone.sync();
    await mac.sync();
    await phone.sync();
    for (const d of [phone, mac]) expect(await d.getNote(id)).toMatchObject({ body_md: 'Edited, not knowing.', agent_visible: false });
  });

  it('comes to the same thing for two devices that both had a study already', async () => {
    const phone = await device('phone');
    const mac = await device('mac');
    for (let i = 0; i < 130; i++) await phone.saveNote(note(`Phone ${i}`));
    for (let i = 0; i < 40; i++) await mac.saveNote(note(`Mac ${i}`));
    expect(await phone.sync(true)).toEqual({ got: 0, sent: 130 });
    expect(await mac.sync()).toEqual({ got: 130, sent: 40 });
    expect(await phone.sync()).toEqual({ got: 40, sent: 0 });
    const ids = async (d: Study) => (await d.listNotes()).map((n) => n.id).sort();
    expect(await ids(phone)).toEqual(await ids(mac));
    expect(await ids(phone)).toHaveLength(170);
  });

  it('sends everything again when the copy was started over', async () => {
    const phone = await device('phone');
    await phone.saveNote(note('Still here.'));
    await phone.sync(true);
    copy.clear();
    await expect(phone.sync()).rejects.toThrow('sync_off');
    expect(await phone.sync(true)).toMatchObject({ sent: 1 });
    const mac = await device('mac');
    expect(await mac.sync()).toMatchObject({ got: 1 });
  });

  it('gives a wiped device everything back, its own part too', async () => {
    let phone = await device('phone');
    for (let i = 0; i < 450; i++) await phone.saveNote(note(`Note ${i}`));
    expect(await phone.sync(true)).toEqual({ got: 0, sent: 450 });
    phone = await device('phone');
    expect(await phone.sync()).toEqual({ got: 450, sent: 0 });
    expect(phone.pages.length).toBeGreaterThan(2);
  });

  it('refuses a device with another key, and skips a box that was tampered with', async () => {
    const phone = await device('phone');
    await phone.saveNote(note('One.'));
    await phone.saveNote(note('Two.'));
    await phone.sync(true);
    const rows = server.prepare('SELECT rev, box FROM sync ORDER BY rev').all() as Array<{ rev: number; box: string }>;
    // the second record's words passed off as the first's
    server.prepare('UPDATE sync SET box = ? WHERE rev = ?').run(rows[1]!.box, rows[0]!.rev);
    const mac = await device('mac');
    expect(await mac.sync()).toMatchObject({ got: 1 });
    key = randomBytes(32).toString('base64url');
    await expect(mac.sync()).rejects.toThrow('other_key');
  });

  it('hands the key to a new device, and only to that one', async () => {
    const phone = await device('phone');
    const mac = await device('mac');
    const pair = mac.newPair();
    const sealed = phone.handOver(key, pair.public);
    expect(sealed).not.toContain(key);
    expect(mac.takeOver(sealed, pair.secret)).toBe(key);
    expect(() => mac.takeOver(sealed, mac.newPair().secret)).toThrow();
    expect(mac.keyId(key)).toMatch(/^[A-Za-z0-9_-]{16}$/);
  });
});

describe('recordings', () => {
  const sound = randomBytes(250_000);
  const record = (d: Study, note_id: string, bytes: Uint8Array = sound) => d.saveVoice({ note_id, seconds: 60, shape: '0123456789', bytes: bytes.length }, (from, n) => bytes.subarray(from, from + n));
  const heard = async (d: Study, id: string) => {
    const v = await d.getVoice(id);
    return v && v.here === v.parts ? Buffer.concat(await Promise.all(Array.from({ length: v.parts }, async (_, n) => (await d.voicePiece(id, n))!))) : null;
  };
  const kinds = () => (server.prepare('SELECT k FROM sync ORDER BY rev').all() as Array<{ k: string }>).map((r) => r.k.split('/')[0]);

  it('reach your other devices whole, after everything you’ve written', async () => {
    const phone = await device('phone');
    const id = await phone.saveNote(note('', { type: 'prayer', agent_visible: false, spoken: true }));
    const v = await record(phone, id);
    await phone.recordRead(43, 15, 'BSB');
    expect(await phone.sync(true)).toMatchObject({ sent: 6 });
    expect(kinds()).toEqual(['note', 'read', 'voice', 'voice_part', 'voice_part', 'voice_part']);
    const held = (server.prepare('SELECT box FROM sync').all() as Array<{ box: string }>).map((r) => Buffer.from(r.box, 'base64url').toString('latin1')).join(' ');
    expect(held).not.toContain('voice_id');
    expect(held).not.toContain('0123456789');

    const mac = await device('mac');
    await mac.sync();
    expect(await mac.getNote(id)).toMatchObject({ body_md: '', spoken: 1, agent_visible: false });
    expect((await heard(mac, v))!.equals(sound)).toBe(true);
    // the words come later, and only once
    await phone.writeWords(v, 'Lord, help my brother.');
    await phone.sync();
    await mac.sync();
    expect((await mac.getNote(id))!.body_md).toBe('Lord, help my brother.');
    expect((await mac.getVoice(v))!.heard).toBe(1);
    expect(await mac.writeWords(v, 'Lord, help my brother.')).toBe(false);
  });

  it('deleted on one device are gone from all of them, and from the gateway', async () => {
    const phone = await device('phone');
    const mac = await device('mac');
    const id = await phone.saveNote(note('Words', { spoken: true }));
    const v = await record(phone, id);
    await phone.sync(true);
    await mac.sync();
    await mac.deleteVoice(v);
    await mac.sync();
    await phone.sync();
    for (const d of [phone, mac]) {
      expect(await d.getVoice(v)).toBeNull();
      expect(await d.voiceSize()).toBe(0);
      expect(await (await d.userDb()).getAllAsync("SELECT id FROM voice_parts WHERE data <> ''")).toEqual([]);
      expect(await d.getNote(id)).toMatchObject({ body_md: 'Words', spoken: 0 });
    }
    expect((server.prepare("SELECT MAX(LENGTH(box)) AS n FROM sync WHERE k LIKE 'voice%'").get() as { n: number }).n).toBeLessThan(200);
  });

  it('go with a note deleted by a version that never heard of them', async () => {
    const phone = await device('phone');
    const id = await phone.saveNote(note('Words', { spoken: true }));
    const v = await record(phone, id);
    await phone.sync(true);
    const at = (await phone.getNote(id))!.updated_at + 10;
    await phone.applySync(key, [{ k: `note/${id}`, at, box: phone.lock(key, `note/${id}`, at, { deleted: true }) }]);
    // for as long as the note can be put back, its recording waits with it
    expect((await phone.recentlyDeleted()).map((d) => d.id)).toEqual([id]);
    expect(await phone.getVoice(v)).not.toBeNull();
    await phone.clearOldDeleted(Date.now() + 31 * 86_400_000);
    expect(await phone.getVoice(v)).toBeNull();
    expect(await phone.voiceSize()).toBe(0);
  });

  it('wait here when the gateway has no room for them, and your words still go', async () => {
    const phone = await device('phone');
    const old = await phone.saveNote(note('An old one', { spoken: true }));
    const gone = await record(phone, old);
    await phone.sync(true);
    size = 450 * 1024 * 1024;
    const id = await phone.saveNote(note('New words', { spoken: true }));
    const v = await record(phone, id);
    await phone.sync();
    expect(await phone.kvGet('voicesFull')).toBe(true);
    const mac = await device('mac');
    await mac.sync();
    expect(await mac.getNote(id)).toMatchObject({ body_md: 'New words', spoken: 1 });
    // it's known to be somewhere, and not here
    expect(await mac.getVoice(v)).toMatchObject({ parts: 3, here: 0 });
    // it doesn't try the same sound again every time
    expect(await phone.sync()).toEqual({ got: 0, sent: 0 });
    // deleting is what makes room, so that always goes
    await phone.deleteVoice(gone);
    expect((await phone.sync()).sent).toBe(5);
    size = 1000;
    await phone.sync();
    await phone.sync();
    await mac.sync();
    expect((await heard(mac, v))!.equals(sound)).toBe(true);
    expect(await phone.kvGet('voicesFull')).toBe(false);
  });

  it('stay with a note that a version without them edits', async () => {
    const phone = await device('phone');
    const id = await phone.saveNote(note('Words', { spoken: true, report: { id: '01JGZZZZZZZZZZZZZZZZZZZZZZ', quote: 'Remain in him.' } }));
    const { spoken: _s, research_id: _r, quote: _q, id: _i, updated_at, ...before } = (await phone.getNote(id))!;
    const at = updated_at + 10;
    const box = phone.lock(key, `note/${id}`, at, { ...before, anchors: JSON.stringify(before.anchors), source: JSON.stringify(before.source), agent_visible: 1, body_md: 'Better words' });
    expect(await phone.applySync(key, [{ k: `note/${id}`, at, box }])).toBe(1);
    expect(await phone.getNote(id)).toMatchObject({ body_md: 'Better words', spoken: 1, research_id: '01JGZZZZZZZZZZZZZZZZZZZZZZ', quote: 'Remain in him.' });
  });
});

describe('marks and quizzes', () => {
  const quiz = { type: 'quiz' as const, questions: [{ text: 'Who ran?', options: ['The father', 'The son'], right: 'The father' }] };
  it('are on every device', async () => {
    const phone = await device('phone');
    const plan = await phone.createPlan({ name: 'Luke', scope: 'Luke 15', pace: 1, start_date: '2026-12-23' });
    await phone.saveAnswer(plan, 1, quiz.questions[0]!, 'The son', true);
    const report = '01JGZZZZZZZZZZZZZZZZZZZZZZ';
    await phone.markReport(report, ['Remain in him.'], 'sky');
    await phone.sync(true);
    const mac = await device('mac');
    await mac.sync();
    expect((await mac.marksOn(report)).map((m) => [m.quote, m.color_key])).toEqual([['Remain in him.', 'sky']]);
    expect(mac.answerTo(await mac.answersFor(plan), 1, quiz.questions[0]!)).toMatchObject({ picked: 'The son', correct: 0, tries: 1 });
    await new Promise((r) => setTimeout(r, 3));
    await mac.saveAnswer(plan, 1, quiz.questions[0]!, 'The father', true);
    await mac.sync();
    await phone.sync();
    expect(await phone.answersFor(plan)).toMatchObject([{ picked: 'The father', correct: 1, tries: 2 }]);
  });

  it('aren’t lost to a device that only knows half of a guide', async () => {
    const phone = await device('phone');
    const plan = await phone.createPlan({ name: 'Luke', scope: 'Luke 15', pace: 1, start_date: '2026-12-23' });
    const source = { kind: 'agent' as const, agent_id: 'agt_1', display_name: 'Claude' };
    const made = Date.now();
    const change = { rev: 1, type: 'guide' as const, id: plan, gone: false, guide: { id: plan, guide: { about: 'Lost things.', after: [quiz] }, source, created_at: made, at: made } };
    await phone.applyChanges([change]);
    // what a version before quizzes made of the same thing, at the same moment
    const part = { body: JSON.stringify({ about: 'Lost things.' }), made_at: made, source: JSON.stringify(source), created_at: made };
    await phone.applySync(key, [{ k: `guide/${plan}`, at: made, box: phone.lock(key, `guide/${plan}`, made, part) }]);
    expect((await phone.getGuide(plan))!.guide.after).toEqual([quiz]);
    // and the other way round: updated, that device finds the rest of it
    const old = await device('old');
    await old.createPlan({ name: 'x', scope: 'Luke 15', pace: 1, start_date: '2026-12-23' });
    await old.applySync(key, [{ k: `guide/${plan}`, at: made, box: phone.lock(key, `guide/${plan}`, made, part) }]);
    expect((await old.getGuide(plan))!.guide.after).toBeUndefined();
    expect(await old.applyChanges([change])).toEqual([]);
    expect((await old.getGuide(plan))!.guide.after).toEqual([quiz]);
    // unless you took it out
    await old.removeGuide(plan);
    await old.applyChanges([change]);
    expect(await old.getGuide(plan)).toBeNull();
  });
});

describe('turning it off', () => {
  const push = (more = {}) => validateSync({ key_id: key.slice(0, 16), after: 0, records: [], ...more });
  const byItself = () => copy.exchange('mac', push({ start: true, by_itself: true }));
  it('starts by itself for someone who never said no', () => {
    expect(byItself()).toMatchObject({ records: [] });
  });
  it('is a no for the next device too, until somebody turns it on', () => {
    copy.exchange('phone', push({ start: true }));
    expect(byItself()).toMatchObject({ records: [] }); // there's one already, so there's nothing to start
    copy.clear();
    expect(byItself()).toBe('sync_off');
    expect(copy.on()).toBe(false);
    expect(copy.exchange('phone', push({ start: true }))).toMatchObject({ records: [] });
    copy.clear(true); // erased only to start again
    expect(byItself()).toMatchObject({ records: [] });
  });
});

describe('what a device may send', () => {
  const ok = { key_id: 'a'.repeat(16), after: 0, records: [] };
  it('refuses what isn’t a box, a record or a time', () => {
    expect(validateSync(ok)).toEqual({ ...ok, mine: false, start: false, by_itself: false });
    expect(() => validateSync({ ...ok, key_id: 'short' })).toThrow(/key_id/);
    expect(() => validateSync({ ...ok, after: -1 })).toThrow(/after/);
    const r = { k: 'note/01J', at: Date.now(), box: 'abc' };
    expect(validateSync({ ...ok, records: [r] }).records).toEqual([r]);
    expect(() => validateSync({ ...ok, records: [{ ...r, k: 'note' }] })).toThrow(/which one/);
    expect(() => validateSync({ ...ok, records: [{ ...r, at: Date.now() + 3_600_000 }] })).toThrow(/hasn’t come/);
    expect(() => validateSync({ ...ok, records: [{ ...r, box: '{"plain":"words"}' }] })).toThrow(/box/);
    expect(() => validateSync({ ...ok, records: Array(101).fill(r) })).toThrow(/at most 100/);
  });
});
