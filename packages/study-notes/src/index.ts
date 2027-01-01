/**
 * The Tyndale Open Study Notes (data/, made by tools/make.py): what scholars say
 * about a verse, an introduction to each book, and short essays on themes and
 * people. There's a file for each book, so whoever uses this says how to read
 * one, and only the book that's open is read.
 */

/** How a block stands on its page: a paragraph, an item of a list, a quotation, or a heading of two sizes. */
export type How = 'p' | 'l' | 'q' | 1 | 2;
/** Its words have marks in them. `pieces` takes them apart, and `plain` leaves them out. */
export type Block = readonly [how: How, words: string];
/** First and last verse. */
export interface Passage {
  start: number;
  end: number;
}

export interface VerseNote extends Passage {
  /** the verses it's about, "4:1-42". That can be more than where it stands: one on Abraham's whole story stands where it begins */
  on: string;
  /** what it says, a point at a time, with marks */
  points: readonly string[];
}
export interface EssayName {
  id: string;
  title: string;
  kind: 'theme' | 'person';
  book: number;
}
export interface Essay extends EssayName, Passage {
  blocks: readonly Block[];
  /** where to read more about it in the Bible */
  more: readonly Passage[];
}
export interface Intro {
  book: number;
  /** "The Gospel of John" */
  title: string;
  /** a sentence for each */
  purpose: string;
  author: string;
  date: string;
  setting: string;
  blocks: readonly Block[];
}
/** A verse here, and one elsewhere that its words are heard in. `start` and `end` are the whole passage there that a scholar's note names. */
export interface Echo extends Passage {
  here: number;
  there: number;
}
/** What there is on some verses of one book. */
export interface Around {
  notes: VerseNote[];
  themes: Essay[];
  people: Essay[];
}

/** Reads one file of data/, by its name. */
export type Read = (file: string) => Promise<unknown>;

export const NAME = 'Tyndale Open Study Notes';
/** The words their license asks for (README.md). They go wherever any of them are shown. */
export const CREDIT = 'Adapted from Tyndale Open Study Notes. The original work by Tyndale House Publishers is available for free at http://www.tyndaleopenresources.com.';
export const LICENSE = 'CC BY-SA 4.0';
/** The echoes need another as well: tools/echoes.py asks two sources, and this is the second. */
export const ECHO_CREDIT = 'Echoes are passages the Tyndale Open Study Notes point to that readers of OpenBible.info (CC BY) tie together too, or that share the same Greek words.';
/** The words a note quotes are the New Living Translation's, which isn't one of ours. */
export const WORDING = 'They were written for the New Living Translation, so the words they quote can differ from yours.';

type NoteRow = [start: number, end: number, on: string, points: string[]];
type EssayRow = [start: number, end: number, id: string, title: string, blocks: Block[], more: Array<[number, number]>];
interface BookFile {
  intro: [title: string, purpose: string, author: string, date: string, setting: string, blocks: Block[]];
  notes: NoteRow[];
  themes: EssayRow[];
  people: EssayRow[];
}
interface Index {
  essays: Array<[id: string, title: string, kind: EssayName['kind'], book: number]>;
  /** somebody or a place in packages/facts, and the essay about them */
  about: Record<string, string>;
}

// ---------------------------------------------------------------- the words

export type Piece =
  | { t: 'text' | 'said' | 'italic'; s: string }
  /** a passage to read */
  | ({ t: 'verse'; s: string } & Passage)
  /** the note on another passage */
  | ({ t: 'note'; s: string } & Passage)
  | { t: 'essay'; s: string; id: string }
  | { t: 'book'; s: string; book: number };

const MARK = /\{([^|{}]+)\|([^{}]*)\}|\*([^*]+)\*|_([^_]+)_/g;
const passage = (range: string): Passage => {
  const [start, end] = range.split('-').map(Number);
  return { start: start!, end: end ?? start! };
};

/** The words as they're shown: `said` are the verse's own, and the rest of the marks lead somewhere. */
export function pieces(words: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of words.matchAll(MARK)) {
    if (m.index > at) out.push({ t: 'text', s: words.slice(at, m.index) });
    at = m.index + m[0].length;
    if (m[3]) out.push({ t: 'said', s: m[3] });
    else if (m[4]) out.push({ t: 'italic', s: m[4] });
    else {
      const [kind, to] = m[1]!.includes(' ') ? (m[1]!.split(' ') as [string, string]) : ['verse', m[1]!];
      const s = m[2]!.replace(/[*_]/g, '');
      if (kind === 'verse' || kind === 'note') out.push({ t: kind, s, ...passage(to) });
      else if (kind === 'book') out.push({ t: 'book', s, book: Number(to) });
      else out.push({ t: 'essay', s, id: to });
    }
  }
  if (at < words.length) out.push({ t: 'text', s: words.slice(at) });
  return out;
}
/** Only the words, to read out or to search. */
export const plain = (words: string): string => pieces(words).map((p) => p.s).join('');

// ---------------------------------------------------------------- the book

const plainer = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’']s\b/g, 's').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const LITTLE = new Set(['the', 'a', 'an', 'of', 'in', 'and', 'to', 'for', 'on', 'is']);
const wordsOf = (s: string) => plainer(s).split(' ').filter((w) => w && !LITTLE.has(w));

const bookOf = (verse: number) => Math.floor(verse / 1e6);
const fileOf = (book: number) => `book-${String(book).padStart(2, '0')}.json`;
const essayOf = (kind: EssayName['kind'], book: number) => ([start, end, id, title, blocks, more]: EssayRow): Essay => ({ id, title, kind, book, start, end, blocks, more: more.map(([a, b]) => ({ start: a, end: b })) });

/** How many verses, near enough: a chapter counts as a hundred. */
const reach = (p: Passage) => (Math.floor(p.end / 1000) - Math.floor(p.start / 1000)) * 100 + (p.end % 1000) - (p.start % 1000);

/** It reads a file once and holds on to it, so make one for a piece of work, and let `read` keep what's worth keeping longer. */
export function studyNotes(read: Read) {
  const had = new Map<string, Promise<unknown>>();
  const file = <T>(name: string): Promise<T> => {
    let got = had.get(name);
    if (!got) {
      had.set(name, (got = read(name)));
      // one that couldn't be read is asked for again the next time
      got.catch(() => had.delete(name));
    }
    return got as Promise<T>;
  };
  const bookFile = (book: number) => file<BookFile>(fileOf(book));
  const index = () => file<Index>('index.json');

  const essay = async (id: string): Promise<Essay | null> => {
    const row = (await index()).essays.find((e) => e[0] === id);
    if (!row) return null;
    const [, , kind, book] = row;
    const found = (await bookFile(book))[kind === 'theme' ? 'themes' : 'people'].find((e) => e[2] === id);
    return found ? essayOf(kind, book)(found) : null;
  };

  return {
    /**
     * What there is on these verses, in the order it stands. The verses are of
     * one book. Give `closest` for a verse or two: the note on just that verse
     * comes first then, and the one on the whole story it's in last.
     */
    async around({ start, end }: Passage, closest = false): Promise<Around> {
      const book = bookOf(start);
      const all = await bookFile(book);
      const here = (row: readonly [number, number, ...unknown[]]) => row[0] <= end && row[1] >= start;
      const notes = all.notes.filter(here).map(([from, to, on, points]): VerseNote => ({ start: from, end: to, on, points }));
      if (closest) notes.sort((a, b) => reach(a) - reach(b));
      return { notes, themes: all.themes.filter(here).map(essayOf('theme', book)), people: all.people.filter(here).map(essayOf('person', book)) };
    },

    async intro(book: number): Promise<Intro> {
      const [title, purpose, author, date, setting, blocks] = (await bookFile(book)).intro;
      return { book, title, purpose, author, date, setting, blocks };
    },

    /** Where else a chapter's words are heard, by its number (43015): the strongest first, and at most eight. */
    async echoes(chapter: number): Promise<Echo[]> {
      const all = await file<Record<string, Array<[here: number, there: number, start: number, end: number]>>>('echoes.json');
      return (all[chapter] ?? []).map(([here, there, start, end]) => ({ here, there, start, end }));
    },

    /** An essay by its id, "LivingWater". */
    essay,

    /** The one about somebody or a place, by their id in packages/facts. */
    async about(factId: string): Promise<Essay | null> {
      const id = (await index()).about[factId];
      return id ? essay(id) : null;
    },

    /** The essays whose title has these words, the ones that are called just that first. */
    async find(topic: string): Promise<EssayName[]> {
      const wanted = wordsOf(topic);
      if (!wanted.length) return [];
      return (await index()).essays
        .map(([id, title, kind, book]) => ({ id, title, kind, book, has: wordsOf(title) }))
        .filter((e) => wanted.every((w) => e.has.includes(w)) || e.id.toLowerCase() === topic.trim().toLowerCase())
        .sort((a, b) => a.has.length - b.has.length)
        .map(({ has: _, ...e }) => e);
    },
  };
}
export type StudyNotes = ReturnType<typeof studyNotes>;
