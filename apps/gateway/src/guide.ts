/**
 * What an agent puts around a reading plan: save_plan's about, after and days,
 * and all of add_to_plan. It picks from a few parts and names passages, so
 * there's nothing in it but words the app lays out itself.
 */
import {
  ASK_TYPES,
  asksOn,
  GUIDE_LIMITS as MAX,
  quizKey,
  readGuide,
  shortPassage,
  WIDGET_LIMITS,
  type Anchor,
  type Ask,
  type Guide,
  type GuideDay,
  type Place,
  type Plan,
  type QuizQuestion,
} from '@bible-cli/api-schema';
import { byBookNum, chapterUnits, planDays, resolveScope } from '@divine-creative-ministries/bible-core';
import { bad, idOf, isObject, list, needed, oneOf, place, tidy, words } from './report.ts';

type Raw = Record<string, unknown>;
type Unit = Plan['units'][number];

const flag = (v: unknown, name: string): true | undefined => (v === undefined || v === null || v === false ? undefined : v === true ? true : bad(`${name} must be true or false.`));
const oneLine = (s: string) => s.replace(/\s+/g, ' ');

function quizQuestion(raw: unknown, name: string): QuizQuestion {
  const q = isObject(raw) ? raw : bad(`${name} must be an object with text.`);
  const text = oneLine(needed(q.text, MAX.ask, `${name}.text`));
  const shared = { explain: words(q.explain, MAX.explain, `${name}.explain`), at: q.ref === undefined || q.ref === null || q.ref === '' ? undefined : place(q.ref, `${name}.ref`) };
  if (q.options === undefined || q.options === null) {
    if (q.right !== undefined && q.right !== null) return bad(`${name}.right only goes with options. To give them something to compare their own answer with, use explain.`);
    return tidy({ text, ...shared, voice: flag(q.voice, `${name}.voice`) });
  }
  const options = list(q.options, MAX.options, `${name}.options`).map((o, i) => oneLine(needed(o, MAX.option, `${name}.options[${i}]`)));
  if (options.length < 2) return bad(`${name}.options needs at least two to choose from. Leave options out for an answer in their own words.`);
  if (new Set(options.map((o) => o.toLowerCase())).size < options.length) return bad(`${name}.options has the same answer twice.`);
  const above = options.find((o) => /^(all|none|both|neither) of (the |these|those|them)/i.test(o));
  if (above) return bad(`${name}.options: “${above}” doesn’t work, because the app mixes the order. Ask it another way.`);
  const right = oneLine(needed(q.right, MAX.option, `${name}.right`));
  if (!options.includes(right)) return bad(`${name}.right must be one of its options, copied exactly.`);
  return tidy({ text, options, right, ...shared });
}

/** `name` is where in the arguments it is. Nothing means it's all of them. */
export function quiz(a: Raw, name = ''): Extract<Ask, { type: 'quiz' }> {
  const at = name ? `${name}.` : '';
  const questions = list(a.questions, MAX.questions, `${at}questions`).map((q, i) => quizQuestion(q, `${at}questions[${i}]`));
  if (!questions.length) return bad(`${at}questions is required for a quiz.`);
  const seen = new Set<string>();
  for (const q of questions) if (seen.has(quizKey(q))) return bad(`${name || 'This'} asks “${q.text}” twice.`);
    else seen.add(quizKey(q));
  return tidy({ type: 'quiz' as const, title: words(a.title, MAX.title, `${at}title`), questions });
}

/** A passage short enough to learn, to its exact verses. */
export function toLearn(v: unknown, name: string): Place {
  const at = place(v, name);
  const exact = shortPassage(at) ?? bad(`${name}: ${at.ref} is too long to remember. Use at most ${WIDGET_LIMITS.verses} verses of one chapter; one or two are best.`);
  return { ref: at.ref, ...exact };
}

function ask(raw: unknown, name: string): Ask {
  const a = isObject(raw) ? raw : bad(`${name} must be an object with a type.`);
  if (!oneOf(ASK_TYPES, a.type)) return bad(`${name}.type must be one of: ${ASK_TYPES.join(', ')}.`);
  if (a.type === 'verse') return { type: a.type, at: toLearn(a.ref, `${name}.ref`) };
  if (a.type === 'quiz') return quiz(a, name);
  const text = needed(a.text, MAX.ask, `${name}.text`);
  const voice = flag(a.voice, `${name}.voice`);
  if (a.type !== 'pray') return tidy({ type: a.type, text, voice });
  return tidy({ type: a.type, text, voice, people: list(a.people, MAX.people, `${name}.people`).map((p, i) => needed(p, MAX.person, `${name}.people[${i}]`)) });
}
const asks = (v: unknown, name: string): Ask[] => list(v, MAX.asks, name).map((a, i) => ask(a, `${name}[${i}]`));

function days(v: unknown, count: number): Array<GuideDay & { read?: unknown }> {
  const seen = new Set<number>();
  return list(v, MAX.days, "'days'").map((raw, i) => {
    const name = `days[${i}]`;
    const d = isObject(raw) ? raw : bad(`${name} must be an object with a day.`);
    if (!Number.isInteger(d.day) || (d.day as number) < 1) return bad(`${name}.day must be a whole number, from 1.`);
    const day = d.day as number;
    if (day > count) return bad(`${name}.day is ${day}, and this plan has ${count} ${count === 1 ? 'day' : 'days'}.`);
    if (seen.has(day)) return bad(`Day ${day} is there twice. Put everything for it in one.`);
    seen.add(day);
    return tidy({ day, title: words(d.title, MAX.title, `${name}.title`), note: words(d.note, MAX.note, `${name}.note`), after: asks(d.after, `${name}.after`), read: d.read });
  });
}

/** Everything around one plan has to fit in one piece on its way to the phone. */
export function tooMuch(g: Guide | null): Guide | null {
  return JSON.stringify(g ?? {}).length > MAX.size ? bad(`That’s too much for one plan. Keep everything around it under ${MAX.size.toLocaleString('en-US')} characters.`) : g;
}

function reading(at: Place): Unit | null {
  const book = Math.floor(at.start / 1e6);
  if (book !== Math.floor(at.end / 1e6)) return null;
  // a whole short book, like Jude, is given without its chapters
  return { label: at.ref, start: Math.max(at.start, book * 1e6 + 1000), end: Math.min(at.end, book * 1e6 + byBookNum.get(book)!.chapters * 1000 + 999) };
}

/** The days' own readings, when the agent chose them: one passage a day, with no day left out. */
export function chosenReadings(args: Raw): Unit[] | null {
  const all = list(args.days, MAX.days, "'days'").filter(isObject);
  if (!all.some((d) => d.read !== undefined && d.read !== null && d.read !== '')) return null;
  if (args.scope || args.pace) return bad("Give either 'scope' and 'pace', or 'read' on every day, not both.");
  const units = new Map<number, Unit>();
  all.forEach((d, i) => {
    const at = place(d.read, `days[${i}].read`);
    units.set(d.day as number, reading(at) ?? bad(`days[${i}].read: ${at.ref} is more than one day’s reading. Use a passage from one book.`));
  });
  return Array.from({ length: all.length }, (_, i) => units.get(i + 1) ?? bad(`Day ${i + 1} has no reading. When you choose the passages, give every day from 1 to the last a 'read'.`));
}
/** What stands in for a scope then. It isn't one, so an app from before this leaves the plan alone. */
export const chosenScope = (units: readonly Unit[]): string => {
  const all = units.map((u) => u.label).join('; ');
  return all.length > 190 ? `${all.slice(0, 190)}…` : `Chosen: ${all}`;
};
/** And back again. An app from before this sends no more than that. Null when it was cut short, or has something else in it. */
function chosenFrom(scope: string, length: number): Unit[] | null {
  const [, all] = /^Chosen: (.+[^…])$/s.exec(scope) ?? [];
  const units = (all ?? '').split('; ').flatMap((label) => {
    try {
      return reading(place(label, 'scope')) ?? [];
    } catch {
      return [];
    }
  });
  return all && units.length === length ? units : null;
}
/** The books those readings are from, each with how much of it they span. */
export function chosenBooks(units: readonly Unit[]): { anchors: Anchor[]; refs: string[] } {
  const books = new Map<number, Anchor>();
  for (const { start, end } of units) {
    const had = books.get(Math.floor(start / 1e6));
    books.set(Math.floor(start / 1e6), { start: Math.min(start, had?.start ?? start), end: Math.max(end, had?.end ?? end) });
  }
  return { anchors: [...books.values()], refs: [...books.keys()].map((b) => byBookNum.get(b)!.name) };
}

/** save_plan's extras, for a plan of `count` days, read the way a phone will: what's kept is what it can show. */
export function planGuide(args: Raw, count: number): Guide | null {
  return tooMuch(readGuide({ about: words(args.about, MAX.about, "'about'"), after: asks(args.after, "'after'"), days: days(args.days, count) }));
}

export const addTarget = (args: unknown): { args: Raw; id: string } => {
  const a = isObject(args) ? args : bad('Arguments must be an object.');
  return { args: a, id: idOf(a.id, "'id'") ?? bad("'id' is required. list_plans has the id of each plan.") };
};

/** What add_to_plan puts on top of what's there. An empty list, or a day with nothing in it, takes something out. */
export function guideMore(args: Raw, count: number): Guide {
  const about = words(args.about, MAX.about, "'about'");
  const after = args.after === undefined || args.after === null ? undefined : asks(args.after, "'after'");
  const own = days(args.days, count);
  if (own.some((d) => d.read !== undefined)) return bad('The readings of a plan can’t be changed. Leave out read, or make a new plan with save_plan.');
  if (about === undefined && after === undefined && !own.length) return bad("Give at least one of 'about', 'after' or 'days'.");
  const more: Guide = { ...(about === undefined ? {} : { about }), ...(after === undefined ? {} : { after }), ...(own.length ? { days: own } : {}) };
  return more;
}

// --------------------------------------------------------- for the agent to read

const psalm = (s: string) => s.replace(/\bPsalms (?=\d+(:|$))/g, 'Psalm ');
/** What a reading is called. "Jude 1" would be its first verse to anyone who looks that up, so a book of one chapter goes by its name. */
function called(u: Unit): string {
  const book = byBookNum.get(Math.floor(u.start / 1e6));
  return book?.chapters === 1 && u.start % 1000 <= 1 && u.end % 1000 === 999 ? book.name : psalm(u.label);
}

const lengthOf = (p: Raw): number => Number(p.length ?? p.chapter_count) || 0;
/** Every reading of a plan, however it was made. Null when it can't be told from what's here. */
export function unitsIn(p: Raw): Unit[] | null {
  if (Array.isArray(p.units) && p.units.length) return p.units as Unit[];
  try {
    const units = chapterUnits(resolveScope(String(p.scope)));
    return units.length ? units : null;
  } catch {
    return chosenFrom(String(p.scope), lengthOf(p));
  }
}
/** How many days a plan has. */
export function daysIn(p: Raw): number {
  const count = unitsIn(p)?.length ?? lengthOf(p);
  return count > 0 ? planDays(count, Math.max(1, Math.round(Number(p.pace)) || 1)) : MAX.days;
}

/** The parts as an agent gave them: references, not verse numbers. */
const askShown = (a: Ask) =>
  a.type === 'verse' ? { type: a.type, ref: a.at.ref } : a.type === 'quiz' ? { ...a, questions: a.questions.map(({ at, ...q }) => ({ ...q, ...(at ? { ref: at.ref } : {}) })) } : a;

/** How they did, in the questions' own words. An answer to a question that's no longer there says nothing. */
function answersShown(raw: unknown, g: Guide | null): Raw[] {
  return (Array.isArray(raw) ? (raw as Array<{ day: number; question: string; picked: string; correct: boolean; tries: number }>) : []).flatMap(({ day, question, ...a }) => {
    const q = asksOn(g, day).flatMap((x) => (x.type === 'quiz' ? x.questions : [])).find((x) => quizKey(x) === question);
    return q ? [{ day, question: q.text, ...a }] : [];
  });
}
export const guideShown = (g: Guide): Raw => ({
  ...(g.about ? { about: g.about } : {}),
  ...(g.after ? { after: g.after.map(askShown) } : {}),
  ...(g.days ? { days: g.days.map((d) => ({ ...d, ...(d.after ? { after: d.after.map(askShown) } : {}) })) } : {}),
});

/** A plan as list_plans gives it: where they are in it, and with `full`, every day and all that goes with it. */
export function planShown(raw: Raw, guide: Guide | null, full: boolean): Raw {
  const { units: _, guide: __, guide_at: ___, answers, ...p } = raw;
  const units = unitsIn(raw);
  const pace = Math.max(1, Math.round(Number(p.pace)) || 1);
  const cursor = Number(p.cursor) || 0;
  const on = (day: number) => (units ?? []).slice((day - 1) * pace, day * pace).map(called);
  const count = daysIn(raw);
  // how far they are can be told from the count alone, even when what each day reads can't
  const length = units?.length ?? lengthOf(raw);
  const day = Math.floor(cursor / pace) + 1;
  const done = answersShown(answers, guide);
  return {
    ...p,
    ...(length ? { length, days: count, ...(cursor >= length ? { finished: true } : { day, ...(units ? { today: on(day) } : {}) }) } : {}),
    ...(guide && !full ? { has: { about: !!guide.about, after_every_day: guide.after?.length ?? 0, days_with_something: guide.days?.length ?? 0 } } : {}),
    ...(full ? { ...(units ? { schedule: Array.from({ length: count }, (_x, i) => ({ day: i + 1, read: on(i + 1) })) } : {}), guide: guide ? guideShown(guide) : null, ...(done.length ? { quiz_answers: done } : {}) } : {}),
  };
}
