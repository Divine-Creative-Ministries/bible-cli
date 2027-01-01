/**
 * Pages of the app for a chat to show (open_page, and turn_page when the user
 * moves around in one), and the cards that stand in an answer (show_verse,
 * show_connections, show_word, show_everywhere, show_person_or_place, show_timeline, show_journey, show_find, show_echoes, show_side_by_side, show_today), or that say what an agent
 * changed (edits.ts).
 * Scripture comes from the same places the website and the Scripture tools have
 * it; everything else is what the agent's own reading tools would give it. mcp.ts
 * checks what this agent may see before it asks.
 */
import { byBookNum, formatRange, parseRef, RefError, splitVerseId } from '@divine-creative-ministries/bible-core';
import {
  askLine,
  CARD_LIMITS,
  kindOf,
  LOOKS,
  ownHue,
  quizLines,
  READING_TRANSLATIONS,
  reportMarkdown,
  shortPassage,
  wordLine,
  type AccessKey,
  type Anchor,
  type AppPage,
  type Ask,
  type CardLook,
  type CardPassage,
  type ChangeCard,
  type ChapterPart,
  type ColorLegendEntry,
  type CurrentReading,
  type Guide,
  type HighlightKey,
  type NoteCard,
  type NoteType,
  type PrayerFacts,
  type OwnHue,
  type PassageText,
  type PageChapter,
  type PageKind,
  type PageMark,
  type PageWord,
  type Piece,
  type Place,
  type PlanCard,
  type PlanDay,
  type Source,
  type UpClose,
  type UserToolDef,
} from '@bible-cli/api-schema';
import type { Dictionary } from '@bible-cli/dictionary';
import type { MeaningsOf } from '@bible-cli/senses';
import type { StudyNotes } from '@bible-cli/study-notes';
import { chapterName, passageName, plainRef } from '@bible-cli/scripture/names';
import { groupWords, type WordPartRow } from '@bible-cli/scripture/parts';
import type { TranslationId } from '@bible-cli/scripture/packs';
import { withoutTitle } from '@bible-cli/scripture/tidy';
import { passageLink } from '@bible-cli/study/links';
import { whereOf } from '@bible-cli/study/edits';
import { noteName, unmarked } from '@bible-cli/study/noteWords';
import { planParts, planWords } from '@bible-cli/study/plans';
import { readyAbout } from '@bible-cli/study/ready';
import { dayName } from '@bible-cli/study/days';
import type { ChangeNow } from './edits.ts';
import { besideWords } from './beside.ts';
import { echoesPage, echoesWords } from './echoes.ts';
import { finding, findPage, findWords, type FindAsk } from './finds.ts';
import { quiz, toLearn, unitsIn } from './guide.ts';
import { journeying, journeyPage, journeyWords, type JourneyAsk } from './journey.ts';
import { bad, idOf, isObject, list, lookUpPassage, lookUpPassages, lookUpWord, fromResearch, needed, oneOf, place, strongsOf, words, type Lookup } from './report.ts';
import { soundOf } from './sound.ts';
import type { AgentContext, QuestionView, UserStore } from './user-store.ts';
import { namedPage, namedWords, naming, type NamedAsk } from './named.ts';
import { timePage, timeWords, timing, type TimeAsk } from './time.ts';
import { footOf, todayPage } from './today.ts';
import { meantAt, meantLine } from './meanings.ts';
import { everywhere, saying, usesOf, type Saying } from './uses.ts';
import { ValidationError } from './validate.ts';

type Raw = Record<string, unknown>;

/** The switch each kind of page goes by. What isn't here is the Bible, which needs none. */
export const PAGE_ACCESS: Partial<Record<PageKind, NonNullable<UserToolDef['access']>>> = {
  highlights: 'highlights', notes: 'notes', note: 'notes', prayers: 'notes', research: 'research', report: 'research', questions: 'questions', question: 'questions', plans: 'plans', plan: 'plans', today: 'plans',
};
/** One chapter of one translation, laid out. */
export type Chapters = (translation: string, book: number, chapter: number) => Promise<ChapterPart[]>;

export interface PageAsk {
  kind: PageKind;
  at: Place | null;
  translation: string | null;
  strongs: string | null;
  saying: Saying | null;
  naming: NamedAsk | null;
  timing: TimeAsk | null;
  journey: JourneyAsk | null;
  finding: FindAsk | null;
  id: string | null;
}

export function translationOf(args: Raw): string | null {
  const translation = typeof args.translation === 'string' && args.translation ? args.translation.toUpperCase() : null;
  return translation && !oneOf(READING_TRANSLATIONS, translation) ? bad(`'translation' "${translation}" isn't here. Use ${READING_TRANSLATIONS.join(', ')}.`) : translation;
}

/** What was asked for, checked. `kinds` are the pages this tool may open. */
export function pageAsk(args: Raw, kinds: readonly PageKind[]): PageAsk {
  const kind = (args.page ?? 'bible') as PageKind;
  if (!kinds.includes(kind)) return bad(`'page' must be one of: ${kinds.join(', ')}.`);
  const at = args.ref === undefined || args.ref === null || args.ref === '' ? null : place(args.ref, "'ref'");
  const ask: PageAsk = { kind, translation: translationOf(args), at, strongs: kind === 'word' ? strongsOf(args.strongs, "'strongs'") : null, saying: kind === 'everywhere' ? saying(args) : null, naming: kind === 'named' ? naming(args) : null, timing: kind === 'time' ? timing(args, at) : null, journey: kind === 'journey' ? journeying(args, at) : null, finding: kind === 'find' ? finding(args, at) : null, id: idOf(args.id, "'id'") };
  if ((kind === 'verse' || kind === 'card') && !ask.at) return bad(`'ref' is required for a verse, e.g. "John 15:4".`);
  if (kind === 'echoes' && !at) return bad(`'ref' needs a chapter, e.g. "Psalm 22".`);
  if (['note', 'question', 'plan', 'report', 'change'].includes(kind) && !ask.id) return bad(`'id' is required for a ${kind}.`);
  return ask;
}

export interface CardAsk {
  passages: Place[];
  translation: string | null;
  mark: string[];
  open: CardLook | null;
  /** the passages an agent joins the first one to. None for the strongest cross-references */
  to: Array<Place & { why?: string }>;
}
/** What show_verse or show_connections was asked for, checked. */
export function cardAsk(tool: 'show_verse' | 'show_connections', args: Raw): CardAsk {
  const translation = translationOf(args);
  if (tool === 'show_connections') {
    const to = list(args.to, CARD_LIMITS.connections, "'to'").map((x, i) => {
      const one = isObject(x) ? x : { ref: x };
      const why = words(one.why, CARD_LIMITS.why, `to[${i}].why`);
      return { ...place(one.ref, `to[${i}].ref`), ...(why ? { why } : {}) };
    });
    return { passages: [place(args.ref, "'ref'")], translation, mark: [], open: 'cross_references', to };
  }
  // one verse is often given by itself, and there's no mistaking what's meant
  const refs = typeof args.refs === 'string' ? [args.refs] : args.refs === undefined ? [args.ref] : list(args.refs, CARD_LIMITS.passages, "'refs'");
  if (!refs.length) return bad(`'refs' needs a verse, e.g. ["John 15:4"].`);
  if (args.open && !oneOf(LOOKS, args.open)) return bad(`'open' must be one of: ${LOOKS.join(', ')}.`);
  return {
    passages: refs.map((x, i) => place(x, `refs[${i}]`)), translation, to: [], open: (args.open as CardLook | undefined) || null,
    mark: list(args.mark, CARD_LIMITS.mark, "'mark'").map((x, i) => needed(x, 200, `mark[${i}]`)),
  };
}

export interface PageSources {
  look: Lookup;
  chapters: Chapters;
  store: DurableObjectStub<UserStore>;
  agent: AgentContext;
  /** where the recordings are */
  audio: string;
  /** the gateway's own address, where the photos are */
  home: string;
  /** what scholars say about whoever or wherever a card is about */
  book: Dictionary;
  /** and what they say of a passage */
  notes: StudyNotes;
  /** and of which meaning a word has in it */
  means: MeaningsOf;
  /** the user turned here by hand, rather than an agent showing it */
  turned: boolean;
}

/** verses a page looks at up close at once */
const CLOSE = 4;
/** places one verse leads to */
const LINKS = 24;
/** characters of a note a page holds. The rest is in the app */
const NOTE = 60_000;
/** how many a list holds */
const MOST = 50;
/** John 1, for someone who hasn't read anywhere yet */
const FIRST = 43_001_001;
/** highlights shown with their words */
const QUOTED = 20;

export const by = (source: unknown): string | null => ((source as Source | undefined)?.kind === 'agent' ? (source as { display_name: string }).display_name : null);
export const refsIn = (x: unknown): string[] => (Array.isArray(x) ? (x as string[]).map(plainRef) : []);
/** The start of something, for a card with room for a few lines. */
const start = (md: unknown) => unmarked(String(md ?? '')).replace(/\s*\n\s*/g, '\n').trim().slice(0, 280);
const card = (n: Raw): NoteCard => ({
  id: String(n.id), title: typeof n.title === 'string' && n.title ? n.title : null, excerpt: start(n.excerpt ?? n.body_md), type: (n.type as NoteType | undefined) ?? 'journal', ...(typeof n.folder === 'string' ? { folder: n.folder } : {}), ...(n.type === 'prayer' ? { prayer: prayerOf(n) } : {}),
  refs: refsIn(n.refs), by: by(n.source), created_at: typeof n.created_at === 'string' ? n.created_at : null,
});
/** What's said of a prayer, as prayerTold() has it. A card has the start of how it was answered. */
function prayerOf(n: Raw, whole = false): PrayerFacts {
  const prayed = isObject(n.prayed) ? n.prayed : {};
  const said = (x: unknown) => (typeof x === 'string' ? x : null);
  return { times: Number(prayed.times) || 0, first: said(prayed.first), answered_on: said(n.answered_on), answer: n.answer ? (whole ? said(n.answer) : start(n.answer)) : null };
}
const newest = (a: Raw, b: Raw) => String(b.created_at).localeCompare(String(a.created_at));

/** The page, or null when there's nothing by that id. */
export async function buildPage(ask: PageAsk, from: PageSources): Promise<AppPage | null> {
  const { store, agent, look } = from;
  const { may, items, notes } = theirs(from);
  const range = ask.at ? { start: ask.at.start, end: ask.at.end } : undefined;

  switch (ask.kind) {
    case 'bible': {
      const reading = await readingNow(from);
      const translation = ask.translation ?? reading?.translation ?? 'BSB';
      const at = ask.at;
      let open = at?.start;
      if (!open && reading?.book && reading.chapter) open = reading.book * 1e6 + reading.chapter * 1e3 + 1;
      if (!open && may('history')) {
        const [last] = (await store.recentChapters(agent.dataAccess.history_window_days)) as unknown as Array<{ ref: string }>;
        if (last) open = parseRef(last.ref).start;
      }
      const { bookNum: book, chapter } = splitVerseId(open ?? FIRST);
      const parts = await from.chapters(translation, book, chapter);
      const here = book * 1e6 + chapter * 1e3;
      const numbers = versesIn(parts);
      const asked = at ? numbers.filter((v) => here + v >= at.start && here + v <= at.end) : [];
      const verses = asked.length === numbers.filter(Boolean).length ? [] : asked;
      return { kind: 'bible', book, chapter, translation, parts, verses, ...(await kept({ start: here, end: here + 999 }, from)), ...soundOf(translation, book, chapter, numbers, from.audio), ...(await footOf(book, chapter, verses, from)) };
    }
    case 'verse':
      return upClose(ask.at!, ask.translation ?? 'BSB', look);
    case 'card':
      // a cross-reference can lead to more than a card holds, and then it's a page to read
      return buildCard({ passages: [ask.at!], translation: ask.translation, mark: [], open: null, to: [] }, from).catch((err) => {
        if (err instanceof ValidationError) return buildPage({ ...ask, kind: 'bible' }, from);
        throw err;
      });
    case 'word': {
      const word = await lookUpWord(look, ask.strongs!);
      // a word touched in a verse is looked up for its facts alone
      const [uses, means] = await Promise.all([ask.at || !from.turned ? usesOf(word, ask.at, await inTheirs(ask, from), from) : null, meantAt(from.means, word.strongs, ask.at)]);
      return { kind: 'word', word, uses, ...(means ? { means } : {}) };
    }
    case 'everywhere':
      return everywhere(ask.saying!, ask.at, await inTheirs(ask, from), from);
    case 'named':
      return namedPage(ask.naming!, ask.at, await inTheirs(ask, from), from);
    case 'time':
      return timePage(ask.timing!, ask.at, from);
    case 'journey':
      return journeyPage(ask.journey!, await inTheirs(ask, from), look);
    case 'find':
      return findPage(ask.finding!, await inTheirs(ask, from), look, from.home);
    case 'echoes':
      return echoesPage(ask.at!, await inTheirs(ask, from), from);
    case 'highlights': {
      const { highlights } = (await store.highlights({ range, limit: 5000 })) as unknown as { highlights: Raw[] };
      const recent = [...highlights].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, MOST);
      const shown = await Promise.all(recent.map(async (h, i) => {
        const mark = markOf(h);
        const [p] = i < QUOTED ? await lookUpPassage(look, { start: mark.start, end: Math.min(mark.end, mark.start + 5) }, [ask.translation ?? 'BSB']).catch(() => []) : [];
        return { ...mark, ref: plainRef(String(h.ref)), text: p ? p.verses.map((v) => v.text).join(' ') : null };
      }));
      return { kind: 'highlights', highlights: shown, count: highlights.length };
    }
    case 'notes': {
      // prayers have a page of their own
      const all = await notes({ range, besides: 'prayer' }, MOST + 1);
      return { kind: 'notes', notes: all.slice(0, MOST).map(card), more: all.length > MOST };
    }
    case 'prayers': {
      // one that was answered goes by the day it was, and not by when it was written, so they're all looked at
      const [open, answered] = await Promise.all([notes({ range, answered: false }, MOST + 1), notes({ range, answered: true }, 2000)]);
      answered.sort((a, b) => String(b.answered_on).localeCompare(String(a.answered_on)));
      return { kind: 'prayers', open: open.slice(0, MOST).map(card), answered: answered.slice(0, MOST).map(card), more: open.length > MOST || answered.length > MOST };
    }
    case 'note': {
      const [n] = await notes({ id: ask.id! }, 1);
      const body = String(n?.body_md ?? '');
      return n ? { kind: 'note', note: { ...card(n), ...(n.type === 'prayer' ? { prayer: prayerOf(n, true) } : {}), body_md: body.slice(0, NOTE), cut: body.length > NOTE } } : null;
    }
    case 'research': {
      const all = await items('search_research', { refRange: range, most: MOST + 1 });
      return { kind: 'research', more: all.length > MOST, research: all.slice(0, MOST).map((r) => ({ id: String(r.id), title: String(r.title), excerpt: start(r.summary || r.excerpt), refs: refsIn(r.refs), by: by(r.source), created_at: String(r.created_at) })) };
    }
    case 'report': {
      const [r] = await items('get_research', { id: ask.id });
      if (!r) return null;
      const report = fromResearch(r);
      return { kind: 'report', id: String(r.id), by: by(r.source), report: { ...report, refs: report.refs.map(plainRef) }, passages: await lookUpPassages(look, report.blocks).catch(() => ({})) };
    }
    case 'questions': {
      const all = (await store.listQuestions({ statuses: ['inbox', 'researching', 'answered'], anchor: range ?? null, limit: 100 })) as unknown as QuestionView[];
      return { kind: 'questions', questions: all.map(questionCard) };
    }
    case 'question': {
      const q = (await store.getQuestion(ask.id!)) as unknown as QuestionView | null;
      return q ? questionPage(q, look) : null;
    }
    case 'change': {
      // RPC stub typing can't express this; it's plain JSON
      const change = (await store.changeOf(agent.agentId, ask.id!)) as unknown as ChangeNow | null;
      return change && (change.about.every(may) ? changePage(change, from) : { kind: 'closed', of: 'change' });
    }
    case 'plans':
      return { kind: 'plans', plans: ((await store.plans()) as unknown as Raw[]).map(planCard) };
    case 'plan': {
      const [p] = (await store.plans(ask.id!)) as unknown as Raw[];
      return p ? planPage(p) : null;
    }
    case 'today':
      return todayPage(ask.id, from);
  }
}

/** What the user has kept, as far as this agent may see it. */
export function theirs({ store, agent }: Pick<PageSources, 'store' | 'agent'>) {
  // RPC typing can't express these; they're plain JSON objects
  const items = async (tool: string, filter: Raw) => (await store.readItems(tool, filter as never)) as unknown as Raw[];
  const own = async (filter: Raw) => (await store.ownNotes(filter as never)) as unknown as Raw[];
  return {
    may: (what: AccessKey) => agent.consent && agent.dataAccess[what],
    items,
    /** `answered` is only prayers: the ones that were, or the ones that weren't yet */
    notes: async (filter: { id?: string; range?: Anchor; besides?: NoteType; answered?: boolean }, most: number) =>
      (await Promise.all([own({ ...filter, limit: most }), items(filter.id ? 'get_note' : 'search_notes', { id: filter.id, refRange: filter.range, besides: filter.besides, answered: filter.answered, most })])).flat().sort(newest).slice(0, most),
  };
}
export const readingNow = async (from: PageSources) => (theirs(from).may('current_reading') ? ((await from.store.currentReading()) as CurrentReading) : null);
/** The translation that was asked for, or else the one they read. */
const inTheirs = async (ask: { translation: string | null }, from: PageSources) => ask.translation ?? (await readingNow(from))?.translation ?? 'BSB';

/** Their highlights and notes on a stretch of one chapter. */
async function kept(range: Anchor, from: PageSources): Promise<Pick<PageChapter, 'highlights' | 'notes'>> {
  const { may, notes } = theirs(from);
  const [marks, noted] = await Promise.all([
    may('highlights') ? (from.store.highlights({ range, limit: 500 }) as unknown as Promise<{ highlights: Raw[] }>) : { highlights: [] },
    may('notes') ? notes({ range }, MOST) : [],
  ]);
  return {
    highlights: marks.highlights.map(markOf),
    notes: noted.flatMap((n) => ((n.anchors as Anchor[] | undefined) ?? []).filter((a) => a.end >= range.start && a.start <= range.end).map((a) => ({ id: String(n.id), title: noteName({ title: (n.title as string | null) ?? null, body_md: String(n.excerpt ?? '') }), start: a.start, end: a.end, by: by(n.source) }))),
  };
}

/** A verse up close, or a few of them, in one chapter. */
async function upClose(at: Anchor, translation: string, look: Lookup): Promise<UpClose> {
  const { start } = at;
  const end = Math.floor(at.end / 1000) === Math.floor(start / 1000) ? Math.min(at.end, start + CLOSE - 1) : start;
  const ref = passageName(start, end);
  // the links wait for an assistant to look first. These are for the person looking at the card
  const [original, links, versions] = await Promise.all([look('interlinear', { ref }), look('cross_references', { ref, text: true, limit: LINKS, asked_for_links: true }), lookUpPassage(look, { start, end }, [...READING_TRANSLATIONS])]);
  if (!versions[0]?.verses.length) return bad(`'ref' ${ref} isn't a verse we have.`);
  return {
    kind: 'verse', ref, start, end, translation, versions,
    words: originalWords(original.words),
    connections: ((links.cross_references as Array<{ to: string; text?: string }> | undefined) ?? []).flatMap((c) => {
      const span = c.text ? spanOf(c.to) : null;
      return span ? [{ ref: passageName(span.start, span.end), ...span, text: c.text! }] : [];
    }),
  };
}

// --------------------------------------------------------------- the cards

/** A verse or a few of them, to stand in an answer. */
export async function buildCard(ask: CardAsk, from: PageSources): Promise<AppPage> {
  const { look } = from;
  const translation = await inTheirs(ask, from);
  const passages = await Promise.all(ask.passages.map(async (at) => aloud(await onCard(at, translation, from), from)));
  const count = passages.flatMap((p) => p.chapters).reduce((n, c) => n + versesIn(c.parts).filter(Boolean).length, 0);
  if (count > CARD_LIMITS.verses) return bad(`That's ${count} verses, and a card holds ${CARD_LIMITS.verses}. Show the ones your answer is about, or the whole passage with open_page.`);
  const first = ask.passages[0]!;
  const [close, chosen] = await Promise.all([
    ask.open ? upClose(first, translation, look) : null,
    Promise.all(ask.to.map(async ({ ref, start, end, why }, i) => {
      const [p] = await lookUpPassage(look, { start, end: Math.min(end, start + 5) }, [translation]);
      return p?.verses.length ? { ref, start, end, text: p.verses.map((v) => v.text).join(' '), ...(why ? { why } : {}) } : bad(`to[${i}].ref ${ref} isn't a passage we have.`);
    })),
  ]);
  return { kind: 'card', passages, mark: ask.mark, open: ask.open, close: close && (chosen.length ? { ...close, connections: chosen, chosen: true } : close) };
}

/** With what it takes to listen to it. */
const aloud = (p: CardPassage, { audio }: PageSources): CardPassage => ({ ...p, chapters: p.chapters.map((c) => ({ ...c, ...soundOf(p.translation, c.book, c.chapter, versesIn(c.parts), audio) })) });

/** The space between two stanzas of a poem. */
const isSpace = (p: ChapterPart): boolean => typeof p !== 'string' && p.length === 1;
/** What's left of a chapter, with a space between stanzas only where there's one on either side of it. */
const withoutEnds = (parts: ChapterPart[]): ChapterPart[] => parts.filter((p, i) => !isSpace(p) || (parts.slice(0, i).some((x) => !isSpace(x)) && i + 1 < parts.length && !isSpace(parts[i + 1]!)));

/** Without the title a psalm has in its first verse, in the one translation that has them. Nobody learns that by heart. */
function untitled(parts: ChapterPart[], translation: string, verse1: number): ChapterPart[] {
  const text = parts.flatMap((p) => (typeof p === 'string' ? [] : (p.slice(1) as Piece[]).flatMap(([v, , t]) => (v === 1 ? [t] : [])))).join('');
  let title = text.length - withoutTitle(translation as TranslationId, verse1, text).length;
  if (!title) return parts;
  let first = true;
  return parts.flatMap((p): ChapterPart[] => {
    if (typeof p === 'string' || isSpace(p)) return [p];
    const pieces = (p.slice(1) as Piece[]).flatMap(([v, starts, t]): Piece[] => {
      if (v !== 1) return [[v, starts, t]];
      const left = t.slice(title).trimStart();
      title = Math.max(0, title - t.length);
      if (!left) return [];
      const piece: Piece = [v, first ? 1 : 0, left];
      first = false;
      return [piece];
    });
    return pieces.length ? [[p[0] as string, ...pieces]] : [];
  });
}

/** `learned` leaves out what they keep on it, and anything nobody would say aloud. */
export async function onCard({ ref, start, end }: Place, translation: string, from: PageSources, learned = false): Promise<CardPassage> {
  const [a, z] = [splitVerseId(start), splitVerseId(end)];
  if (a.bookNum !== z.bookNum || z.chapter - a.chapter > 1) return bad(`${ref} is too long for a card. Show the verses your answer is about, or the whole passage with open_page.`);
  const chapters = await Promise.all(
    Array.from({ length: z.chapter - a.chapter + 1 }, async (_, i): Promise<PageChapter> => {
      const chapter = a.chapter + i;
      const here = a.bookNum * 1e6 + chapter * 1e3;
      // a quote goes without the headings between its verses, which aren't Scripture
      const parts = (await from.chapters(translation, a.bookNum, chapter)).flatMap((p): ChapterPart[] => {
        if (isSpace(p)) return [p];
        const pieces = typeof p === 'string' ? [] : (p.slice(1) as Piece[]).filter(([v]) => here + v >= start && here + v <= end);
        return pieces.length ? [[p[0] as string, ...pieces]] : [];
      });
      return { book: a.bookNum, chapter, parts: withoutEnds(learned ? untitled(parts, translation, here + 1) : parts), ...(learned ? { highlights: [], notes: [] } : await kept({ start: Math.max(start, here), end: Math.min(end, here + 999) }, from)) };
    }),
  );
  const ids = chapters.flatMap((c) => versesIn(c.parts).filter(Boolean).map((v) => c.book * 1e6 + c.chapter * 1e3 + v));
  return ids.length ? { ref, start, end, translation, chapters, url: passageLink(translation, ids) } : bad(`${ref} isn't a passage we have.`);
}

// ----------------------------------------------------------- something to do

export type PracticeAsk = { translation: string | null } & ({ quiz: Extract<Ask, { type: 'quiz' }> } | { learn: Place });
/** What practice was asked for, checked: a quiz, or a verse to learn by heart. */
export function practiceAsk(args: Raw): PracticeAsk {
  const translation = translationOf(args);
  const learn = args.learn !== undefined && args.learn !== null && args.learn !== '';
  if (learn === (args.questions !== undefined && args.questions !== null)) return bad(`Give 'questions' for a quiz, or 'learn' for a verse to learn by heart${learn ? ', and not both at once' : ''}.`);
  return learn ? { translation, learn: toLearn(args.learn, "'learn'") } : { translation, quiz: quiz(args) };
}
export async function buildPractice(ask: PracticeAsk, from: PageSources): Promise<AppPage> {
  const translation = await inTheirs(ask, from);
  // someone learning a verse sees the verse, without what they've marked on it
  if ('learn' in ask) return { kind: 'learn', passage: aloud(await onCard(ask.learn, translation, from, true), from) };
  const { title, questions } = ask.quiz;
  const passages: Record<string, PassageText> = {};
  await Promise.all(
    questions.map(async ({ at }, i) => {
      const exact = at && shortPassage(at);
      // a long one stands there as its reference, and so does one that can't be had right now
      const [p] = exact ? await lookUpPassage(from.look, exact, [translation]).catch(() => []) : [];
      if (p && !p.verses.length) return bad(`questions[${i}].ref ${at!.ref} isn't a passage we have.`);
      if (p) passages[at!.ref] = p;
    }),
  );
  return { kind: 'quiz', title: title ?? null, questions, passages };
}

// --------------------------------------------------------------- a change

/** as much of a note as a card says. The whole of it is a tap away */
const SAID = 4000;

/** What an agent changed, or what it's asking to, in the words and the looks of the thing it's about. */
async function changePage({ op, about: _, ...change }: ChangeNow, from: PageSources): Promise<AppPage> {
  const { state } = change;
  const { agent } = from;
  const passages = op.do === 'highlight' ? await painted(op.at, state === 'waiting', from) : [];
  const [plan] = op.do === 'plan' ? ((await from.store.plans(op.id)) as unknown as Raw[]) : [];
  const at = whereOf(op);
  const opens =
    state === 'waiting' ? `waiting/${change.id}`
    : at.to === 'verses' ? passageLink(passages[0]?.translation ?? 'BSB', Array.from({ length: Math.min(at.end - at.start + 1, 176) }, (_, i) => at.start + i))
    : at.to === 'colors' ? `colors/${change.id}`
    // put back since, by the user or the agent
    : at.to === 'deleted' ? (state === 'done' && op.do === 'delete' ? `deleted/${change.id}` : null)
    : op.do === 'folder' && op.set.gone ? null
    : `${at.to}/${at.id}`;
  return {
    kind: 'change',
    change: {
      ...change, of: op.do, passages, opens,
      undo: change.undo && agent.mode !== 'read_only' && agent.mayChange && agent.dataAccess.edits,
      // the verses say it themselves when they're all there
      lines: passages.length ? [] : change.lines.map((l) => (l.length > SAID ? `${l.slice(0, SAID - 1)}…` : l)),
      color: change.color, plan: plan ? planCard(plan) : null,
    } satisfies ChangeCard,
  };
}

/** The verses of a highlight, in the colors they have now, or in the ones they'd get. None when it's more than a card holds. */
async function painted(at: ReadonlyArray<Anchor & { color: HighlightKey | null }>, soon: boolean, from: PageSources): Promise<CardPassage[]> {
  if (at.length > CARD_LIMITS.passages) return [];
  const translation = (await readingNow(from))?.translation ?? 'BSB';
  const colors = soon ? ((await from.store.legend()) as ColorLegendEntry[]) : [];
  try {
    const passages = await Promise.all(at.map(async ({ start, end, color }) => {
      const p = await onCard({ ref: passageName(start, end), start, end }, translation, from);
      if (!soon) return p;
      const kind = color && kindOf(colors, color);
      const would: PageMark[] = kind ? [{ start, end, color: kind.key, meaning: kind.label, ...ownHue(kind) }] : [];
      return { ...p, chapters: p.chapters.map((c) => ({ ...c, highlights: would })) };
    }));
    return passages.flatMap((p) => p.chapters).reduce((n, c) => n + versesIn(c.parts).filter(Boolean).length, 0) > CARD_LIMITS.verses ? [] : passages;
  } catch (err) {
    // the change is what matters, and it has its words
    if (!(err instanceof ValidationError)) console.error('verses of a change unavailable', err);
    return [];
  }
}

export const markOf = (h: Raw): PageMark => ({ start: Number(h.start), end: Number(h.end), color: h.color as PageMark['color'], meaning: String(h.meaning), ...(h.hue ? { hue: h.hue as OwnHue } : {}) });
export const versesIn = (parts: readonly ChapterPart[]): number[] => [...new Set(parts.flatMap((p) => (typeof p === 'string' ? [] : (p.slice(1) as Piece[]).map(([v]) => v))))];

/** "John 15:5–John 15:7", the way the tool says it. */
function spanOf(said: string): Anchor | null {
  const [a, z] = said.split('–') as [string, string | undefined];
  try {
    return { start: parseRef(a).start, end: parseRef(z ?? a).end };
  } catch (err) {
    if (err instanceof RefError) return null;
    throw err;
  }
}

function originalWords(rows: unknown): PageWord[] {
  const parts = (Array.isArray(rows) ? (rows as Array<WordPartRow & { morph_raw?: string }>) : []).filter((r) => r.is_default).map((r) => ({ ...r, code: r.morph_raw ?? null }));
  return groupWords(parts).map((w) => ({ verse: w.verse_id, surface: w.surface, translit: w.translit, gloss: w.gloss, strongs: w.strongs.replace(/^([GH])0*(\d+).*$/, '$1$2'), parsing: w.parsing }));
}

export const questionCard = (q: QuestionView) => ({ id: q.id, text: q.text, status: q.status, refs: q.refs.map(plainRef), by: by(q.source), created_at: q.created_at });

export async function questionPage(q: QuestionView, look: Lookup): Promise<AppPage> {
  const [at] = q.anchors;
  // enough of it to know what the question is about
  const [passage] = at ? await lookUpPassage(look, { start: at.start, end: Math.min(at.end, at.start + 5) }, ['BSB']).catch(() => []) : [];
  const a = q.answered ? q.answer : null;
  return { kind: 'question', question: { ...questionCard(q), answer: a ? { body_md: a.body_md, refs: a.refs.map(plainRef), sources: a.sources, by: by(a.answered_by) } : null }, passage: passage ?? null };
}

const goingBy = (p: Raw) => ({ scope: String(p.scope ?? ''), pace: Number(p.pace) || 1 });
/** From what planShown() gives. */
const planCard = (p: Raw): PlanCard => ({
  id: String(p.id), name: String(p.name), goes: planWords(goingBy(p)), by: by(p.source), days: Number(p.days) || 0, day: typeof p.day === 'number' ? p.day : null,
  today: refsIn(p.today), read: Number(p.cursor) || 0, length: Number(p.length) || 0,
});
export type PlanPage = Extract<AppPage, { kind: 'plan' }>;
export function planPage(p: Raw): PlanPage {
  const guide = (p.guide ?? {}) as Guide;
  // planShown() gives a verse to remember by its reference alone
  const lines = (asks: Array<Ask & { ref?: string }> | undefined) => (asks ?? []).map((a) => askLine(a.type === 'verse' && a.ref ? { ...a, at: { ref: a.ref, start: 0, end: 0 } } : a));
  const schedule = ((p.schedule as Array<{ day: number; read: string[] }> | undefined) ?? []).map(({ day, read }) => {
    const own = guide.days?.find((d) => d.day === day);
    return { day, read: refsIn(read), ...(own?.title ? { title: own.title } : {}), ...(own?.note ? { note: own.note } : {}), ...(own?.after?.length ? { after: lines(own.after) } : {}) };
  });
  return { kind: 'plan', plan: { ...planCard(p), about: guide.about ?? readyAbout({ scope: String(p.scope ?? '') }), every_day: lines(guide.after), schedule, parts: stretches(p, schedule) } };
}
/** The same stretches the app breaks a plan into. None when a day of it is called something we can't read. */
function stretches(p: Raw, schedule: readonly PlanDay[]): PlanPage['plan']['parts'] {
  try {
    return schedule.length ? planParts({ pace: goingBy(p).pace, units: unitsIn(p) ?? schedule.flatMap((d) => d.read.map((label) => ({ label, ...parseRef(label) }))) }) : [];
  } catch (err) {
    if (err instanceof RefError) return [];
    throw err;
  }
}

// ------------------------------------------------------- just saved

/**
 * The page for what an agent has just saved, without the words of it. The chat
 * hands those to the page with what the agent sent, and up to 50,000 characters
 * don't need to go round twice.
 */
export function savedPage(kind: string, id: string, item: { payload: Raw; anchors: Anchor[]; refs: string[] }, agent: string, plan: (p: Raw) => Raw): AppPage | undefined {
  const { payload } = item;
  const source = payload.yours ? { kind: 'user' } : { kind: 'agent', display_name: agent };
  switch (kind) {
    case 'note':
      return { kind: 'note', note: { ...card({ ...payload, folder: payload.folder_name, id, refs: item.refs, source, body_md: '' }), body_md: '', cut: false } };
    case 'research':
      return { kind: 'report', id, by: agent, report: { ...fromResearch({ ...payload, anchors: item.anchors, refs: refsIn(item.refs) }), blocks: [] }, passages: {} };
    case 'plan':
      return planPage(plan({ ...payload, id, source }));
    default:
      return undefined;
  }
}

// ------------------------------------------------------------- in words

/** ", prayed 6 times since December 3, 2026, answered December 28, 2026: She came home." */
function prayerWords({ prayer: p }: NoteCard): string {
  if (!p) return '';
  const day = (d: string) => dayName(d, '');
  return [p.times && p.first ? `prayed ${p.times === 1 ? `on ${day(p.first)}` : `${p.times} times since ${day(p.first)}`}` : '', p.answered_on ? `answered ${day(p.answered_on)}${p.answer ? `: ${p.answer}` : ''}` : ''].filter(Boolean).map((s) => `, ${s}`).join('');
}

const quoted = (parts: readonly ChapterPart[], only: ReadonlySet<number>): string =>
  parts
    .flatMap((p) => {
      if (typeof p === 'string') return only.size ? [] : [`**${p}**`];
      const said = (p.slice(1) as Piece[]).filter(([v]) => !only.size || only.has(v)).map(([v, starts, text]) => `${starts && v ? `${v} ` : ''}${text.trim()}`);
      return said.length ? [said.join(' ')] : [];
    })
    .join('\n');

const inEach = (page: UpClose) => page.versions.map((v) => `- ${v.translation}: ${v.verses.map((x) => x.text).join(' ')}`).join('\n');
const wordByWord = (page: UpClose) => (page.words.length ? `Word by word: ${page.words.map((w) => `${w.surface} (${w.translit}, ${w.strongs}) ${w.gloss}`).join('; ')}` : '');

/** The same page for an agent to know what's on it, and for an app that can only show text. */
export function pageWords(page: AppPage): string {
  const made = (who: string | null) => (who ? ` (saved by ${who})` : '');
  const about = (refs: string[]) => (refs.length ? ` · ${refs.join('; ')}` : '');
  switch (page.kind) {
    case 'bible': {
      const { book, chapter, verses, translation } = page;
      const here = book * 1e6 + chapter * 1e3;
      const own = [...page.highlights.map((h) => `- highlighted “${h.meaning}”: ${plainRef(formatRange(h.start, h.end))}`), ...page.notes.map((n) => `- note “${n.title}” (${n.id}): ${plainRef(formatRange(n.start, n.end))}`)];
      return [`# ${verses.length ? plainRef(formatRange(here + verses[0]!, here + verses.at(-1)!)) : chapterName(book, chapter)} (${translation})`, quoted(page.parts, new Set(verses)), own.length ? `Theirs, on this chapter:\n${own.join('\n')}` : '', page.foot ? `Day ${page.foot.day} of ${page.foot.days} in their plan “${page.foot.name}” (${page.foot.id}) ends here. They can mark it read on the page.` : ''].filter(Boolean).join('\n\n');
    }
    case 'verse':
      return [
        `# ${page.ref}`,
        inEach(page),
        wordByWord(page),
        page.connections.length ? `Cross-references: ${page.connections.map((c) => c.ref).join('; ')}` : '',
      ].filter(Boolean).join('\n\n');
    case 'card':
      return [
        page.passages.map((p) => `**${p.ref}** (${p.translation}): ${p.chapters.map((c) => quoted(c.parts, new Set(versesIn(c.parts)))).join('\n')}`).join('\n\n'),
        page.open === 'cross_references' ? `Connected to:\n${page.close?.connections.map((c) => `- ${c.ref}: ${c.text}${c.why ? ` (${c.why})` : ''}`).join('\n')}` : '',
        page.open === 'interlinear' ? wordByWord(page.close!) : '',
        page.open === 'compare' ? inEach(page.close!) : '',
      ].filter(Boolean).join('\n\n');
    case 'word':
      return [
        `# ${wordLine(page.word)}`,
        page.means ? `In ${page.means.ref} it means ${meantLine(page.means)}. ${page.means.credit}` : '',
        `Most in: ${page.word.books.map((n, i) => ({ n, name: byBookNum.get(i + 1)?.name })).filter((b) => b.n).sort((a, b) => b.n - a.n).slice(0, 5).map((b) => `${b.name} ${b.n}`).join(', ')}`,
        page.uses?.verses.slice(0, 10).map((u) => `- ${u.ref} (${u.forms.join(', ')}): ${u.text}`).join('\n'),
      ].filter(Boolean).join('\n\n');
    case 'everywhere':
      if (!page.uses) return `The ${page.translation} doesn't say “${page.words}” anywhere, word for word.${page.elsewhere?.length ? ` It's in ${page.elsewhere.map((t) => `the ${t.translation} (${t.total} ${t.total === 1 ? 'verse' : 'verses'})`).join(' and ')}.` : ' None of the other translations here do either.'} Say so, and if the Bible says it in other words, show where.`;
      return [
        `# “${page.words}” in the ${page.translation}: ${page.total.toLocaleString('en-US')} ${page.total === 1 ? 'verse' : 'verses'}${page.forms?.length ? ` (counting ${page.forms.join(', ')})` : ''}`,
        `In each book: ${page.books.flatMap((n, i) => (n ? [`${byBookNum.get(i + 1)?.name} ${n}`] : [])).join(', ')}`,
        page.uses.verses.slice(0, 10).map((u) => `- ${u.ref}: ${u.text}`).join('\n'),
      ].join('\n\n');
    case 'named':
      return namedWords(page);
    case 'time':
      return timeWords(page);
    case 'journey':
      return journeyWords(page);
    case 'find':
      return findWords(page);
    case 'echoes':
      return echoesWords(page);
    case 'highlights':
      return [`# Highlights (${page.count})`, ...page.highlights.map((h) => `- ${h.ref} · ${h.meaning}${h.text ? `: ${h.text}` : ''}`)].join('\n');
    case 'notes':
      return ['# Notes (prayers are on the page called prayers)', ...page.notes.map((n) => `- ${n.title ?? n.excerpt.slice(0, 80)} (${n.id})${about(n.refs)}${made(n.by)}`)].join('\n');
    case 'prayers': {
      const each = (n: NoteCard) => `- ${n.title ?? n.excerpt.slice(0, 80)} (${n.id})${about(n.refs)}${made(n.by)}${prayerWords(n)}`;
      return [`# Praying for (${page.open.length})`, ...page.open.map(each), '', `# Answered (${page.answered.length})`, ...page.answered.map(each)].join('\n');
    }
    case 'note':
      return `# ${page.note.title ?? 'Note'}${about(page.note.refs)}${made(page.note.by)}${prayerWords(page.note)}\n\n${page.note.body_md}`;
    case 'research':
      return ['# Research', ...page.research.map((r) => `- ${r.title} (${r.id})${about(r.refs)}${made(r.by)}`)].join('\n');
    case 'report':
      return `# ${page.report.title}\n\n${reportMarkdown(page.report.blocks, page.passages)}`;
    case 'questions':
      return ['# Questions', ...page.questions.map((q) => `- [${q.status}] ${q.text} (${q.id})${about(q.refs)}`)].join('\n');
    case 'question':
      return [`# ${page.question.text}`, `${page.question.status}${about(page.question.refs)}`, page.question.answer?.body_md].filter(Boolean).join('\n\n');
    case 'plans':
      return ['# Reading plans', ...page.plans.map((p) => `- ${p.name} (${p.id}): ${p.day ? `day ${p.day} of ${p.days}, ${p.today.join(', ')}` : 'finished'}`)].join('\n');
    case 'beside':
      return besideWords(page);
    case 'today':
      if (!page.plans.length) return page.over ? 'They’ve finished every plan they have. If they’d like another, ask what they want to read, and make it with save_plan.' : 'They have no reading plan. If they’d like one, ask what they want to read, and make it with save_plan.';
      return [
        ...page.plans.map((p) => [`# ${p.name} (${p.id})`, p.day ? `Day ${p.day} of ${p.days}${p.title ? `, “${p.title}”` : ''}: ${p.reads.map((r) => r.ref).join(', ') || 'what it reads isn’t known here'}` : 'Finished', p.note, p.after.length ? `After reading:\n${p.after.map((a) => `- ${a}`).join('\n')}` : ''].filter(Boolean).join('\n\n')),
        page.more ? `They’re in the middle of ${page.more} more. list_plans has them all.` : '',
      ].filter(Boolean).join('\n\n');
    case 'plan':
      return [`# ${page.plan.name}`, page.plan.day ? `Day ${page.plan.day} of ${page.plan.days}: ${page.plan.today.join(', ')}` : 'Finished', page.plan.about, page.plan.schedule.slice(0, 60).map((d) => `- Day ${d.day}: ${d.read.join(', ')}`).join('\n')].filter(Boolean).join('\n\n');
    case 'change':
      return [`${page.change.title}${{ done: '', waiting: ' (waiting for their OK)', undone: ' (undone)', over: ' (changed since)' }[page.change.state]}`, ...page.change.lines].join('\n\n');
    // the agent wrote the answers, so it has them
    case 'quiz':
      return [page.title ? `# ${page.title}` : '', ...quizLines({ type: 'quiz', questions: page.questions })].filter(Boolean).join('\n');
    case 'learn':
      return `**${page.passage.ref}** (${page.passage.translation}): ${page.passage.chapters.map((c) => quoted(c.parts, new Set(versesIn(c.parts)))).join('\n')}`;
    case 'kept':
      return page.things.map((t) => (t.of === 'note'
        ? `From ${t.by ? `a note ${t.by} saved` : `their own ${t.type === 'journal' ? 'note' : t.type === 'sermon' ? 'sermon note' : `note (${t.type})`}`}${t.title ? ` “${t.title}”` : ''} (${t.id})${t.created_at ? `, ${t.created_at.slice(0, 10)}` : ''}${about(t.refs)}:\n> ${t.text.replace(/\n/g, '\n> ')}`
        : `They highlighted **${t.passage.ref}** (${t.passage.translation}) as “${t.meaning}”, ${t.updated_at.slice(0, 10)}: ${t.passage.chapters.map((c) => quoted(c.parts, new Set(versesIn(c.parts)))).join('\n')}`)).join('\n\n');
    case 'closed':
    case 'missing':
      return '';
  }
}

// ------------------------------------------------------------- chapters

const BIBLES = 'https://biblecli.org/bible';
const DAY_S = 86_400;

/** Chapters as our own website lays them out. When it can't be reached, the plain verses still can. */
export function chapterFinder(look: Lookup, get: typeof fetch = fetch): Chapters {
  // it keeps a book in one piece, so a page that needs several chapters of one asks once
  const books = new Map<string, Promise<ChapterPart[][] | null>>();
  const bookOf = async (translation: string, book: number) => {
    try {
      const res = await get(`${BIBLES}/${translation}/${book}.json`, { cf: { cacheTtl: DAY_S, cacheEverything: true } } as RequestInit);
      return res.ok ? ((await res.json()) as ChapterPart[][]) : null;
    } catch (err) {
      console.error('chapter layout unavailable', err);
      return null;
    }
  };
  return async (translation, book, chapter) => {
    const key = `${translation} ${book}`;
    if (!books.has(key)) books.set(key, bookOf(translation, book));
    const parts = (await books.get(key)!)?.[chapter - 1];
    // the line over a passage that some early manuscripts don't have is in there too. The card has its own (report-view)
    if (Array.isArray(parts) && parts.length) return parts.filter((p) => typeof p === 'string' || Array.isArray(p));
    const at = book * 1e6 + chapter * 1e3 + 1;
    const { end } = parseRef(chapterName(book, chapter));
    const [p] = await lookUpPassage(look, { start: at, end }, [translation]);
    return [['p', ...(p?.verses ?? []).map((v): Piece => [v.id % 1000, 1, v.text])]];
  };
}
