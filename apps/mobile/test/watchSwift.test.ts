/**
 * The watch's own code (watch/Shared), run on this Mac with what the phone
 * really sends. It has to read it, and to show the same after something is done
 * there as the phone does once it has heard about it.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allHighlights, colorLegend, createPlan, dayOf, lastPlanDone, listNotes, listPlans, saveNote, setHighlight, setPrayed } from '@/data/user';
import { readItem, takeFromWatch, type WatchItem } from '@/watch/heard';
import { daysAhead, watchMarks, watchPlan, watchPrayers, type ForWatch, type WatchPortion, type WatchPrayer } from '@/watch/pack';

const swift = process.platform === 'darwin' && spawnSync('xcrun', ['-f', 'swiftc']).status === 0;
const dir = mkdtempSync(path.join(tmpdir(), 'watch-'));
const tool = path.join(dir, 'watch');
const NOON = new Date(2026, 11, 28, 12).getTime();
const EVE = new Date(2026, 11, 27, 21).getTime();

interface Shown {
  ready: boolean;
  verse?: string;
  translation?: string;
  marked: Record<string, string>;
  place?: string;
  finished?: WatchPortion;
  next?: WatchPortion;
  ended?: boolean;
  prayers: WatchPrayer[];
  said: Array<string | null>;
  prayed: boolean[];
  items: string[];
  id: string;
  thinned: number[];
}
const onWatch = (study: ForWatch, items: WatchItem[] = [], now = NOON): Shown => JSON.parse(execFileSync(tool, { input: JSON.stringify({ study, items, now }), encoding: 'utf8' }));

let plan = '';
/** The study as the phone packs it. */
async function pack(now = NOON): Promise<ForWatch> {
  const words = {
    verses: async (start: number) => [{ verse_id: start - (start % 1000), text: 'A song' }, { verse_id: start - (start % 1000) + 1, text: 'Verse “1”', bridge_end: start - (start % 1000) + 2 }],
  };
  return {
    ready: true,
    verses: daysAhead(now).map(({ day }, i) => ({ day, ref: `Psalm ${i + 1}:1`, text: 'Yes', start: 19_000_001 + (i + 1) * 1000, end: 19_000_001 + (i + 1) * 1000 })),
    plan: await watchPlan((await listPlans()).filter((p) => p.id === plan), await lastPlanDone(), now, words, 10_000),
    translation: 'WEB',
    voice: 'hays',
    prayers: watchPrayers(await listNotes({ type: 'prayer' })),
    ...watchMarks(await colorLegend(), await allHighlights()),
    place: { verse: 43_003_016, name: 'John 3', time: 122, voice: 'hays', at: NOON },
  };
}
const seen = ({ finished, next, ended, prayers, said, prayed, marked }: Shown) => ({ finished, next, ended, prayers, said, prayed, marked });

describe.skipIf(!swift)('the watch’s own code', () => {
  beforeAll(() => {
    const shared = path.join(__dirname, '../watch/Shared');
    const files = readdirSync(shared).filter((f) => ['Study.swift', 'Shelf.swift'].includes(f)).map((f) => path.join(shared, f));
    execFileSync('xcrun', ['swiftc', ...files, path.join(__dirname, '../watch/test/main.swift'), '-o', tool], { stdio: 'pipe' });
  }, 120_000);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('reads what the phone gives it', async () => {
    plan = await createPlan({ name: 'Ruth', scope: 'Ruth', pace: 2, start_date: '2026-12-01' });
    const study = await pack();
    const w = onWatch(study);
    expect(w).toMatchObject({ ready: true, verse: 'Psalm 1:1', translation: 'WEB', place: 'John 3', ended: false, next: study.plan!.portions[0], prayers: [] });
    expect(w.next!.chapters![0]!.verses.map((v) => v.n)).toEqual(['', '1–2']);
    expect(onWatch(study, [], NOON + 3 * 86_400_000).verse).toBe('Psalm 4:1');
    expect(onWatch({ ready: false, verses: [], prayers: [] })).toMatchObject({ ready: false, prayers: [] });
  });

  it('shows what was done there the way the phone will', async () => {
    const mom = await saveNote({ body_md: 'Mom', type: 'prayer', anchors: [], agent_visible: true });
    const sam = await saveNote({ body_md: 'A job for Sam', type: 'prayer', anchors: [], agent_visible: true });
    await setPrayed(sam, '2025-12-03', true);
    // both of these are older than what's done on the watch
    await setHighlight([8_001_001, 8_001_002, 8_001_003], 'amber', EVE - 50);
    await setHighlight([8_001_016], 'sky', EVE - 40);
    const before = await pack(EVE);
    const did: WatchItem[] = [];
    let n = 0;
    const steps: Array<Partial<WatchItem> & { kind: WatchItem['kind']; at: number }> = [
      { kind: 'prayed', at: EVE, note: mom, day: dayOf(EVE), on: true },
      { kind: 'read', at: EVE + 1, plan, before: 0, after: 2 },
      { kind: 'read', at: EVE + 2, plan, before: 2, after: 0 },
      { kind: 'read', at: EVE + 3, plan, before: 0, after: 2 },
      { kind: 'prayed', at: NOON - 9, note: sam, day: dayOf(NOON), on: true },
      { kind: 'prayed', at: NOON - 8, note: mom, day: dayOf(NOON), on: true },
      { kind: 'prayed', at: NOON - 7, note: mom, day: dayOf(NOON), on: false },
      { kind: 'read', at: NOON - 6, plan, before: 2, after: 4 },
      { kind: 'mark', at: NOON - 5, start: 8_001_002, end: 8_001_002, color: 'rose' },
      { kind: 'mark', at: NOON - 4, start: 8_001_016, end: 8_001_016 },
      { kind: 'heard', at: NOON - 3, start: 8_001_016, end: 8_001_016, seconds: 20, time: 90, voice: 'hays' },
      { kind: 'mark', at: NOON - 2, start: 8_001_016, end: 8_001_018, color: 'sage' },
      { kind: 'mark', at: NOON - 1, start: 8_001_003, end: 8_001_017 },
    ];
    for (const step of steps) {
      const item = { id: `S-${++n}`, ...step };
      did.push(item);
      const now = item.at;
      // the watch, which hasn't been given anything new since the evening before
      const there = onWatch(before, did, now);
      // goes to the phone as the watch writes it
      await takeFromWatch([{ item: readItem(there.items.at(-1)!)!, sound: null }], () => true);
      expect(seen(there), `after ${n}`).toEqual(seen(onWatch(await pack(now), [], now)));
      // and hearing it again on top of what the phone made of it changes nothing
      expect(seen(onWatch(await pack(now), did, now)), `again after ${n}`).toEqual(seen(there));
    }
    const end = onWatch(before, did);
    expect(end).toMatchObject({ ended: true, finished: { day: 2, label: 'Ruth 3–4' } });
    expect(end.next).toBeUndefined();
    expect([...end.said].sort()).toEqual(['Prayed 2 times since December 3, 2025', 'Prayed on December 27']);
    expect([...end.prayed].sort()).toEqual([false, true]);
    expect(end.marked).toEqual({ 8001001: 'amber', 8001002: 'rose', 8001018: 'sage' });
  });

  it('names a recording the way the study names a note, and says how loud it was in few enough numbers', async () => {
    const w = onWatch(await pack());
    expect(w.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    // the study's own ids start with when they were made, in the same letters
    expect([...w.id.slice(0, 10)].reduce((t, c) => t * 32 + '0123456789ABCDEFGHJKMNPQRSTVWXYZ'.indexOf(c), 0)).toBe(NOON);
    // every stretch has a loud moment in it, but the last, which is only silence
    expect(w.thinned).toEqual([...Array(599).fill(-30), -160]);
  });
});
