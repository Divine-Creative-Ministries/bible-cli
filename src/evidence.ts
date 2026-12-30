/**
 * What keeps an answer from saying more than the text does: a list that says
 * when it's cut short, words that stand out because they're used a lot here and
 * not because they're rare, and shared wording told apart from chance.
 */
import type Database from 'better-sqlite3';
import { formatRange } from '@divine-creative-ministries/bible-core/format';

// ------------------------------------------------------------ cut-off lists

export interface Cut {
  total: number;
  shown: number;
  truncated: boolean;
  hint?: string;
}

/** How much of a list this is. Every command that stops at a limit says it. */
export function cut(total: number, shown: number, hint: string): Cut {
  const truncated = total > shown;
  return { total, shown, truncated, ...(truncated ? { hint } : {}) };
}

/** The same for a person: "… 9 more (raise --limit)" */
export const cutLine = (c: Cut, how = 'raise --limit'): string => (c.truncated ? `\n… ${c.total - c.shown} more (${how})` : '');

// -------------------------------------------------------- Strong's numbers

/**
 * A key as the words table writes it ("H2617A", "G4102") in the shape its index
 * can find. `strongs = ?` reads the whole table every time.
 */
export function byKey(key: string, alias = ''): { sql: string; args: unknown[] } {
  const at = alias ? `${alias}.` : '';
  const m = key.match(/^([HG])0*(\d+)(.*)$/);
  if (!m) return { sql: `${at}strongs = ?`, args: [key] };
  const langs = m[1] === 'H' ? "IN ('H','A')" : "= 'G'";
  return m[3]
    ? { sql: `${at}strongs_num = ? AND ${at}strongs_suffix = ? AND ${at}lang ${langs}`, args: [Number(m[2]), m[3]] }
    : { sql: `${at}strongs_num = ? AND ${at}strongs_suffix IS NULL AND ${at}lang ${langs}`, args: [Number(m[2])] };
}

/** The same, but a number with no letter means every sense of it: H2617 is H2617A and H2617B. */
export function bySense(key: string, alias = ''): { sql: string; args: unknown[] } {
  const exact = byKey(key, alias);
  return { ...exact, sql: exact.sql.replace(/ AND \w*\.?strongs_suffix IS NULL/, '') };
}

/** What somebody typed for a number: "h430" is H0430, and "H2617a" is H2617A. */
export interface Strongs {
  lang: 'H' | 'G';
  num: number;
  suffix?: string;
  key: string;
}

/**
 * Reads a Strong's number. Its letter is a capital in nearly all of them, but ten
 * people who share a name are told apart by small ones (H2148X and H2148x are two
 * Zechariahs), so a letter is taken as it's typed if the text has it that way.
 */
export function strongsOf(db: Database.Database, input: string): Strongs | undefined {
  const m = input.trim().match(/^([HGhg])(\d{1,4})([A-Za-z]?)$/);
  if (!m) return undefined;
  const lang = m[1]!.toUpperCase() as 'H' | 'G';
  const num = Number(m[2]);
  const base = `${lang}${m[2]!.padStart(4, '0')}`;
  if (!m[3]) return { lang, num, key: base };
  const typed = byKey(base + m[3]);
  const suffix = db.prepare(`SELECT 1 FROM study.words WHERE ${typed.sql} LIMIT 1`).get(...typed.args) ? m[3] : m[3].toUpperCase();
  return { lang, num, suffix, key: base + suffix };
}

/** Whether the lexicons or the text have this number, so that "none here" can be told from a typo. */
export function isKnown(db: Database.Database, st: Strongs): boolean {
  const used = bySense(st.key);
  return (
    db.prepare(`SELECT 1 FROM study.words WHERE ${used.sql} LIMIT 1`).get(...used.args) !== undefined ||
    db.prepare("SELECT 1 FROM study.lexicon_entries WHERE strongs_num = ? AND strongs GLOB ? LIMIT 1").get(st.num, st.suffix ? st.key : `${st.lang}*`) !== undefined
  );
}

// ------------------------------------------------- how often a word is used

/**
 * A name of two words, like Beth-el, has a row for each, both with the name's
 * own number. Counting rows has it twice as often as the Bible says it, so the
 * second half isn't counted. For a WHERE clause over study.words.
 */
export function oncePerName(alias = 'words'): string {
  return `NOT (${alias}.lang IN ('H','A') AND (${alias}.lemma LIKE '% %' OR ${alias}.lemma LIKE '%־%') AND EXISTS (
    SELECT 1 FROM study.words half WHERE half.verse_id = ${alias}.verse_id AND half.word_num = ${alias}.word_num - 1
      AND half.strongs = ${alias}.strongs AND half.is_default = 1))`;
}

/**
 * Ordinary words that TIPNR ties to a name because they're part of it: the "man"
 * of Ish-tob, the "heart" of Leb-kamai, the "hosts" of the LORD of hosts, the
 * "words" of Chronicles and the "three" of Three Taverns. Counted with the name
 * they'd have Tob in the Bible a thousand times.
 */
export const PART_OF_A_NAME = ['H0376G', 'H3820A', 'H6635B', 'H1697O', 'G5140'];

/** "Beth-" and "-lehem" → "Beth-lehem" */
export const joinHalves = (a: string, b: string): string => (/-$/.test(a) || /^-/.test(b) ? `${a.replace(/-$/, '')}-${b.replace(/^-/, '')}` : `${a} ${b}`);

export interface Corpus {
  /** how often each word is used in the whole Hebrew or Greek text */
  count: (strongs: string) => number;
  /** how many words each language has, prefixes and suffixes aside */
  words: Record<'H' | 'G', number>;
}

let corpus: Corpus | null = null;

/** One read of the words table, which is quicker than asking it about each word. */
export function corpusCounts(db: Database.Database): Corpus {
  if (corpus) return corpus;
  const counts = new Map<string, number>();
  const words = { H: 0, G: 0 };
  for (const r of db
    .prepare(`SELECT strongs, COUNT(*) n FROM study.words WHERE is_default = 1 AND strongs IS NOT NULL AND ${IS_WORD} AND ${oncePerName()} GROUP BY strongs`)
    .iterate() as Iterable<{ strongs: string; n: number }>) {
    counts.set(r.strongs, r.n);
    words[r.strongs[0] as 'H' | 'G'] += r.n;
  }
  corpus = { count: (s) => counts.get(s) ?? 0, words };
  return corpus;
}

/** Hebrew's prefixes and suffixes are numbered from 9000, and so are a few real Greek words. */
export const IS_WORD = "(strongs_num < 9000 OR lang = 'G')";

/** Words with a meaning of their own, and not "and", "the" or "which". */
export const IS_CONTENT = "pos IN ('noun','verb','adjective')";

/** Hebrew marks a name Np; Greek ends its code with -P (a person), -L (a place) or -G (their people). */
export const IS_NAME = `((lang IN ('H','A') AND morph_raw GLOB 'Np*') OR (lang = 'G' AND pos = 'noun' AND morph_raw GLOB 'N-*-[PL]*'))`;

/**
 * How surprising it is that a word used `corpus` times in `of` words turns up
 * `here` times in `size` of them (the log-likelihood ratio). It rises with use,
 * so "ram" in Genesis 22 comes before a name that's in it once.
 */
export function standsOut(here: number, size: number, corpusN: number, of: number): number {
  const elsewhere = Math.max(0, corpusN - here);
  const expected = (size * corpusN) / of;
  if (here <= expected) return 0;
  const rest = ((of - size) * corpusN) / of;
  return 2 * (here * Math.log(here / expected) + (elsewhere > 0 && rest > 0 ? elsewhere * Math.log(elsewhere / rest) : 0));
}

export interface StandingWord {
  strongs: string;
  lemma: string | null;
  gloss: string | null;
  here: number;
  corpus: number;
}

/** "of faith," → "of faith": the glosses carry the punctuation of the verse they're from. */
export const plainGloss = (g: string): string => g.trim().replace(/[\s.,;:!?·’”"]+$/u, '');

interface Tagged {
  verse_id: number;
  word_num: number;
  strongs: string;
  lemma: string | null;
  gloss: string | null;
}

/** The words of a stretch in order, with a name of two words as one: what `oncePerName` counts, with its whole gloss. */
function* wholeNames<T extends Tagged>(rows: Iterable<T>): Generator<T> {
  let last: T | undefined;
  for (const w of rows) {
    const gloss = plainGloss(w.gloss ?? '') || null;
    if (last && last.verse_id === w.verse_id && last.word_num === w.word_num - 1 && last.strongs === w.strongs && /[ ־]/.test(w.lemma ?? '')) {
      last = { ...last, word_num: w.word_num, gloss: last.gloss && gloss ? joinHalves(last.gloss, gloss) : (last.gloss ?? gloss) };
      continue;
    }
    if (last) yield last;
    last = { ...w, gloss };
  }
  if (last) yield last;
}

/** "H0410G" → "H0410": the number every sense of a word has in common. */
export const plainKey = (key: string): string => key.replace(/[A-Za-z]$/, '');

/** The senses a number is split into, or the people who share it, when there's more than one. */
export function sensesOf(db: Database.Database, key: string): Array<{ strongs: string; gloss: string | null; n: number }> {
  const w = bySense(key);
  const senses = db
    .prepare(`SELECT strongs, COUNT(*) n FROM study.words WHERE ${w.sql} AND is_default = 1 AND ${oncePerName()} GROUP BY strongs ORDER BY n DESC`)
    .all(...w.args) as Array<{ strongs: string; n: number }>;
  return senses.length > 1 ? senses.map((x) => ({ strongs: x.strongs, gloss: glossesOf(db, byKey(x.strongs))[0]?.gloss ?? null, n: x.n })) : [];
}

/** What the words a filter finds are glossed as, the most common first. */
export function glossesOf(db: Database.Database, where: { sql: string; args: unknown[] }): Array<{ gloss: string; n: number }> {
  const counts = new Map<string, number>();
  for (const w of wholeNames(
    db
      .prepare(`SELECT verse_id, word_num, strongs, lemma, gloss FROM study.words WHERE ${where.sql} AND is_default = 1 ORDER BY verse_id, word_num, part_num`)
      .iterate(...where.args) as Iterable<Tagged>,
  )) {
    if (w.gloss) counts.set(w.gloss, (counts.get(w.gloss) ?? 0) + 1);
  }
  return [...counts].map(([gloss, n]) => ({ gloss, n })).sort((a, z) => z.n - a.n);
}

/**
 * The nouns, verbs and adjectives a stretch of text leans on, strongest first,
 * for each group its verses fall into (its chapters, or all of it as one).
 */
export function standingWords(
  db: Database.Database,
  start: number,
  end: number,
  opts: { names: boolean; groupOf?: (verseId: number) => number },
): Map<number, StandingWord[]> {
  const all = corpusCounts(db);
  const groups = new Map<number, { size: number; words: Map<string, { n: number; lemma: string | null; glosses: Map<string, number> }> }>();
  for (const w of wholeNames(
    db
      .prepare(
        `SELECT verse_id, word_num, strongs, lemma, gloss, ${IS_NAME} name, ${IS_CONTENT} content
         FROM study.words WHERE verse_id BETWEEN ? AND ? AND is_default = 1 AND strongs IS NOT NULL AND ${IS_WORD}
         ORDER BY verse_id, word_num, part_num`,
      )
      .iterate(start, end) as Iterable<Tagged & { name: number; content: number }>,
  )) {
    const g = opts.groupOf?.(w.verse_id) ?? 0;
    let group = groups.get(g);
    if (!group) groups.set(g, (group = { size: 0, words: new Map() }));
    group.size++;
    if (!w.content || (w.name && !opts.names)) continue;
    let word = group.words.get(w.strongs);
    if (!word) group.words.set(w.strongs, (word = { n: 0, lemma: w.lemma, glosses: new Map() }));
    word.n++;
    if (w.gloss) word.glosses.set(w.gloss, (word.glosses.get(w.gloss) ?? 0) + 1);
  }
  return new Map(
    [...groups].map(([g, { size, words }]) => [
      g,
      [...words]
        .map(([strongs, { n, lemma, glosses }]) => ({
          strongs,
          lemma,
          gloss: [...glosses].sort((a, z) => z[1] - a[1])[0]?.[0] ?? null,
          here: n,
          corpus: all.count(strongs),
        }))
        .map((w) => ({ w, score: standsOut(w.here, size, w.corpus, all.words[w.strongs[0] as 'H' | 'G']) }))
        .filter(({ score }) => score > 0)
        .sort((a, z) => z.score - a.score || a.w.corpus - z.w.corpus)
        .map(({ w }) => w),
    ]),
  );
}

// ------------------------------------------ the words behind an English one

export interface WordBehind {
  strongs: string;
  lemma: string | null;
  gloss: string | null;
  testament: 'OT' | 'NT';
  /** how many of the English word's verses in that testament have it, of how many */
  n: number;
  of: number;
  /** how many verses have it at all */
  verses: number;
}

/**
 * The Hebrew and Greek words that turn up where an English one does, found for
 * each testament by itself: "covenant" is 256 verses of Hebrew and 30 of Greek,
 * and counted together the Greek word would never show. A word that's everywhere
 * is in those verses too, so it only counts when it's in a fifth of them and at
 * least three times as often as in the testament as a whole.
 */
export function wordsBehind(db: Database.Database, hits: { sql: string; args: unknown[] }, most = 4): WordBehind[] {
  const sides = (sql: string, args: unknown[] = []): Record<'OT' | 'NT', number> => {
    const r = db.prepare(`SELECT SUM(verse_id < 40000000) ot, SUM(verse_id >= 40000000) nt FROM (${sql})`).get(...args) as { ot: number | null; nt: number | null };
    return { OT: r.ot ?? 0, NT: r.nt ?? 0 };
  };
  const found = sides(hits.sql, hits.args);
  const all = sides('SELECT verse_id FROM verses');
  const together = db
    .prepare(
      `WITH hits AS (${hits.sql})
       SELECT CASE WHEN w.lang = 'G' THEN 'G' ELSE 'H' END l, w.strongs_num num, COUNT(DISTINCT w.verse_id) n
       FROM hits CROSS JOIN study.words w ON w.verse_id = hits.verse_id
       WHERE w.is_default = 1 AND w.strongs IS NOT NULL AND ${IS_WORD} AND (${IS_CONTENT} OR pos = 'adverb')
       GROUP BY 1, 2 HAVING n >= 2`,
    )
    .all(...hits.args) as Array<{ l: 'H' | 'G'; num: number; n: number }>;
  const out: Array<WordBehind & { score: number }> = [];
  for (const { l, num, n } of together) {
    const testament = l === 'H' ? 'OT' : 'NT';
    const of = found[testament];
    if (n < of / 5) continue;
    const word = bySense(`${l}${num}`);
    const { verses } = db.prepare(`SELECT COUNT(DISTINCT verse_id) verses FROM study.words WHERE ${word.sql} AND is_default = 1`).get(...word.args) as { verses: number };
    if (n / of < (3 * verses) / all[testament]) continue;
    const { lemma } = db.prepare(`SELECT lemma FROM study.words WHERE ${word.sql} AND is_default = 1 GROUP BY lemma ORDER BY COUNT(*) DESC LIMIT 1`).get(...word.args) as { lemma: string | null };
    out.push({
      strongs: `${l}${String(num).padStart(4, '0')}`,
      lemma,
      gloss: null,
      testament,
      n,
      of,
      verses,
      score: standsOut(n, of, verses, all[testament]),
    });
  }
  return (['OT', 'NT'] as const).flatMap((t) =>
    out
      .filter((w) => w.testament === t)
      .sort((a, z) => z.score - a.score)
      .slice(0, most)
      .map(({ score: _, ...w }) => ({ ...w, gloss: glossesOf(db, bySense(w.strongs))[0]?.gloss ?? null })),
  );
}

// ------------------------------------------------- shared wording, or chance

/** How many words each text has, which only sets how much room there is for chance. */
const GREEK_NT = 138_000;
const GREEK_OT = 464_000;
const HEBREW_OT = 299_000;

/**
 * How many times a run of these words would turn up in both texts if words fell
 * where they liked, each as often as it's really used. Four common words in a
 * row ("I", "the", "word", "the") do it thousands of times over; "seated at my
 * right hand" doesn't. Real text repeats itself more than that, so this is kind.
 */
export function expectedByChance(uses: number[], words: number, pairs: number): number {
  return uses.reduce((p, n) => p * (Math.max(1, n) / words), pairs);
}

const useCounts = new Map<string, number>();
function uses(db: Database.Database, column: 'surface_norm' | 'lemma_norm', langs: string, word: string): number {
  const key = `${column}:${langs}:${word}`;
  let n = useCounts.get(key);
  if (n === undefined) {
    n = (db.prepare(`SELECT COUNT(*) n FROM study.words WHERE ${column} = ? AND lang ${langs} AND is_default = 1`).get(word) as { n: number }).n;
    useCounts.set(key, n);
  }
  return n;
}

/**
 * How often each word of a shared run is used. A few lemmas are written as more
 * than one word ("επω ερω ειπον", for "said"), so a word nobody uses is tried
 * again together with the ones after it.
 */
export function usesOfRun(shared: string, usesOf: (word: string) => number): number[] {
  const words = shared.split(' ').filter(Boolean);
  const out: number[] = [];
  for (let i = 0; i < words.length; i++) {
    let n = usesOf(words[i]!);
    for (let more = 1; n === 0 && more <= 3 && i + more < words.length; more++) {
      n = usesOf(words.slice(i, i + more + 1).join(' '));
      if (n > 0) i += more;
    }
    out.push(n);
  }
  return out;
}

/** Whether a run the New Testament shares with the Greek Old Testament is no more than chance would give. */
export function chanceInGreek(db: Database.Database, level: string, shared: string): boolean {
  const column = level === 'lemma' ? 'lemma_norm' : 'surface_norm';
  return expectedByChance(usesOfRun(shared, (w) => uses(db, column, "= 'G'", w)), GREEK_NT, GREEK_NT * GREEK_OT) >= 1;
}

/** The same for a run two places in one testament share. */
export function chanceWithin(db: Database.Database, testament: string, shared: string): boolean {
  const [langs, size] = testament === 'nt' ? ["= 'G'", GREEK_NT] : ["IN ('H','A')", HEBREW_OT];
  return expectedByChance(usesOfRun(shared, (w) => uses(db, 'lemma_norm', langs as string, w)), size as number, ((size as number) * (size as number)) / 2) >= 1;
}

export const WEAK_NOTE =
  "weak: true means the shared words are so common that a match like this turns up by chance, so it isn't evidence of a link by itself. Those come last.";

// --------------------------------------------- links people found by reading

export interface ReaderLink {
  from: string;
  to: string;
  votes: number;
}

/**
 * The best-voted cross-references between this passage and the other testament,
 * whichever way they point. They're how a quotation is found when its Greek
 * isn't the Septuagint's: Matthew 27:46 has Psalm 22:1 in words of its own.
 */
export function acrossTestaments(db: Database.Database, start: number, end: number, limit: number): ReaderLink[] {
  const other = start >= 40_000_000 ? [0, 39_999_999] : [40_000_000, 66_999_999];
  const rows = db
    .prepare(
      `SELECT from_verse_id f, to_verse_start s, to_verse_end e, votes FROM cross_refs
         WHERE from_verse_id BETWEEN ? AND ? AND to_verse_start BETWEEN ? AND ? AND votes >= 5
       UNION
       SELECT to_verse_start f, from_verse_id s, from_verse_id e, votes FROM cross_refs
         WHERE to_verse_start BETWEEN ? AND ? AND from_verse_id BETWEEN ? AND ? AND votes >= 5
       ORDER BY votes DESC`,
    )
    .all(start, end, ...other, start, end, ...other) as Array<{ f: number; s: number; e: number; votes: number }>;
  const best = new Map<string, ReaderLink>();
  for (const r of rows) {
    const key = `${r.f}:${r.s}`;
    if (!best.has(key)) best.set(key, { from: formatRange(r.f), to: formatRange(r.s, r.e), votes: r.votes });
  }
  return [...best.values()].slice(0, limit);
}
