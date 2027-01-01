/** Recordings and their notes, in a real database. */
import { randomBytes } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Study = typeof import('../src/index.ts');
let s: Study;
beforeEach(async () => {
  vi.resetModules();
  s = await import('../src/index.ts');
  const { nodeHost } = await import('../src/node.ts');
  s.setHost(nodeHost(':memory:'));
});

const note = (body_md = '', more = {}) => s.saveNote({ body_md, type: 'prayer', anchors: [], agent_visible: false, spoken: true, ...more });
const keep = (note_id: string, sound: Uint8Array, seconds = 5) => s.saveVoice({ note_id, seconds, shape: '0909', bytes: sound.length }, (from, n) => sound.subarray(from, from + n));
const soundOf = async (id: string) => {
  const v = (await s.getVoice(id))!;
  return Buffer.concat(await Promise.all(Array.from({ length: v.parts }, async (_, n) => (await s.voicePiece(id, n))!)));
};

describe('a recording', () => {
  it('comes back byte for byte, however long it is', async () => {
    const id = await note();
    for (const n of [1, s.VOICE_PIECE - 1, s.VOICE_PIECE, s.VOICE_PIECE + 1, s.VOICE_PIECE * 2 + 50]) {
      const sound = randomBytes(n);
      const v = await keep(id, sound);
      expect((await s.getVoice(v))!).toMatchObject({ note_id: id, parts: Math.ceil(n / s.VOICE_PIECE), here: Math.ceil(n / s.VOICE_PIECE), heard: 0, kind: 'm4a' });
      expect((await soundOf(v)).equals(sound)).toBe(true);
    }
    expect((await s.voicesOf(id)).length).toBe(5);
    expect((await s.spokenSeconds()).get(id)).toBe(25);
  });

  it('is kept whole or not at all', async () => {
    const id = await note('Some words');
    await expect(s.saveVoice({ note_id: id, seconds: 60, shape: '', bytes: s.VOICE_PIECE * 2 }, (from) => { if (from) throw new Error('the disk is full'); return new Uint8Array(s.VOICE_PIECE); })).rejects.toThrow('the disk is full');
    expect(await s.voicesOf(id)).toEqual([]);
    expect(await s.voiceSize()).toBe(0);
    await s.deleteNote(id);
    await expect(keep(id, randomBytes(10))).rejects.toThrow('gone');
  });

  it('gives its note words once, after what was written', async () => {
    const id = await note('Typed first. ');
    const v = await keep(id, randomBytes(10));
    await s.waitToHear(v);
    expect(await s.writeWords(v, ' Lord, thank you. ')).toBe(true);
    expect((await s.getNote(id))!.body_md).toBe('Typed first.\n\nLord, thank you.');
    expect(await s.writeWords(v, 'Lord, thank you.')).toBe(false);
    expect((await s.getNote(id))!.body_md).toBe('Typed first.\n\nLord, thank you.');
    expect(await s.toHear()).toEqual([]);
    expect((await s.getVoice(v))!.heard).toBe(1);
  });

  it('with nothing to hear in it leaves the note alone', async () => {
    const id = await note();
    const v = await keep(id, randomBytes(10));
    expect(await s.writeWords(v, '  ')).toBe(false);
    expect((await s.getNote(id))!).toMatchObject({ body_md: '', spoken: 1 });
    expect((await s.getVoice(v))!.heard).toBe(1);
  });

  it('deleted, leaves its words, and takes an empty note along', async () => {
    const id = await note();
    const v = await keep(id, randomBytes(10));
    const w = await keep(id, randomBytes(10));
    expect(await s.deleteVoice(v)).toEqual({ noteGone: false });
    expect((await s.getNote(id))!.spoken).toBe(1);
    expect(await s.deleteVoice(w)).toEqual({ noteGone: true });
    expect(await s.getNote(id)).toBeNull();
    expect(await s.voiceSize()).toBe(0);

    const kept = await note('Words');
    const x = await keep(kept, randomBytes(10));
    expect(await s.deleteVoice(x)).toEqual({ noteGone: false });
    expect((await s.getNote(kept))!).toMatchObject({ body_md: 'Words', spoken: 0 });
  });

  it('stays with a deleted note while that can be put back, and goes with it for good', async () => {
    const id = await note('Words');
    const v = await keep(id, randomBytes(200_000));
    await s.deleteNote(id);
    // it's out of a backup and out of the count from the start
    expect(await s.voiceSize()).toBe(0);
    expect((await s.exportAll()).voices).toEqual([]);
    for await (const p of s.voicePieces()) expect(p).toBeUndefined();
    expect(await s.putBackDeleted('note', id)).toBe(true);
    expect((await s.getVoice(v))!.here).toBe(3);

    await s.deleteNote(id);
    await s.deleteForGood([{ kind: 'note', id }]);
    expect(await s.getVoice(v)).toBeNull();
    expect(await s.voicePiece(v, 0)).toBeNull();
    const db = await s.userDb();
    expect(await db.getAllAsync('SELECT data FROM voice_parts WHERE data <> ?', '')).toEqual([]);
  });
  it('goes by itself 30 days after its note was deleted', async () => {
    const id = await note('Words');
    const v = await keep(id, randomBytes(10));
    await s.deleteNote(id);
    await s.clearOldDeleted(Date.now() + 29 * 86_400_000);
    expect(await s.getVoice(v)).not.toBeNull();
    await s.clearOldDeleted(Date.now() + 31 * 86_400_000);
    expect(await s.getVoice(v)).toBeNull();
    expect(await s.putBackDeleted('note', id)).toBe(false);
  });

  it('is in a backup a piece at a time, and nowhere else in it', async () => {
    const v = await keep(await note(), randomBytes(s.VOICE_PIECE + 5));
    const all = [];
    for await (const p of s.voicePieces()) all.push(p);
    expect(all.map((p) => [p.voice_id, p.n]).sort((a, b) => Number(a[1]) - Number(b[1]))).toEqual([[v, 0], [v, 1]]);
    const file = await s.exportAll();
    expect(file.voices).toHaveLength(1);
    expect(JSON.stringify(file).length).toBeLessThan(5000);
  });
});

describe('a note for a plan', () => {
  const plan = { id: '01JGZZZZZZZZZZZZZZZZZZZZZZ', pace: 1, units: [{ label: 'John 1', start: 43001001, end: 43001999 }] };
  const ask = { type: 'reflect', text: 'Where did you see grace?' } as const;
  it('can be only a recording, and emptying its words doesn’t delete it', async () => {
    const id = (await s.writeForPlan(plan, ask, { id: null, day: 1, text: '', visible: true, spoken: true }))!;
    const v = await keep(id, randomBytes(10));
    await s.writeWords(v, 'In the first line.');
    expect(await s.writeForPlan(plan, ask, { id, day: 1, text: ' ', visible: true })).toBe(id);
    expect((await s.getNote(id))!).toMatchObject({ body_md: '', spoken: 1, plan_day: 1 });
    // with the recording gone, there's nothing left of it
    await s.deleteVoice(v);
    expect(await s.getNote(id)).toBeNull();
    expect(await s.writeForPlan(plan, ask, { id: null, day: 1, text: ' ', visible: true })).toBeNull();
  });
});

describe('a shape', () => {
  it('is loud where they were loud, and flat when nobody spoke', () => {
    expect(s.shapeOf([])).toBe('');
    expect(s.shapeOf([-160, -160, -Infinity])).toBe('000');
    expect(s.shapeOf([-60, -25, 0], 3)).toBe('059');
    const long = s.shapeOf(Array.from({ length: 1000 }, (_, i) => (i < 500 ? -160 : -10)));
    expect(long).toHaveLength(s.SHAPE_STEPS);
    expect(long).toMatch(/^0+9+$/);
    // softly all the way through still shows
    expect(s.shapeOf([-40, -50], 2)).toBe('90');
  });
});

describe('how long it is', () => {
  it('reads like a clock, and is said in words', () => {
    expect([0, 9.6, 65, 725, 3600].map(s.runTime)).toEqual(['0:00', '0:10', '1:05', '12:05', '60:00']);
    expect([0, 1, 61, 120].map(s.runTimeSaid)).toEqual(['0 seconds', '1 second', '1 minute 1 second', '2 minutes']);
  });
});
