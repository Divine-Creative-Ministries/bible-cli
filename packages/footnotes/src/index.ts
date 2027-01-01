/**
 * The translators' own notes (data/, made by tools/make.py): another way to put
 * a phrase, what the Greek or Hebrew says word for word, where old manuscripts
 * differ, and what a weight or a measure comes to. Each version has its own.
 * There's a file for each book of each version, so whoever uses this says how to
 * read one.
 */
export type Version = 'BSB' | 'KJV' | 'WEB' | 'ASV';
export const VERSIONS: Record<Version, string> = { BSB: 'Berean Standard Bible', KJV: 'King James Version', WEB: 'World English Bible', ASV: 'American Standard Version' };

/** First and last verse. */
export interface Passage {
  start: number;
  end: number;
}
export interface Footnote {
  /** whose note it is */
  version: Version;
  verse: number;
  /** the words it's about, "…there be an expanse". A few are about the whole verse, and have none */
  on: string;
  /** what it says, with the same marks as the study notes: _..._ is another way to put it, and {47004006|2 Corinthians 4:6} a passage to read */
  words: string;
}
/** Reads one file of data/, by its name. */
export type Read = (file: string) => Promise<unknown>;

/** A long passage that some early manuscripts don't have. */
export interface Doubted extends Passage {
  /** for a line over it on the page. It's the Berean translators' own sentence */
  says: string;
  /** the verse their note is on */
  from: number;
}
/** Printed Bibles say so on the page itself, so ours does too. Shorter ones have only a note. */
export const DOUBTED: readonly Doubted[] = [
  { start: 41016009, end: 41016020, from: 41016008, says: 'Some early manuscripts end the Gospel of Mark after verse 8.' },
  { start: 43007053, end: 43008011, from: 43007052, says: 'Some early manuscripts do not include John 7:53 through John 8:11.' },
];
/** How the Berean's notes on them open. */
const OPENS = 'Some early manuscripts';
/** The one that opens at this verse, or goes on from the chapter before when it's a chapter's first. */
export const doubtedAt = (verse: number): Doubted | undefined => DOUBTED.find((d) => d.start === verse || (verse % 1000 === 1 && d.start < verse && verse <= d.end));

type BookFile = Record<string, Array<[on: string, words: string]>>;
const bookOf = (verse: number) => Math.floor(verse / 1e6);
export const fileOf = (version: Version, book: number): string => `book-${String(book).padStart(2, '0')}-${version.toLowerCase()}.json`;

export function footnotes(read: Read) {
  const on = async (version: Version, book: number, has: (verse: number) => boolean): Promise<Footnote[]> => {
    const all = (await read(fileOf(version, book))) as BookFile;
    return Object.entries(all)
      .map(([verse, notes]) => ({ verse: Number(verse), notes }))
      .filter(({ verse }) => has(verse))
      .sort((a, b) => a.verse - b.verse)
      .flatMap(({ verse, notes }) => notes.map(([on, words]) => ({ version, verse, on, words })));
  };
  return {
    /**
     * A version's notes on a passage of one book, or on some verses of one, in
     * order. On a passage that some early manuscripts don't have, the Berean's note
     * that says so is there too, whichever of its verses was asked for and whichever
     * version is open.
     */
    async on(version: Version, asked: Passage | readonly number[]): Promise<Footnote[]> {
      const has = 'start' in asked ? (v: number) => v >= asked.start && v <= asked.end : (v: number) => asked.includes(v);
      const touches = (p: Passage) => ('start' in asked ? p.start <= asked.end && p.end >= asked.start : asked.some((v) => v >= p.start && v <= p.end));
      const book = bookOf('start' in asked ? asked.start : asked[0]!);
      const [theirs, ...doubts] = await Promise.all([
        on(version, book, has),
        ...DOUBTED.filter((d) => touches(d) && !(version === 'BSB' && has(d.from))).map(async (d) => (await on('BSB', book, (v) => v === d.from)).filter((n) => n.words.startsWith(OPENS))),
      ]);
      return [...theirs, ...doubts.flat()].sort((a, b) => a.verse - b.verse);
    },
  };
}
export type Footnotes = ReturnType<typeof footnotes>;

// ---------------------------------------------------------------- the letters

/** What the letters in a note stand for. MT is one thing to the Berean's translators and another to the World English's. */
const GREEK = {
  LXX: 'the Septuagint, the Old Testament in Greek',
  DSS: 'the Dead Sea Scrolls',
  TR: 'the Textus Receptus, the Greek the King James was translated from',
};
const LETTERS: Record<Version, Record<string, string>> = {
  BSB: {
    MT: 'the Masoretic Text, the standard Hebrew',
    ...GREEK,
    SP: 'the Samaritan Pentateuch',
    BYZ: 'the Byzantine text, the Greek of most manuscripts',
  },
  WEB: { MT: 'the Majority Text, the Greek of most manuscripts', ...GREEK, NU: 'the Greek text of Nestle-Aland and the United Bible Societies' },
  KJV: { 'Heb.': 'what the Hebrew says word for word', 'Gr.': 'how the Greek has it' },
  ASV: {},
};
/** The Berean's letters for printed editions of the Greek New Testament. One line does for them all. */
const EDITIONS = ['NA', 'NE', 'SBL', 'WH', 'ECM'];

const listed = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]!);

/** What the letters in these notes stand for, a sentence each. Empty when they have none. */
export function lettersIn(notes: readonly Footnote[]): string[] {
  const out = new Set<string>();
  const editions = new Set<string>();
  for (const { version, words } of notes) {
    const has = (letters: string) => new RegExp(`(?<![\\p{L}])${letters.replace('.', '\\.')}(?![\\p{L}])`, 'u').test(words);
    for (const [letters, means] of Object.entries(LETTERS[version])) if (has(letters)) out.add(`${letters} is ${means}.`);
    if (version === 'BSB') for (const e of EDITIONS) if (has(e)) editions.add(e);
  }
  if (editions.size) out.add(`${listed(EDITIONS.filter((e) => editions.has(e)))} ${editions.size > 1 ? 'are printed editions' : 'is a printed edition'} of the Greek New Testament.`);
  return [...out];
}
