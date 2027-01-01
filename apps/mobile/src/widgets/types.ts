import type { HighlightKey, WidgetColors, WidgetFace } from '@bible-cli/api-schema';

export interface ReadingProps {
  /** "John 1" */
  chapter: string;
  /** "Pick up at verse 5" */
  line: string;
  /** "John 1:5", for the one line above the clock */
  short: string;
  url: string;
  /** the same place, read aloud. Missing in what a phone kept from before there was a button for it */
  listen?: string;
  /** the shared folder with the mark in it, or nothing before the app has opened once */
  marks: string;
}

export interface DaylightProps {
  text: string;
  /** "Isaiah 41:10" */
  ref: string;
  url: string;
  /** the shared folder with the pictures in it */
  art: string;
  /** which picture by day, and which by night */
  day: string;
  night: string;
}

export interface YearProps {
  /** "2026" */
  year: string;
  /** the books with the most time, most first */
  top: Array<{ name: string; time: string }>;
  /** "26h in 9 books" */
  total: string;
  /** all of it, said aloud */
  says: string;
  /** the fan as a picture, for a light widget and a dark one; nothing before the app has drawn them */
  fanDay: string;
  fanNight: string;
}

/** What a plan asks for on one day. */
export interface Portion {
  day: number;
  /** "John 12", "Genesis 4–6" */
  label: string;
  url: string;
}
export interface TodayProps {
  /** the plan's id, or nothing when there's no plan to read */
  plan: string;
  name: string;
  days: number;
  /** the next days in order, so the button works for a while without the app */
  portions: Portion[];
  /** how many of those are done, and when the last one was (0 when it wasn't today's doing) */
  done: number;
  doneAt: number;
  /** where the plan stood at the first portion, where it stood when this was written, how far a day goes, and where it ends */
  from: number;
  cursor: number;
  pace: number;
  length: number;
}

export interface Mark {
  text: string;
  /** "Romans 8:28" */
  ref: string;
  url: string;
  color: HighlightKey;
  /** the notch it wears, a letter of our mono */
  notch?: string;
  /** one you picked: its color behind words by day and by night. The widget knows the five */
  own?: { day: string; night: string };
  /** what you call that color */
  label: string;
}
export interface MarksProps {
  /** iPhone: this hour's verse for each thing you can choose to be shown */
  picks?: Record<string, Mark>;
  /** Android: the next few days of them, each with its start */
  slots?: Array<{ at: number; mark: Mark }>;
}
export interface MarksChoice {
  show: string;
}

/** The widgets you've made: one kind of widget, which shows whichever design you choose. */
export interface MineProps {
  /** by the design's id */
  faces: Record<string, WidgetFace>;
  newest: string;
  /** an earlier version's id, to the one that took its place */
  standIns: Record<string, string>;
  /** the day this is for: "Wed Dec 23 2026" */
  day: string;
  /** by the design's id: what's been ticked today, which of its parts are uncovered, and how many cards on each part has gone */
  ticked: Record<string, string[]>;
  open: Record<string, number[]>;
  /** missing in what a phone kept from before there were cards */
  moved?: Record<string, number[]>;
}
export interface MineChoice {
  show: string;
}
/** Android: a design's first part as plain lines, from plain.ts. */
export interface PlainFace {
  day: WidgetColors;
  night: WidgetColors;
  url: string;
  /** a list has a title and items; everything else has text */
  title: string;
  items: string[];
  /** where each item goes when it's a button; nothing for a list */
  urls: string[];
  text: string;
  size: number;
  /** Scripture is set lighter than your own words */
  light: boolean;
  strong: boolean;
  foot: string;
  /** there may not be room for all of it */
  scrolls: boolean;
}
export interface MineDaysProps {
  days: Array<{ at: number; face: PlainFace }>;
}

/** One stretch of work by one agent. */
export interface AgentRow {
  /** which picture, or nothing for an agent we don't know */
  icon: string;
  initials: string;
  name: string;
  /** "Saved a note" */
  says: string;
  /** "6 steps", or nothing for one */
  steps: string;
  at: number;
  /** "20 min ago", for the moment this is shown */
  when: string;
  /** "3:20 PM" and "Dec 23", where it can't be kept that fresh */
  clock: string;
  date: string;
}
export interface AgentsProps {
  connected: boolean;
  /** saves waiting for a yes */
  waiting: number;
  rows: AgentRow[];
  url: string;
}
