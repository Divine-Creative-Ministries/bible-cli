/**
 * What a study still owes the text before it's answered with. The notebook can
 * be a session's own, or one the caller carries along and hands over whole,
 * which is how it works on a server that keeps nothing.
 *
 * It reads no database: what a pattern's verses share is worked out by the
 * caller, so the rules here can be tested by themselves.
 */
import { byBookNum, formatVerseId, splitVerseId } from '../canon.js';
import type { NoteStatus, NoteType } from './session.js';

export interface CheckNote {
  id: number;
  type: NoteType;
  text: string;
  refs: number[]; // exact verses, never empty
  against?: number;
  status?: NoteStatus;
}

/** Where a pattern's own words come up together outside the verses it's drawn from. */
export interface SeenAgain {
  /** words that two or more of its verses share, and that aren't everywhere */
  words: Array<{ strongs: string; lemma: string | null; gloss: string | null; in_your_verses: number; verses_in_bible: number }>;
  /** content words they share that are in so many verses that finding them again says nothing */
  common: SeenAgain['words'];
  elsewhere: { total: number; verses: Array<{ verse_id: number; words: string[] }> };
}

export interface Range {
  start: number;
  end: number;
}

export interface Chapter {
  id: number; // book * 1000 + chapter
  verses: number[];
}

const nameOf = (chapter: number): string => {
  const book = byBookNum.get(Math.floor(chapter / 1000))!;
  // a book of one chapter goes by its name: "Jude 1" would be its first verse
  return book.chapters === 1 ? book.name : `${book.name} ${chapter % 1000}`;
};
export const chapterOf = (verseId: number): number => Math.floor(verseId / 1000);

/** "Ruth 1–2, Ruth 4, Genesis 22", with the end left off when there are many. */
export function chapterList(chapters: number[], most = 8): string {
  const runs: Array<[number, number]> = [];
  for (const c of [...new Set(chapters)].sort((a, z) => a - z)) {
    const last = runs[runs.length - 1];
    if (last && last[1] === c - 1) last[1] = c;
    else runs.push([c, c]);
  }
  const said = runs.slice(0, most).map(([a, z]) => (a === z ? nameOf(a) : `${nameOf(a)}–${z % 1000}`));
  return said.join(', ') + (runs.length > most ? ` and ${runs.length - most} more` : '');
}

/** The verses of a chapter that none of what was read covers. */
const unread = (chapter: Chapter, read: Range[]): number[] => chapter.verses.filter((v) => !read.some((r) => r.start <= v && v <= r.end));

export interface Reading {
  chapters: number;
  read: number;
  /** begun, and not read to the end */
  partly: number[];
  not_read: number[];
}

export function readingOf(chapters: Chapter[], read: Range[]): Reading {
  const partly: number[] = [];
  const none: number[] = [];
  for (const c of chapters) {
    const left = unread(c, read).length;
    if (left === c.verses.length) none.push(c.id);
    else if (left > 0) partly.push(c.id);
  }
  return { chapters: chapters.length, read: chapters.length - partly.length - none.length, partly, not_read: none };
}

/** Words that claim every case there is. "All" and "every" are left out: the text says those itself. */
const SWEEPING = /\b(always|never|consistently|everywhere|without exception|every time|throughout (?:the )?(?:Bible|Scripture|canon|Old Testament|New Testament))\b/i;

const list = (ids: number[]): string => ids.map((n) => `#${n}`).join(', ');
const s = (n: number, one: string, more: string): string => (n === 1 ? one : more);

export interface CheckInput {
  notes: CheckNote[];
  /** the chapters the notes stand on */
  noted: Reading;
  /** the chapters of what the study is about, when that was given */
  scope?: Reading & { name: string };
  seenAgain: Map<number, SeenAgain>;
}

/** What's left to do, most basic first, each said so that it can be done. */
export function stillToDo({ notes, noted, scope, seenAgain }: CheckInput): string[] {
  const out: string[] = [];
  const of = (type: NoteType): CheckNote[] => notes.filter((n) => n.type === type);
  const patterns = of('pattern');
  const conclusions = of('conclusion');

  if (of('observation').length === 0) {
    out.push('There are no observations yet. Write down what you see in the text itself before settling on what it means.');
  }

  const unreadHere = [...noted.not_read, ...noted.partly];
  if (unreadHere.length > 0) {
    out.push(`You have notes on ${chapterList(unreadHere)}, and haven't read ${s(unreadHere.length, 'that chapter', 'those chapters')} through. Read ${s(unreadHere.length, 'it', 'them')}: a verse means what it means in its own chapter.`);
  }
  if (scope) {
    const left = [...scope.not_read, ...scope.partly].filter((c) => !unreadHere.includes(c));
    if (left.length > 0) out.push(`Of ${scope.name}, ${scope.read} of ${scope.chapters} chapters ${s(scope.read, 'is', 'are')} read. Unread: ${chapterList(left)}.`);
  }

  for (const p of patterns.filter((n) => n.status !== 'refuted')) {
    if (p.refs.length === 1) {
      out.push(`Pattern #${p.id} rests on one verse (${formatVerseId(p.refs[0]!)}). Find a second place, or call it an observation.`);
      continue;
    }
    const again = seenAgain.get(p.id);
    const known = new Set(notes.flatMap((n) => n.refs));
    const fresh = (again?.elsewhere.verses ?? []).filter((v) => !known.has(v.verse_id));
    if (again && fresh.length > 0) {
      const more = again.elsewhere.total - again.elsewhere.verses.length;
      out.push(`The words of pattern #${p.id} come together again in ${fresh.slice(0, 6).map((v) => formatVerseId(v.verse_id)).join(', ')}${more > 0 || fresh.length > 6 ? ' and other places' : ''}. Read ${s(fresh.length, 'it', 'them')} and see whether the pattern holds there.`);
    } else if (again && again.words.length === 0) {
      const only = again.common.map((w) => `${w.lemma ?? w.strongs} “${w.gloss ?? ''}”`).join(', ');
      out.push(
        only
          ? `The verses of pattern #${p.id} share only common words (${only}). Say what makes them belong together besides that.`
          : `The verses of pattern #${p.id} share no Hebrew or Greek word. If an idea joins them, say so, and say what else could.`,
      );
    }
    if (p.status !== 'supported' && !notes.some((n) => n.type === 'counterexample' && n.against === p.id)) {
      out.push(`Nothing has been done to break pattern #${p.id}. Search where it should hold and might not, and note what you find as a counterexample. If it stood, mark it supported.`);
    }
  }

  const sweeping = [...patterns.filter((n) => n.status !== 'refuted'), ...conclusions].filter((n) => SWEEPING.test(n.text));
  for (const n of sweeping) {
    out.push(`#${n.id} says “${SWEEPING.exec(n.text)![0]}”. Give the count behind it, out of how many, or say less.`);
  }

  if (conclusions.length > 0) {
    if (patterns.length > 0 && !patterns.some((p) => p.status === 'supported')) {
      out.push(`${s(conclusions.length, 'Conclusion', 'Conclusions')} ${list(conclusions.map((c) => c.id))} ${s(conclusions.length, 'comes', 'come')} before any pattern has held up. Test the patterns first.`);
    }
    const sides = new Set(notes.flatMap((n) => n.refs).map((v) => (splitVerseId(v).bookNum < 40 ? 'Old' : 'New')));
    if (!scope && sides.size === 1) {
      const [side] = sides;
      out.push(`Every verse here is in the ${side} Testament. Look in the ${side === 'Old' ? 'New' : 'Old'} too, or say that the answer is only the ${side}'s.`);
    }
  }

  const open = of('question');
  if (open.length > 0) out.push(`${s(open.length, 'Question', 'Questions')} ${list(open.map((q) => q.id))} ${s(open.length, 'is', 'are')} open. Answer ${s(open.length, 'it', 'them')} from the text, or tell the reader the text leaves ${s(open.length, 'it', 'them')} open.`);
  return out;
}
