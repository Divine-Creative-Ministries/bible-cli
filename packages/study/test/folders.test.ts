/** Folders for notes: made, renamed, deleted, the same on all your devices, and what agents see and do with them. */
import { folderWith, type Change, type EditOp, type EditWas, type SentFolder, type StudyEdit, type SyncRecord } from '@bible-cli/api-schema';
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

const J = 43015000;
const write = (d: Study, body_md: string, more: object = {}) => d.saveNote({ body_md, type: 'journal', anchors: [{ start: J + 2, end: J + 2 }], agent_visible: true, ...more });
const folders = async (d: Study) => (await d.listFolders()).map((f) => `${f.name} ${f.notes}`);
const inFolder = async (d: Study, note: string) => (await d.getNote(note))?.folder?.name ?? null;

describe('folders', () => {
  it('hold notes, and are listed by name with how many are in each', async () => {
    const [ten, two] = [await s.addFolder('Week 10'), await s.addFolder('  Week   2 ')];
    const id = await write(s, 'One', { folder: two });
    await write(s, 'Two', { folder: two });
    await write(s, 'Three');
    expect(await folders(s)).toEqual(['Week 2 2', 'Week 10 0']);
    expect((await s.getNote(id))!.folder).toEqual({ id: two, name: 'Week 2' });
    await s.putInFolder(id, ten);
    expect(await folders(s)).toEqual(['Week 2 1', 'Week 10 1']);
    await s.putInFolder(id, null);
    expect(await inFolder(s, id)).toBeNull();
  });

  it('keep several notes on one verse, each in its own', async () => {
    const [a, b] = [await s.addFolder('Sermons'), await s.addFolder('Prayers')];
    await write(s, 'One', { folder: a });
    await write(s, 'Two', { folder: b });
    await write(s, 'Three');
    expect((await s.notesInRange(J + 2, J + 2)).map((n) => n.folder?.name ?? null).sort()).toEqual(['Prayers', 'Sermons', null]);
  });

  it('aren’t made twice, whatever the capitals', async () => {
    const id = await s.addFolder('Sermons');
    expect(await s.addFolder('sermons ')).toBe(id);
    const other = await s.addFolder('Talks');
    expect(await s.renameFolder(other, 'SERMONS')).toBe(false);
    expect(await s.renameFolder(other, '   ')).toBe(false);
    expect(await s.renameFolder(id, 'SERMONS')).toBe(true);
    expect(await folders(s)).toEqual(['SERMONS 0', 'Talks 0']);
  });

  it('stay as they are when a note is changed by something that doesn’t know of them', async () => {
    const id = await write(s, 'One', { folder: await s.addFolder('Sermons') });
    await s.saveNote({ id, body_md: 'Two', type: 'journal', anchors: [], agent_visible: true });
    expect(await inFolder(s, id)).toBe('Sermons');
    await s.saveNote({ id, body_md: 'Two', type: 'journal', anchors: [], agent_visible: true, folder: null });
    expect(await inFolder(s, id)).toBeNull();
  });

  it('leave their notes behind when they’re deleted, and can be made again', async () => {
    const f = await s.addFolder('Sermons');
    const id = await write(s, 'One', { folder: f });
    await s.deleteFolder(f);
    expect(await s.listFolders()).toEqual([]);
    expect(await s.getNote(id)).toMatchObject({ body_md: 'One', folder: null });
    expect(await s.addFolder('Sermons')).not.toBe(f);
    expect(await folders(s)).toEqual(['Sermons 0']);
  });

  it('are in a backup, and go with everything else', async () => {
    const f = await s.addFolder('Sermons');
    await write(s, 'One', { folder: f });
    expect(await s.exportAll()).toMatchObject({ folders: [{ id: f, name: 'Sermons' }], notes: [{ folder_id: f }] });
    await s.deleteAllLocalData();
    expect(await s.listFolders()).toEqual([]);
  });
});

/** The day of the month a note was last written in. */
const day = async (d: Study, id: string) => new Date((await d.getNote(id))!.written_at!).getDate();

describe('the day a note was written', () => {
  it('stays when it’s filed, hidden, or deleted and put back, and changes with its words', async () => {
    const monday = new Date(2027, 0, 4, 9).getTime();
    vi.useFakeTimers({ now: monday });
    const [f, a, b] = [await s.addFolder('Sermons'), await write(s, 'First'), await write(s, 'Second')];
    const order = async (d: Study) => (await d.listNotes()).map((n) => n.body_md);
    vi.setSystemTime(monday + 864e5);
    await write(s, 'Third');
    await s.putInFolder(a, f);
    await s.setNoteVisible(b, false);
    await s.deleteNote(b);
    await s.putBackDeleted('note', b);
    expect([await day(s, a), await day(s, b)]).toEqual([4, 4]);
    expect((await order(s))[0]).toBe('Third');

    await s.saveNote({ id: a, body_md: 'First, and more', type: 'journal', anchors: [], agent_visible: true });
    expect(await day(s, a)).toBe(5);
    expect((await order(s))[0]).toBe('First, and more');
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

  it('have the same folders, with the same notes in them', async () => {
    const { a, b, settle } = await pair();
    const f = await a.addFolder('Sermons');
    const id = await write(a, 'One', { folder: f });
    await settle();
    expect(await folders(b)).toEqual(['Sermons 1']);
    vi.setSystemTime(Date.now() + 1000);
    await b.renameFolder(f, 'Talks');
    await settle();
    expect(await inFolder(a, id)).toBe('Talks');
    vi.setSystemTime(Date.now() + 1000);
    await a.deleteFolder(f);
    await settle();
    expect(await b.listFolders()).toEqual([]);
    expect(await inFolder(b, id)).toBeNull();
  });

  it('say the same about when a note was written', async () => {
    const monday = new Date(2027, 0, 4, 9).getTime();
    vi.useFakeTimers({ now: monday });
    const { a, b, settle } = await pair();
    const id = await write(a, 'One');
    vi.setSystemTime(monday + 864e5);
    await a.putInFolder(id, await a.addFolder('Sermons'));
    await settle();
    expect([await day(a, id), await day(b, id)]).toEqual([4, 4]);
    await b.saveNote({ id, body_md: 'One, and more', type: 'journal', anchors: [], agent_visible: true });
    await settle();
    expect([await day(a, id), await day(b, id)]).toEqual([5, 5]);
  });

  it('that each made one with the same name end up with one', async () => {
    const { a, b, settle } = await pair();
    const one = await a.addFolder('Sermons');
    const first = await write(a, 'One', { folder: one });
    vi.setSystemTime(Date.now() + 1000);
    const two = await b.addFolder('sermons');
    const second = await write(b, 'Two', { folder: two });
    const was = (await b.getNote(second))!.updated_at;
    await settle();
    for (const d of [a, b]) {
      expect(await d.listFolders()).toEqual([{ id: one, name: 'Sermons', notes: 2, also: [two] }]);
      expect(await inFolder(d, first)).toBe('Sermons');
      expect(await d.getNote(second)).toMatchObject({ updated_at: was, folder: { id: one } });
    }
    // and from here it's one: another name for it is another name for all of it
    vi.setSystemTime(Date.now() + 1000);
    await b.renameFolder(one, 'Talks');
    await settle();
    expect(await inFolder(a, second)).toBe('Talks');
    const list = (await a.collectStudy(null)).find((r) => r.type === 'folders')!.data as { entries: SentFolder[] };
    expect(list.entries).toEqual([{ id: one, name: 'Talks', also: [two] }]);
    // a link to the one that joined it still finds it
    expect(folderWith(await a.listFolders(), two)).toMatchObject({ id: one, name: 'Talks' });
    expect(folderWith(await a.listFolders(), 'another')).toBeUndefined();
  });

  /** What a version from before there were folders sends when a note is changed there. */
  const old = (d: Study, key: string, note: string, at: number, body_md: string): SyncRecord => ({ k: `note/${note}`, at, box: d.lock(key, `note/${note}`, at, { title: null, body_md, type: 'journal', anchors: '[]', agent_visible: 1, source: '{"kind":"user"}', created_at: 5 }) });

  it('keep a note in its folder when an older version changes it, and say so to the others', async () => {
    const key = s.newKey();
    const id = await write(s, 'One', { folder: await s.addFolder('Sermons') });
    const later = Date.now() + 5000;
    await s.applySync(key, [old(s, key, id, later, 'Changed there')], later);
    expect(await s.getNote(id)).toMatchObject({ body_md: 'Changed there', folder: { name: 'Sermons' } });
    // out there the note has no folder now. A device that reads it from there has to be told
    const other = await device();
    await other.applySync(key, [old(s, key, id, later, 'Changed there')], later);
    expect(await inFolder(other, id)).toBeNull();
    await other.applySync(key, await s.collectSync(key), later + 1000);
    expect(await other.getNote(id)).toMatchObject({ body_md: 'Changed there', folder: { name: 'Sermons' } });
  });

  it('keep a note in its folder when it was changed here by an older version, before this one read of any folder', async () => {
    const key = s.newKey();
    const [f, id] = [await s.addFolder('Sermons'), await write(s, 'One')];
    await s.putInFolder(id, f);
    const there = await s.collectSync(key);
    const other = await device();
    const later = Date.now() + 5000;
    await other.applySync(key, [old(s, key, id, later, 'Changed here')], later);
    await other.applySync(key, there, later + 1000, true);
    expect(await other.getNote(id)).toMatchObject({ body_md: 'Changed here', folder: { name: 'Sermons' } });
    // and the others are told, or it would be out of it there
    await s.applySync(key, [old(s, key, id, later, 'Changed here')], later);
    await s.applySync(key, await other.collectSync(key), later + 2000);
    expect(await s.getNote(id)).toMatchObject({ body_md: 'Changed here', folder: { name: 'Sermons' } });
    // from then on, taking it out of one here means that
    await other.putInFolder(id, null);
    await other.applySync(key, there, later + 3000);
    expect(await inFolder(other, id)).toBeNull();
  });

  it('say when a note was written when one of them deletes it', async () => {
    const monday = new Date(2027, 0, 4, 9).getTime();
    vi.useFakeTimers({ now: monday });
    const { a, b, settle } = await pair();
    const id = await write(a, 'One');
    await settle();
    vi.setSystemTime(monday + 864e5);
    await a.deleteNote(id);
    await settle();
    await b.putBackDeleted('note', id);
    expect(await day(b, id)).toBe(4);
  });

  it('say nothing more about a note that wasn’t in one', async () => {
    const key = s.newKey();
    const id = await write(s, 'One');
    const later = Date.now() + 5000;
    await s.applySync(key, [old(s, key, id, later, 'Changed there')], later);
    expect((await s.collectSync(key)).map((r) => r.k)).toEqual([]);
  });

  it('refuse one that makes no sense', async () => {
    const key = s.newKey();
    const [id, newer] = ['01KDAAAAAAAAAAAAAAAAAAAAA1', '01KDBBBBBBBBBBBBBBBBBBBBB1'];
    const box = (k: string, data: object): SyncRecord => ({ k, at: 9, box: s.lock(key, k, 9, { created_at: 5, ...data }) });
    await s.applySync(key, [box(`folder/${id}`, { name: 'Sermons', same_as: newer }), box(`folder/${newer}`, { name: '  ' }), box('folder/nonsense', { name: 'No id' })]);
    // one that's the same as a newer one could go around in circles
    expect(await s.listFolders()).toEqual([{ id, name: 'Sermons', notes: 0 }]);
  });
});

describe('what agents get', () => {
  const list = async (since: number | null = null) => ((await s.collectStudy(since)).find((r) => r.type === 'folders')?.data as { entries: SentFolder[] } | undefined)?.entries.map((f) => f.name);
  const note = async (id: string) => (await s.collectStudy(null)).find((r) => r.id === id)!.data;

  it('is nothing about folders until there’s been one', async () => {
    const id = await write(s, 'One');
    expect(await list()).toBeUndefined();
    // but a note always says it's in none, so it can be told from one from an older version
    expect(await note(id)).toMatchObject({ folder_id: null });
  });

  it('is the folders and which note is in which, but not one with only hidden notes', async () => {
    const [open, shut] = [await s.addFolder('Sermons'), await s.addFolder('Confession')];
    const id = await write(s, 'One', { folder: open });
    expect(await list()).toEqual(['Confession', 'Sermons']);
    const secret = await write(s, 'Two', { folder: shut, agent_visible: false });
    expect(await note(id)).toMatchObject({ folder_id: open });
    expect(await list()).toEqual(['Sermons']);
    vi.setSystemTime(Date.now() + 1000);
    const told = Date.now();
    expect(await list(told)).toBeUndefined();
    vi.setSystemTime(Date.now() + 1000);
    await s.setNoteVisible(secret, true);
    expect(await list(told)).toEqual(['Confession', 'Sermons']);
    vi.setSystemTime(Date.now() + 1000);
    await s.deleteFolder(open);
    expect(await list(told)).toEqual(['Confession']);
    expect(await note(id)).toMatchObject({ folder_id: null });
  });

  it('is said again when something came from another device, however long ago it was changed there', async () => {
    const key = s.newKey();
    const f = await s.addFolder('Sermons');
    vi.setSystemTime(Date.now() + 5000);
    const [at, told] = [Date.now() - 2000, Date.now()];
    await s.addFolder('Talks');
    vi.setSystemTime(told + 1000);
    expect(await list(told + 500)).toBeUndefined();
    await s.applySync(key, [{ k: `folder/${f}`, at, box: s.lock(key, `folder/${f}`, at, { name: 'Preaching', same_as: null, created_at: 5 }) }]);
    expect(await list(told + 500)).toEqual(['Preaching', 'Talks']);
  });
});

describe('an agent', () => {
  const claude = { kind: 'agent', agent_id: 'agt_1', display_name: 'Claude' } as const;
  const F = '01KDFFFFFFFFFFFFFFFFFFFFF1';
  let n = 0;
  type FolderOp = Extract<EditOp, { do: 'folder' }>;
  const change = (op: Partial<FolderOp>, was: Omit<Extract<EditWas, { do: 'folder' }>, 'do'>, more: Partial<StudyEdit> = {}): Change & { edit: StudyEdit } => {
    const id = `edt_01KDAAAAAAAAAAAAAAAAAAAA${String(++n).padStart(2, '0')}`;
    return { rev: n, type: 'edit', id, gone: false, edit: { id, source: claude, created_at: Date.now(), upto: Date.now() + 1000, title: 'Changed it', op: { do: 'folder', id: F, name: 'Sermons', set: {}, notes: {}, ...op }, was: { do: 'folder', ...was }, ...more } };
  };
  const later = () => vi.setSystemTime(Date.now() + 5000);

  it('can make one and put notes in it, and you can take it back', async () => {
    const [one, two] = [await write(s, 'One'), await write(s, 'Two', { folder: await s.addFolder('Old') })];
    const c = change({ set: { name: 'Sermons' }, notes: { [one]: F, [two]: F } }, { set: null, notes: { [one]: null, [two]: null } });
    expect(await s.applyChanges([c])).toEqual([expect.objectContaining({ kind: 'edit', where: { to: 'folder', id: F } })]);
    expect(await folders(s)).toEqual(['Old 0', 'Sermons 2']);
    later();
    expect(await s.undoEdit(c.id)).toBe(true);
    expect(await folders(s)).toEqual(['Old 1']);
    expect(await inFolder(s, one)).toBeNull();
  });

  it('leaves a folder it made when you’ve put something else in it since', async () => {
    const one = await write(s, 'One');
    const c = change({ set: { name: 'Sermons' }, notes: { [one]: F } }, { set: null, notes: { [one]: null } });
    await s.applyChanges([c]);
    later();
    const mine = await write(s, 'Mine', { folder: F });
    expect(await s.undoEdit(c.id)).toBe(true);
    expect(await folders(s)).toEqual(['Sermons 1']);
    expect(await inFolder(s, mine)).toBe('Sermons');
    // the same when it's the agent that undoes it, and what's in there is hidden from it
    const other = change({ id: F, set: { gone: true }, if_empty: true }, { set: { gone: false }, notes: {} }, { upto: Date.now() + 9000 });
    await s.applyChanges([other]);
    expect(await folders(s)).toEqual(['Sermons 1']);
  });

  it('uses the one you have by that name', async () => {
    const f = await s.addFolder('sermons');
    const [one, two] = [await write(s, 'One'), await write(s, 'Two', { folder: f })];
    later();
    const c = change({ set: { name: 'Sermons' }, notes: { [one]: F } }, { set: null, notes: { [one]: null } });
    await s.applyChanges([c]);
    // whichever is older stays, and all of it is in there
    const [only, ...rest] = await s.listFolders();
    expect(rest).toEqual([]);
    expect(only!.notes).toBe(2);
    later();
    expect(await s.undoEdit(c.id)).toBe(true);
    expect(await inFolder(s, one)).toBeNull();
    expect((await inFolder(s, two))!.toLowerCase()).toBe('sermons');
  });

  it('can rename one and delete one, and undoing brings all of it back', async () => {
    const f = await s.addFolder('Sermons');
    const one = await write(s, 'One', { folder: f });
    later();
    const named = change({ id: f, set: { name: 'Talks' } }, { set: { name: 'Sermons' }, notes: {} });
    await s.applyChanges([named]);
    expect(await inFolder(s, one)).toBe('Talks');
    later();
    const gone = change({ id: f, name: 'Talks', set: { gone: true } }, { set: { gone: false }, notes: {} });
    await s.applyChanges([gone]);
    expect(await inFolder(s, one)).toBeNull();
    later();
    expect(await s.undoEdit(gone.id)).toBe(true);
    expect(await inFolder(s, one)).toBe('Talks');
    expect(await s.undoEdit(named.id)).toBe(true);
    expect(await inFolder(s, one)).toBe('Sermons');
  });

  it('leaves what you’ve moved, renamed or deleted since as you have it', async () => {
    const f = await s.addFolder('Sermons');
    const mine = await s.addFolder('Mine');
    const [one, two] = [await write(s, 'One'), await write(s, 'Two')];
    const c = change({ id: f, set: { name: 'Talks' }, notes: { [one]: f, [two]: f } }, { set: { name: 'Sermons' }, notes: { [one]: null, [two]: null } });
    later();
    await s.putInFolder(one, mine);
    await s.renameFolder(f, 'Preaching');
    await s.applyChanges([c]);
    expect(await folders(s)).toEqual(['Mine 1', 'Preaching 1']);
    later();
    await s.deleteFolder(f);
    const again = change({ id: f, notes: { [one]: f } }, { set: {}, notes: { [one]: mine } }, { upto: Date.now() - 1000 });
    await s.applyChanges([again]);
    expect(await folders(s)).toEqual(['Mine 1']);
  });

  it('doesn’t make one of two of yours when it can’t see that you have both', async () => {
    const [f, hidden] = [await s.addFolder('Talks'), await s.addFolder('Counseling')];
    const [one, two] = [await write(s, 'One', { folder: f }), await write(s, 'Two')];
    const secret = await write(s, 'Secret', { folder: hidden, agent_visible: false });
    later();
    const c = change({ id: f, name: 'Talks', set: { name: 'counseling' }, notes: { [two]: f } }, { set: { name: 'Talks' }, notes: { [two]: null } });
    await s.applyChanges([c]);
    expect(await folders(s)).toEqual(['Counseling 1', 'Talks 2']);
    later();
    expect(await s.undoEdit(c.id)).toBe(true);
    expect(await folders(s)).toEqual(['Counseling 1', 'Talks 1']);
    expect([await inFolder(s, one), await inFolder(s, two), await inFolder(s, secret)]).toEqual(['Talks', null, 'Counseling']);
  });

  it('that renamed one leaves the name of yours alone when the two have joined since', async () => {
    const f = await s.addFolder('Talks');
    const one = await write(s, 'One', { folder: f });
    later();
    const c = change({ id: f, name: 'Talks', set: { name: 'Counseling' } }, { set: { name: 'Talks' }, notes: {} });
    await s.applyChanges([c]);
    // one with that name comes from another device, and it was made first
    const key = s.newKey();
    const theirs = '01AAAAAAAAAAAAAAAAAAAAAAA1';
    await s.applySync(key, [{ k: `folder/${theirs}`, at: 50, box: s.lock(key, `folder/${theirs}`, 50, { name: 'Counseling', same_as: null, created_at: 40 }) }]);
    expect(await s.listFolders()).toEqual([{ id: theirs, name: 'Counseling', notes: 1, also: [f] }]);
    later();
    await s.undoEdit(c.id);
    expect(await inFolder(s, one)).toBe('Counseling');
  });

  it('is told where a note is when it put it in one you had deleted', async () => {
    const f = await s.addFolder('Sermons');
    const one = await write(s, 'One');
    await s.deleteFolder(f);
    const c = change({ id: f, notes: { [one]: f } }, { set: {}, notes: { [one]: null } }, { upto: Date.now() + 1000 });
    await s.applyChanges([c]);
    expect(await inFolder(s, one)).toBeNull();
    // dated after the change, so what the gateway made of it gives way
    expect((await s.collectStudy(c.edit.upto)).find((r) => r.id === one)?.data).toMatchObject({ folder_id: null });
  });

  it('that deletes a note leaves the day it was written', async () => {
    const monday = new Date(2027, 0, 4, 9).getTime();
    vi.useFakeTimers({ now: monday });
    const id = await write(s, 'One');
    vi.setSystemTime(monday + 864e5);
    await s.applyChanges([{ rev: ++n, type: 'note', id, gone: true, at: Date.now() } as never]);
    await s.putBackDeleted('note', id);
    expect(await day(s, id)).toBe(4);
  });

  it('never moves a note you’ve hidden', async () => {
    const one = await write(s, 'One', { agent_visible: false });
    await s.applyChanges([change({ set: { name: 'Sermons' }, notes: { [one]: F } }, { set: null, notes: { [one]: null } })]);
    expect(await inFolder(s, one)).toBeNull();
  });

  it('says nothing about a note that’s been deleted for good', async () => {
    const [one, two] = [await write(s, 'One'), await write(s, 'Two')];
    const f = await s.addFolder('Sermons');
    later();
    const alone = change({ id: f, notes: { [one]: f } }, { set: {}, notes: { [one]: null } }, { title: 'Put “One” in “Sermons”' });
    await s.applyChanges([alone]);
    later();
    const both = change({ id: f, notes: { [one]: null, [two]: f } }, { set: {}, notes: { [one]: f, [two]: null } });
    await s.applyChanges([both]);
    later();
    await s.deleteNote(one);
    await s.deleteForGood([{ kind: 'note', id: one }]);
    const left = await s.editsHere();
    expect(left.map((e) => e.id)).toEqual([both.id]);
    expect(JSON.stringify(left)).not.toContain(one);
    expect(await s.undoEdit(both.id)).toBe(true);
    expect(await inFolder(s, two)).toBeNull();
  });

  it('can save a note in one, which is made here when it isn’t there yet', async () => {
    const made = (id: string, folder: object): Change => ({ rev: ++n, type: 'note', id, gone: false, note: { id, created_at: Date.now(), source: claude, title: null, body_md: 'Theirs', type: 'sermon', anchors: [], folder } as never });
    const [a, b] = ['01KDCCCCCCCCCCCCCCCCCCCCC1', '01KDCCCCCCCCCCCCCCCCCCCCC2'];
    await s.applyChanges([made(a, { id: F, name: 'Sermons' }), made(b, { id: F, name: 'Sermons' })]);
    expect(await s.listFolders()).toEqual([{ id: F, name: 'Sermons', notes: 2 }]);
    // one that was made on another device and comes later has the last word about its name
    const key = s.newKey();
    await s.applySync(key, [{ k: `folder/${F}`, at: 50, box: s.lock(key, `folder/${F}`, 50, { name: 'Preaching', same_as: null, created_at: 40 }) }]);
    expect(await inFolder(s, a)).toBe('Preaching');
  });
});
