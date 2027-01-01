/**
 * What an agent can put around a reading plan, all of it optional: a few words
 * about the plan, a title or note for a day, and small things to do once you've
 * read. It picks from these parts and the app draws them, so a plan can't hold
 * a layout, a link or any code.
 *
 * A guide names passages and never holds the words of the Bible, and it never
 * holds what you write: that's a note of your own, in your journal.
 */
import type { Source } from './records.ts';
import type { Place } from './report.ts';
import { shortPassage } from './widget.ts';

/** Stored: never rename these. */
export const ASK_TYPES = ['question', 'reflect', 'pray', 'verse', 'quiz'] as const;
export type AskType = (typeof ASK_TYPES)[number];

/** One question of a quiz. */
export interface QuizQuestion {
  text: string;
  /** what to choose from. Without them it's answered in your own words */
  options?: string[];
  /** the right one of `options`, word for word */
  right?: string;
  /** shown once it's answered: why that's right, or what a good answer has in it */
  explain?: string;
  /** where the Bible answers it, shown once it's answered */
  at?: Place;
  /** in your own words, and made for saying out loud */
  voice?: true;
}

/** Something for after the day's reading. */
export type Ask =
  /** a question to answer. You can always write or record; `voice` puts recording first */
  | { type: 'question'; text: string; voice?: true }
  /** something to write about, with no right answer */
  | { type: 'reflect'; text: string; voice?: true }
  /** something to pray about. `people` starts a list that's yours to change */
  | { type: 'pray'; text: string; people?: string[]; voice?: true }
  /** a verse to remember */
  | { type: 'verse'; at: Place }
  /** a few questions to see what stayed with you */
  | { type: 'quiz'; title?: string; questions: QuizQuestion[] };

export interface GuideDay {
  /** 1 is the first day of the plan */
  day: number;
  title?: string;
  note?: string;
  after?: Ask[];
}
export interface Guide {
  about?: string;
  /** after every day's reading */
  after?: Ask[];
  /** only the days that have something, in order */
  days?: GuideDay[];
}
export interface AgentGuide {
  /** the plan it goes with */
  id: string;
  guide: Guide;
  /** who last added to it */
  source: Source;
  created_at: number;
  /** when this version was made: a later one takes its place */
  at: number;
}

export const GUIDE_LIMITS = {
  about: 1200,
  title: 80,
  note: 1200,
  /** a question, or what to write or pray about */
  ask: 240,
  /** things to do after one day's reading, and as many again for every day */
  asks: 3,
  people: 12,
  person: 60,
  /** questions in one quiz, and what each can have */
  questions: 10,
  options: 6,
  option: 160,
  explain: 500,
  /** a year, and room to spare */
  days: 400,
  /** all of it, in characters */
  size: 300_000,
} as const;

type Loose = Record<string, unknown>;
const isObject = (x: unknown): x is Loose => typeof x === 'object' && x !== null && !Array.isArray(x);
const entries = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const said = (x: unknown, most: number): string | undefined => (typeof x === 'string' && x.trim() ? x.replace(/\s+/g, ' ').trim().slice(0, most).trim() : undefined);
/** Keeps its paragraphs. */
const written = (x: unknown, most: number): string | undefined => (typeof x === 'string' && x.trim() ? x.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, most).trim() : undefined);

function readPlace(x: unknown): Place | null {
  const at = isObject(x) ? x : {};
  const ref = said(at.ref, 80);
  const [start, end] = [at.start, at.end].map(Number) as [number, number];
  return ref && Number.isInteger(start) && Number.isInteger(end) && start >= 1_000_000 && end >= start && end <= 66_999_999 ? { ref, start, end } : null;
}

function readQuestion(x: unknown): QuizQuestion | null {
  const text = isObject(x) ? said(x.text, GUIDE_LIMITS.ask) : undefined;
  if (!isObject(x) || !text) return null;
  const explain = said(x.explain, GUIDE_LIMITS.explain);
  const at = readPlace(x.at);
  const rest = { ...(explain ? { explain } : {}), ...(at ? { at } : {}) };
  if (x.options === undefined) return { text, ...rest, ...(x.voice === true ? { voice: true } : {}) };
  const options = [...new Set(entries(x.options).flatMap((o) => said(o, GUIDE_LIMITS.option) ?? []))].slice(0, GUIDE_LIMITS.options);
  const right = said(x.right, GUIDE_LIMITS.option);
  // with no right one among them there's nothing to answer
  return right && options.length > 1 && options.includes(right) ? { text, options, right, ...rest } : null;
}

function readAsk(x: unknown): Ask | null {
  if (!isObject(x)) return null;
  if (x.type === 'quiz') {
    const title = said(x.title, GUIDE_LIMITS.title);
    const seen = new Set<string>();
    const questions = entries(x.questions)
      .flatMap((q) => readQuestion(q) ?? [])
      .filter((q) => !seen.has(quizKey(q)) && seen.add(quizKey(q)))
      .slice(0, GUIDE_LIMITS.questions);
    return questions.length ? { type: 'quiz', ...(title ? { title } : {}), questions } : null;
  }
  if (x.type === 'verse') {
    const at = readPlace(x.at);
    const exact = at && shortPassage(at);
    return at && exact && { type: 'verse', at: { ref: at.ref, ...exact } };
  }
  const text = said(x.text, GUIDE_LIMITS.ask);
  if (!text) return null;
  const voice = x.voice === true ? { voice: true as const } : {};
  if (x.type === 'question' || x.type === 'reflect') return { type: x.type, text, ...voice };
  if (x.type !== 'pray') return null;
  const people = [...new Set(entries(x.people).flatMap((p) => said(p, GUIDE_LIMITS.person) ?? []))].slice(0, GUIDE_LIMITS.people);
  return { type: 'pray', text, ...(people.length ? { people } : {}), ...voice };
}
function readAsks(x: unknown): Ask[] {
  const seen = new Set<string>();
  return entries(x)
    .flatMap((a) => readAsk(a) ?? [])
    .filter((a) => !seen.has(askKey(a)) && seen.add(askKey(a)))
    .slice(0, GUIDE_LIMITS.asks);
}

/** A guide read back from storage, a backup file or a newer gateway. Null when there's nothing in it. */
export function readGuide(x: unknown): Guide | null {
  if (!isObject(x)) return null;
  const about = written(x.about, GUIDE_LIMITS.about);
  const after = readAsks(x.after);
  const byDay = new Map<number, GuideDay>();
  for (const d of entries(x.days)) {
    if (!isObject(d) || !Number.isInteger(d.day) || (d.day as number) < 1 || (d.day as number) > 2000) continue;
    const title = said(d.title, GUIDE_LIMITS.title);
    const note = written(d.note, GUIDE_LIMITS.note);
    const todo = readAsks(d.after);
    if (title || note || todo.length) byDay.set(d.day as number, { day: d.day as number, ...(title ? { title } : {}), ...(note ? { note } : {}), ...(todo.length ? { after: todo } : {}) });
  }
  const days = [...byDay.values()].sort((a, b) => a.day - b.day).slice(0, GUIDE_LIMITS.days);
  return about || after.length || days.length ? { ...(about ? { about } : {}), ...(after.length ? { after } : {}), ...(days.length ? { days } : {}) } : null;
}

/**
 * More for a guide, put on top of what's there. `about` and `after` take the
 * place of the old ones, and each day takes the place of that day. An empty
 * list, or a day with nothing in it, takes something away.
 */
export function mergeGuide(old: Guide | null, more: Guide): Guide | null {
  const days = new Map((old?.days ?? []).map((d) => [d.day, d]));
  for (const d of more.days ?? []) days.set(d.day, d);
  return readGuide({ about: more.about ?? old?.about, after: more.after ?? old?.after, days: [...days.values()] });
}

function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}
/** Tells one part from another, so what you wrote stays with what it was asked by. */
export function askKey(a: Ask): string {
  if (a.type === 'verse') return hash(`verse|${a.at.start}|${a.at.end}`);
  if (a.type === 'quiz') return hash(`quiz|${a.questions.map((q) => q.text.toLowerCase()).join('|')}`);
  return hash(`${a.type}|${a.text.toLowerCase()}`);
}
/** Tells one question of a quiz from another, so an answer stays with its question when others are added. */
export const quizKey = (q: Pick<QuizQuestion, 'text'>): string => hash(`quiz|${q.text.toLowerCase()}`);

export const guideDay = (g: Guide | null | undefined, day: number): GuideDay | null => g?.days?.find((d) => d.day === day) ?? null;

/** What there is after a day's reading: that day's own first, then what comes every day. */
export function asksOn(g: Guide | null | undefined, day: number): Ask[] {
  const own = guideDay(g, day)?.after ?? [];
  const had = new Set(own.map(askKey));
  return [...own, ...(g?.after ?? []).filter((a) => !had.has(askKey(a)))];
}

const ASKED: Record<Exclude<AskType, 'verse' | 'quiz'>, string> = { question: 'Answer', reflect: 'Write about', pray: 'Pray' };
export function askLine(a: Ask): string {
  if (a.type === 'verse') return `Remember ${a.at.ref}`;
  if (a.type === 'quiz') return `Quiz: ${a.title ?? (a.questions.length === 1 ? 'one question' : `${a.questions.length} questions`)}`;
  // "Pray for…" says what it is by itself
  const said = a.type === 'pray' && /^pray\b/i.test(a.text) ? a.text : `${ASKED[a.type]}: ${a.text}`;
  return a.type === 'pray' && a.people ? `${said.replace(/\.$/, '')} (${a.people.join(', ')})` : said;
}

/** A quiz's questions, one to a line, without saying which answer is right. */
export const quizLines = (a: Ask): string[] => (a.type === 'quiz' ? a.questions.map((q, i) => `${i + 1}. ${q.text}${q.options ? ` (${q.options.join(' / ')})` : ''}`) : []);

/** All of it in words, a line for each part: for reading before you say yes, and for a terminal. */
export function guideLines(g: Guide): string[] {
  const after = (when: string) => (a: Ask) => [`After ${when}. ${askLine(a)}`, ...quizLines(a)];
  return [
    ...(g.about ? [g.about] : []),
    ...(g.after ?? []).flatMap(after('every day')),
    ...(g.days ?? []).flatMap((d) => [
      ...(d.title || d.note ? [`Day ${d.day}${d.title ? `, ${d.title}` : ''}${d.note ? `: ${d.note}` : ''}`] : []),
      ...(d.after ?? []).flatMap(after(`day ${d.day}`)),
    ]),
  ];
}

// ------------------------------------------------------------- for the agent

/** A question of a quiz, for a plan and for one taken right in a chat. */
export const QUIZ_QUESTION_INPUT = {
  text: { type: 'string', maxLength: GUIDE_LIMITS.ask, description: 'Something the reading itself answers.' },
  options: { type: 'array', minItems: 2, maxItems: GUIDE_LIMITS.options, items: { type: 'string', maxLength: GUIDE_LIMITS.option }, description: 'For multiple choice; give two for true or false. The app mixes the order, so don’t number them or write “all of the above”. Leave it out for an answer in their own words.' },
  right: { type: 'string', description: 'The right one of options, copied exactly.' },
  explain: { type: 'string', maxLength: GUIDE_LIMITS.explain, description: 'Shown once they’ve answered: why it’s right, or what a good answer has in it. Never Bible text.' },
  ref: { type: 'string', description: 'Where the Bible answers it, e.g. "Luke 15:20". The app shows the passage once they’ve answered.' },
} as const;
const ASK_INPUT = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: [...ASK_TYPES] },
    text: { type: 'string', maxLength: GUIDE_LIMITS.ask, description: 'question, reflect and pray: what to answer, write about or pray for.' },
    voice: { type: 'boolean', description: 'question, reflect and pray: true when it’s best said out loud. They can always write or record; this puts recording first.' },
    people: { type: 'array', maxItems: GUIDE_LIMITS.people, items: { type: 'string', maxLength: GUIDE_LIMITS.person }, description: 'pray only: names the user gave you. They can add and remove names.' },
    ref: { type: 'string', description: 'verse only, e.g. "Matthew 6:33"' },
    title: { type: 'string', maxLength: GUIDE_LIMITS.title, description: 'quiz only' },
    questions: {
      type: 'array',
      maxItems: GUIDE_LIMITS.questions,
      description: 'quiz only. Three to five is plenty.',
      items: { type: 'object', properties: { ...QUIZ_QUESTION_INPUT, voice: { type: 'boolean', description: 'Without options, an answer can be written or recorded: true puts recording first.' } }, required: ['text'] },
    },
  },
  required: ['type'],
} as const;

const ASKS =
  '- question: text (one they can answer from the reading)\n' +
  '- reflect: text (something to write about)\n' +
  '- pray: text, people? (starts a prayer list they can change, with room to write a prayer)\n' +
  '- verse: ref (a verse to remember, up to 8 verses of one chapter)\n' +
  '- quiz: questions, title? (to see what stayed with them: multiple choice, or answered in their own words)';

/** What save_plan and add_to_plan share. */
export const GUIDE_INPUT = {
  about: { type: 'string', maxLength: GUIDE_LIMITS.about, description: 'A few sentences the user sees at the top of the plan: what it covers and why it’s laid out this way.' },
  after: {
    type: 'array',
    maxItems: GUIDE_LIMITS.asks,
    description: `Something to do after every day’s reading. One is usually enough.\n${ASKS}\nAnything they write they can also say: the app keeps the recording and turns it into words. It all goes in their own journal, they decide whether you can read it, and you’re only ever given the words.`,
    items: ASK_INPUT,
  },
} as const;
const DAY_INPUT = {
  day: { type: 'integer', minimum: 1, description: '1 is the first day' },
  title: { type: 'string', maxLength: GUIDE_LIMITS.title },
  note: { type: 'string', maxLength: GUIDE_LIMITS.note, description: 'Something short to know before reading. Never Bible text.' },
  after: { type: 'array', maxItems: GUIDE_LIMITS.asks, items: ASK_INPUT, description: 'Something to do after this day’s reading, before what comes every day.' },
} as const;
const daysInput = (description: string, properties: Record<string, unknown>) => ({ type: 'array', maxItems: GUIDE_LIMITS.days, description, items: { type: 'object', properties, required: ['day'] } });

export const PLAN_DAYS_INPUT = daysInput(
  'Days that have something of their own. Leave out the rest. To choose the reading for each day yourself, leave out scope and pace, give every day from 1 on, and set read on each.',
  { ...DAY_INPUT, read: { type: 'string', description: 'The passage for this day, e.g. "Psalm 63:1-8". Only when you choose the readings yourself, and then on every day.' } },
);
export const MORE_DAYS_INPUT = daysInput('Each day you give takes the place of what that day had.', DAY_INPUT);
