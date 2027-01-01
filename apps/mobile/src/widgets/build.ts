/**
 * What each widget shows, worked out ahead of time. A widget runs apart from the
 * app and may not see it again for days, so everything it could need goes in now.
 */
import { agentInitials, dayNumberOf, isPlain, kindOf, kindsAmong, turn, WIDGET_LIMITS, widgetLines, type ActivityEvent, type ColorLegendEntry, type ConnectedAgent, type Highlight, type Place, type Plan, type Widget, type WidgetFace, type WidgetStop } from '@bible-cli/api-schema';
import { byBookNum, makeVerseId, planDays } from '@divine-creative-ministries/bible-core';
import type { PlanDone } from '@/data/user';
import { didWhat, saves, since } from '@/lib/agentWords';
import { chapterName, passageName } from '@/lib/names';
import { colorOn, leanOf, rayGlyph } from '@bible-cli/open-light/hues';
import { providerNamed } from '@bible-cli/study/providers';
import { isWholeChapter, paceOf, portionName, spent, spoken, widgetDays, yearOf } from '@bible-cli/study';
import { plainFace } from './plain';
import type { AgentRow, AgentsProps, Mark, MarksProps, MineDaysProps, MineProps, Portion, TodayProps, YearProps } from './types';

// ------------------------------------------------------------------ your year

export function yearProps(year: number, byBook: readonly number[], fanDay: string, fanNight: string): YearProps {
  const y = yearOf(year, byBook);
  const books = `${y.books} ${y.books === 1 ? 'book' : 'books'}`;
  return {
    year: String(year),
    top: y.top.map(({ name, time }) => ({ name, time })),
    total: y.total ? `${spent(y.total)} in ${books}` : '',
    says: y.total
      ? `Your year in the Bible. ${spoken(y.total)} in ${books}. Most in ${y.top.map((b) => `${b.name}, ${spoken(b.seconds)}`).join('; ')}.`
      : 'Your year in the Bible. Your reading fills this in.',
    fanDay,
    fanNight,
  };
}

// ------------------------------------------------------------ today's reading

/** this many days are on hand, so the button keeps working while the app stays closed */
export const DAYS_AHEAD = 14;

const NO_PLAN: TodayProps = { plan: '', name: '', days: 0, portions: [], done: 0, doneAt: 0, from: 0, cursor: 0, pace: 1, length: 0 };
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/** `last` puts today's finished day first, so the widget can say it's done and take it back. */
export function todayProps(plans: readonly Plan[], last: PlanDone | null, now: number): TodayProps {
  const justDone = last && sameDay(last.at, now) ? plans.find((p) => p.id === last.plan && p.cursor === last.to && last.from < last.to) : undefined;
  const plan = justDone ?? plans.find((p) => p.cursor < p.units.length);
  if (!plan) return NO_PLAN;
  const pace = paceOf(plan);
  const from = justDone ? last!.from : plan.cursor;
  const portions: Portion[] = [];
  for (let at = from; at < plan.units.length && portions.length < DAYS_AHEAD; at += pace) {
    const units = plan.units.slice(at, at + pace);
    const first = units[0]!;
    // a whole chapter opens at its top; a passage opens where it starts, marked
    const url = isWholeChapter(first) ? `biblecli://read/${Math.floor(first.start / 1000) * 1000 + 1}` : `biblecli://read/${first.start}?to=${first.end}`;
    portions.push({ day: Math.floor(at / pace) + 1, label: portionName(units), url });
  }
  return { plan: plan.id, name: plan.name, days: planDays(plan.units.length, pace), portions, done: justDone ? 1 : 0, doneAt: justDone ? last!.at : 0, from, cursor: plan.cursor, pace, length: plan.units.length };
}

/**
 * What presses on the widget did to the plan since `shown` was written, or null
 * if there were none. Reading marked in the app meanwhile is never taken back.
 */
export function pressed(shown: TodayProps, cursor: number): { cursor: number; last: PlanDone | null } | null {
  if (!shown.plan) return null;
  const after = (days: number) => Math.min(shown.from + shown.pace * days, shown.length);
  const to = after(shown.done);
  if (to === shown.cursor) return null;
  if (cursor !== shown.cursor && to <= cursor) return null;
  return { cursor: to, last: shown.done && shown.doneAt ? { plan: shown.plan, at: shown.doneAt, from: after(shown.done - 1), to } : null };
}

// ------------------------------------------------------------ your highlights

/** when the verse changes, by this phone's clock */
const HOURS = [5, 11, 16, 20];
/** days of verses on hand */
const MARK_DAYS = 5;
/** as many books as the list for choosing one stays easy to read */
const MOST_BOOKS = 12;
/** the longest that fits the largest widget */
const FITS = 420;

/** The start of each stretch from the one we're in, oldest first, with a number that goes up by one each time. */
export function slotsFrom(now: number, days = MARK_DAYS): Array<{ at: number; n: number }> {
  const d = new Date(now);
  const day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
  const all: Array<{ at: number; n: number }> = [];
  for (let i = -1; i < days; i++) {
    HOURS.forEach((h, k) => all.push({ at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, h).getTime(), n: (day + i) * HOURS.length + k }));
  }
  const first = all.findLastIndex((s) => s.at <= now);
  return all.slice(first);
}

export { turn };

export const markBook = (book: number) => `book-${book}`;

/** The choice a widget starts with. iOS shows the value itself until you've chosen something, so it's a real word, and one word because the build takes nothing else. The same in app.json and Marks.tsx. */
const EVERY = 'Everything';

/** What the widget can be set to show, with only the colors and books you've used. */
export function markChoices(all: readonly Highlight[], legend: readonly ColorLegendEntry[]): Array<{ name: string; value: string; subtitle?: string; of: readonly Highlight[] }> {
  const count = (n: number) => `${n} ${n === 1 ? 'highlight' : 'highlights'}`;
  const byColor = kindsAmong(legend, all.map((h) => h.color_key)).map((l) => ({ name: l.label, value: l.key as string, of: all.filter((h) => h.color_key === l.key) }));
  const books = new Map<number, Highlight[]>();
  for (const h of all) {
    const b = Math.floor(h.verse_start / 1e6);
    books.set(b, [...(books.get(b) ?? []), h]);
  }
  const byBook = [...books]
    .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
    .slice(0, MOST_BOOKS)
    .sort((a, b) => a[0] - b[0])
    .map(([b, of]) => ({ name: byBookNum.get(b)?.name ?? '', value: markBook(b), of }));
  return [{ name: EVERY, value: EVERY, of: all }, ...byColor, ...byBook].map((c) => ({ ...c, subtitle: count(c.of.length) }));
}

/** `quote` gives the words of a passage. A long passage is stood for by one of its verses. */
export async function marksTimeline(all: readonly Highlight[], legend: readonly ColorLegendEntry[], now: number, quote: (start: number, end: number) => Promise<string>): Promise<Array<{ at: number; picks: Record<string, Mark> }>> {
  if (!all.length) return [];
  const known = new Map<string, Promise<string>>();
  const words = (start: number, end: number) => {
    const key = `${start}-${end}`;
    if (!known.has(key)) known.set(key, quote(start, end));
    return known.get(key)!;
  };
  const read = async (h: Highlight, slot: number): Promise<Mark> => {
    let [start, end] = [h.verse_start, h.verse_end];
    let text = await words(start, end);
    if (text.length > FITS && end > start) {
      start = end = start + (slot % (end - start + 1));
      text = await words(start, end);
    }
    const kind = kindOf(legend, h.color_key);
    const own = isPlain(kind) ? {} : { own: { day: colorOn('light', kind), night: colorOn('dark', kind) } };
    return { text, ref: passageName(start, end), url: `biblecli://read/${start}?to=${end}`, color: h.color_key, notch: rayGlyph(leanOf(kind)), ...own, label: kind.label };
  };
  const choices = markChoices(all, legend);
  const out: Array<{ at: number; picks: Record<string, Mark> }> = [];
  for (const { at, n } of slotsFrom(now)) {
    const picks: Record<string, Mark> = {};
    for (const c of choices) picks[c.value] = await read(c.of[turn(c.of.length, n)]!, n);
    out.push({ at, picks });
  }
  return out;
}

export const slotsOf = (timeline: ReadonlyArray<{ at: number; picks: Record<string, Mark> }>): MarksProps => ({ slots: timeline.map(({ at, picks }) => ({ at, mark: picks[EVERY]! })) });

// ------------------------------------------------------------- your own widgets

/** The choice one starts with: a real word, and the same in app.json and Mine.tsx. */
export const NEWEST = 'Newest';
/** days on hand, so a countdown keeps counting while the app stays closed */
const MINE_DAYS = 14;

/** The start of today and of the days after it, by this phone's clock. */
const mornings = (now: number, days: number) => {
  const d = new Date(now);
  return Array.from({ length: days }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + i));
};

/** Yours and your agents' together. Every one is sent, or the one on your home screen could be the one left out. */
const MOST = WIDGET_LIMITS.widgets * 2;

/** Where you stopped reading. `place` is the verse at the top of the page, which may be left from another chapter. */
export function stoppedAt({ book, chapter }: { book: number; chapter: number }, place: number | null): WidgetStop {
  const verse = place && Math.floor(place / 1000) === book * 1000 + chapter ? Math.max(1, place % 1000) : 1;
  return { chapter: chapterName(book, chapter), verse, start: makeVerseId(book, chapter, verse) };
}

/** What to choose from when you hold one and tap Edit. */
export const mineChoices = (widgets: readonly Widget[]): Array<{ name: string; value: string; subtitle?: string }> => [
  { name: 'The newest', value: NEWEST },
  ...widgets.slice(0, MOST).map((w) => ({ name: w.name, value: w.id, subtitle: widgetLines(w.blocks)[0]!.slice(0, 80) })),
];

/**
 * What each design shows on each of the next days. `was` is what the widget has
 * now: what you've ticked and uncovered today stays that way.
 */
export async function mineTimeline(widgets: readonly Widget[], standIns: Record<string, string>, now: number, words: (at: Place) => Promise<string>, was: MineProps | null = null, stopped: WidgetStop | 'closed' = 'closed'): Promise<Array<{ at: number; props: MineProps }>> {
  const kept = widgets.slice(0, MOST);
  const out: Array<{ at: number; props: MineProps }> = [];
  // half as many days ahead when there are twice as many to draw
  const days = mornings(now, kept.length > WIDGET_LIMITS.widgets ? MINE_DAYS / 2 : MINE_DAYS);
  const drawn = await widgetDays(kept, days.map(dayNumberOf), words, stopped);
  for (const [n, morning] of days.entries()) {
    const faces = drawn[n]!;
    const props: MineProps = { faces: Object.fromEntries(kept.map((w, i) => [w.id, faces[i]!])), newest: kept[0]?.id ?? '', standIns, day: morning.toDateString(), ticked: {}, open: {}, moved: {} };
    if (was?.day === props.day) {
      for (const [id, items] of Object.entries(was.ticked)) {
        const here = props.faces[id]?.parts.flatMap((p) => (p.kind === 'list' ? p.items : [])) ?? [];
        if (items.some((i) => here.includes(i))) props.ticked[id] = items.filter((i) => here.includes(i));
      }
      for (const [id, on] of Object.entries(was.open)) if (props.faces[id]) props.open[id] = on;
      for (const [id, on] of Object.entries(was.moved ?? {})) if (props.faces[id]) props.moved![id] = on;
    }
    out.push({ at: morning.getTime(), props });
  }
  return out;
}

/** Android has one of these, showing the design chosen in the app. `larger` is the phone's text size. */
export const mineDays = (line: ReadonlyArray<{ at: number; props: MineProps }>, chosen: string | null, larger = 1): MineDaysProps['days'] =>
  line.flatMap(({ at, props }) => {
    const id = (chosen && (props.standIns[chosen] ?? chosen)) || props.newest;
    const face = props.faces[id] ?? props.faces[props.newest];
    return face ? [{ at, face: plainFace(face, larger) }] : [];
  });

// ------------------------------------------------------------- agents at work

/** steps closer together than this are one piece of work */
const PAUSE = 10 * 60_000;
const ROWS = 3;

/** The log as pieces of work, newest first. Each is named for the last thing it saved, or its last step if it saved nothing. */
export function runs(activity: readonly ActivityEvent[]): Array<{ agent: string; at: number; steps: number; event: ActivityEvent }> {
  const open = new Map<string, { agent: string; at: number; steps: number; event: ActivityEvent; first: number }>();
  const out: Array<{ agent: string; at: number; steps: number; event: ActivityEvent; first: number }> = [];
  for (const e of [...activity].sort((a, b) => b.ts - a.ts || b.seq - a.seq)) {
    const run = open.get(e.agent_id);
    if (run && run.first - e.ts < PAUSE) {
      run.steps++;
      run.first = e.ts;
      if (saves(e) && !saves(run.event)) run.event = e;
      continue;
    }
    const next = { agent: e.agent_id, at: e.ts, steps: 1, event: e, first: e.ts };
    open.set(e.agent_id, next);
    out.push(next);
  }
  return out.map(({ agent, at, steps, event }) => ({ agent, at, steps, event }));
}

export function agentsProps(agents: readonly ConnectedAgent[] | null, activity: readonly ActivityEvent[], waiting: number, now: number): AgentsProps {
  const rows = runs(activity)
    .slice(0, ROWS)
    .map(({ agent, at, steps, event }): AgentRow => {
      const name = agents?.find((a) => a.id === agent)?.name ?? 'An agent';
      const { says, more } = didWhat(event);
      return { icon: providerNamed(name)?.art ?? '', initials: agentInitials(name), name, says: more && more !== 'Found nothing' ? more : says, steps: steps > 1 ? `${steps} steps` : '', at, when: since(at, now), clock: new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }), date: new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) };
    });
  const connected = !!agents?.length;
  return { connected, waiting, rows, url: waiting ? 'biblecli://approvals' : connected ? 'biblecli://agents' : 'biblecli://connect' };
}

/** Times at which "5 min ago" needs to say something else, from now on. */
export function agentsTimeline(props: AgentsProps, now: number): Array<{ at: number; props: AgentsProps }> {
  const min = 60_000;
  const newest = props.rows[0]?.at;
  const times = [now];
  if (newest) {
    const ages = [1, 5, 10, 15, 20, 30, 45, ...Array.from({ length: 24 }, (_, i) => (i + 1) * 60)];
    times.push(...ages.map((a) => newest + a * min).filter((t) => t > now));
  }
  return times.map((at) => ({ at, props: { ...props, rows: props.rows.map((r) => ({ ...r, when: since(r.at, at) })) } }));
}
