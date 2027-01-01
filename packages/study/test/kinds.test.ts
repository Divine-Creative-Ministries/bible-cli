/** Your own kinds of highlights: made, changed, moved, put away, and the same on all your devices, an old one among them. */
import { DEFAULT_LEGEND, editRead, editSent, isHighlightKey, keyRead, keySent, kindOf, kindsShown, plainKey, type Change, type EditOp, type EditWas, type HighlightKey, type StudyEdit, type SyncRecord } from '@bible-cli/api-schema';
import { colorOn, contrast, FIVE, FIVE_KEYS, hueOf, nearestOf, PAGE_OF, type Ground } from '@bible-cli/open-light/hues';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nodeHost } from '../src/node.ts';

type Study = typeof import('../src/index.ts');
async function device(): Promise<Study> {
  vi.resetModules();
  const s = await import('../src/index.ts');
  s.setHost(nodeHost(':memory:'));
  return s;
}
const J = 43015000;
let s: Study;
beforeEach(async () => {
  s = await device();
});
const names = async (d: Study) => kindsShown(await d.colorLegend()).map((l) => l.label);
const FIVE_NAMES = ['Promise', 'Command', 'Insight', 'Question', 'Prayer'];

describe('the colors on the fan', () => {
  const all = Array.from({ length: 66 }, (_, i) => [0, 1, 2, 3].map((shade) => ({ page: i + 1, shade }))).flat();

  it('has the five where the legend says they are, exactly as they were', () => {
    for (const d of DEFAULT_LEGEND) {
      expect(d.page).toBe(PAGE_OF[d.key]);
      for (const ground of Object.keys(FIVE) as Ground[]) expect(colorOn(ground, d)).toBe(FIVE[ground][FIVE_KEYS.indexOf(d.key)]);
    }
  });

  it('can be read on in every light, whichever is picked', () => {
    const ink = { light: '#12131c', sepia: '#2a1a12', dark: '#f3ecdd' } as const;
    for (const [ground, words] of Object.entries(ink) as Array<[keyof typeof ink, string]>) for (const hue of all) expect(contrast(colorOn(ground, hue), words)).toBeGreaterThan(4.5);
  });

  it('finds the place of a color by its code', () => {
    for (const d of DEFAULT_LEGEND) expect(hueOf(colorOn('swatch', d))).toEqual({ page: d.page, shade: d.shade });
    expect(nearestOf(hueOf('#7a3fa0'))).toBe('lilac');
    expect(nearestOf(hueOf('#1d7a3a'))).toBe('sage');
    expect(all).toContainEqual(hueOf('#000000'));
    expect(all).toContainEqual(hueOf('#ffffff'));
  });
});

describe('a key', () => {
  it('is one of the five, or that and an id', () => {
    for (const ok of ['amber', 'sky.k3f9x2']) expect(isHighlightKey(ok)).toBe(true);
    for (const no of ['gold', 'amber.', 'amber.A1b2', 'amber.x"><b', 'amber.abc.def', '', null]) expect(isHighlightKey(no)).toBe(false);
    expect(plainKey('sky.k3f9x2')).toBe('sky');
  });
  it('travels as the nearest of the five, with what it really is beside it', () => {
    expect(keySent('sky.k3f9x2')).toEqual({ color_key: 'sky', own: 'sky.k3f9x2' });
    expect(keyRead(keySent('sky.k3f9x2'))).toBe('sky.k3f9x2');
    expect(keyRead(keySent('rose'))).toBe('rose');
    expect(keyRead({ color_key: 'rose', own: 'nonsense' })).toBe('rose');
    expect(keyRead({ color_key: 'puce' })).toBeNull();
  });
});

describe('kinds of highlights', () => {
  it('start as the five, and go on from there', async () => {
    expect(await names(s)).toEqual(FIVE_NAMES);
    const key = await s.addKind({ label: '  Names   of God ', page: 47, shade: 0 });
    expect(key).toMatch(/^sky\.[a-z0-9]{8}$/);
    expect(isHighlightKey(key)).toBe(true);
    expect((await s.colorLegend()).at(-1)).toEqual({ key, label: 'Names of God', page: 47, shade: 0, hidden: false });
    await s.setHighlight([J + 1], key);
    expect((await s.allHighlights())[0]!.color_key).toBe(key);
  });

  it('can be renamed, recolored and moved, the five as well', async () => {
    const key = await s.addKind({ label: 'Covenant', page: 18, shade: 1 });
    await s.moveKind(key, 0);
    await s.moveKind('lilac', 2);
    expect(await names(s)).toEqual(['Covenant', 'Promise', 'Prayer', 'Command', 'Insight', 'Question']);
    await s.moveKind(key, 99);
    await s.changeKind('rose', { label: 'Do this', page: 9, shade: 2 });
    await s.changeKind('sky', { label: '   ' });
    const legend = await s.colorLegend();
    expect(legend.map((l) => l.label)).toEqual(['Promise', 'Prayer', 'Do this', 'Insight', 'Question', 'Covenant']);
    expect(kindOf(legend, 'rose')).toMatchObject({ page: 9, shade: 2 });
  });

  it('are made once, however often the button is pressed', async () => {
    const [a, b] = await Promise.all([s.addKind({ label: 'Covenant', page: 18, shade: 1 }), s.addKind({ label: 'covenant ', page: 18, shade: 1 })]);
    expect(b).toBe(a);
    expect(await names(s)).toEqual([...FIVE_NAMES, 'Covenant']);
  });

  it('come back with another name when theirs has been given away', async () => {
    const first = await s.addKind({ label: 'Covenant', page: 18, shade: 1 });
    await s.setHighlight([J + 1], first);
    await s.changeKind(first, { hidden: true });
    const second = await s.addKind({ label: 'Covenant', page: 40, shade: 1 });
    expect(second).not.toBe(first);
    await s.changeKind(first, { hidden: false });
    expect(kindOf(await s.colorLegend(), first).label).toBe('Covenant 2');
    expect(kindOf(await s.colorLegend(), second).label).toBe('Covenant');
  });

  it('keep their color and name on what’s marked with them once they’re put away', async () => {
    const [used, unused] = [await s.addKind({ label: 'Covenant', page: 18, shade: 1 }), await s.addKind({ label: 'Oops', page: 20, shade: 1 })];
    await s.setHighlight([J + 1], used);
    for (const k of [used, unused, 'sage'] as HighlightKey[]) await s.changeKind(k, { hidden: true });
    expect(await names(s)).toEqual(['Promise', 'Command', 'Question', 'Prayer']);
    const legend = await s.colorLegend();
    expect(kindOf(legend, used).label).toBe('Covenant');
    // one that was never used has nothing to come back for
    expect(s.putAway(legend, await s.kindsUsed()).map((l) => l.label)).toEqual(['Insight', 'Covenant']);
    await s.changeKind(used, { hidden: false });
    expect(await names(s)).toContain('Covenant');
  });

  it('look like the nearest of the five until their name is here', async () => {
    await s.changeKind('sky', { label: 'Ask' });
    expect(kindOf(await s.colorLegend(), 'sky.zzzz9999')).toMatchObject({ key: 'sky.zzzz9999', label: 'Ask', page: 41, shade: 1 });
  });

  it('go to agents by the nearest of the five too, for a gateway that only knows those', async () => {
    const key = await s.addKind({ label: 'Covenant', page: 18, shade: 1 });
    await s.setHighlight([J + 1], key);
    await s.setHighlight([J + 2], 'rose');
    const up = await s.collectStudy(null);
    // `own` is always there, so a gateway can tell this from what an older version sends
    expect(up.filter((r) => r.type === 'highlight').map((r) => r.data)).toEqual([expect.objectContaining({ color_key: plainKey(key), own: key }), expect.objectContaining({ color_key: 'rose', own: null })]);
    expect((up.find((r) => r.type === 'legend')!.data as { entries: unknown[] }).entries.at(-1)).toEqual({ key, label: 'Covenant', page: 18, shade: 1, hidden: false });
  });

  it('are in a backup the same way', async () => {
    const key = await s.addKind({ label: 'Covenant', page: 18, shade: 1 });
    await s.setHighlight([J + 1], key);
    expect(await s.exportAll()).toMatchObject({ highlights: [{ color_key: plainKey(key), own: key }], color_legend: expect.arrayContaining([{ key, label: 'Covenant', page: 18, shade: 1, hidden: false }]) });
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
        if (had >= 0 && boxes[had]!.at > r.at) continue;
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

  it('have the same kinds in the same order', async () => {
    const { a, b, settle } = await pair();
    const mine = await a.addKind({ label: 'Covenant', page: 18, shade: 1 });
    await a.moveKind(mine, 1);
    await a.changeKind('sage', { hidden: true });
    await a.setHighlight([J + 1], mine);
    await settle();
    expect(await b.colorLegend()).toEqual(await a.colorLegend());
    expect((await b.allHighlights())[0]!.color_key).toBe(mine);
    await b.changeKind(mine, { label: 'Promised', shade: 3 });
    await settle();
    expect(kindOf(await a.colorLegend(), mine)).toMatchObject({ label: 'Promised', page: 18, shade: 3 });
  });

  it('can be put between two that were made at the same time', async () => {
    const { a, b, settle } = await pair();
    const [one, two] = [await a.addKind({ label: 'One', page: 18, shade: 1 }), await b.addKind({ label: 'Two', page: 47, shade: 1 })];
    await settle();
    const order = (await a.colorLegend()).map((l) => l.key);
    expect(order.slice(5).sort()).toEqual([one, two].sort());
    await a.moveKind('amber', 5);
    expect((await a.colorLegend()).map((l) => l.key)).toEqual(['rose', 'sage', 'sky', 'lilac', order[5], 'amber', order[6]]);
    await settle();
    expect(await b.colorLegend()).toEqual(await a.colorLegend());
  });

  /** What a version from before there were any would send: only what it knew. */
  const old = (d: Study, key: string, k: string, at: number, data: object): SyncRecord => ({ k, at, box: d.lock(key, k, at, data) });

  it('don’t lose a color when an older version says something about it', async () => {
    const key = s.newKey();
    const mine = await s.addKind({ label: 'Covenant', page: 18, shade: 1 });
    await s.changeKind('rose', { page: 9, shade: 2 });
    await s.moveKind('rose', 0);
    await s.setHighlight([J + 1], mine);
    const [h] = await s.allHighlights();
    const later = Date.now() + 5000;
    await s.applySync(key, [
      old(s, key, 'legend/rose', later, { label: 'Do this' }),
      old(s, key, `highlight/${h!.id}`, h!.updated_at, { verse_start: J + 1, verse_end: J + 1, color_key: plainKey(mine), tags: '[]', created_at: h!.created_at }),
    ], later);
    expect((await s.colorLegend())[0]).toEqual({ key: 'rose', label: 'Do this', page: 9, shade: 2, hidden: false });
    expect((await s.allHighlights())[0]!.color_key).toBe(mine);
    // another of the five is another color, though
    const other = (['amber', 'sage'] as const).find((k) => k !== plainKey(mine))!;
    await s.applySync(key, [old(s, key, `highlight/${h!.id}`, later, { verse_start: J + 1, verse_end: J + 1, color_key: other, tags: '[]', created_at: h!.created_at })], later);
    expect((await s.allHighlights())[0]!.color_key).toBe(other);
  });

  it('refuse one that makes no sense', async () => {
    const key = s.newKey();
    await s.applySync(key, [
      old(s, key, 'legend/sky.abcd1234', 5, { label: 'No color' }),
      old(s, key, 'legend/sky.abcd1235', 5, { label: 'Off the wheel', page: 67, shade: 1 }),
      old(s, key, 'legend/puce', 5, { label: 'Puce' }),
    ]);
    expect(await names(s)).toEqual(FIVE_NAMES);
  });
});

describe('an agent', () => {
  const claude = { kind: 'agent', agent_id: 'agt_1', display_name: 'Claude' } as const;
  let n = 0;
  const change = (op: EditOp, was: EditWas): Change & { edit: StudyEdit } => {
    const id = `edt_01KDAAAAAAAAAAAAAAAAAAAA${String(++n).padStart(2, '0')}`;
    return { rev: n, type: 'edit', id, gone: false, edit: editSent({ id, source: claude, created_at: Date.now(), upto: Date.now() + 1000, title: 'Changed it', op, was }) };
  };
  const NEW = 'lilac.cov3nant' as const;

  it('can make one and mark with it, and you can take both back', async () => {
    const made = change({ do: 'kind', key: NEW, set: { label: 'Covenant', page: 30, shade: 2 } }, { do: 'kind', set: null });
    const marked = change({ do: 'highlight', at: [{ start: J + 4, end: J + 5, color: NEW }], made: [], over: [] }, { do: 'highlight', at: [{ start: J + 4, end: J + 5, color: null }] });
    // what an older version of the app is told
    expect(marked.edit.op).toMatchObject({ at: [{ color: 'lilac', own: NEW }] });
    expect(editRead(marked.edit).op).toEqual({ do: 'highlight', at: [{ start: J + 4, end: J + 5, color: NEW }], made: [], over: [] });
    expect(await s.applyChanges([made, marked])).toHaveLength(2);
    expect((await s.colorLegend()).at(-1)).toEqual({ key: NEW, label: 'Covenant', page: 30, shade: 2, hidden: false });
    expect((await s.allHighlights())[0]!.color_key).toBe(NEW);
    expect(await s.undoEdit(marked.id)).toBe(true);
    expect(await s.allHighlights()).toEqual([]);
    expect(await s.undoEdit(made.id)).toBe(true);
    expect(await names(s)).toEqual(FIVE_NAMES);
  });

  it('changes only what you haven’t changed since when it’s taken back', async () => {
    const c = change({ do: 'kind', key: 'rose', set: { label: 'Do this', page: 9, shade: 2 } }, { do: 'kind', set: { label: 'Command', page: 13, shade: 1 } });
    await s.applyChanges([c]);
    expect(kindOf(await s.colorLegend(), 'rose')).toMatchObject({ label: 'Do this', page: 9, shade: 2 });
    vi.setSystemTime(Date.now() + 5000);
    await s.changeKind('rose', { label: 'Mine' });
    expect(await s.undoEdit(c.id)).toBe(true);
    expect(kindOf(await s.colorLegend(), 'rose')).toMatchObject({ label: 'Mine', page: 13, shade: 1 });
    vi.useRealTimers();
  });

  it('leaves a color you’ve picked since alone, even when half of it is still the same', async () => {
    const c = change({ do: 'kind', key: 'rose', set: { label: 'Do this', page: 9, shade: 2 } }, { do: 'kind', set: { label: 'Command', page: 13, shade: 1 } });
    await s.applyChanges([c]);
    vi.setSystemTime(Date.now() + 5000);
    await s.changeKind('rose', { page: 40 });
    expect(await s.undoEdit(c.id)).toBe(true);
    expect(kindOf(await s.colorLegend(), 'rose')).toMatchObject({ label: 'Command', page: 40, shade: 2 });
    vi.useRealTimers();
  });
});
