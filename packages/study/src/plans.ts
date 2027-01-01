import { askKey, type Ask, type Note, type Plan, type QuizQuestion, type WidgetPlan } from '@bible-cli/api-schema';
import { byBookNum, planDays, resolveScope } from '@divine-creative-ministries/bible-core';

type Unit = Plan['units'][number];
type Paced = Pick<Plan, 'pace' | 'units'>;

const bookOf = (u: Unit) => Math.floor(u.start / 1e6);
const chapterOf = (u: Unit) => Math.floor(u.start / 1e3) % 1000;
/** All of one chapter, as most readings are. */
export const isWholeChapter = (u: Pick<Unit, 'start' | 'end'>): boolean => Math.floor(u.start / 1000) === Math.floor(u.end / 1000) && u.start % 1000 <= 1 && u.end % 1000 === 999;

/** "John 12", "Genesis 4–6", "Obadiah 1, Jonah 1–2", "Psalm 63:1–8" */
export function portionName(units: readonly Unit[]): string {
  const runs: Array<{ book: number; from: number; to: number } | string> = [];
  for (const u of units) {
    const last = runs.at(-1);
    if (!isWholeChapter(u)) runs.push(u.label.replace(/^Psalms (?=\d+(:|$))/, 'Psalm '));
    else if (last && typeof last !== 'string' && last.book === bookOf(u) && last.to + 1 === chapterOf(u)) last.to++;
    else runs.push({ book: bookOf(u), from: chapterOf(u), to: chapterOf(u) });
  }
  return runs
    .map((r) => {
      if (typeof r === 'string') return r;
      const book = byBookNum.get(r.book)?.name;
      return r.from === r.to ? `${r.book === 19 ? 'Psalm' : book} ${r.from}` : `${book} ${r.from}–${r.to}`;
    })
    .join(', ');
}

export const paceOf = (p: Pick<Plan, 'pace'>): number => Math.max(1, Math.round(p.pace));
/** What one day reads. The first day is 1. */
export const unitsOn = (p: Paced, day: number): Unit[] => p.units.slice((day - 1) * paceOf(p), day * paceOf(p));
/**
 * What today goes on to when this chapter is read, if it's somewhere else in the
 * Bible: Matthew 1 after Genesis 1. Null when it's only the next chapter, which
 * is a swipe away, and when this is the last of today's.
 */
export function onTo(p: Paced, day: number, chapter: number): { next: Unit; at: number; of: number } | null {
  const today = unitsOn(p, day);
  const i = today.findIndex((u) => Math.floor(u.end / 1000) === chapter);
  const next = today[i + 1];
  if (i < 0 || !next) return null;
  const [book, ch] = [Math.floor(chapter / 1000), chapter % 1000];
  const swipe = ch === byBookNum.get(book)?.chapters ? (book + 1) * 1000 + 1 : chapter + 1;
  const there = Math.floor(next.start / 1000);
  return there === chapter || there === swipe ? null : { next, at: i + 1, of: today.length };
}
/** What a day starts with, as far as it reads on from there: "Genesis 2" of Genesis 2 and Matthew 2, and "John 4–6" of John 4, 5 and 6. */
export const startsWith = (units: readonly Unit[]): string => portionName(units).split(', ')[0]!;
/** The chapter one day's reading is done with, book * 1000 + chapter: 43017 for "John 14–17". */
export const endsIn = (p: Paced, day: number): number | null => {
  const last = unitsOn(p, day).at(-1);
  return last ? Math.floor(last.end / 1000) : null;
};
/** A plan with this chapter in its day, and what it goes on to. */
type Here<T> = { its: T; to: ReturnType<typeof onTo> };
/**
 * Which of the plans someone is in has this chapter today, and what it goes on
 * to. Two can share a chapter: the one they're reading by (`by`) comes first,
 * and then one whose day is done here.
 */
export function planHere<T extends { plan: Paced & Pick<Plan, 'id'>; day: number }>(going: readonly T[], chapter: number, by: string | null): Here<T> | null {
  const all = going.flatMap((its): Array<Here<T>> => {
    if (endsIn(its.plan, its.day) === chapter) return [{ its, to: null }];
    const to = onTo(its.plan, its.day, chapter);
    return to ? [{ its, to }] : [];
  });
  return all.find((x) => x.its.plan.id === by) ?? all.find((x) => !x.to) ?? all[0] ?? null;
}

/** Where a plan stands. Days are counted by what you've read, so a missed one just waits. */
export function planDay(p: Pick<Plan, 'cursor' | 'pace' | 'units'>): { day: number; days: number; today: string[] } {
  const days = planDays(p.units.length, p.pace);
  return {
    day: Math.min(Math.floor(p.cursor / p.pace) + 1, days),
    days,
    today: p.units.slice(p.cursor, p.cursor + p.pace).map((u) => portionName([u])),
  };
}

/** Where a plan stands, as a widget shows it. */
export function planStands(p: Pick<Plan, 'id' | 'name' | 'cursor' | 'pace' | 'units'>): WidgetPlan {
  const { day, days } = planDay({ ...p, pace: paceOf(p) });
  const units = unitsOn(p, day);
  const over = p.cursor >= p.units.length;
  return { id: p.id, name: p.name, day, days, next: over || !units[0] ? null : { ref: portionName(units), start: units[0].start, end: units[0].end }, share: Math.min(1, p.cursor / Math.max(1, p.units.length)) };
}

/** The day of a plan that reads all of these verses: where a plan is now, or the day it just finished. */
export function dayReading<P extends Pick<Plan, 'cursor' | 'pace' | 'units'>>(plans: readonly P[], anchors: readonly { start: number; end: number }[]): { plan: P; day: number } | null {
  if (!anchors.length) return null;
  // a psalm's title is verse 0, and goes with its first verse
  const reads = (p: P, day: number) => day > 0 && anchors.every((a) => unitsOn(p, day).some((u) => u.start <= (a.end % 1000 ? a.end : a.end + 1) && u.end >= a.start));
  for (const back of [0, 1]) {
    for (const plan of plans) {
      const over = plan.cursor >= plan.units.length;
      // a plan that's finished has no day after its last
      const day = planDay(plan).day + (over ? 1 : 0) - back;
      if (!(over && back === 0) && reads(plan, day)) return { plan, day };
    }
  }
  return null;
}

/** Each day's reading was chosen, by an agent or whoever made the plan, so it isn't a stretch of the Bible at a pace. */
export function handPicked(p: Pick<Plan, 'scope'>): boolean {
  try {
    return !resolveScope(p.scope).length;
  } catch {
    return true;
  }
}

/** Scopes an agent may give by their short names. */
const LONG: Record<string, string> = { nt: 'New Testament', ot: 'Old Testament', bible: 'The whole Bible' };
const COUNT = ['One', 'Two', 'Three', 'Four'];
/** "Matthew-John · 2 chapters/day" */
export const planWords = (p: Pick<Plan, 'scope' | 'pace'>): string => (handPicked(p) ? `${COUNT[paceOf(p) - 1] ?? paceOf(p)} reading${paceOf(p) === 1 ? '' : 's'} a day` : `${LONG[p.scope.trim().toLowerCase()] ?? p.scope} · ${paceOf(p)} chapter${paceOf(p) === 1 ? '' : 's'}/day`);

/** A stretch of days that goes by one name. An empty name is a plan short enough to list whole. */
export interface PlanPart {
  name: string;
  from: number;
  to: number;
}
/** Listed whole up to here, unless it goes through several books. */
const WHOLE = 40;
/** Listed whole up to here, whatever it goes through. */
const SHORT = 14;
/** What a longer stretch is broken into, about a month. */
const MONTH = 30;

/**
 * A plan at a glance: its books, each with its days. One that keeps jumping
 * between books goes by its days instead, and a long book by its chapters.
 */
export function planParts(p: Paced): PlanPart[] {
  const days = planDays(p.units.length, paceOf(p));
  const whole = [{ name: '', from: 1, to: days }];
  if (days <= SHORT) return whole;
  const books: Array<PlanPart & { book: number }> = [];
  for (let day = 1; day <= days; day++) {
    const book = bookOf(unitsOn(p, day)[0]!);
    const last = books.at(-1);
    if (last?.book === book) last.to = day;
    else books.push({ name: byBookNum.get(book)?.name ?? '', from: day, to: day, book });
  }
  // or a day may have readings from all over, and no book to go by
  const spread = (day: number) => new Set(unitsOn(p, day).map(bookOf)).size > 2;
  const jumps = books.length * 3 > days || Array.from({ length: days }, (_, i) => i + 1).filter(spread).length * 2 > days;
  if (days <= WHOLE && (jumps || books.length === 1)) return whole;
  return (jumps ? whole : books).flatMap(({ name, from, to }) => {
    if (to - from < WHOLE) return [{ name, from, to }];
    const parts: PlanPart[] = [];
    for (let a = from; a <= to; a = parts.at(-1)!.to + 1) {
      // ten days or fewer left over go with the month before them
      const z = to - (a + MONTH - 1) <= 10 ? to : a + MONTH - 1;
      const units = p.units.slice((a - 1) * paceOf(p), z * paceOf(p));
      parts.push({ name: !jumps && units.every(isWholeChapter) ? portionName(units) : `Days ${a}–${z}`, from: a, to: z });
    }
    return parts;
  });
}

// ------------------------------------------------------ after the reading

/** The parts of a guide there's something to write for. */
export type Written = Exclude<Ask, { type: 'verse' | 'quiz' }>;
/** A quiz question with nothing to choose from is a question like any other: what you say to it is a note. */
export const inOwnWords = (q: QuizQuestion): Written | null => (q.options ? null : { type: 'question', text: q.text, ...(q.voice ? { voice: true } : {}) });

/** "All of these" only makes sense under the rest. */
const LAST = /^(all|none|both|neither|any)\b.*\b(above|these|them|those|of the)\b/i;
/**
 * A question's options in the order to show them. An agent tends to put the right
 * one in the same place, so they're mixed, and `seed` mixes them again for another
 * try. Numbers go in order, and so do true and false.
 */
export function mixOptions(q: Pick<QuizQuestion, 'text' | 'options'>, seed: number): string[] {
  const all = q.options ?? [];
  if (all.length === 2 && all.every((o) => /^(true|false|yes|no)$/i.test(o))) return [...all].sort((a, b) => (/^(true|yes)$/i.test(a) ? 0 : 1) - (/^(true|yes)$/i.test(b) ? 0 : 1));
  const numbers = all.map((o) => (/^\d[\d,]*(?:\.\d+)?(?![\d:–-])/.exec(o)?.[0] ?? '').replace(/,/g, ''));
  if (numbers.every(Boolean)) return all.map((o, i) => [Number(numbers[i]), o] as const).sort((a, b) => a[0] - b[0]).map(([, o]) => o);
  const last = all.filter((o) => LAST.test(o));
  const rest = all.filter((o) => !LAST.test(o));
  // the same order each time it's drawn, until it's asked again
  let n = [...q.text].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0, 0x811c9dc5 ^ Math.imul(seed + 1, 0x9e3779b1)) >>> 0;
  for (let i = rest.length - 1; i > 0; i--) {
    n = (Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    const j = Math.floor(((n ^ (n >>> 13)) >>> 0) / 2 ** 32 * (i + 1));
    [rest[i], rest[j]] = [rest[j]!, rest[i]!];
  }
  return [...rest, ...last];
}

/** What you wrote for one part on one day: the first, if two devices each began one. `null` is the list of people, which is the same every day. */
export const writtenFor = (notes: readonly Note[], ask: Ask, day: number | null): Note | null => notes.find((n) => n.plan_ask === askKey(ask) && (n.plan_day ?? null) === day) ?? null;

/** "a question and a verse to remember", for saying what's there after the reading */
export function afterWords(asks: readonly Ask[]): string {
  const n = (type: Ask['type']) => asks.filter((a) => a.type === type).length;
  const some = (type: Ask['type'], one: string, many: string) => (n(type) ? [n(type) === 1 ? one : `${n(type)} ${many}`] : []);
  const parts = [...some('question', 'a question', 'questions'), ...some('reflect', 'something to write about', 'things to write about'), ...some('pray', 'a prayer', 'prayers'), ...some('verse', 'a verse to remember', 'verses to remember'), ...some('quiz', 'a quiz', 'quizzes')];
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? '');
}

/** Names, one to a line, however the note was edited since. */
export const peopleIn = (n: Pick<Note, 'body_md'>): string[] => [...new Set(n.body_md.split('\n').map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean))];
/** Who to pray for: your own list, or the names an agent began one with until you change it. `started` is the lists that are yours by now. */
export function peopleFor(ask: Extract<Ask, { type: 'pray' }>, notes: readonly Note[], started: ReadonlySet<string>): string[] {
  const mine = writtenFor(notes, ask, null);
  return mine ? peopleIn(mine) : started.has(askKey(ask)) ? [] : (ask.people ?? []);
}
