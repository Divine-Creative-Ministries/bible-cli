/**
 * Pages of the app, for drawing inside a chat: the reader, a verse up close, and
 * what you've kept. An agent opens one with open_page, and from there it's
 * yours to move around in. The page asks for the next one with turn_page, and
 * both go through the same checks, so it never holds more than the agent may read.
 *
 * The smallest of them is the card: a verse or a few of them, set in an answer
 * where an agent would have typed a quote (show_verse, show_connections). A word
 * has one too (show_word), and so does everywhere the Bible says something
 * (show_everywhere), someone or somewhere it names (show_person_or_place), when
 * something was (show_timeline), the way somebody went (show_journey),
 * something dug up that it has to do with (show_find), where else a chapter's
 * words are heard (show_echoes), one story told in several places
 * (show_side_by_side), and what's next in a plan (show_today). So does a change an agent made to what's in
 * the study: what it did, and a way to take it back.
 */
import type { EditOp } from './edits.ts';
import type { HighlightKey } from './kinds.ts';
import type { LearnPage, QuizPage } from './practice.ts';
import type { NoteType, QuestionStatus } from './records.ts';
import { READING_TRANSLATIONS } from './sync.ts';
import type { PassageText, Place, Report, WordFacts } from './report.ts';

/** What an agent can open. */
export const PAGES = ['bible', 'highlights', 'notes', 'note', 'prayers', 'research', 'questions', 'question', 'plans', 'plan'] as const;
/** What a page can turn to: also a verse up close, and what agents show with tools of their own. */
export const TURNS = [...PAGES, 'verse', 'word', 'everywhere', 'named', 'time', 'journey', 'find', 'echoes', 'card', 'today', 'report', 'change'] as const;
export type PageKind = (typeof TURNS)[number];

/** A verse, or the part of one on this line: which it is, 1 where it starts, and its words. Verse 0 is a psalm's title. */
export type Piece = [verse: number, starts: 0 | 1, text: string];
/** A heading, or a paragraph ("p") or a line of poetry ("q1", "q2") with its verses, or the space between two stanzas ("b", with none). */
export type ChapterPart = string | [style: string, ...pieces: Piece[]];

export interface PageMark {
  start: number;
  end: number;
  color: HighlightKey;
  /** the user's name for the color */
  meaning: string;
  hue?: OwnHue;
}
/** Where a color is on the fan, when it's one the user picked and not one of the five the way the app has them. */
export interface OwnHue {
  page: number;
  shade: number;
}
/** A Greek or Hebrew word where it stands in a verse. */
export interface PageWord {
  verse: number;
  surface: string;
  translit: string;
  gloss: string;
  /** "H1254", without the zeros and sense letters some tools write */
  strongs: string;
  parsing: string;
}
/** How often a prayer was prayed, and the first time, and when and how it was answered. The days are "2026-12-28". */
export interface PrayerFacts {
  times: number;
  first: string | null;
  answered_on: string | null;
  answer: string | null;
}
export interface NoteCard {
  id: string;
  title: string | null;
  excerpt: string;
  type: NoteType;
  /** what the folder it's in is called */
  folder?: string;
  /** for a prayer */
  prayer?: PrayerFacts;
  refs: string[];
  /** the agent that saved it. Null for one of your own */
  by: string | null;
  /** ISO, or null for one that was saved a moment ago */
  created_at: string | null;
}
export type ResearchCard = Omit<NoteCard, 'type' | 'title'> & { title: string };
export interface QuestionCard {
  id: string;
  text: string;
  status: QuestionStatus;
  refs: string[];
  by: string | null;
  created_at: string | null;
}
export interface PlanCard {
  id: string;
  name: string;
  /** how it goes, in words: "One reading a day", "Isaiah 40-55 · 1 chapter/day" */
  goes: string;
  by: string | null;
  /** how many days it has, and which one is next. Null when it's finished */
  days: number;
  day: number | null;
  /** what the next day reads */
  today: string[];
  /** readings done, and how many there are */
  read: number;
  length: number;
}
export interface PlanDay {
  day: number;
  read: string[];
  title?: string;
  note?: string;
  /** what comes after the reading, a line for each */
  after?: string[];
}

/** One reading of a day. Chapters that follow each other are one. */
export interface TodayRead {
  ref: string;
  start: number;
  end: number;
  /** where it opens in the app */
  url: string;
  /** its chapters read aloud, one after the other, when all of them are. `at` is empty for a whole chapter */
  sounds?: ChapterSound[];
}
/** What's next in a plan: the day they're on, and what goes with it. A finished one has nothing to read. */
export interface TodayPlan extends PlanCard {
  title?: string;
  note?: string;
  reads: TodayRead[];
  after: string[];
}
/** Stands at the end of a day's reading, under the chapter it ends in. */
export interface PlanFoot {
  id: string;
  name: string;
  day: number;
  days: number;
  /** what the day reads, when that isn't just this chapter */
  ref: string | null;
  /** what the day after reads */
  next: string | null;
  after: string[];
  /** it's been marked read from here */
  read?: true;
}

/** Another passage a verse leads to. */
export interface Connection {
  ref: string;
  start: number;
  end: number;
  text: string;
  /** what the agent says joins them, when it chose this one */
  why?: string;
}
/** A verse up close: its Greek or Hebrew, where it leads, and how others put it. */
export interface UpClose {
  kind: 'verse';
  ref: string;
  start: number;
  end: number;
  translation: string;
  words: PageWord[];
  connections: Connection[];
  /** an agent chose the connections. Otherwise they're the strongest cross-references */
  chosen?: true;
  versions: PassageText[];
}
/** Ways to look closer at the verse on a card, by the names agents use. */
export const LOOKS = ['interlinear', 'cross_references', 'compare'] as const;
export type CardLook = (typeof LOOKS)[number];
/** A link to a passage, and what to have open over it. The website, and an app from before this, go to the passage and leave it at that. */
export const lookLink = (link: string, look: CardLook, strongs?: string): string => `${link}?look=${look}${strongs ? `&word=${strongs}` : ''}`;

/** A note's mark in the text. What it says is fetched when somebody opens it. */
export interface PageNote {
  id: string;
  title: string;
  start: number;
  end: number;
  /** the agent that wrote it. Null for one of your own */
  by: string | null;
}
/** The recording of a chapter, and where in it the verses that are shown are. A part of one is at ?from=4.6&to=9.4 (apps/files). */
export interface ChapterSound {
  url: string;
  /** who reads it */
  by: string;
  /** the second each verse starts at */
  at: Array<[verse: number, second: number]>;
  /** and the one the last of them ends at */
  end: number;
}
/** A chapter, or the part of one that's shown, with what the user has on it. */
export interface PageChapter {
  book: number;
  chapter: number;
  parts: ChapterPart[];
  highlights: PageMark[];
  notes: PageNote[];
  /** when it can be listened to: these very words, read aloud */
  sound?: ChapterSound;
}
/** One passage on a card. It can run on into the next chapter. */
export interface CardPassage {
  ref: string;
  start: number;
  end: number;
  translation: string;
  chapters: PageChapter[];
  /** where it opens in the app */
  url: string;
}
/** Where a word is used, a book at a time, or where something is said. */
export interface WordUses {
  book: number;
  /** `forms` are how it stands there, and `here` is the verse it was looked up from */
  verses: Array<{ ref: string; start: number; text: string; forms: string[]; here?: true }>;
  /** the book has it in more verses than these */
  more: boolean;
}

/** Everywhere one translation says something. It's counted in verses, because those are what there is to read. */
export interface EverywherePage {
  kind: 'everywhere';
  /** the word or the phrase, as it was asked for */
  words: string;
  translation: string;
  /** the ways it's said, the most common first, when more than the words themselves count: "love", "loved", "loves". Null when only the words were asked for */
  forms: string[] | null;
  /** verses that say it, in the whole Bible and in each of its 66 books */
  total: number;
  books: number[];
  /** null when it's nowhere */
  uses: WordUses | null;
  /** when this one never says it: the translations that do, and in how many verses */
  elsewhere?: Array<{ translation: string; total: number }>;
}

/** Someone or somewhere to turn to from a card about another. */
export interface NamedLink {
  /** "Mary@Mat.1.16", or a place's own number, "a112427" */
  id: string;
  name: string;
  /** "sister of Martha". What tells them from the others of the name */
  line: string | null;
  /** the verse that says so, or the first that names them */
  ref: string;
  /** the scholars weren't sure of the tie */
  maybe?: true;
}
export interface PersonFacts {
  what: 'person' | 'people';
  /** "About 740–681 BC", or "Lived 175 years", for whoever a timeline has */
  when?: string;
  /** "Judah" */
  tribe: string | null;
  /** when many of the verses are about a people of the same name */
  note: string | null;
  /** "Parents", "Sons" */
  family: Array<{ title: string; who: NamedLink[] }>;
}
export interface PlaceFacts {
  what: 'place';
  /** 3 it's known, 2 it's likely, 1 nobody is sure, 0 nobody knows */
  sure: 0 | 1 | 2 | 3;
  /** the same in a sentence or two */
  how: string;
  /** "Tell Balatah, in the West Bank" */
  today: string | null;
  /** "30 miles (49 km) north of Jerusalem" */
  way: string | null;
  /** the place this was another name for */
  same: NamedLink | null;
  /** what the map has pins for, by their number, when there's more than one or nobody is sure of the one */
  spots: string[];
}
/** A person, a people or a place the Bible names. A place's map comes beside the page (MAP_KEY). */
export interface NamedPage {
  kind: 'named';
  id: string;
  name: string;
  /** "Apostle, brother of Andrew", "City or town in Judah" */
  line: string | null;
  /** what else a verse calls them */
  also: string[];
  /** how an article about them opens, in a sentence or two and in a paragraph, and whose it is. Null when there's none */
  about: { from: string; article: string; short: string; long: string } | null;
  facts: PersonFacts | PlaceFacts;
  translation: string;
  /** verses that name them, in the whole Bible and in each of its 66 books */
  total: number;
  books: number[];
  uses: WordUses | null;
  /** the journeys they were on, or that stopped there, and at which stop, from 1 */
  journeys?: Array<{ id: string; name: string; stop?: number }>;
  /** what was dug up that has to do with them, the oldest first */
  finds?: Array<{ id: string; name: string }>;
  /** the others of the same name, the best known first */
  others: NamedLink[];
  /** who says all this */
  source: string;
}

/** The years a timeline is about, as packages/facts/src/when.ts has them. */
export interface TimeYears {
  chart: 'kings' | 'church' | 'fathers' | 'first' | 'exodus';
  from: number;
  to: number;
  written?: true;
  loose?: true;
  or?: number;
  at?: number;
  more?: string;
  stage?: number;
}
/** When something was, and everybody who was there. Where it all stands is worked out where it's drawn, for the width there is. */
export interface TimePage {
  kind: 'time';
  /** "Isaiah 7", "Isaiah", "734 BC" */
  of: string;
  years: TimeYears;
  /** whose years they are, by their id */
  about: string | null;
  /** or which chapter's: 23007 for Isaiah 7 */
  chapter: number | null;
  /** why they're a passage's, when it was asked about somebody whose own aren't known */
  why: string | null;
  /** where the years were read */
  source: string;
}

/** The journeys there are to show, as packages/facts/src/journeys.ts has them. */
export const JOURNEY_IDS = ['exodus', 'paul-1', 'paul-2', 'paul-3', 'paul-rome'] as const;
/** Somewhere a journey came to, and the verse that says so. */
export interface JourneyStopAt {
  name: string;
  /** the place's id, for its own card */
  which: string;
  /** the town it's drawn at, when the verse only names the land */
  stands?: string;
  /** nobody is sure where it was */
  unsure?: true;
  ref: string;
  start: number;
  text: string;
}
/** The way somebody went, stop by stop. The map with the line on it comes beside the page (MAP_KEY). */
export interface JourneyPage {
  kind: 'journey';
  id: string;
  /** "Paul’s second journey" */
  name: string;
  /** where it's told: "Acts 15:36–18:22" */
  ref: string;
  /** "About AD 49–52" */
  when: string;
  translation: string;
  stops: JourneyStopAt[];
  /** the stop to open at, counted from 0 */
  at: number;
  /** the passage it was asked about, and the stops it tells of */
  here: { ref: string; stops: number[] } | null;
  who: NamedLink[];
  /** others the same passage is on */
  also: Array<{ id: string; name: string }>;
  /** what else there is to know about the way */
  more: string | null;
  source: string;
}

/** Something dug up, and the passages it has to do with (packages/finds). */
export interface FindPage {
  kind: 'find';
  id: string;
  /** "The Pilate Stone" */
  name: string;
  /** one line about it */
  what: string;
  when: string;
  /** what it is, and then what it has to do with the Bible */
  about: string;
  means: string;
  /** where scholars differ, or what it doesn't show */
  doubt: string | null;
  found: string;
  now: string;
  photo: {
    src: string;
    /** what can be seen in it */
    shows: string;
    wide: number;
    high: number;
    /** who took it and under what license, as it has to be said beside it */
    by: string;
    /** its page at Wikimedia Commons */
    page: string;
    license: string | null;
  };
  translation: string;
  /** the one it has most to do with first, or the one that was asked about */
  verses: PassageText[];
  /** the people and places it's about */
  who: NamedLink[];
  /** others it could have been, or that the same passage has */
  also: Array<{ id: string; name: string }>;
  wiki: string | null;
  /** an article of the dictionary */
  article: string | null;
  source: string;
}

/** A passage a verse is heard in, with the words both have picked out. */
export interface EchoHeard {
  ref: string;
  start: number;
  end: number;
  words: Array<{ s: string; both?: true }>;
}
/** Where else in the Bible a chapter's words are heard. */
export interface EchoesPage {
  kind: 'echoes';
  /** "Psalm 22", or the verse it was asked about */
  ref: string;
  book: number;
  chapter: number;
  translation: string;
  /** the verses here that are, each over where */
  verses: Array<{ ref: string; start: number; text: string; heard: EchoHeard[] }>;
  /** the one to light first, counting through all of them */
  lit: number;
  source: string;
}

/** The same story or saying in two to four places. The words they share are found where it's drawn (alike.ts). */
export interface BesidePage {
  kind: 'beside';
  /** "The baptism of Jesus" */
  title: string | null;
  translation: string;
  /** the passages, in the order they stand in */
  passages: Place[];
  /** one scene after the other, or all of it at once. Null where a passage leaves that out */
  parts: Array<{ title: string | null; at: Array<CardPassage | null> }>;
}

/** Something an agent changed in the study, or would once you say yes, as it stands now. */
export interface ChangeCard {
  /** "edt_…" */
  id: string;
  of: EditOp['do'];
  /** "Highlighted John 15:4–5", and while it waits "Highlight John 15:4–5" */
  title: string;
  by: string;
  /** ISO */
  at: string;
  /** `over` is when there's nothing left of it to take back: what it changed has been changed since */
  state: 'done' | 'waiting' | 'undone' | 'over';
  /** it can be taken back from here */
  undo: boolean;
  /** what's in it, in words. A note's are Markdown */
  lines: string[];
  /** a highlight's verses, in the colors they have, or would get. None when there are more than a card holds */
  passages: CardPassage[];
  /** sentences in a report, and their color. Null takes it off */
  marks: Array<{ text: string; color: HighlightKey | null; meaning: string | null; hue?: OwnHue }>;
  /** a kind of highlight that's new, or that got another name or color */
  color: { key: HighlightKey; name: string; hue?: OwnHue } | null;
  /** a plan, as far as it is now */
  plan: PlanCard | null;
  /** where it shows in the app: "note/nte_…", or a whole address. Null when it's nowhere to be seen */
  opens: string | null;
}

/** What a word means in the verse it was looked up from. */
export interface WordMeant {
  ref: string;
  /** for each way it's used there, what it means: "wind" of the first, and "Spirit" of the second. More than one of a use, when either could be meant */
  says: string[][];
  /** whose work it is, which has to be said with it */
  credit: string;
}

/**
 * Something of the user's own that an answer brings up. A note's `text` is a
 * stretch of it, in Markdown, and `more` is when it has more than that.
 */
export type KeptThing =
  | { of: 'note'; id: string; title: string | null; type: NoteType; text: string; more: boolean; refs: string[]; /** the agent that saved it. Null for one of your own */ by: string | null; created_at: string | null }
  | { of: 'highlight'; passage: CardPassage; color: HighlightKey; meaning: string; hue?: OwnHue; updated_at: string };

export type AppPage =
  /** `verses` are the ones that were asked for. None means the whole chapter */
  | ({ kind: 'bible'; translation: string; verses: number[]; foot?: PlanFoot } & PageChapter)
  | UpClose
  /** `mark` is words the agent points at. `close` is there when the card starts out with one of its looks open */
  | { kind: 'card'; passages: CardPassage[]; mark: string[]; open: CardLook | null; close: UpClose | null }
  /** `means` is there when it was looked up from a verse, and the dictionary says which meaning it has there */
  | { kind: 'word'; word: WordFacts; uses: WordUses | null; means?: WordMeant }
  | EverywherePage
  | NamedPage
  | TimePage
  | JourneyPage
  | FindPage
  | EchoesPage
  | BesidePage
  | { kind: 'change'; change: ChangeCard }
  | { kind: 'kept'; things: KeptThing[] }
  | QuizPage
  | LearnPage
  | { kind: 'highlights'; highlights: Array<PageMark & { ref: string; text: string | null }>; count: number }
  | { kind: 'notes'; notes: NoteCard[]; more: boolean }
  | { kind: 'note'; note: NoteCard & { body_md: string; /** there's more of it in the app */ cut: boolean } }
  /** what they're praying for, and what was answered. `more` is there when either has more than this in the app */
  | { kind: 'prayers'; open: NoteCard[]; answered: NoteCard[]; more: boolean }
  | { kind: 'research'; research: ResearchCard[]; more: boolean }
  | { kind: 'report'; id: string; by: string | null; report: Report; passages: Record<string, PassageText> }
  | { kind: 'questions'; questions: QuestionCard[] }
  | { kind: 'question'; question: QuestionCard & { answer: { body_md: string; refs: string[]; sources: string[]; by: string | null } | null }; passage: PassageText | null }
  | { kind: 'plans'; plans: PlanCard[] }
  /** `more` is how many others they're in the middle of, and `over` how many they've finished. `at` is when this was so (ISO) */
  | { kind: 'today'; plans: TodayPlan[]; more: number; over: number; /** it was asked for by its id */ one: boolean; at: string }
  /** `parts` are the stretches a long plan is broken into, first day to last. A short one is a single part without a name */
  | { kind: 'plan'; plan: PlanCard & { about: string | null; schedule: PlanDay[]; parts: Array<{ name: string; from: number; to: number }>; every_day: string[] } }
  /** the user hasn't said yes to this, or turned it off for this agent */
  | { kind: 'closed'; of: PageKind }
  | { kind: 'missing'; of: PageKind };

/**
 * Where a result carries the key to its page, in the part a chat keeps from the
 * model. What's done on the page is sent with it as `page_key`, and then it's
 * the user's own doing and not the agent's.
 */
export const PAGE_KEY = 'org.biblecli/page-key';

/**
 * And where it carries a place's map, which is all shapes: nothing a model can
 * use, and a lot of it. What's on it is said in the page's words.
 */
export const MAP_KEY = 'org.biblecli/map';
/** And somebody's family, for drawing as a tree. The page has the same ties in words. */
export const FAMILY_KEY = 'org.biblecli/family';

/** What the view in a chat is given: `page` in a tool result's structuredContent, beside whatever else the tool says. */
export interface ShownPage {
  page: AppPage;
  /** where the same thing opens in the app */
  app_url: string | null;
  /** the name the user knows this agent by */
  agent: string;
  /** false when the agent may only read, so there's nothing to save a note with */
  can_save: boolean;
  /** what can be changed from the page. Not there when the user doesn't let this agent change what's in their study */
  can_edit?: CanEdit;
}
export interface CanEdit {
  /** the highlight colors, by what they mean to the user, in their order. None when this agent may not see their highlights */
  colors: Array<{ key: HighlightKey; label: string; hue?: OwnHue }>;
  plans: boolean;
}

/** The view a chat app loads to draw a page. It's the same one that draws reports, by a name of its own so no app shows an older copy. */
export const PAGE_VIEW_URI = 'ui://bible-cli/page';
/** And the same again for cards, because an app that already has the page may be holding one from before there were any. */
export const CARD_VIEW_URI = 'ui://bible-cli/card';
/** And the same for the cards that came after the first ones. */
export const CARDS_VIEW_URI = 'ui://bible-cli/cards';
/** And for the ones with a picture on them: a line through time, a family, a journey, a find, and echoes. */
export const PICTURES_VIEW_URI = 'ui://bible-cli/pictures';
/** And for a change, for the same reason. */
export const CHANGE_VIEW_URI = 'ui://bible-cli/change';

const translation = { type: 'string', enum: [...READING_TRANSLATIONS], description: 'The one they read in the app, when left out' };
const input = (pages: readonly string[]) => ({
  page: { type: 'string', enum: [...pages], description: 'bible when left out' },
  ref: { type: 'string', description: 'bible: the passage, e.g. "John 15" or "John 15:1-11". Without one, it opens where they are in the app. On notes, prayers, highlights, research and questions: only what is about this passage.' },
  translation,
  id: { type: 'string', description: `${pages.filter((p) => ['note', 'question', 'plan', 'today', 'report', 'change'].includes(p)).join(', ')}: which one` },
});
export const PAGE_INPUT = input(PAGES);
/** What to look for everywhere. Longer than this it's a verse, and there's one place that says it. */
export const SAID_MAX = 80;
const saying = {
  words: { type: 'string', maxLength: SAID_MAX, description: 'The word or phrase exactly as the translation has it, e.g. "living water". Capitals make no difference.' },
  forms: { type: 'boolean', description: 'Also count its other forms, so that love finds loved and loves. Leave it out to count only the words as you give them.' },
};
const naming = {
  name: { type: 'string', maxLength: SAID_MAX, description: 'The person, people or place, e.g. "Barnabas", "Mount Sinai" or "James son of Zebedee"' },
  which: { type: 'string', maxLength: SAID_MAX, description: 'Instead of name: the id of one of several with the same name, as an earlier answer gave it' },
};
const year = { type: 'string', maxLength: 20, description: 'A year, e.g. "701 BC" or "AD 49". By itself for who was there in it, or with ref or name for where the line stands when it opens.' };
const journey = { type: 'string', enum: [...JOURNEY_IDS], description: 'Which one: exodus (from Egypt to the Jordan), paul-1, paul-2 and paul-3 (Paul’s three journeys) or paul-rome (his voyage to Rome)' };
const stop = { type: 'string', maxLength: SAID_MAX, description: 'The stop to open at, by its name, e.g. "Philippi", or by its number' };
export const TURN_INPUT = { ...input(TURNS), strongs: { type: 'string', description: 'word: its Strong’s number' }, ...saying, ...naming, year, journey, stop };
export const NAMED_INPUT = {
  ...naming,
  ref: { type: 'string', description: 'The passage you are talking about, e.g. "Luke 10:39". Many people share a name, and this picks the one it names.' },
  translation,
};
export const TIME_INPUT = {
  ref: { type: 'string', description: 'The chapter or passage whose time it is, e.g. "Isaiah 7". With name: only to pick the right one of several people.' },
  name: { type: 'string', maxLength: SAID_MAX, description: 'Instead: the person, e.g. "Isaiah" or "Hezekiah", for when they reigned, spoke or lived' },
  which: naming.which,
  year,
};
export const JOURNEY_INPUT = {
  journey,
  ref: { type: 'string', description: 'The passage you are talking about, e.g. "Acts 16". It finds the journey by itself, and the map opens on the part of the way that passage tells.' },
  stop,
  translation,
};
export const FIND_INPUT = {
  name: { type: 'string', maxLength: SAID_MAX, description: 'What it’s called, or a few words about it, e.g. "Pilate Stone", "Cyrus" or "Dead Sea Scrolls"' },
  ref: { type: 'string', description: 'The passage you are talking about, e.g. "John 18" or "2 Kings 20:20", for what was found that has to do with it' },
  which: { type: 'string', maxLength: SAID_MAX, description: 'Instead of name: the id an earlier answer gave' },
  translation,
};
export const ECHOES_INPUT = {
  ref: { type: 'string', description: 'A chapter, e.g. "Psalm 22", or a verse of it for only its own' },
  translation,
};
export const EVERYWHERE_INPUT = {
  ...saying,
  ref: { type: 'string', description: 'A book, or the verse you are looking at, to start with the verses there. Otherwise it starts with the book that says it most.' },
  translation,
};

/** `alone` is how many verses there can be when they aren't lined up in parts. */
export const BESIDE_LIMITS = { passages: 4, parts: 12, verses: 80, alone: 30, title: 80 } as const;
export const BESIDE_INPUT = {
  passages: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: BESIDE_LIMITS.passages, description: 'The same story or saying in each place, e.g. ["Matthew 3:13-17", "Mark 1:9-11", "Luke 3:21-22"]' },
  title: { type: 'string', maxLength: BESIDE_LIMITS.title, description: 'What it is, e.g. "The baptism of Jesus"' },
  parts: {
    type: 'array', maxItems: BESIDE_LIMITS.parts,
    items: {
      type: 'object',
      properties: {
        title: { type: 'string', maxLength: BESIDE_LIMITS.title, description: 'e.g. "The voice from heaven"' },
        refs: { type: 'array', items: { type: 'string' }, description: 'The verses that tell it, one for each of the passages and in the same order, e.g. ["Matthew 3:17", "Mark 1:11", "Luke 3:22"]. Use "" for a passage that leaves it out.' },
      },
      required: ['refs'],
    },
    description: 'For anything longer than a few verses: the scenes, in order, so that what belongs together stands together. Cover all the verses. Read the passages first, so each scene has the right ones.',
  },
  translation,
};

/** How many plans a card has what's next for. Someone with more is after one of them. */
export const TODAY_PLANS = 3;
export const TODAY_INPUT = { id: { type: 'string', description: 'One plan, from list_plans or save_plan. Leave it out for the ones they’re in the middle of.' } };

/** How much a card holds. Past this it's something to read, and the reader is better for that. */
export const CARD_LIMITS = { passages: 6, verses: 30, connections: 12, why: 200, mark: 8 } as const;
export const VERSE_INPUT = {
  refs: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: CARD_LIMITS.passages, description: 'The verse or short passage, e.g. ["John 15:4"]. Several only when they belong together, e.g. ["John 15:4", "John 15:9"]. To compare how they put the same thing, use show_side_by_side.' },
  translation: { ...translation, description: 'The one you are quoting. The one they read in the app, when left out' },
  mark: { type: 'array', items: { type: 'string' }, maxItems: CARD_LIMITS.mark, description: 'Words to underline, exactly as they stand in the verse, e.g. ["remain in Me"]' },
  open: { type: 'string', enum: [...LOOKS], description: 'Start with one of these open under the verse, when that is what your answer is about. Otherwise leave it out: they can open any of them themselves.' },
};
/** `opens` is how much of a note's start is shown when nothing in it is quoted. */
export const KEPT_LIMITS = { things: 6, quote: 700, opens: 360 } as const;
export const KEPT_INPUT = {
  items: {
    type: 'array', minItems: 1, maxItems: KEPT_LIMITS.things,
    items: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The note’s id, "nte_…" or as search_my_study gave it' },
        quote: { type: 'string', maxLength: KEPT_LIMITS.quote, description: 'With id: the words that matter, copied exactly from the note. A sentence or two is best. Left out, the card shows how the note starts.' },
        ref: { type: 'string', description: 'Instead of id: a passage they highlighted, e.g. "John 15:4"' },
      },
    },
    description: 'Usually one. Several when they belong side by side, e.g. what they wrote on it last year and this week.',
  },
};
export const CONNECTIONS_INPUT = {
  ref: { type: 'string', description: 'The verse the others connect to, e.g. "John 15:1"' },
  to: {
    type: 'array', maxItems: CARD_LIMITS.connections,
    items: { type: 'object', properties: { ref: { type: 'string' }, why: { type: 'string', maxLength: CARD_LIMITS.why, description: 'What joins the two, in a few words' } }, required: ['ref'] },
    description: 'The passages your answer connects it to, in the order to read them. Leave it out for the strongest cross-references.',
  },
  translation,
};
export const WORD_INPUT = {
  strongs: { type: 'string', description: 'Its Strong’s number, e.g. "G3306" or "H2617"' },
  ref: { type: 'string', description: 'The verse you are looking at the word in, or a book, to start with where it is used there' },
};
