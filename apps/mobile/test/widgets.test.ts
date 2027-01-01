import appJson from '../app.json';
import { describe, expect, it } from 'vitest';
import { answered, type ActivityEvent, type ConnectedAgent, type Highlight } from '@bible-cli/api-schema';
import { colorOn } from '@bible-cli/open-light/hues';
import { advancePlan, createPlan, DEFAULT_LEGEND, lastPlanDone, listPlans, portionName, setPlanCursor } from '@/data/user';
import { agentsProps, agentsTimeline, markChoices, marksTimeline, pressed, runs, slotsFrom, todayProps, turn, yearProps } from '@/widgets/build';
import type { TodayProps } from '@/widgets/types';

const NOON = new Date(2026, 11, 23, 12).getTime();
const HOUR = 3_600_000;

/** What the widget itself does when its button is pressed. */
const done = (p: TodayProps, at: number): TodayProps => ({ ...p, done: p.done + 1, doneAt: at });
const undo = (p: TodayProps): TodayProps => ({ ...p, done: p.done - 1, doneAt: 0 });

describe('your year', () => {
  it('names the three books with the most time', () => {
    const by = new Array<number>(66).fill(0);
    by[18] = 11 * 3600;
    by[42] = 80 * 60;
    by[44] = 45 * 60;
    by[0] = 30; // a glance
    const y = yearProps(2026, by, 'day', 'night');
    expect(y.top).toEqual([{ name: 'Psalms', time: '11h' }, { name: 'John', time: '1h 20m' }, { name: 'Romans', time: '45m' }]);
    expect(y.total).toBe('13h in 3 books');
    expect(y.says).toContain('Psalms, 11 hours; John, 1 hour 20 minutes');
  });
  it('says so when there’s nothing yet', () => {
    expect(yearProps(2027, new Array<number>(66).fill(0), '', '')).toMatchObject({ year: '2027', top: [], total: '' });
  });
});

describe('today’s reading', () => {
  const units = (...at: Array<[number, number]>) => at.map(([b, c]) => ({ label: '', start: b * 1e6 + c * 1000, end: b * 1e6 + c * 1000 + 999 }));
  it('names a day’s chapters', () => {
    expect(portionName(units([43, 12]))).toBe('John 12');
    expect(portionName(units([19, 23]))).toBe('Psalm 23');
    expect(portionName(units([1, 4], [1, 5], [1, 6]))).toBe('Genesis 4–6');
    expect(portionName(units([31, 1], [32, 1], [32, 2]))).toBe('Obadiah 1, Jonah 1–2');
  });

  it('carries a press on the widget back to the plan, and takes it back', async () => {
    const id = await createPlan({ name: 'Mark', scope: 'Mark', pace: 3, start_date: '2026-12-01' });
    const shown = async (now = NOON) => todayProps(await listPlans(), await lastPlanDone(), now);
    const cursor = async () => (await listPlans())[0]!.cursor;
    const carry = async (p: TodayProps) => {
      const change = pressed(p, await cursor());
      if (change) await setPlanCursor(p.plan, change.cursor, change.last);
      return change;
    };

    let w = await shown();
    expect(w.portions.map((p) => p.label)).toEqual(['Mark 1–3', 'Mark 4–6', 'Mark 7–9', 'Mark 10–12', 'Mark 13–15', 'Mark 16']);
    expect(w).toMatchObject({ plan: id, days: 6, done: 0, from: 0 });
    expect(await carry(w)).toBeNull();

    // two days go by without the app
    w = done(done(w, NOON - 24 * HOUR), NOON);
    expect(await carry(w)).toMatchObject({ cursor: 6 });
    expect(await cursor()).toBe(6);
    w = await shown();
    expect(w).toMatchObject({ done: 1, doneAt: NOON, from: 3, cursor: 6 });
    expect(w.portions[1]!.label).toBe('Mark 7–9');
    // the same press isn't counted twice
    expect(await carry(w)).toBeNull();

    expect(await carry(undo(w))).toEqual({ cursor: 3, last: null });
    w = await shown();
    expect(w).toMatchObject({ done: 0, from: 3 });

    // tomorrow, what was done today is behind you
    await carry(done(w, NOON));
    expect(await shown(NOON + 24 * HOUR)).toMatchObject({ done: 0, from: 6 });
    // to the end, where the last day is short
    for (const day of [2, 3, 4, 5]) await carry(done(await shown(NOON + day * 24 * HOUR), NOON + day * 24 * HOUR));
    expect(await cursor()).toBe(16);
    expect(await shown(NOON + 5 * 24 * HOUR)).toMatchObject({ plan: id, done: 1, portions: [{ day: 6, label: 'Mark 16' }] });
    expect(await shown(NOON + 6 * 24 * HOUR)).toMatchObject({ plan: '', portions: [] });
  });

  it('never takes back what was marked in the app', async () => {
    const id = await createPlan({ name: 'Ruth', scope: 'Ruth', pace: 1, start_date: '2026-12-01' });
    const w = todayProps((await listPlans()).filter((p) => p.id === id), null, NOON);
    await advancePlan(id, 1);
    await advancePlan(id, 1);
    expect(pressed(done(w, NOON), 2)).toBeNull();
    expect(pressed(done(done(done(w, NOON), NOON), NOON), 2)).toMatchObject({ cursor: 3 });
    // marked in the app counts as done today on the widget too
    const at = Date.now();
    expect(todayProps((await listPlans()).filter((p) => p.id === id), await lastPlanDone(), at)).toMatchObject({ done: 1, from: 1, cursor: 2 });
  });
});

describe('your highlights', () => {
  it('shows each once before any comes back, and never the same one twice running', () => {
    for (const n of [1, 2, 3, 5, 12, 40]) {
      const seen = Array.from({ length: n * 6 }, (_, i) => turn(n, 82_000 * n + i));
      for (let r = 0; r < 6; r++) expect(new Set(seen.slice(r * n, (r + 1) * n)).size).toBe(n);
      if (n > 1) seen.forEach((x, i) => expect(x).not.toBe(seen[i + 1]));
    }
  });
  it('changes four times a day, starting with the stretch we’re in', () => {
    const slots = slotsFrom(NOON, 2);
    expect(slots.map((s) => new Date(s.at).getHours())).toEqual([11, 16, 20, 5, 11, 16, 20]);
    slots.forEach((s, i) => expect(s.n).toBe(slots[0]!.n + i));
    const early = slotsFrom(new Date(2026, 11, 23, 2).getTime(), 1);
    expect([new Date(early[0]!.at).getDate(), new Date(early[0]!.at).getHours()]).toEqual([22, 20]);
    // the same hour looks the same however often the app writes it
    expect(slotsFrom(NOON + HOUR, 2)[0]).toEqual(slots[0]);
  });
  const mark = (id: string, start: number, end: number, color_key: Highlight['color_key']): Highlight => ({ id, verse_start: start, verse_end: end, color_key, tags: [], created_at: 0, updated_at: 0, deleted_at: null });
  const all = [mark('a', 19023001, 19023006, 'amber'), mark('b', 43001005, 43001005, 'sky'), mark('c', 45008028, 45008028, 'amber')];
  const legend = DEFAULT_LEGEND.map((l) => (l.key === 'amber' ? { ...l, label: 'Hold on to' } : l));
  it('offers the colors and books you’ve used, by the names you gave them', () => {
    expect(markChoices(all, legend).map((c) => [c.name, c.value, c.subtitle])).toEqual([
      ['Everything', 'Everything', '3 highlights'],
      ['Hold on to', 'amber', '2 highlights'],
      ['Question', 'sky', '1 highlight'],
      ['Psalms', 'book-19', '1 highlight'],
      ['John', 'book-43', '1 highlight'],
      ['Romans', 'book-45', '1 highlight'],
    ]);
  });
  it('starts on a choice the build accepts and the widget knows', () => {
    const plugin = appJson.expo.plugins.find((p) => p[0] === 'expo-widgets')![1] as { widgets: { name: string; ios: { configuration?: { parameters: { show: { default: string; values: { value: string }[] } } } } }[] };
    const { default: first, values } = plugin.widgets.find((w) => w.name === 'Marks')!.ios.configuration!.parameters.show;
    // expo-widgets writes each one as a case in Swift, and stops the build otherwise
    for (const v of [first, ...values.map((x) => x.value)]) expect(v).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/);
    expect(markChoices(all, legend)[0]!.value).toBe(first);
  });
  it('picks a verse for every choice, and one verse of a passage too long to show', async () => {
    const quote = async (a: number, z: number) => 'x'.repeat((z - a + 1) * 100);
    const line = await marksTimeline(all, legend, NOON, quote);
    expect(line).toHaveLength(3 + 4 * 4); // what's left of today, and four whole days
    for (const { picks } of line) {
      expect(Object.keys(picks)).toEqual(['Everything', 'amber', 'sky', 'book-19', 'book-43', 'book-45']);
      expect(picks.sky).toMatchObject({ ref: 'John 1:5', url: 'biblecli://read/43001005?to=43001005', label: 'Question' });
      expect(picks['book-19']!.text).toHaveLength(100);
      expect(picks['book-19']!.ref).toMatch(/^Psalm 23:[1-6]$/);
      expect(['amber']).toContain(picks.amber!.color);
    }
    expect(await marksTimeline([], legend, NOON, quote)).toEqual([]);
  });
  it('brings the color along when it’s one you picked, because the widget only knows the five', async () => {
    const own = { key: 'sky.abcd1234' as const, label: 'Names of God', page: 48, shade: 1, hidden: false };
    const kinds = [...DEFAULT_LEGEND.map((l) => (l.key === 'amber' ? { ...l, page: 12 } : l)), own];
    const line = await marksTimeline([mark('a', 43001001, 43001001, own.key), mark('b', 43001002, 43001002, 'amber'), mark('c', 43001003, 43001003, 'rose')], kinds, NOON, async () => 'x');
    const { picks } = line[0]!;
    expect(picks[own.key]).toMatchObject({ label: 'Names of God', notch: '\ue016', own: { day: colorOn('light', own), night: colorOn('dark', own) } });
    expect(picks.amber!.own!.day).toBe(colorOn('light', { page: 12, shade: 1 }));
    expect(picks.rose).not.toHaveProperty('own');
    expect(markChoices([mark('a', 43001001, 43001001, own.key)], kinds).map((c) => c.name)).toEqual(['Everything', 'Names of God', 'John']);
  });
});

describe('agents at work', () => {
  let seq = 0;
  const event = (agent_id: string, tool: string, minutesAgo: number, status: ActivityEvent['status'] = 'ok'): ActivityEvent => ({ seq: ++seq, ts: NOON - minutesAgo * 60_000, agent_id, tool, status, count: 1 });
  const agents = [{ id: 'c', name: 'Claude' }, { id: 'x', name: 'Study Buddy' }] as ConnectedAgent[];
  const log = [event('c', 'search', 200), event('c', 'read', 42), event('c', 'save_note', 40, 'saved'), event('x', 'read', 39), event('c', 'lemma', 38)];
  it('tells it as pieces of work, named for what was saved', () => {
    expect(runs(log).map((r) => [r.agent, r.steps, r.event.tool])).toEqual([['c', 3, 'save_note'], ['x', 1, 'read'], ['c', 1, 'search']]);
    const p = agentsProps(agents, log, 0, NOON);
    expect(p.rows[0]).toMatchObject({ icon: 'claude', name: 'Claude', says: 'Saved a note', steps: '3 steps', when: '38 min ago' });
    expect(p.rows[1]).toMatchObject({ icon: '', initials: 'SB', says: 'Read Scripture', steps: '' });
    expect(p.url).toBe('biblecli://agents');
  });
  it('says one is waiting only while it is', () => {
    const asked = [event('x', 'save_note', 1, 'pending_approval'), event('c', 'search', 2), event('c', 'save_widget', 90, 'pending_approval')];
    const [note, , widget] = asked.map((e) => e.seq) as [number, number, number];
    const says = (waiting: number[]) => agentsProps(agents, answered(asked, waiting), waiting.length, NOON).rows.map((r) => r.says);
    expect(says([note, widget])).toEqual(['Waiting for your OK', 'Searched the Bible', 'Waiting for your OK']);
    // whichever of them you answered, and not only the older one
    expect(says([note])).toEqual(['Waiting for your OK', 'Searched the Bible', 'Asked for your OK']);
    expect(says([widget])).toEqual(['Asked for your OK', 'Searched the Bible', 'Waiting for your OK']);
    expect(says([])).toEqual(['Asked for your OK', 'Searched the Bible', 'Asked for your OK']);
    expect(answered(answered(asked, [note]), [note]).map((e) => e.status)).toEqual(['pending_approval', 'ok', 'answered']);
  });
  it('puts your OK first, and asks to connect when nobody is', () => {
    expect(agentsProps(agents, log, 2, NOON).url).toBe('biblecli://approvals');
    expect(agentsProps(null, [], 0, NOON)).toMatchObject({ connected: false, rows: [], url: 'biblecli://connect' });
    expect(agentsProps(agents, [event('c', 'save_note', 1, 'denied')], 0, NOON).rows[0]!.says).toBe('Stopped: it’s read only');
  });
  it('keeps the time true while the app is closed', () => {
    const line = agentsTimeline(agentsProps(agents, log, 0, NOON), NOON);
    expect(line[0]!.props.rows[0]!.when).toBe('38 min ago');
    expect(line.slice(1, 4).map((e) => e.props.rows[0]!.when)).toEqual(['45 min ago', '1 hr ago', '2 hr ago']);
    line.forEach((e, i) => i && expect(e.at).toBeGreaterThan(line[i - 1]!.at));
    expect(agentsTimeline(agentsProps(null, [], 0, NOON), NOON)).toHaveLength(1);
  });
});
