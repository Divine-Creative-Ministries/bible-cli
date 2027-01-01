/**
 * What the watch is given: enough of your study for two weeks without the
 * phone. The watch's own names for it are in watch/Shared/Study.swift, and they
 * have to be the same as these.
 */
import { IN_FRONT, kindsAmong, kindsShown, type ColorLegendEntry, type Highlight, type Note, type Plan } from '@bible-cli/api-schema';
import { leanOf } from '@bible-cli/open-light/hues';
import { noteName, paceOf, prayersIn, unmarked } from '@bible-cli/study';
import type { PlanDone } from '@/data/user';
import { dayOf } from '@/data/user';
import { chapterName } from '@/lib/names';
import { inkBehind, inkOf, palettes } from '@/theme/tokens';
import { DAYS_AHEAD, todayProps } from '@/widgets/build';

export interface WatchVerse {
  /** "2026-12-28" */
  day: string;
  ref: string;
  text: string;
  start: number;
  end: number;
}
export interface WatchChapter {
  name: string;
  /** which one it is: 43003 is John 3 */
  at: number;
  /** `n` is "5", "5–6" where a translation runs two together, or nothing for a psalm's title */
  verses: Array<{ n: string; text: string }>;
}
export interface WatchPortion {
  day: number;
  label: string;
  /** left out for the days there wasn't room for */
  chapters?: WatchChapter[];
}
export interface WatchPlan {
  id: string;
  name: string;
  days: number;
  portions: WatchPortion[];
  from: number;
  cursor: number;
  pace: number;
  length: number;
  doneAt: number;
  doneFrom: number;
}
export interface WatchPrayer {
  id: string;
  title: string;
  words: string;
  times: number;
  first?: string;
  /** the last two days it was prayed, the latest first */
  recent: string[];
}
/** A kind of highlight, in the colors it has on a night page: the watch has no other. */
export interface WatchKind {
  key: string;
  label: string;
  color: string;
  behind: string;
  /** which way its notch leans, 0 to 8 */
  lean: number;
  /** one of the ones to pick from */
  front: boolean;
}
/** Where you stopped listening. */
export interface WatchPlace {
  verse: number;
  name: string;
  time: number;
  voice: string;
  at: number;
}
export interface ForWatch {
  ready: boolean;
  verses: WatchVerse[];
  plan?: WatchPlan;
  /** whose words you read here, and who reads aloud */
  translation?: string;
  voice?: string;
  prayers: WatchPrayer[];
  kinds?: WatchKind[];
  /** by the kind, the first verse of each highlight and its last, one after the other */
  marks?: Record<string, number[]>;
  place?: WatchPlace;
}

/** More prayers than anyone goes through on a wrist. */
const MOST_PRAYERS = 60;
/** A prayer is read there, not edited, and a very long one is on the phone. */
const MOST_WORDS = 1200;
/** The latest highlights. All of them would crowd out the words of the plan, for someone who has marked the whole Bible. */
const MOST_MARKS = 2000;

/** What the pages of a passage say, however the phone gets them. */
export interface Words {
  verses(start: number, end: number): Promise<Array<{ verse_id: number; text: string; bridge_end?: number | null }>>;
}

async function chaptersOf(units: ReadonlyArray<{ start: number; end: number }>, words: Words): Promise<WatchChapter[]> {
  const out: WatchChapter[] = [];
  for (const u of units) {
    // a unit can run over the end of a chapter, and each is read by itself
    const rows = new Map<number, Awaited<ReturnType<Words['verses']>>>();
    for (const v of await words.verses(u.start, u.end)) {
      const at = Math.floor(v.verse_id / 1000);
      rows.set(at, [...(rows.get(at) ?? []), v]);
    }
    for (const [at, verses] of rows) {
      out.push({
        name: chapterName(Math.floor(at / 1000), at % 1000),
        at,
        verses: verses.map((v) => {
          const n = v.verse_id % 1000;
          return { n: !n ? '' : v.bridge_end ? `${n}–${v.bridge_end % 1000}` : String(n), text: v.text.trim() };
        }),
      });
    }
  }
  return out;
}

/** The plan the widget shows, with the words of the days ahead. `room` is how many characters of them there may be. */
export async function watchPlan(plans: readonly Plan[], last: PlanDone | null, now: number, words: Words, room: number): Promise<WatchPlan | undefined> {
  const shown = todayProps(plans, last, now);
  const plan = plans.find((p) => p.id === shown.plan);
  if (!plan) return undefined;
  const pace = paceOf(plan);
  const portions: WatchPortion[] = [];
  let left = room;
  for (const [i, { day, label }] of shown.portions.entries()) {
    const at = shown.from + i * pace;
    const units = plan.units.slice(at, at + pace);
    const portion: WatchPortion = { day, label };
    // once a day doesn't fit, none after it is sent either: a gap would be odder than an end
    if (left > 0) {
      const chapters = await chaptersOf(units, words);
      left -= chapters.reduce((sum, c) => sum + c.verses.reduce((n, v) => n + v.text.length + 20, 0), 0);
      if (left >= 0 && chapters.length) portion.chapters = chapters;
    }
    portions.push(portion);
  }
  return { id: plan.id, name: plan.name, days: shown.days, portions, from: shown.from, cursor: shown.cursor, pace, length: shown.length, doneAt: shown.doneAt, doneFrom: shown.done ? shown.from : shown.cursor };
}

/** What you're still praying for. One that was only spoken, and isn't in words yet, says so. */
export function watchPrayers(notes: readonly Note[]): WatchPrayer[] {
  return prayersIn(notes)
    .open.slice(0, MOST_PRAYERS)
    .map((n) => {
      const body = unmarked(n.body_md);
      const words = [n.title?.trim(), body].filter(Boolean).join('\n\n') || 'A prayer you spoke';
      const days = [...(n.prayed ?? [])].sort();
      return {
        id: n.id,
        title: noteName(n) || 'A prayer you spoke',
        words: words.length > MOST_WORDS ? `${words.slice(0, MOST_WORDS).replace(/\s+\S*$/, '')}…` : words,
        times: days.length,
        ...(days[0] ? { first: days[0] } : {}),
        recent: days.slice(-2).reverse(),
      };
    });
}

/** What you've highlighted, and the kinds that takes: the ones in front to pick from, and any other that's on a verse. */
export function watchMarks(legend: readonly ColorLegendEntry[], highlights: readonly Highlight[]): { kinds: WatchKind[]; marks: Record<string, number[]> } {
  const latest = [...highlights].sort((a, b) => b.updated_at - a.updated_at).slice(0, MOST_MARKS).sort((a, b) => a.verse_start - b.verse_start);
  const marks: Record<string, number[]> = {};
  for (const h of latest) (marks[h.color_key] ??= []).push(h.verse_start, h.verse_end);
  const front = kindsShown(legend).slice(0, IN_FRONT);
  const others = kindsAmong(legend, latest.map((h) => h.color_key)).filter((k) => !front.some((f) => f.key === k.key));
  const night = palettes.dark;
  return {
    kinds: [...front, ...others].map((k, i) => ({ key: k.key, label: k.label, color: inkOf(night, k), behind: inkBehind(night, k), lean: leanOf(k), front: i < front.length })),
    marks,
  };
}

/** The days ahead, by this phone's calendar. */
export const daysAhead = (now: number): Array<{ date: Date; day: string }> => {
  const d = new Date(now);
  return Array.from({ length: DAYS_AHEAD }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + i)).map((date) => ({ date, day: dayOf(date.getTime()) }));
};
