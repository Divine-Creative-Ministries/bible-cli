import type { Command } from 'commander';
import { byBookNum, formatVerseId } from '../canon.js';
import { hasLinks, openStudy } from '../db/index.js';
import { bySense, cut, cutLine, glossesOf, isKnown, joinHalves, oncePerName, plainKey, sensesOf, strongsOf, wordsBehind } from '../evidence.js';
import { counterpartField, counterpartText, greekIn, LINKS_NOTE, namedText, placeOf, whoIn } from '../links.js';
import { emit, emitNone, fail, table } from '../output.js';
import { parseScope, RefError } from '../refparse/index.js';
import { intOpt, refOrFail, severalRefs } from './read.js';

export const EDITION_BITS: Record<string, number> = {
  na27: 1, na28: 2, sbl: 4, tr: 8, byz: 16, wh: 32, treg: 64, tyn: 128,
};

interface WordRow {
  verse_id: number;
  word_num: number;
  part_num: number;
  lang: string;
  surface: string;
  translit: string | null;
  lemma: string | null;
  strongs: string | null;
  gloss: string | null;
  morph_raw: string | null;
  pos: string | null;
  person: string | null;
  gender: string | null;
  number_: string | null;
  gcase: string | null;
  tense: string | null;
  voice: string | null;
  mood: string | null;
  stem: string | null;
  state: string | null;
  degree: string | null;
  text_type: string | null;
  editions: number;
  is_default: number;
}

/**
 * Words in the order they're read. The number a word has in its verse isn't quite
 * that: in a dozen verses the Hebrew divides otherwise, so two of its verses are one
 * here, and each starts from 1 (Numbers 26:1).
 */
const IN_ORDER = 'verse_id, word_id';

/** Several passages' words, with a verse that's in two of them given once. */
function oncePerVerse(passages: WordRow[][]): WordRow[] {
  const seen = new Set<number>();
  return passages.flatMap((rows) => {
    const fresh = rows.filter((w) => !seen.has(w.verse_id));
    fresh.forEach((w) => seen.add(w.verse_id));
    return fresh;
  });
}

const WORD_COLS = `verse_id, word_num, part_num, lang, surface, translit, lemma, strongs, gloss,
  morph_raw, pos, person, gender, number_, gcase, tense, voice, mood, stem, state, degree,
  text_type, editions, is_default`;

/** Minimal shape needed to rebuild running text from word/morpheme rows. */
export interface TokenPart {
  verse_id: number;
  word_num: number;
  part_num: number;
  lang: string;
  surface: string;
}

/**
 * Rebuild running text from word rows: Hebrew/Aramaic morphemes concatenate
 * (prefix+root+suffix); Greek crasis parts share a surface, so one row per
 * word slot suffices. Rows come in reading order and may span verses; one
 * result entry per verse, in the order verses first appear.
 */
export function reconstructVerseTexts(rows: TokenPart[]): Array<{ verseId: number; text: string }> {
  const verses = new Map<number, TokenPart[][]>();
  for (const w of rows) {
    if (!verses.has(w.verse_id)) verses.set(w.verse_id, []);
    const words = verses.get(w.verse_id)!;
    // the parts of a word come together, and a number that comes again later is another word (see IN_ORDER)
    if (words.at(-1)?.[0]!.word_num === w.word_num) words.at(-1)!.push(w);
    else words.push([w]);
  }
  return [...verses.entries()].map(([verseId, slots]) => {
    const words = slots.map((parts) => {
      const sorted = parts.sort((a, z) => a.part_num - z.part_num);
      return sorted[0]!.lang === 'G' ? sorted[0]!.surface : sorted.map((p) => p.surface).join('');
    });
    return { verseId, text: words.join(' ') };
  });
}

function morphSummary(w: WordRow): string {
  const bits = [
    w.pos,
    w.stem,
    w.tense,
    w.voice,
    w.mood,
    w.person ? `${w.person}p` : null,
    w.gender?.[0],
    w.number_?.[0],
    w.gcase,
    w.state,
  ].filter(Boolean);
  return bits.join(' ');
}

/** Reject over-long ranges by actual spine verse count, not id arithmetic. */
export function guardRangeSize(
  opts: { json?: boolean },
  db: import('better-sqlite3').Database,
  start: number,
  end: number,
  max: number,
  cmd: string,
): void {
  guardSize(opts, db, [{ start, end }], max, cmd);
}

function guardSize(opts: { json?: boolean }, db: import('better-sqlite3').Database, ranges: Array<{ start: number; end: number }>, max: number, cmd: string): void {
  const count = db.prepare('SELECT COUNT(*) n FROM verses WHERE verse_id BETWEEN ? AND ?');
  const n = ranges.reduce((sum, r) => sum + (count.get(r.start, r.end) as { n: number }).n, 0);
  if (n > max) fail(opts, `${cmd} is meant for short passages (${n} verses requested, max ${max}). Narrow the range.`);
}

function scopeFilter(opts: { json?: boolean }, book: string | undefined): { sql: string; args: number[] } {
  if (!book) return { sql: '', args: [] };
  try {
    const scope = parseScope(book);
    return {
      sql: ' AND (' + scope.map(() => 'w.verse_id BETWEEN ? AND ?').join(' OR ') + ')',
      args: scope.flatMap((s) => [s.start, s.end]),
    };
  } catch (e) {
    if (e instanceof RefError) fail(opts, e.message);
    throw e;
  }
}

/** Words whose name in English letters is this: "agape" is ἀγάπη, whatever marks the lexicon puts on it. */
export function spelledLike(db: import('better-sqlite3').Database, query: string): string[] {
  const plain = (s: string): string => s.normalize('NFD').toLowerCase().replace(/[^a-z]/g, '');
  const wanted = plain(query);
  if (!wanted) return [];
  const found = new Set<string>();
  for (const r of db
    .prepare(`SELECT strongs, translit FROM study.lexicon_entries WHERE lexicon_id IN ('bdb','tbesg') AND translit IS NOT NULL`)
    .iterate() as Iterable<{ strongs: string; translit: string }>) {
    if (plain(r.translit) === wanted) found.add(plainKey(r.strongs));
  }
  return [...found];
}

export function registerOriginalCommands(program: Command): void {
  program
    .command('interlinear')
    .description('Word-by-word original language with English. Examples: bible interlinear "John 3:16" · bible interlinear "Matthew 2:23; Isaiah 11:1"')
    .argument('<ref>', 'a verse, a short range, or several of them (30 verses at most)')
    .option('--json', 'output JSON')
    .action((refArg: string, opts: { json?: boolean }) => {
      const refs = severalRefs(opts, refArg).map((part) => refOrFail(opts, part));
      const db = openStudy();
      guardSize(opts, db, refs, 30, 'interlinear');
      const wordsOf = db.prepare(`SELECT ${WORD_COLS} FROM study.words w WHERE w.verse_id BETWEEN ? AND ? AND is_default=1 ORDER BY ${IN_ORDER}`);
      // Each verse once, in the order the passages were asked for. By verse and not by word: where the
      // Hebrew divides its verses otherwise (Numbers 26:1), two words have the same place in one.
      const given = new Set<number>();
      const rows = refs.flatMap((r) => {
        const words = (wordsOf.all(r.start, r.end) as WordRow[]).filter((w) => !given.has(w.verse_id));
        for (const w of words) given.add(w.verse_id);
        return words;
      });
      if (rows.length === 0) fail(opts, `No tagged original-language data for '${refArg}'.`);
      const who = new Map(hasLinks() ? refs.flatMap((r) => [...whoIn(db, r.start, r.end)]) : []);
      const greek = new Map(hasLinks() ? refs.flatMap((r) => [...greekIn(db, r.start, r.end)]) : []);
      // a link says which place it's for, and in those verses that isn't enough to say which word
      const places = new Set<string>();
      for (const at of rows.map(placeOf)) {
        if (places.has(at)) {
          who.delete(at);
          greek.delete(at);
        }
        places.add(at);
      }
      emit(
        opts,
        {
          ...(who.size ? { note: `refers_to: who a verb or pronoun is about, and where they're named. ${LINKS_NOTE}` } : {}),
          words: rows.map((w) => {
            const about = who.get(placeOf(w));
            const lxx = greek.get(placeOf(w));
            return {
              // a noun has no tense and a verb no case, and saying so for every word is most of the answer
              ...Object.fromEntries(Object.entries(w).filter(([, x]) => x !== null)),
              ref: formatVerseId(w.verse_id),
              morph_summary: morphSummary(w),
              ...(about ? { refers_to: about } : {}),
              ...(lxx ? { septuagint: lxx } : {}),
            };
          }),
        },
        () => {
          const byVerse = new Map<number, WordRow[]>();
          for (const r of rows) {
            if (!byVerse.has(r.verse_id)) byVerse.set(r.verse_id, []);
            byVerse.get(r.verse_id)!.push(r);
          }
          return [...byVerse.entries()]
            .map(
              ([vid, ws]) =>
                `${formatVerseId(vid)}\n` +
                table(
                  ws.map((w) => [
                    w.surface, w.translit ?? '', w.strongs ?? '', w.morph_raw ?? '', w.gloss ?? '', morphSummary(w),
                    ...(greek.size ? [greek.get(placeOf(w))?.greek ?? ''] : []),
                    who.get(placeOf(w))?.map((n) => `→ ${namedText(n)}`).join(' ') ?? '',
                  ]),
                ),
            )
            .join('\n\n');
        },
      );
    });

  program
    .command('original')
    .description('Original-language text of a passage, or several. Examples: bible original "Rom 8:1" --edition byz · bible original "Exodus 34:6; Jonah 4:2"')
    .argument('<ref>', 'reference, or several: "Exodus 34:6; Jonah 4:2"')
    .option('--edition <e>', "Greek edition: na27|na28|sbl|tr|byz|wh|treg|tyn (default: modern critical stream)")
    .option('--variants', 'include non-default variant words with their edition flags')
    .option('--json', 'output JSON')
    .action((refArg: string, opts: { edition?: string; variants?: boolean; json?: boolean }) => {
      const refs = severalRefs(opts, refArg).map((part) => refOrFail(opts, part));
      const db = openStudy();
      let rows: WordRow[];
      if (opts.edition) {
        const bit = EDITION_BITS[opts.edition.toLowerCase()];
        if (!bit) fail(opts, `Unknown edition '${opts.edition}'. Options: ${Object.keys(EDITION_BITS).join(', ')}.`);
        const inEdition = db
          .prepare(
            `SELECT ${WORD_COLS} FROM study.words w
             WHERE w.verse_id BETWEEN ? AND ? AND (editions & ? != 0 OR lang IN ('H','A'))
             ORDER BY verse_id, word_num, part_num`,
          );
        rows = oncePerVerse(refs.map((ref) => inEdition.all(ref.start, ref.end, bit) as WordRow[]));
      } else {
        const usual = db
          .prepare(
            `SELECT ${WORD_COLS} FROM study.words w
             WHERE w.verse_id BETWEEN ? AND ? AND ${opts.variants ? '1=1' : 'is_default=1'}
             ORDER BY ${opts.variants ? 'verse_id, word_num, part_num' : IN_ORDER}`,
          );
        rows = oncePerVerse(refs.map((ref) => usual.all(ref.start, ref.end) as WordRow[]));
      }
      if (rows.length === 0) fail(opts, `No original-language text for '${refArg}'.`);
      const editionNames = (mask: number): string[] =>
        Object.entries(EDITION_BITS).filter(([, b]) => mask & b).map(([n]) => n);

      // Base-text rows for the selected stream, then reconstruct words.
      const streamRows = rows.filter((w) =>
        opts.edition
          ? w.lang === 'G'
            ? (w.editions & EDITION_BITS[opts.edition.toLowerCase()]!) !== 0
            : w.is_default === 1
          : w.is_default === 1,
      );
      const reconstructed = reconstructVerseTexts(streamRows);

      emit(
        opts,
        {
          edition: opts.edition ?? 'default',
          verses: reconstructed.map((v) => ({
            ref: formatVerseId(v.verseId),
            verse_id: v.verseId,
            text: v.text,
            ...(opts.variants
              ? {
                  variants: rows
                    .filter((r) => r.verse_id === v.verseId && !r.is_default)
                    .map((r) => ({ surface: r.surface, editions: editionNames(r.editions), type: r.text_type, gloss: r.gloss })),
                }
              : {}),
          })),
        },
        () => reconstructed.map((v) => `${formatVerseId(v.verseId)}  ${v.text}`).join('\n'),
      );
    });

  program
    .command('lemma')
    .description('Occurrences of a lemma or Strong\'s number. Examples: bible lemma H2617 --book Psalms · bible lemma ἀγάπη · bible lemma G0026 --count')
    .argument('<query>', "Strong's number (H2617, G26, H2617a) or an original-language lemma (חֶסֶד, ἀγάπη)")
    .option('-b, --book <scope>', "limit scope: book, range, 'ot', 'nt'")
    .option('--count', 'only counts')
    .option('-l, --limit <n>', 'max occurrences listed (default 50)', intOpt, 50)
    .option('--json', 'output JSON')
    .action((query: string, opts: { book?: string; count?: boolean; limit: number; json?: boolean }) => {
      const db = openStudy();
      const scope = scopeFilter(opts, opts.book);
      const st = strongsOf(db, query);
      let where: string;
      let args: unknown[];
      if (st) {
        ({ sql: where, args } = bySense(st.key, 'w'));
      } else {
        // lemma text: normalize the same way the pipeline did
        const norm = query.normalize('NFD').replace(/[֑-ׇ̀-ͯ᪰-᫿]/g, '').replace(/ς/g, 'σ').toLowerCase().normalize('NFC');
        where = '(w.lemma_norm = ? OR w.lemma = ?)';
        args = [norm, query];
      }
      where += ` AND w.is_default = 1 AND ${oncePerName('w')}`;

      const total = (db.prepare(`SELECT COUNT(*) n FROM study.words w WHERE ${where}${scope.sql}`).get(...args, ...scope.args) as { n: number }).n;
      if (total === 0) {
        const real = st ? isKnown(db, st) : db.prepare(`SELECT 1 FROM study.words w WHERE ${where} LIMIT 1`).get(...args) !== undefined;
        if (!real) fail(opts, `No occurrences of '${query}'. Check the Strong's number or lemma spelling (use 'bible word ${query}' for lexicon lookup).`);
        emitNone(opts, { query, ...(opts.book ? { scope: opts.book } : {}), forms: [], occurrences: [] }, `'${query}' isn't used ${opts.book ? `in ${opts.book}` : 'in the default Hebrew or Greek text'}.`);
        return;
      }
      const distinct = db
        .prepare(
          `SELECT w.strongs, w.lemma, COUNT(*) n FROM study.words w WHERE ${where}${scope.sql} GROUP BY w.strongs, w.lemma ORDER BY n DESC`,
        )
        .all(...args, ...scope.args) as Array<{ strongs: string; lemma: string; n: number }>;

      if (opts.count) {
        emit(opts, { query, total, forms: distinct }, () =>
          [`${total} occurrences`, ...distinct.map((d) => `  ${d.strongs ?? ''} ${d.lemma ?? ''}  ${d.n}`)].join('\n'),
        );
        return;
      }
      const rows = db
        .prepare(
          `SELECT ${WORD_COLS} FROM study.words w WHERE ${where}${scope.sql} ORDER BY verse_id, word_num LIMIT ?`,
        )
        .all(...args, ...scope.args, opts.limit + 1) as WordRow[];
      const truncated = rows.length > opts.limit;
      const half = db.prepare('SELECT surface, gloss FROM study.words WHERE verse_id = ? AND word_num = ? AND strongs = ? AND is_default = 1');
      const shown = (truncated ? rows.slice(0, opts.limit) : rows).map((w) => {
        // a name of two words is counted once, so it's shown whole
        const rest = /[ ־]/.test(w.lemma ?? '') ? (half.get(w.verse_id, w.word_num + 1, w.strongs) as { surface: string; gloss: string | null } | undefined) : undefined;
        return rest ? { ...w, surface: `${w.surface} ${rest.surface}`, gloss: joinHalves(w.gloss ?? '', rest.gloss ?? '') } : w;
      });
      emit(
        opts,
        {
          query,
          total,
          forms: distinct,
          truncated,
          hint: truncated ? 'More occurrences exist; use --limit, --count, or --book to narrow.' : undefined,
          occurrences: shown.map((w) => ({
            ref: formatVerseId(w.verse_id),
            verse_id: w.verse_id,
            surface: w.surface,
            strongs: w.strongs,
            gloss: w.gloss,
            morph: w.morph_raw,
          })),
        },
        () =>
          `${total} occurrences of ${query}` +
          (distinct.length > 1 ? ` (${distinct.map((d) => `${d.strongs}×${d.n}`).join(', ')})` : '') +
          '\n' +
          table(shown.map((w) => [formatVerseId(w.verse_id), w.surface, w.gloss ?? '', w.morph_raw ?? ''])) +
          (truncated ? '\n… truncated (raise --limit or add --book/--count)' : ''),
      );
    });

  program
    .command('word')
    .description("Word study: lexicon entries + usage stats. Examples: bible word H2617 · bible word agape · bible word 'lovingkindness'")
    .argument('<query>', "Strong's number, original-language lemma, or English word (reverse lookup)")
    .option('--json', 'output JSON')
    .action((query: string, opts: { json?: boolean }) => {
      const db = openStudy();
      const st = strongsOf(db, query);
      const usedIn = (key: string): number => {
        const w = bySense(key);
        return (db.prepare(`SELECT COUNT(*) n FROM study.words WHERE ${w.sql} AND is_default = 1 AND ${oncePerName()}`).get(...w.args) as { n: number }).n;
      };
      // every sense of a word is one result, unless a lettered number asks for only one of them
      const wordsOf = (rows: unknown[]): string[] => [...new Set((rows as Array<{ strongs: string }>).map((r) => plainKey(r.strongs)))];
      let found: string[] = [];

      if (st) {
        if (isKnown(db, st)) found = [st.key];
      } else {
        // try original-language lemma first, then English reverse lookup
        const norm = query.normalize('NFD').replace(/[֑-ׇ̀-ͯ]/g, '').replace(/ς/g, 'σ').toLowerCase().normalize('NFC');
        found = wordsOf(db.prepare('SELECT DISTINCT strongs FROM study.words WHERE (lemma_norm = ? OR lemma = ?) AND strongs IS NOT NULL').all(norm, query));
        if (found.length === 0) found = spelledLike(db, query);
        if (found.length === 0) {
          // English-gloss reverse lookup, restricted to the short-gloss column
          // (matching inside full definitions produces false hits).
          found = wordsOf(
            db
              .prepare(`SELECT strongs FROM study.lexicon_fts WHERE lexicon_fts MATCH ? AND lexicon_id IN ('bdb','tbesg')`)
              .all(`short_gloss:"${query.replace(/"/g, '')}"`),
          );
        }
        if (found.length === 0) {
          // A translation's own word ('lovingkindness'): the original words its verses share.
          found = wordsBehind(db, { sql: 'SELECT DISTINCT verse_id FROM verse_fts WHERE verse_fts MATCH ?', args: [`"${query.replace(/"/g, '')}"`] })
            .filter((w) => w.n >= w.of / 3)
            .map((w) => w.strongs);
        }
      }

      if (found.length === 0) fail(opts, `Nothing found for '${query}'. Try a Strong's number (H2617/G0026), a Greek/Hebrew lemma, or an English gloss word.`);
      const strongsKeys = found
        .map((k) => ({ k, n: usedIn(k) }))
        .sort((a, z) => z.n - a.n)
        .slice(0, 12)
        .map((x) => x.k);
      const listed = cut(found.length, strongsKeys.length, 'Only the 12 most used words are listed; look up a Strong\'s number for any other.');

      const entries = strongsKeys.map((key) => {
        // the lexicons file most words under the plain number and a few under each sense
        const lex = db
          .prepare(
            `SELECT lexicon_id, strongs, lemma, translit, pos, short_gloss, definition FROM study.lexicon_entries
             WHERE strongs_num = ? AND strongs GLOB ? ORDER BY lexicon_id, strongs`,
          )
          .all(Number(plainKey(key).slice(1)), `${key[0]}*`) as Array<Record<string, string>>;
        const ofSense = lex.filter((e) => e.strongs === key || e.strongs === plainKey(key));
        const f = bySense(key);
        const usage = db
          .prepare(
            `SELECT COUNT(*) total, COUNT(DISTINCT verse_id) verses FROM study.words WHERE ${f.sql} AND is_default = 1 AND ${oncePerName()}`,
          )
          .get(...f.args) as { total: number; verses: number };
        const topBooks = db
          .prepare(
            `SELECT CAST(verse_id/1000000 AS INT) book_num, COUNT(*) n FROM study.words
             WHERE ${f.sql} AND is_default = 1 AND ${oncePerName()} GROUP BY 1 ORDER BY n DESC LIMIT 5`,
          )
          .all(...f.args) as Array<{ book_num: number; n: number }>;
        const links = db
          .prepare('SELECT rel, target FROM study.lexicon_links WHERE strongs = ?')
          .all(key) as Array<{ rel: string; target: string }>;
        const senses = key === plainKey(key) ? sensesOf(db, key) : [];
        return { strongs: key, lexicon_entries: key === plainKey(key) ? lex : ofSense, usage, ...(senses.length ? { senses } : {}), top_books: topBooks, gloss_range: glossesOf(db, f).slice(0, 8), ...(hasLinks() ? counterpartField(db, key) : {}), links };
      });

      emit(opts, { query, ...(listed.truncated ? listed : {}), results: entries }, () =>
        entries
          .map((e) => {
            const head = e.lexicon_entries[0];
            const lines = [
              `${e.strongs}  ${head?.lemma ?? ''} ${head?.translit ? `(${head.translit})` : ''}  — ${head?.short_gloss ?? ''}`,
              `  occurrences: ${e.usage.total} in ${e.usage.verses} verses` +
                (e.top_books.length ? `  | top books: ${e.top_books.map((t) => `${byBookNum.get(t.book_num)?.name ?? t.book_num} (${t.n})`).join(', ')}` : ''),
              e.gloss_range.length > 1
                ? `  gloss range: ${e.gloss_range.map((g) => `${g.gloss.trim()} ×${g.n}`).join('; ')}`
                : '',
              e.senses ? `  senses: ${e.senses.map((x) => `${x.strongs} “${x.gloss ?? ''}” ×${x.n}`).join('; ')}` : '',
              counterpartText(e) ? `  ${counterpartText(e)}` : '',
              ...e.lexicon_entries.map((le) => `  [${le.lexicon_id}] ${le.definition?.split('\n').join('\n    ') ?? le.short_gloss ?? ''}`),
              e.links.length ? `  related: ${e.links.map((l) => `${l.rel} ${l.target}`).join('; ')}` : '',
            ].filter(Boolean);
            return lines.join('\n');
          })
          .join('\n\n') + cutLine(listed, "look up a Strong's number"),
      );
    });

  program
    .command('morph')
    .description('Full parse of every word in a verse. Example: bible morph "Gen 1:1"')
    .argument('<ref>', 'reference (single verse or short range)')
    .option('--json', 'output JSON')
    .action((refArg: string, opts: { json?: boolean }) => {
      const ref = refOrFail(opts, refArg);
      const db = openStudy();
      guardRangeSize(opts, db, ref.start, ref.end, 10, 'morph');
      const rows = db
        .prepare(`SELECT ${WORD_COLS} FROM study.words w WHERE verse_id BETWEEN ? AND ? AND is_default=1 ORDER BY ${IN_ORDER}`)
        .all(ref.start, ref.end) as WordRow[];
      if (rows.length === 0) fail(opts, `No morphology data for '${refArg}'.`);
      emit(
        opts,
        {
          words: rows.map((w) => ({
            ref: formatVerseId(w.verse_id),
            surface: w.surface,
            lemma: w.lemma,
            strongs: w.strongs,
            gloss: w.gloss,
            morph_raw: w.morph_raw,
            parse: {
              pos: w.pos, person: w.person, gender: w.gender, number: w.number_, case: w.gcase,
              tense: w.tense, voice: w.voice, mood: w.mood, stem: w.stem, state: w.state, degree: w.degree,
            },
          })),
        },
        () =>
          table(
            rows.map((w) => [
              formatVerseId(w.verse_id),
              w.surface,
              w.lemma ?? '',
              w.strongs ?? '',
              w.morph_raw ?? '',
              morphSummary(w),
              w.gloss ?? '',
            ]),
          ),
      );
    });

  program
    .command('grep-morph')
    .description('Search by grammatical form. Example: bible grep-morph --stem niphal --tense participle --book Isaiah')
    .option('--lang <l>', 'H (Hebrew), A (Aramaic), G (Greek)')
    .option('--pos <p>', 'verb, noun, adjective, pronoun, article, preposition, conjunction, particle, suffix, adverb')
    .option('--stem <s>', 'Hebrew binyan: qal, niphal, piel, pual, hiphil, hophal, hithpael, …')
    .option('--tense <t>', 'Greek: aorist, present, perfect…; Hebrew: perfect, imperfect, wayyiqtol, participle, …')
    .option('--voice <v>', 'Greek: active, middle, passive, middle-passive')
    .option('--mood <m>', 'Greek: indicative, subjunctive, optative, imperative, infinitive, participle')
    .option('--person <p>', '1, 2, 3')
    .option('--gender <g>', 'masculine, feminine, neuter, common')
    .option('--number <n>', 'singular, plural, dual')
    .option('--case <c>', 'Greek: nominative, genitive, dative, accusative, vocative')
    .option('--state <s>', 'Hebrew: absolute, construct, determined')
    .option('--morph <glob>', "raw morphology code GLOB, e.g. 'V-2A*' or 'HVqw*'")
    .option('-b, --book <scope>', "book / range / 'ot' / 'nt'")
    .option('--count', 'only counts (by lemma)')
    .option('-l, --limit <n>', 'max listed (default 50)', intOpt, 50)
    .option('--json', 'output JSON')
    .action((opts: Record<string, string> & { count?: boolean; limit: number; json?: boolean }) => {
      const db = openStudy();
      const conds: string[] = ['w.is_default = 1'];
      const args: unknown[] = [];
      const map: Array<[string, string]> = [
        ['lang', 'w.lang'], ['pos', 'w.pos'], ['stem', 'w.stem'], ['tense', 'w.tense'],
        ['voice', 'w.voice'], ['mood', 'w.mood'], ['person', 'w.person'], ['gender', 'w.gender'],
        ['number', 'w.number_'], ['case', 'w.gcase'], ['state', 'w.state'],
      ];
      for (const [opt, col] of map) {
        const v = opts[opt];
        if (v) {
          conds.push(`${col} = ?`);
          args.push(opt === 'lang' ? v.toUpperCase() : v.toLowerCase());
        }
      }
      if (opts.morph) {
        conds.push('w.morph_raw GLOB ?');
        args.push(opts.morph);
      }
      if (conds.length === 1 && !opts.book) {
        fail(opts, 'Give at least one filter (e.g. --stem niphal --tense participle) — see --help for options.');
      }
      const scope = scopeFilter(opts, opts.book);
      const where = conds.join(' AND ') + scope.sql;
      const total = (db.prepare(`SELECT COUNT(*) n FROM study.words w WHERE ${where}`).get(...args, ...scope.args) as { n: number }).n;
      if (total === 0) {
        // 'nifal' finds nothing because it's spelled 'niphal' here, which mustn't look like an answer about the text
        for (const [opt, col] of map) {
          const v = opts[opt];
          if (!v || db.prepare(`SELECT 1 FROM study.words w WHERE ${col} = ? LIMIT 1`).get(opt === 'lang' ? v.toUpperCase() : v.toLowerCase())) continue;
          const real = (db.prepare(`SELECT DISTINCT ${col} v FROM study.words w WHERE ${col} IS NOT NULL ORDER BY 1`).all() as Array<{ v: string }>).map((r) => r.v);
          fail(opts, `There's no --${opt} '${v}'. Options: ${real.join(', ')}.`);
        }
        emitNone(opts, { ...(opts.book ? { scope: opts.book } : {}), matches: [] }, `No word${opts.book ? ` in ${opts.book}` : ''} has all of those forms at once.`);
        return;
      }

      if (opts.count) {
        const byLemma = db
          .prepare(
            `SELECT w.strongs, w.lemma, COUNT(*) n FROM study.words w WHERE ${where} GROUP BY w.strongs ORDER BY n DESC`,
          )
          .all(...args, ...scope.args) as Array<{ strongs: string; lemma: string; n: number }>;
        const top = byLemma.slice(0, 40);
        const listed = cut(byLemma.length, top.length, 'Only the 40 most used words are listed; narrow with --book or another filter for the rest.');
        emit(opts, { total, different_words: byLemma.length, truncated: listed.truncated, hint: listed.hint, by_lemma: top }, () =>
          [`${total} matching words`, ...top.map((r) => `  ${r.strongs ?? '?'} ${r.lemma ?? ''}  ${r.n}`)].join('\n') + cutLine(listed, 'narrow the search'),
        );
        return;
      }
      const rows = db
        .prepare(`SELECT ${WORD_COLS} FROM study.words w WHERE ${where} ORDER BY verse_id, word_num LIMIT ?`)
        .all(...args, ...scope.args, opts.limit + 1) as WordRow[];
      const truncated = rows.length > opts.limit;
      const shown = truncated ? rows.slice(0, opts.limit) : rows;
      emit(
        opts,
        {
          total,
          truncated,
          hint: truncated ? 'More matches; use --count for aggregate or narrow with --book.' : undefined,
          matches: shown.map((w) => ({
            ref: formatVerseId(w.verse_id),
            surface: w.surface,
            lemma: w.lemma,
            strongs: w.strongs,
            morph: w.morph_raw,
            gloss: w.gloss,
          })),
        },
        () =>
          `${total} matches\n` +
          table(shown.map((w) => [formatVerseId(w.verse_id), w.surface, w.strongs ?? '', w.morph_raw ?? '', w.gloss ?? ''])) +
          (truncated ? '\n… truncated' : ''),
      );
    });
}
