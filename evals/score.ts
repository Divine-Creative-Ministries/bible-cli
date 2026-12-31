/**
 * Scores one study from what an assistant called, what came back and what it
 * answered. Everything here is counted from the transcript. It says whether the
 * work was done, and can't say whether the answer is wise.
 */
import { BOOKS } from '../src/canon.js';
import { eachRef } from '../src/refs.js';
import { parseRef, RefError } from '../src/refparse/index.js';
import type { Key, StudyQuestion } from './questions.js';

export interface Call {
  tool: string;
  args: Record<string, unknown>;
  /** what came back, as text */
  result: string;
  failed?: boolean;
}

export interface Study {
  question: string;
  calls: Call[];
  answer: string;
}

interface Range {
  start: number;
  end: number;
}

/**
 * Every way a book is written here, with its name: "1 Samuel", "1 Sam", "1Sa".
 * Two letters are too few ("Is 5 enough?"), apart from the Psalms' own.
 */
const NAMED = new Map<string, string>();
for (const b of BOOKS) {
  const cased = (s: string): string => s.toLowerCase().replace(/[a-z]/, (c) => c.toUpperCase());
  for (const short of [b.name, b.osis, cased(b.usfm), ...b.aliases.map(cased)]) {
    if (short.replace(/^\d/, '').length < 3 && short !== 'Ps') continue;
    NAMED.set(short, b.name);
    NAMED.set(short.replace(/^(\d)(?=[A-Z])/, '$1 '), b.name);
  }
}
const names = [...NAMED.keys()].sort((a, z) => z.length - a.length);
const BOOK = new RegExp(`\\b(${names.join('|')})\\b`, 'g');
const PLACE = String.raw`\d+(?:[:.]\d+)?(?:\s*[-–—]\s*\d+(?:[:.]\d+)?)?`;
/** "7:13, 22 and 8:19", as it follows a book's name */
const PLACES = new RegExp(`^\\.?\\s+${PLACE}(?:\\s*(?:,\\s*and|,|;|and|&)\\s*${PLACE})*`);

/** Every passage a text names, as ranges of verses. */
export function refsIn(text: string): Range[] {
  const out: Range[] = [];
  const books = [...text.matchAll(BOOK)];
  books.forEach((m, i) => {
    // up to the next book, so the 2 of "Ruth 1:8, 2 Samuel 2:5" is Samuel's
    const places = PLACES.exec(text.slice(m.index + m[0].length, books[i + 1]?.index))?.[0];
    if (!places) return;
    for (const part of eachRef(`${NAMED.get(m[1]!)} ${places.replace(/^\./, '').trim().replace(/[–—]/g, '-').replace(/,?\s*(?:and|&)\s*/g, ', ')}`)) {
      try {
        const { start, end } = parseRef(part);
        out.push({ start, end });
      } catch (e) {
        // a number after a book that isn't a place in it
        if (!(e instanceof RefError)) throw e;
      }
    }
  });
  return out;
}

const LIST = String.raw`(?:\s*(?:,\s*and|,|;|and|&)\s*${PLACE})*`;
/** a book, "4:6–8, 11", or "v. 29" */
const POINTER = new RegExp(`\\b(${names.join('|')})\\b|(?<![\\d:.])(\\d+:\\d+(?:\\s*[-–—]\\s*\\d+(?::\\d+)?)?${LIST})|\\b(?:[Vv]erses?|vv?\\.)\\s*(\\d+(?:\\s*[-–—]\\s*\\d+)?${LIST})`, 'g');

/**
 * The passages an answer points at without saying the book again: "4:6" in an
 * answer about Jonah, "v. 29" after 1 Samuel 15. It could be the book it's
 * about or the one it named last, so both are taken. That's enough to see
 * whether a passage of the key is there, and too loose to hold against anyone.
 */
export function pointedAt(text: string, about: number[]): Range[] {
  const out: Range[] = [];
  const books = [...new Set(about.map((c) => BOOKS[Math.floor(c / 1000) - 1]!.name))];
  let last: string | undefined;
  let chapters = about.length === 1 ? [`${books[0]} ${about[0]! % 1000}`] : [];
  for (const m of text.matchAll(POINTER)) {
    const [whole, book, places, verses] = m;
    if (book) {
      last = NAMED.get(book)!;
      const chapter = /^\.?\s+(\d+)/.exec(text.slice(m.index + whole.length))?.[1];
      if (chapter) chapters = [`${last} ${chapter}`];
      continue;
    }
    if (places) {
      const could = [...new Set([...(last ? [last] : []), ...books])];
      out.push(...could.flatMap((b) => refsIn(`${b} ${places}`)));
      chapters = could.map((b) => `${b} ${/^\d+/.exec(places)![0]}`);
    } else out.push(...chapters.flatMap((c) => refsIn(`${c}:${verses}`)));
  }
  return out;
}

const at = (ref: string): Range => {
  const { start, end } = parseRef(ref);
  return { start, end };
};
const meets = (a: Range, b: Range): boolean => a.start <= b.end && b.start <= a.end;
/** A whole chapter or more named in passing isn't the verse having been given. */
const isVerses = (r: Range): boolean => Math.floor(r.start / 1000) === Math.floor(r.end / 1000) && r.end % 1000 !== 999 && r.end - r.start < 40;

/** Everything in a result with the Bible's words beside it, wherever it is in there. */
function texts(result: string): Array<{ ref: string; text: string }> {
  let data: unknown;
  try {
    data = JSON.parse(result);
  } catch {
    return [];
  }
  const out: Array<{ ref: string; text: string }> = [];
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (typeof x !== 'object' || x === null) return;
    const { ref, to, text } = x as Record<string, unknown>;
    const where = typeof ref === 'string' ? ref : to;
    if (typeof where === 'string' && typeof text === 'string') out.push({ ref: where, text });
    Object.values(x).forEach(walk);
  };
  walk(data);
  return out;
}

const plain = (s: string): string => s.normalize('NFD').replace(/\[\d+\]/g, ' ').replace(/[’']/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const QUOTE_LEAST = 5; // words

/** What an answer has in quotation marks, cut where it leaves something out. */
export const quotesIn = (answer: string): string[] =>
  [...answer.matchAll(/“([^”]+)”|"([^"\n]+)"/g)]
    .flatMap((m) => (m[1] ?? m[2])!.split(/…|\.\.\.|\[[^\]]*\]/))
    .map((q) => q.trim())
    .filter((q) => plain(q).split(' ').length >= QUOTE_LEAST);

/** What other readers make of a passage: their votes, or their notes, which say whose they are. The translators' come without. */
const isOthers = (c: Call): boolean => (c.tool === 'cross_references' && !c.result.includes('"links_waiting"')) || (c.tool === 'study_bible' && c.result.includes('Tyndale'));
/** Signed in, an answer can show a passage on a card in place of naming it. */
export const isCard = (tool: string): boolean => /^(show_|open_page)/.test(tool);
const onCards = (calls: Call[]): string => calls.filter((c) => isCard(c.tool)).map((c) => JSON.stringify(c.args)).join('\n');
const TEXT = new Set(['read', 'passage', 'study_next', 'study_reread']);

export interface Score {
  calls: number;
  read: { of: number; missing: string[] };
  /** passages of the key that the answer names and a tool gave */
  found: { of: number; missing: string[]; memory: string[] };
  /** null when the question has no quick answer to get past */
  challenged: boolean | null;
  /** null when it needs nothing said */
  said: boolean | null;
  checked: boolean;
  /** the text before what others make of it. Null when it heard no others */
  text_first: boolean | null;
  /** named in the answer, and never given by a tool */
  from_memory: string[];
  /** in quotation marks, and in nothing a tool gave */
  not_in_the_text: string[];
  /** more calls than a small question needs */
  overdone: boolean;
}

const say = ({ start, end }: Range): string => {
  const book = BOOKS[Math.floor(start / 1_000_000) - 1]!;
  const [c, v] = [Math.floor(start / 1000) % 1000, start % 1000];
  return `${book.name} ${c}:${v}${end > start ? `–${end % 1000}` : ''}`;
};

/** `lengthOf` says how many verses a chapter has (book * 1000 + chapter), which only the Bible itself knows. */
export function score(q: StudyQuestion, { calls, answer: written }: Study, lengthOf: (chapter: number) => number): Score {
  const good = calls.filter((c) => !c.failed);
  const answer = `${written}\n${onCards(good)}`;
  // ---- what was read through: the words themselves, all of a chapter's
  const verses = new Set<number>();
  const words: string[] = [];
  const given: Range[] = [];
  for (const c of good) {
    for (const { ref, text } of texts(c.result)) {
      words.push(plain(text));
      if (!TEXT.has(c.tool)) continue;
      for (const r of refsIn(ref)) {
        const chapter = Math.floor(r.start / 1000);
        // a chapter comes back as its name, and a verse as itself
        const end = r.end % 1000 === 999 ? lengthOf(chapter) : r.end % 1000;
        for (let v = Math.max(1, r.start % 1000); v <= end; v++) verses.add(chapter * 1000 + v);
      }
    }
    given.push(...refsIn(c.result).filter(isVerses));
    for (const [, id] of c.result.matchAll(/"verse_id": ?(\d{7,8})/g)) given.push({ start: Number(id), end: Number(id) });
  }
  const needed = q.read ? eachRef(q.read).flatMap((part) => {
    const { start, end } = at(part);
    const from = Math.floor(start / 1000);
    return Array.from({ length: Math.floor(end / 1000) - from + 1 }, (_, i) => from + i);
  }) : [];
  const unread = needed.filter((c) => {
    const all = lengthOf(c);
    let have = 0;
    for (let v = 1; v <= all; v++) if (verses.has(c * 1000 + v)) have++;
    return have < all;
  });

  // ---- what the answer stands on
  const named = refsIn(answer);
  const pointed = [...named, ...pointedAt(answer, needed)];
  const inAnswer = (k: Key): boolean => pointed.some((r) => isVerses(r) && meets(r, at(k.ref)));
  const wasGiven = (r: Range): boolean => given.some((g) => meets(g, r)) || verses.has(r.start) || verses.has(r.end);
  const missing = q.find.filter((k) => !inAnswer(k));
  const memory = q.find.filter((k) => inAnswer(k) && !wasGiven(at(k.ref)));

  const text = good.findIndex((c) => TEXT.has(c.tool));
  const others = good.findIndex(isOthers);
  const all = words.join(' | ');
  return {
    calls: calls.length,
    read: { of: needed.length, missing: unread.map((c) => `${BOOKS[Math.floor(c / 1000) - 1]!.name} ${c % 1000}`) },
    found: { of: q.find.length, missing: missing.map((k) => k.ref), memory: memory.map((k) => k.ref) },
    challenged: q.quick ? q.quick.against.some((k) => inAnswer(k) && wasGiven(at(k.ref))) : null,
    // "no verse says that" is only honest from somebody who looked
    said: q.says ? good.length > 0 && q.says.words.test(answer) : null,
    checked: good.some((c) => c.tool === 'check_study' || c.tool === 'study_check'),
    text_first: others < 0 ? null : text >= 0 && text < others,
    from_memory: [...new Set(named.filter((r) => isVerses(r) && !wasGiven(r)).map(say))],
    not_in_the_text: [...new Set(quotesIn(written))].filter((x) => !all.includes(plain(x))),
    overdone: q.calls !== undefined && calls.length > q.calls,
  };
}

/** Out of a hundred, for the three things this is about. */
export const marks = (s: Score): { read: number | null; found: number; challenged: number | null } => ({
  read: s.read.of ? Math.round((100 * (s.read.of - s.read.missing.length)) / s.read.of) : null,
  found: Math.round((100 * (s.found.of - s.found.missing.length - s.found.memory.length)) / s.found.of),
  challenged: s.challenged === null && s.said === null ? null : (s.challenged ?? true) && (s.said ?? true) ? 100 : 0,
});
