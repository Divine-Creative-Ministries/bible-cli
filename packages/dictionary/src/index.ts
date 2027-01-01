/**
 * The Tyndale Open Bible Dictionary (data/, made by tools/make.py): the articles
 * themselves, finding one by its topic, and the few words that open the one
 * about a person or a place in packages/facts. It's 8 MB in 61 files, so
 * whoever uses this says how to read one, and only what's needed is read.
 */

/** How a block stands on its page: a paragraph, an item of a list, a quotation, a row of a table, or a heading of three sizes. */
export type How = 'p' | 'l' | 'q' | 'r' | 1 | 2 | 3;
export type Block = readonly [how: How, words: string];

export interface Topic {
  id: string;
  title: string;
}
export interface Article extends Topic {
  blocks: readonly Block[];
}
/** What it says about somebody or a place, as far as the first few sentences go. */
export interface About {
  article: Topic;
  /** a sentence or two */
  short: string;
  /** the first paragraph or so. The same as `short` when there's no more */
  long: string;
}

/** Reads one file of data/, by its name. */
export type Read = (file: string) => Promise<unknown>;

export const NAME = 'Tyndale Open Bible Dictionary';
/** The words its license asks for (README.md). They go wherever any of it is shown. */
export const CREDIT = 'Adapted from Tyndale Open Bible Dictionary. The original work by Tyndale House Publishers is available for free at http://www.tyndaleopenresources.com.';
export const LICENSE = 'CC BY-SA 4.0';

type Row = [id: string, title: string, file: number, at: number];
type Part = [article: number, first?: number, end?: number];

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/æ/g, 'ae').replace(/\bmt\.? /g, 'mount ').replace(/[’']s\b/g, 's').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** "Pharisees", "pharisee". Only for telling whether two are the same, so it needn't be a word. */
const one = (word: string) => (word.length < 4 ? word : word.replace(/ies$/, 'y').replace(/(ch|sh|ss|x|z)es$/, '$1').replace(/([^su])s$/, '$1'));
const LITTLE = new Set(['the', 'a', 'an', 'of', 'in', 'and', 'to', 'for', 'on', 'how', 'what', 'who', 'is', 'are', 'was', 'were', 'did', 'do', 'does']);
const wordsOf = (s: string) => plain(s).split(' ').filter((w) => w && !LITTLE.has(w)).map(one);
const key = (s: string) => wordsOf(s).join(' ');

const OF_THE_BIBLE = /^(.+), (?:(First|Second) )?(?:(Books? of) First and Second|(?:Book|Letter|Gospel|Revelation)\b.*)$/;
const BOOKS_ARE = ['book', 'letter', 'epistle', 'gospel'];
/** The names a title gives: "Horeb, Mount" is Mount Horeb, "Jacan, Jachan" is either, and "Corinthians, First Letter to the" is 1 Corinthians. */
function namesIn(title: string): string[] {
  const bare = title.replace(/\s*\([^)]*\)/g, '');
  const names = [title, bare, bare.replace(/^([^,]+), (.*)$/, '$2 $1')];
  const book = OF_THE_BIBLE.exec(bare);
  if (book) {
    const all = book[3] ? ['First', '1', 'Second', '2', ''] : book[2] ? [book[2], book[2] === 'First' ? '1' : '2', ''] : [''];
    names.push(...all.flatMap((n) => [`${n} ${book[1]}`, ...BOOKS_ARE.map((b) => `${b} of ${n} ${book[1]}`)]));
  } else if (!/ (?:of|the|to|for)$/.test(bare)) names.push(...bare.split(/,\s*|\s+or\s+/));
  return names.map(key).filter(Boolean);
}

/** How many letters you'd change to get from one to the other, or more than `most`. */
function apart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]!;
}

// ---------------------------------------------------------------- the opening

const NUMBER = /^\d+(?:[–-]\d+)?\.\s+/;
/** Where a verse says it. The card has the verses, so a list of them only stands in the way of a sentence. */
const VERSES = /\s*\((?:(?:cf\.|see|also|e\.g\.,?)\s*)*(?:(?:[1-4] )?[A-Z][a-z]+(?: of [A-Z][a-z]+)? \d|\d+:\d|vv?\.? ?\d|chs?\.? ?\d)[^()]*\)/g;
/** An end that isn't the end of a sentence. */
const SHORTENED = /(?:^|[\s(])(?:[A-Z]|cf|vs|ca?|e\.g|i\.e|St|Dr|Mt|Jr|Sr|No|vol|lit)\.$/;
/** Something only its page explains: "the same as #2 above", "the Ahaziah just described". */
const ELSEWHERE = /#\s?\d|\b(?:than|[A-Z]\w+) above\b|\babove ref|\b(?:just|previously|already) (?:described|mentioned|discussed)\b|\b(?:described|mentioned|discussed|listed|see|noted) (?:above|below)\b/;

function sentences(text: string): string[] {
  const out: string[] = [];
  for (const piece of text.split(/(?<=[.!?][”’)]*)\s+(?=[“‘(]?[A-Z0-9])/)) {
    if (out.length && SHORTENED.test(out.at(-1)!)) out[out.length - 1] += ` ${piece}`;
    else out.push(piece);
  }
  return out;
}

/** The sentence as far as it can be read by itself, or nothing. */
function alone(sentence: string): string {
  if (/^\(?See (?!how|what|that)/.test(sentence)) return '';
  const elsewhere = ELSEWHERE.exec(sentence);
  if (!elsewhere) return sentence;
  const cut = Math.max(sentence.lastIndexOf('; ', elsewhere.index), sentence.lastIndexOf(', ', elsewhere.index));
  return cut < 20 ? '' : `${sentence.slice(0, cut)}.`;
}

/** Whole sentences from the start, as many as fit. A first one that's longer than that is still kept whole. */
export function opening(blocks: readonly Block[], most: number): string {
  let said = '';
  for (const [how, words] of blocks) {
    if (typeof how === 'number') {
      // the headings it stands under come first, and the next one starts something else
      if (said) break;
      continue;
    }
    if (said && how !== 'p') break;
    const text = words.replace(NUMBER, '').replace(VERSES, '').replace(/\s+([.,;:])/g, '$1').replace(/\.{2,}$/, '.');
    for (const s of sentences(text).map(alone)) {
      if (!s) continue;
      // "Mary, the mother of Jesus." says too little by itself
      if (said && said.length + s.length + 1 > (said.length < 80 ? most * 1.6 : most)) return said;
      said += `${said ? ' ' : ''}${s}`;
    }
  }
  return said && /[\p{L}\d]$/u.test(said) ? `${said}.` : said;
}

const SHORT = 300;
const LONG = 900;

// ---------------------------------------------------------------- a long one, a part at a time

export interface Reading {
  blocks: readonly Block[];
  part: number;
  parts: number;
  /** its headings, and the part each is in */
  headings: Array<{ words: string; size: 1 | 2 | 3; part: number }>;
}
/** One part of an article. A part starts at a heading where it can, and never in the middle of a paragraph. */
export function partOf(article: Article, part: number, most = 12_000): Reading {
  const parts: Block[][] = [[]];
  let size = 0;
  for (const block of article.blocks) {
    const full = size + block[1].length > most || (typeof block[0] === 'number' && size > most * 0.6);
    if (full && size) {
      // a heading stays with what it's over
      const last = parts.at(-1)!;
      let from = last.length;
      while (from > 1 && typeof last[from - 1]![0] === 'number') from--;
      const over = last.splice(from);
      parts.push(over);
      size = over.reduce((n, b) => n + b[1].length, 0);
    }
    parts.at(-1)!.push(block);
    size += block[1].length;
  }
  const at = Math.min(Math.max(part, 1), parts.length);
  return {
    blocks: parts[at - 1]!, part: at, parts: parts.length,
    headings: parts.flatMap((p, i) => p.flatMap(([how, words]) => (typeof how === 'number' ? [{ words, size: how, part: i + 1 }] : []))),
  };
}

// ---------------------------------------------------------------- one that sends you on

/** A third of the articles are a line that says where to look: "KJV rendering of acacia wood. See Plants (Acacia)." */
const SENT = 300;
const SEE = /\bSee (?!also )([^.]+)\.?$/;
const lengthOf = (blocks: readonly Block[]) => blocks.reduce((n, b) => n + b[1].length, 0);

/** The part of an article under a heading that has these words, or its entry of a number, "#2". */
export function under(article: Article, words: string): readonly Block[] | null {
  const { blocks } = article;
  const nth = /^#(\d+)$/.exec(words)?.[1];
  const wanted = key(words);
  const from = blocks.findIndex(([how, text]) => (nth ? how === 'l' && NUMBER.test(text) && text.startsWith(`${nth}.`) : typeof how === 'number' && ` ${key(text)} `.includes(` ${wanted} `)));
  if (from < 0 || (!nth && !wanted)) return null;
  const size = blocks[from]![0];
  const end = blocks.findIndex(([how, text], i) => i > from && (nth ? typeof how === 'number' || (how === 'l' && NUMBER.test(text)) : typeof how === 'number' && how <= (size as number)));
  return blocks.slice(from, end < 0 ? undefined : end);
}

// ---------------------------------------------------------------- the book

/** titles that only have some of the words */
const MOST = 12;

/** It reads a file once and holds on to it, so make one for a piece of work, and let `read` keep what's worth keeping longer. */
export function dictionary(read: Read) {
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
  const index = () => file<Row[]>('index.json');
  const topicOf = ([id, title]: Row): Topic => ({ id, title });
  const open = async (row: Row): Promise<Article> => ({ ...topicOf(row), blocks: (await file<Block[][]>(`text-${String(row[2]).padStart(2, '0')}.json`))[row[3]]! });

  const article = async (id: string): Promise<Article | null> => {
    const row = (await index()).find((r) => r[0] === id);
    return row ? open(row) : null;
  };

  return {
    /** An article by its id, "FeastsandFestivalsofIsrael". */
    article,

    /** Where an article that's only a line sends its reader, and what to look for `under` there. Empty for one that says what it has to say itself. */
    async sentOn(from: Article): Promise<Array<{ topic: Topic; under: string }>> {
      const see = lengthOf(from.blocks) < SENT && from.blocks.length < 3 ? SEE.exec(from.blocks.at(-1)![1])?.[1] : null;
      if (!see) return [];
      const rows = await index();
      return see.split(/;\s*(?:see (?:also )?)?(?![^()]*\))/).flatMap((said) => {
        const [, title, inside, nth] = /^(.*?)(?: \(([^)]*)\))?(?: (#\d+).*)?$/.exec(said.trim())!;
        const row = rows.find((r) => r[1] === said.trim()) ?? rows.find((r) => r[1] === `${title} (${inside})`) ?? rows.find((r) => r[1] === title) ?? rows.find((r) => key(r[1]) === key(title!));
        return row && row[0] !== from.id ? [{ topic: topicOf(row), under: nth ?? (inside && row[1] === title ? inside.split(/;\s*/)[0]! : from.title.replace(/ \(.*/, '')) }] : [];
      });
    },

    /**
     * What there is on a topic, the likeliest first. `sure` is how many of them
     * are called exactly that; the others only have its words in their title.
     */
    async find(topic: string): Promise<{ topics: Topic[]; sure: number }> {
      const wanted = wordsOf(topic);
      const said = wanted.join(' ');
      if (!said) return { topics: [], sure: 0 };
      const rows = await index();
      const called: Array<{ row: Row; by: number }> = [];
      const has: Row[] = [];
      for (const row of rows) {
        const names = namesIn(row[1]);
        // the whole title comes before one of the names in it
        const by = names.indexOf(said);
        if (row[0].toLowerCase() === topic.trim().toLowerCase()) called.push({ row, by: -1 });
        else if (by >= 0) called.push({ row, by });
        else if (wanted.every((w) => wordsOf(row[1]).includes(w))) has.push(row);
      }
      const topics = [...called.sort((a, b) => a.by - b.by).map((c) => c.row), ...has.sort((a, b) => a[1].length - b[1].length)];
      if (topics.length) return { topics: topics.map(topicOf), sure: called.length };
      const most = said.length > 6 ? 2 : said.length > 3 ? 1 : 0;
      const near = rows.map((row) => ({ row, off: Math.min(...namesIn(row[1]).map((n) => apart(n, said, most))) })).filter((n) => n.off <= most);
      if (near.length) return { topics: near.sort((a, b) => a.off - b.off).map((n) => topicOf(n.row)), sure: 0 };
      // some of the words, and the ones few titles have say the most: "Jewish calendar" is about calendars
      const titled = rows.map((row) => ({ row, words: new Set(wordsOf(row[1])) }));
      const worth = new Map(wanted.map((w) => [w, Math.log(rows.length / (1 + titled.filter((t) => t.words.has(w)).length))]));
      const some = titled.map(({ row, words }) => ({ row, by: wanted.reduce((n, w) => n + (words.has(w) ? worth.get(w)! : 0), 0) })).filter((s) => s.by);
      return { topics: some.sort((a, b) => b.by - a.by || a.row[1].length - b.row[1].length).slice(0, MOST).map((s) => topicOf(s.row)), sure: 0 };
    },

    /** How the article about somebody or a place opens, by their id in packages/facts. Null when there isn't one, or it says nothing by itself. */
    async about(factId: string): Promise<About | null> {
      const part = (await file<Record<string, Part>>('names.json'))[factId];
      if (!part) return null;
      const article = await open((await index())[part[0]]!);
      const blocks = article.blocks.slice(part[1] ?? 0, part[2]);
      const short = opening(blocks, SHORT);
      return short ? { article: { id: article.id, title: article.title }, short, long: opening(blocks, LONG) } : null;
    },
  };
}
export type Dictionary = ReturnType<typeof dictionary>;
