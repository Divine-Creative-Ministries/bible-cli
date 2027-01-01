import { describe, expect, it } from 'vitest';
import type { Plan } from '@bible-cli/api-schema';
import { settings, updateSettings } from '@/data/settings';
import { addKind, allHighlights, colorLegend, createPlan, deleteNote, getNote, getPlan, highlightsInRange, lastPlanDone, history, listNotes, listPlans, saveNote, setAnswered, setHighlight, setPlanCursor, setPrayed, timeByBook, toHear, voicePiece, voicesOf, writeWords } from '@/data/user';
import { palettes } from '@/theme/tokens';
import { readItem, takeFromWatch, type FromTray, type WatchItem } from '@/watch/heard';
import { daysAhead, watchMarks, watchPlan, watchPrayers, type Words } from '@/watch/pack';

const NOON = new Date(2026, 11, 28, 12).getTime();
const seen = () => true;
let n = 0;
const id = () => `01MB057DJK8MQWVY5Q90SDB${String(++n).padStart(3, '0')}`;
const mp4 = new Uint8Array(100_000).map((_, i) => i % 251);
const sound = { bytes: mp4.length, read: async (from: number, length: number) => mp4.slice(from, from + length) };
const spoken = (more: Partial<WatchItem> = {}): FromTray => ({ item: { id: id(), kind: 'voice', at: NOON - 3_600_000, seconds: 12.4, levels: [-50, -20, -10, -40], ...more }, sound });
const mark = (more: Partial<WatchItem>): FromTray => ({ item: { id: `m-${++n}`, kind: 'prayed', at: NOON, ...more } as WatchItem, sound: null });

describe('a note spoken on the watch', () => {
  it('is kept with its sound, on the day it was said', async () => {
    const one = spoken({ start: 23_041_010, end: 23_041_010 });
    const { done, voices } = await takeFromWatch([one], seen);
    expect(done).toEqual([one.item.id]);
    const note = (await getNote(one.item.id))!;
    expect(note).toMatchObject({ type: 'journal', body_md: '', created_at: one.item.at, written_at: one.item.at, anchors: [{ start: 23_041_010, end: 23_041_010 }], agent_visible: true });
    const [voice] = await voicesOf(note.id);
    expect(voice).toMatchObject({ id: voices[0], seconds: 12.4, created_at: one.item.at, parts: 2, here: 2 });
    expect(voice!.shape).toHaveLength(4);
    expect(await voicePiece(voice!.id, 1)).toEqual(mp4.slice(96_000));
    expect(await toHear()).toContain(voice!.id);
    // its words come later, and don't make it a note of a later day
    await writeWords(voice!.id, 'He is with me.');
    expect(await getNote(note.id)).toMatchObject({ body_md: 'He is with me.', written_at: one.item.at });
  });

  it('goes with the day of the plan it was made on', async () => {
    const plan = await createPlan({ name: 'Two', scope: 'Obadiah-Jonah', pace: 2, start_date: '2026-12-01' });
    const [one, lost] = [spoken({ plan, planDay: 1 }), spoken({ plan: 'gone', planDay: 1 })];
    await takeFromWatch([one, lost], seen);
    const note = (await getNote(one.item.id))!;
    expect(note).toMatchObject({ plan_id: plan, plan_day: 1 });
    expect(note.anchors.map((a) => Math.floor(a.start / 1000))).toEqual([31_001, 32_001]);
    expect(await getNote(lost.item.id)).toMatchObject({ anchors: [] });
  });

  it('is there once, however often it comes', async () => {
    const one = spoken();
    await takeFromWatch([one], seen);
    const before = (await listNotes()).length;
    expect(await takeFromWatch([one, one], seen)).toEqual({ done: [one.item.id, one.item.id], voices: [] });
    expect((await listNotes()).length).toBe(before);
    expect(await voicesOf(one.item.id)).toHaveLength(1);
  });

  it('gets its sound the next time when the phone was stopped in between', async () => {
    const one = spoken();
    const broken = { ...one, sound: { ...sound, read: async () => Promise.reject(new Error('full')) } };
    expect((await takeFromWatch([broken], seen)).done).toEqual([]);
    expect(await voicesOf(one.item.id)).toEqual([]);
    const again = await takeFromWatch([one], seen);
    expect(again.done).toEqual([one.item.id]);
    expect(await voicesOf(one.item.id)).toHaveLength(1);
  });

  it('stays deleted', async () => {
    const one = spoken();
    await takeFromWatch([one], seen);
    await deleteNote(one.item.id);
    expect(await takeFromWatch([one], seen)).toEqual({ done: [one.item.id], voices: [] });
    expect(await getNote(one.item.id)).toBeNull();
  });

  it('waits when its sound isn’t here', async () => {
    expect(await takeFromWatch([{ ...spoken(), sound: null }], seen)).toEqual({ done: [], voices: [] });
  });

  it('is hidden from agents when prayers start hidden', async () => {
    const [note, prayer] = [spoken(), spoken({ prayer: true })];
    await takeFromWatch([note, prayer], (p) => !p);
    expect(await getNote(note.item.id)).toMatchObject({ agent_visible: true });
    expect(await getNote(prayer.item.id)).toMatchObject({ type: 'prayer', agent_visible: false });
  });
});

describe('marks made on the watch', () => {
  it('a day prayed, and taken back', async () => {
    const prayer = await saveNote({ body_md: 'A job for Sam', type: 'prayer', anchors: [], agent_visible: true });
    await takeFromWatch([mark({ note: prayer, day: '2026-12-28', on: true })], seen);
    expect((await getNote(prayer))!.prayed).toEqual(['2026-12-28']);
    // both came at once, the later one first
    await takeFromWatch([mark({ note: prayer, day: '2026-12-27', on: false, at: NOON + 2 }), mark({ note: prayer, day: '2026-12-27', on: true, at: NOON + 1 }), mark({ note: prayer, day: 'soon', on: true })], seen);
    expect((await getNote(prayer))!.prayed).toEqual(['2026-12-28']);
  });

  it('a day of a plan, read, put back, and never behind where the phone is', async () => {
    const plan = await createPlan({ name: 'Mark', scope: 'Mark', pace: 1, start_date: '2026-12-01' });
    const at = async () => (await getPlan(plan))!.cursor;
    const read = (before: number, after: number, when: number) => mark({ kind: 'read', plan, before, after, at: when });
    await takeFromWatch([read(0, 1, NOON)], seen);
    expect(await at()).toBe(1);
    expect(await lastPlanDone()).toEqual({ plan, at: NOON, from: 0, to: 1 });
    // taken back, before the phone had said it heard the first one, which comes again
    await takeFromWatch([read(1, 0, NOON + 5)], seen);
    expect(await at()).toBe(0);
    await takeFromWatch([read(0, 1, NOON + 9)], seen);
    // read further here meanwhile
    await setPlanCursor(plan, 4, null);
    await takeFromWatch([read(1, 2, NOON + 10), read(1, 0, NOON + 11)], seen);
    expect(await at()).toBe(4);
  });

  it('a note Siri wrote down, once', async () => {
    const one: FromTray = { item: { id: id(), kind: 'text', at: NOON - 60_000, text: '  The light came first. ', start: 43_001_005, end: 43_001_005 }, sound: null };
    const [loose, empty] = [{ item: { id: id(), kind: 'text', at: NOON, text: 'Call Mom', prayer: true, start: 43_001_005, end: 43_002_001 }, sound: null } as FromTray, { item: { id: id(), kind: 'text', at: NOON, text: '  ' }, sound: null } as FromTray];
    expect((await takeFromWatch([one, loose, empty], (prayer) => !prayer)).done).toHaveLength(3);
    expect(await getNote(one.item.id)).toMatchObject({ type: 'journal', body_md: 'The light came first.', created_at: NOON - 60_000, written_at: NOON - 60_000, anchors: [{ start: 43_001_005, end: 43_001_005 }], agent_visible: true, spoken: 0 });
    // verses that make no sense are left off, and the words are kept all the same
    expect(await getNote(loose.item.id)).toMatchObject({ type: 'prayer', anchors: [], agent_visible: false });
    expect(await getNote(empty.item.id)).toBeNull();
    // changed or deleted here since, and it comes again
    await saveNote({ id: one.item.id, body_md: 'Light first.', type: 'journal', anchors: [], agent_visible: true });
    await deleteNote(loose.item.id);
    await takeFromWatch([one, loose], seen);
    expect((await getNote(one.item.id))!.body_md).toBe('Light first.');
    expect(await getNote(loose.item.id)).toBeNull();
  });

  it('a highlight, unless those verses were marked here since', async () => {
    const then = Date.now() - 60_000;
    const [a, z] = [45_008_028, 45_008_030];
    const on = async () => (await highlightsInRange(a, z)).sort((x, y) => x.verse_start - y.verse_start).map((h) => [h.verse_start % 1000, h.verse_end % 1000, h.color_key]);
    const high = (at: number, start: number, end: number, color?: string) => mark({ kind: 'mark', at, start, end, ...(color ? { color } : {}) });
    // three presses quickly, all told at once and out of order
    const three = [high(then + 2, a + 1, a + 1), high(then, a, z, 'sky'), high(then + 1, a, a, 'rose')];
    await takeFromWatch(three, seen);
    expect(await on()).toEqual([[28, 28, 'rose'], [30, 30, 'sky']]);
    // they come again, and nothing moves
    await takeFromWatch(three, seen);
    expect(await on()).toEqual([[28, 28, 'rose'], [30, 30, 'sky']]);
    // changed here after it was marked there
    await setHighlight([a], 'sage');
    await setHighlight([z], null);
    await takeFromWatch([high(then + 5, a, a, 'lilac'), high(then + 6, z, z, 'lilac')], seen);
    expect(await on()).toEqual([[28, 28, 'sage']]);
    // no color of ours, and no verses of one chapter
    await takeFromWatch([high(Date.now() + 5, a, a, 'plaid'), high(Date.now() + 5, a, 45_009_001, 'sky')], seen);
    expect(await on()).toEqual([[28, 28, 'sage']]);
  });

  it('what you listened to counts, and it’s where you go on from', async () => {
    const at = new Date(2026, 10, 3, 9).getTime();
    const heard = (more: Partial<WatchItem>) => mark({ kind: 'heard', voice: 'david', start: 34_002_004, end: 34_002_004, seconds: 95, ...more });
    const nahum = async () => (await timeByBook(2026))[33];
    updateSettings({ heard: { book: 1, chapter: 1, time: 5, voice: 'hays', at }, pauseHistory: false });
    await takeFromWatch([heard({ at: at + 1000, time: 40 }), heard({ at: at + 90_000, seconds: 30 })], seen);
    expect(settings.get().heard).toEqual({ book: 34, chapter: 2, time: 40, voice: 'david', at: at + 1000 });
    expect(await nahum()).toBe(125);
    expect((await history(50)).filter((h) => h.book === 34)).toMatchObject([{ chapter: 2, translation: 'KJV', read_at: at + 1000 }]);
    // stopped later here than there
    await takeFromWatch([heard({ at: at - 5, time: 7, voice: 'hays' }), heard({ at: at + 95_000, time: 7, voice: 'nobody' })], seen);
    expect(settings.get().heard).toMatchObject({ time: 40 });
    updateSettings({ pauseHistory: true });
    await takeFromWatch([heard({ at: at + 100_000, time: 60 })], seen);
    updateSettings({ pauseHistory: false });
    expect(settings.get().heard).toMatchObject({ time: 60 });
    expect(await nahum()).toBe(220);
  });

  it('leaves what it can’t read alone', () => {
    expect(readItem('{')).toBeNull();
    expect(readItem('{"id":"a","kind":"sing","at":1}')).toBeNull();
    expect(readItem('{"id":"a","kind":"read","at":1.6}')).toMatchObject({ at: 2 });
  });
});

describe('what the watch is given', () => {
  const words: Words = {
    verses: async (start, end) => {
      const out = [];
      for (let ch = Math.floor(start / 1000); ch <= Math.floor(end / 1000); ch++) for (let v = 1; v <= 3; v++) out.push({ verse_id: ch * 1000 + v, text: ` Verse ${v} `, bridge_end: v === 3 ? ch * 1000 + 4 : null });
      return out;
    },
  };

  it('the days ahead, with their words for as long as there’s room', async () => {
    const plan = await createPlan({ name: 'Luke', scope: 'Luke', pace: 2, start_date: '2026-12-01' });
    const plans: Plan[] = (await listPlans()).filter((p) => p.id === plan);
    const w = (await watchPlan(plans, null, NOON, words, 100_000))!;
    expect(w).toMatchObject({ id: plan, days: 12, from: 0, cursor: 0, pace: 2, length: 24, doneAt: 0 });
    expect(w.portions).toHaveLength(12);
    expect(w.portions[0]).toMatchObject({ day: 1, label: 'Luke 1–2' });
    expect(w.portions[0]!.chapters).toEqual([
      { name: 'Luke 1', at: 42_001, verses: [{ n: '1', text: 'Verse 1' }, { n: '2', text: 'Verse 2' }, { n: '3–4', text: 'Verse 3' }] },
      { name: 'Luke 2', at: 42_002, verses: expect.any(Array) },
    ]);
    const tight = (await watchPlan(plans, null, NOON, words, 400))!;
    expect(tight.portions.map((p) => !!p.chapters)).toEqual([true, true, ...Array(10).fill(false)]);
  });

  it('today’s day stays first once it’s done, so it can be taken back', async () => {
    const plan = await createPlan({ name: 'Ruth', scope: 'Ruth', pace: 1, start_date: '2026-12-01' });
    await setPlanCursor(plan, 1, { plan, at: NOON, from: 0, to: 1 });
    const w = (await watchPlan((await listPlans()).filter((p) => p.id === plan), await lastPlanDone(), NOON, words, 0))!;
    expect(w).toMatchObject({ from: 0, cursor: 1, doneAt: NOON, doneFrom: 0 });
    expect(w.portions[0]!.label).toBe('Ruth 1');
    expect(await watchPlan([], null, NOON, words, 0)).toBeUndefined();
  });

  it('prayers still being prayed, and how often', async () => {
    const a = await saveNote({ title: 'Mom', body_md: '**Peace** this week', type: 'prayer', anchors: [], agent_visible: false });
    for (const day of ['2026-12-03', '2026-12-28', '2026-12-10']) await setPrayed(a, day, true);
    const gone = await saveNote({ body_md: 'Rain', type: 'prayer', anchors: [], agent_visible: true });
    await setAnswered(gone, { on: '2026-12-20', how: null });
    const heard = spoken({ prayer: true });
    await takeFromWatch([heard], seen);
    const all = watchPrayers(await listNotes({ type: 'prayer' }));
    expect(all.find((p) => p.id === a)).toEqual({ id: a, title: 'Mom', words: 'Mom\n\nPeace this week', times: 3, first: '2026-12-03', recent: ['2026-12-28', '2026-12-10'] });
    expect(all.some((p) => p.id === gone)).toBe(false);
    expect(all.find((p) => p.id === heard.item.id)).toMatchObject({ title: 'A prayer you spoke', words: 'A prayer you spoke' });
  });

  it('your highlights, in the colors of a night page, and the kinds they are', async () => {
    const mine = await addKind({ label: 'Names of God', page: 20, shade: 2 });
    await setHighlight([58_001_001, 58_001_002, 58_001_004], 'amber');
    await setHighlight([58_002_001], mine);
    const { kinds, marks } = watchMarks(await colorLegend(), await allHighlights());
    expect(kinds.filter((k) => k.front).map((k) => k.label)).toEqual(['Promise', 'Command', 'Insight', 'Question', 'Prayer']);
    expect(kinds[0]).toEqual({ key: 'amber', label: 'Promise', color: palettes.dark.swatch.amber, behind: palettes.dark.highlight.amber, lean: 0, front: true });
    // one that isn't in front comes along when something is marked with it
    expect(kinds.find((k) => k.key === mine)).toMatchObject({ label: 'Names of God', front: false, color: expect.stringMatching(/^#[0-9a-f]{6}$/i), behind: expect.stringMatching(/^#[0-9a-f]{6}$/i) });
    const hebrews = marks.amber!.slice(marks.amber!.indexOf(58_001_001));
    expect(hebrews).toEqual([58_001_001, 58_001_002, 58_001_004, 58_001_004]);
    expect(marks[mine]).toEqual([58_002_001, 58_002_001]);
    expect(watchMarks(await colorLegend(), [])).toMatchObject({ marks: {}, kinds: { length: 5 } });
  });

  it('names its days by the phone’s calendar', () => {
    const days = daysAhead(NOON).map((d) => d.day);
    expect(days).toHaveLength(14);
    expect([days[0], days[4]]).toEqual(['2026-12-28', '2027-01-01']);
  });
});
