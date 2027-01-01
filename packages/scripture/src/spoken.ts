/**
 * The words of a chapter as they're spoken: the lines they're said in, and the
 * moment every one of them is heard. The watch does the same with the same files
 * (Words and Times in apps/mobile/watch/App/Bible.swift), and
 * apps/mobile/test/watchWords.test.ts holds the two together.
 */
import type { VerseRow } from './bible.ts';

/** A few words that are said in one go, on a line of their own. */
export interface Phrase {
  /** its place in the chapter */
  id: number;
  text: string;
  /** which word of the chapter it starts with */
  from: number;
  /** where each of its words ends in `text` */
  ends: number[];
}
/** A verse and its lines. */
export interface Said {
  verse: number;
  text: string;
  lines: Phrase[];
}

const set = (words: string) => new Set(words.split(' '));
/** words that a line reads better starting with than ending on */
const OPENERS = set(
  'and but or nor for so yet that who whom whose which when where while because if as than then until before after in on at to from of with by into unto upon through against among like',
);
/** and ones that belong with whatever comes after them */
const LEANERS = set(
  'the a an my your thy his her its our their this these those every all no not o shall will would should may might can could must let is are was were be been has have had do does did hath shalt wilt i he she we they ye',
);

/** Cuts verses into lines the way they're spoken: where there's a comma or a stop, and a long stretch without one about evenly. */
export function spokenLines(verses: Array<Pick<VerseRow, 'verse_id' | 'text'>>, most = 40): Said[] {
  // a good word to start a line with is worth a few letters
  const few = (most * 7) / 40;
  let id = 0;
  let from = 0;
  return verses.map(({ verse_id, text }) => {
    // what's between the spaces. A dash ends one, even with no space after it. The times go by these
    const words = [...text.matchAll(/[^\s—]*—+|[^\s—]+/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, text: m[0] }));
    /** how much room the words from `a` up to `b` take */
    const long = (a: number, b: number) => words[b - 1]!.end - words[a]!.at;
    const parts: Array<[number, number]> = [];
    let start = 0;
    words.forEach((w, i) => {
      const end = w.text.replace(/[”’)\]"']+$/, '').at(-1);
      const stop = !!end && '.?!:;'.includes(end) && (long(start, i + 1) >= 8 || i === words.length - 1);
      const pause = !!end && ',—'.includes(end) && long(start, i + 1) >= 15 && i + 1 < words.length && long(i + 1, words.length) >= 9;
      if (!stop && !pause) return;
      parts.push([start, i + 1]);
      start = i + 1;
    });
    if (start < words.length) parts.push([start, words.length]);
    const lines = parts
      .flatMap(([a, b]) => {
        const count = Math.ceil(long(a, b) / most);
        if (count < 2 || b - a <= count) return [[a, b] as const];
        const cut: Array<readonly [number, number]> = [];
        let begin = a;
        for (let n = 1; n < count; n++) {
          const want = (long(a, b) * n) / count;
          let best = -1;
          let least = Infinity;
          for (let i = begin + 1; i < b; i++) {
            const [last, first] = [plain(words[i - 1]!.text), plain(words[i]!.text)];
            const off = Math.abs(long(a, i) - want) - (OPENERS.has(first) ? few : 0) + (OPENERS.has(last) || LEANERS.has(last) ? few : 0);
            if (off < least) [best, least] = [i, off];
          }
          if (best < 0) continue;
          cut.push([begin, best]);
          begin = best;
        }
        return [...cut, [begin, b] as const];
      })
      .map(([a, b]): Phrase => {
        const at = words[a]!.at;
        return { id: id++, text: text.slice(at, words[b - 1]!.end), from: from + a, ends: words.slice(a, b).map((w) => w.end - at) };
      });
    from += words.length;
    return { verse: verse_id % 1000, text, lines };
  });
}
const plain = (word: string) => word.replace(/[^A-Za-z]/g, '').toLowerCase();

/** When each word of a chapter starts, in seconds. apps/mobile/scripts/narration/build-words.mjs writes the file. */
export function wordStarts(file: Uint8Array, chapter: number): number[] {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const count = view.getUint32(0, true);
  const begins = (i: number) => (i < count ? view.getUint32(4 + i * 8, true) : file.length);
  const out: number[] = [];
  let at = 0;
  for (let i = begins(chapter); i < begins(chapter + 1); i++) {
    // twentieths of a second since the word before. 255 means there's more to add
    at += file[i]!;
    if (file[i]! < 255) out.push(at / 20);
  }
  return out;
}
