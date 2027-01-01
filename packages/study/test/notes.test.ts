/** Notes as a second memory: sermons, long ones, ones an agent laid out, and who may read them. */
import { MAX_NOTE_SENT, textMark, type Change, type StudyRecord } from '@bible-cli/api-schema';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONSENT_TEXT_VERSION, mayChange, prayersStartHidden } from '../src/consent.ts';
import { nodeHost } from '../src/node.ts';
import { applyChanges, collectStudy, collectSync, getNote, putBackNote, saveNote, setHost, setNoteVisible, syncNow, newKey, userDb } from '../src/index.ts';

beforeAll(() => setHost(nodeHost(':memory:')));

const SAID = 'grace is not earned first point it is given second point it is kept';
const LAID = '## Grace is not earned\n\n1. First point: **it is given**\n2. Second point: **it is kept**';
const claude = { kind: 'agent', agent_id: 'agt_1', display_name: 'Claude' } as const;
let n = 0;
const layout = (note_id: string, of: string, more = {}): Change => ({ rev: ++n, type: 'layout', id: `lay_${n}`, gone: false, layout: { note_id, of: textMark(of), title: 'Grace', body_md: LAID, source: claude, created_at: 1766000000000, ...more } });
const write = (body_md: string, more = {}) => saveNote({ body_md, type: 'sermon', anchors: [], agent_visible: true, ...more });

describe('a note an agent laid out', () => {
  it('is laid out here, says who did it, and can be put back', async () => {
    const id = await write(SAID);
    const arrived = await applyChanges([layout(id, SAID)]);
    expect(arrived).toEqual([{ kind: 'note', id, title: 'Grace', agent: 'Claude', at: 1766000000000, laid: true }]);
    expect(await getNote(id)).toMatchObject({ title: 'Grace', body_md: LAID, type: 'sermon', earlier: { title: null, body_md: SAID, by: 'Claude' }, source: { kind: 'user' } });
    await putBackNote(id);
    expect(await getNote(id)).toMatchObject({ title: null, body_md: SAID, earlier: null });
  });
  it('keeps the title you gave it', async () => {
    const id = await write(SAID, { title: 'Sunday' });
    await applyChanges([layout(id, SAID)]);
    expect(await getNote(id)).toMatchObject({ title: 'Sunday', body_md: LAID });
  });
  it('is left alone when you’ve changed it, hidden it or deleted it since', async () => {
    const changed = await write(`${SAID} and one more thing`);
    const hidden = await write(SAID);
    await setNoteVisible(hidden, false);
    expect(await applyChanges([layout(changed, SAID), layout(hidden, SAID), layout('01KDAAAAAAAAAAAAAAAAAAAAAA', SAID), layout(hidden, SAID, { body_md: '  ' })])).toEqual([]);
    expect(await getNote(changed)).toMatchObject({ body_md: `${SAID} and one more thing`, earlier: null });
    expect(await getNote(hidden)).toMatchObject({ body_md: SAID, earlier: null });
  });
  it('can’t be put back once you’ve written in it, because that would lose what you wrote', async () => {
    const id = await write(SAID);
    await applyChanges([layout(id, SAID)]);
    const { title, body_md, type, anchors, agent_visible } = (await getNote(id))!;
    const note = { id, title, body_md, type, anchors, agent_visible };
    // a new title alone changes nothing about the words
    await saveNote({ ...note, title: 'Sunday' });
    expect((await getNote(id))!.earlier).not.toBeNull();
    await saveNote({ ...note, body_md: `${LAID}\n\nAnd mine.` });
    expect((await getNote(id))!.earlier).toBeNull();
    await putBackNote(id);
    expect((await getNote(id))!.body_md).toBe(`${LAID}\n\nAnd mine.`);
  });
});

describe('what goes to agents, and to your other devices', () => {
  const sent = (all: StudyRecord[], id: string) => all.find((r) => r.id === id)?.data as { body_md: string; type: string } | null;
  it('sends a long sermon whole', async () => {
    const long = 'What the pastor said. '.repeat(5000); // 110,000 characters, about two hours
    const id = await write(long);
    expect(sent(await collectStudy(null), id)).toMatchObject({ body_md: long, type: 'sermon' });
    expect(long.length).toBeLessThan(MAX_NOTE_SENT);
  });
  it('carries how it was before to your other devices, and agents never see it', async () => {
    const id = await write(SAID);
    await applyChanges([layout(id, SAID)]);
    const key = newKey();
    const boxes = (await collectSync(key)).filter((r) => r.k === `note/${id}`);
    expect(boxes).toHaveLength(1);
    expect(JSON.stringify(sent(await collectStudy(null), id))).not.toContain(SAID);
    // as another device would find it: this one forgets, then reads it back
    await (await userDb()).runAsync('UPDATE notes SET body_md = ?, earlier = NULL, updated_at = 1 WHERE id = ?', 'older', id);
    await syncNow(key, async () => ({ rev: 1, records: boxes, more: false }) as never);
    expect(await getNote(id)).toMatchObject({ body_md: LAID, earlier: { body_md: SAID, by: 'Claude' } });
  });
});

describe('a prayer', () => {
  it('starts hidden only for whoever agreed to wording that said so', () => {
    for (const older of ['v1-2026-10', 'v2-2026-11', 'v3-2026-12', 'earlier']) expect(prayersStartHidden(older)).toBe(true);
    for (const now of [CONSENT_TEXT_VERSION, 'v5-2027-02', 'v12-2028-01', null, undefined]) expect(prayersStartHidden(now)).toBe(false);
  });
});

describe('changing what’s there', () => {
  it('is only for agents whose owner agreed to wording that says so', () => {
    for (const older of ['v3-2026-12', 'v4-2026-12', 'earlier', null, undefined]) expect(mayChange(older)).toBe(false);
    for (const now of [CONSENT_TEXT_VERSION, 'v5-2027-02', 'v12-2028-01']) expect(mayChange(now)).toBe(true);
  });
});
