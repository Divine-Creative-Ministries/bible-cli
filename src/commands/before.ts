import type { Command } from 'commander';
import type Database from 'better-sqlite3';
import { formatRange } from '@divine-creative-ministries/bible-core/format';
import { formatVerseId } from '../canon.js';
import { DataError, hasLinks, openLxx, openStudy } from '../db/index.js';
import { comingTogether, earlierMentions, pick, type Found, type Mention, type TellingWord } from '../earlier.js';
import { bySense, chanceWithin, cut, cutLine, glossesOf, IS_CONTENT, IS_NAME, IS_WORD, oncePerName, PART_OF_A_NAME, plainKey, standingWords } from '../evidence.js';
import { acrossLanguages, counterparts } from '../links.js';
import { emit, fail, table } from '../output.js';
import { WAIT } from '../wait.js';
import { quotationsOf } from './discover.js';
import { DEFAULT_TRANSLATION, intOpt, refOrFail, resolveTranslations, versesFor } from './read.js';

/** How many verses can have a word and it still say something about the ones that do. */
const NOT_EVERYWHERE = 400;
/** The same for how often a word has been heard, where it only has to be worth knowing. */
const WORTH_COUNTING = 1000;
/** About a chapter. More than that shares telling words with everything. */
const MOST_VERSES = 90;
const FEWEST_VOTES = 5;
const MOST_TEXT = 500;
const MOST_WORDS = 8;
const MOST_PLACES = 60;
const noteOn = (links: boolean): string =>
  `These are places to look, found by wording${links ? ", by words and by readers' votes" : ' and by words'}. Earlier means earlier in the order an English Bible has its books: what a reader has heard by now. It isn't the order they were written in, so it doesn't show that this writer knew that passage. Read each one in its chapter before leaning on it.`;

/** The passage's telling words, with the earlier verses that have them. */
function tellingWords(db: Database.Database, start: number, end: number, before: number): TellingWord[] {
  const own = db
    .prepare(
      `SELECT CASE WHEN lang = 'G' THEN 'G' ELSE 'H' END || printf('%04d', strongs_num) strongs, MAX(${IS_NAME}) name FROM study.words
       WHERE verse_id BETWEEN ? AND ? AND is_default = 1 AND strongs_num IS NOT NULL AND ${IS_WORD} AND ${IS_CONTENT} GROUP BY 1`,
    )
    .all(start, end) as Array<{ strongs: string; name: number }>;
  const versesWith = (key: string): number[] => {
    const w = bySense(key);
    return (db.prepare(`SELECT DISTINCT verse_id FROM study.words WHERE ${w.sql} AND is_default = 1`).all(...w.args) as Array<{ verse_id: number }>).map((r) => r.verse_id);
  };
  // a passage in Greek has the Old Testament behind it as well, in the Hebrew words the Septuagint puts its own for
  const hebrew = new Map<string, string[]>();
  if (start >= 40_000_000 && hasLinks()) {
    for (const x of acrossLanguages(db, start, end, own.map((w) => w.strongs))) hebrew.set(x.for, [...(hebrew.get(x.for) ?? []), plainKey(x.strongs)]);
  }
  const { ot, nt } = db.prepare('SELECT SUM(verse_id < 40000000) ot, SUM(verse_id >= 40000000) nt FROM verses').get() as { ot: number; nt: number };
  return own.flatMap(({ strongs, name }) => {
    const uses = [versesWith(strongs), ...(hebrew.get(strongs) ?? []).map(versesWith)].filter((v) => v.length <= NOT_EVERYWHERE);
    const verses = [...new Set(uses.flat())];
    if (verses.length === 0) return [];
    return [{ strongs, name: name === 1, used: verses.length, of: start < 40_000_000 ? ot : ot + nt, verses: verses.filter((v) => v < before) }];
  });
}

function wordingBefore(db: Database.Database, start: number, end: number, before: number): Found['wording'] {
  const rows = db
    .prepare(
      `SELECT corpus, a_start start, a_end end, tier, run_len words, shared_lemmas shared, n_verses FROM study.text_parallels
       WHERE b_end >= ? AND b_start <= ? AND a_end < ?`,
    )
    .all(start, end, before) as Array<Found['wording'][number] & { corpus: string; n_verses: number }>;
  const within = rows.filter((r) => r.n_verses > 1 || !chanceWithin(db, r.corpus, r.shared));
  if (start < 40_000_000) return within;
  try {
    openLxx();
  } catch (e) {
    if (e instanceof DataError) return within; // the Septuagint is an optional download
    throw e;
  }
  const quoted = quotationsOf(db, start, end, ['quotation', 'allusion', 'echo']).filter((q) => !q.weak && q.spine_ot_verse_id);
  return [...within, ...quoted.map((q) => ({ start: q.spine_ot_verse_id!, end: q.spine_ot_verse_id!, tier: q.tier, words: q.run_len, shared: q.shared_text }))];
}

/** Readers' links to earlier places, whichever end they were made from. */
const readersBefore = (db: Database.Database, start: number, end: number, before: number): Found['readers'] =>
  db
    .prepare(
      `SELECT to_verse_start start, to_verse_end end, MAX(votes) votes FROM cross_refs WHERE from_verse_id BETWEEN ? AND ? AND to_verse_end < ? AND votes >= ${FEWEST_VOTES} GROUP BY 1, 2
       UNION ALL
       SELECT from_verse_id, from_verse_id, MAX(votes) FROM cross_refs WHERE to_verse_start BETWEEN ? AND ? AND from_verse_id < ? AND votes >= ${FEWEST_VOTES} GROUP BY 1`,
    )
    .all(start, end, before, start, end, before) as Found['readers'];

interface WordSoFar {
  strongs: string;
  lemma: string | null;
  gloss: string | null;
  here: number;
  /** verses that have had it by now */
  before: number;
  first?: string;
  latest?: string;
  in_the_old_testament?: { strongs: string; lemma: string | null; gloss: string | null; verses: number; first: string };
}

const soFar = (db: Database.Database, find: { sql: string; args: unknown[] }, before: number): { n: number; first: number | null; latest: number | null } =>
  db.prepare(`SELECT COUNT(DISTINCT verse_id) n, MIN(verse_id) first, MAX(verse_id) latest FROM study.words WHERE ${find.sql} AND is_default = 1 AND verse_id < ?`).get(...find.args, before) as {
    n: number;
    first: number | null;
    latest: number | null;
  };

/** The words the passage leans on, and how much of each has been heard by now. */
function wordsSoFar(db: Database.Database, start: number, end: number, before: number, most: number): WordSoFar[] {
  const out: WordSoFar[] = [];
  for (const w of standingWords(db, start, end, { names: false }).get(0) ?? []) {
    if (out.length === most) break;
    const key = plainKey(w.strongs);
    const had = soFar(db, bySense(key), before);
    if (had.n > WORTH_COUNTING) continue;
    // the Hebrew word it stands for, where there's one that it mostly does
    const greek = start >= 40_000_000 && hasLinks() ? counterparts(db, key, 1) : undefined;
    const behind = greek?.words[0] && greek.words[0].n >= 3 && greek.words[0].n >= greek.matched / 3 ? greek.words[0] : undefined;
    const old = behind && soFar(db, bySense(behind.strongs), 40_000_000);
    out.push({
      strongs: w.strongs,
      lemma: w.lemma,
      gloss: w.gloss,
      here: w.here,
      before: had.n,
      ...(had.n ? { first: formatVerseId(had.first!), latest: formatVerseId(had.latest!) } : {}),
      ...(old?.n ? { in_the_old_testament: { strongs: behind!.strongs, lemma: behind!.lemma, gloss: behind!.gloss, verses: old.n, first: formatVerseId(old.first!) } } : {}),
    });
  }
  return out;
}

interface NameSoFar {
  name: string;
  kind: string;
  before: number;
  first?: string;
}

function namesSoFar(db: Database.Database, start: number, end: number, before: number, most: number): NameSoFar[] {
  const ordinary = PART_OF_A_NAME.map((k) => `'${k}'`).join(',');
  return (
    db
      .prepare(
        `WITH here AS (
           SELECT n.name_id, n.display_name, n.kind, COUNT(*) n, MIN(w.verse_id) at FROM study.words w
           JOIN study.name_strongs ns ON ns.strongs = w.strongs JOIN study.names n ON n.name_id = ns.name_id
           WHERE w.verse_id BETWEEN ? AND ? AND w.is_default = 1 AND w.strongs NOT IN (${ordinary}) AND n.kind IN ('person', 'place') AND ${oncePerName('w')} GROUP BY n.name_id)
         SELECT here.display_name name, here.kind, COUNT(DISTINCT w.verse_id) before, MIN(w.verse_id) first
         FROM here JOIN study.name_strongs ns ON ns.name_id = here.name_id AND ns.strongs NOT IN (${ordinary})
         LEFT JOIN study.words w ON w.strongs = ns.strongs AND w.strongs_num = CAST(substr(ns.strongs, 2, 4) AS INT) AND w.is_default = 1 AND w.verse_id < ?
         GROUP BY here.name_id ORDER BY here.n DESC, here.at LIMIT ?`,
      )
      .all(start, end, before, most) as Array<{ name: string; kind: string; before: number; first: number | null }>
  ).map(({ first, ...n }) => ({ ...n, name: n.name.replace(/_/g, ' '), ...(first ? { first: formatVerseId(first) } : {}) }));
}

export function registerBeforeCommand(program: Command): void {
  program
    .command('before')
    .description(
      "What a reader has already heard on the way to a passage, in reading order: earlier places with its wording, its telling words together, or a link readers made, and where its words and names came up first. Example: bible before 'Jonah 4'",
    )
    .argument('<ref>', 'reference (a verse, a passage or a chapter)')
    .option('-t, --translation <id>', `translation for the text (default ${DEFAULT_TRANSLATION})`)
    .option('-l, --limit <n>', 'most places listed (default 14)', intOpt, 14)
    .option(...WAIT)
    .option('--json', 'output JSON')
    .action((refArg: string, opts: { translation?: string; limit: number; wait?: boolean; json?: boolean }) => {
      const ref = refOrFail(opts, refArg);
      const db = openStudy();
      const at = formatRange(ref.start, ref.end);
      const { n } = db.prepare('SELECT COUNT(*) n FROM verses WHERE verse_id BETWEEN ? AND ?').get(ref.start, ref.end) as { n: number };
      if (n === 0) fail(opts, `No verses found for '${at}'.`);
      if (n > MOST_VERSES) fail(opts, `${at} is ${n} verses. Ask about a chapter, or a passage in one: longer than that shares its words with everything.`);
      const tr = resolveTranslations(opts, opts.translation)[0]!;
      // the rest of its own chapter is the passage's setting, to be read whole and not looked up
      const before = Math.floor(ref.start / 1000) * 1000;

      const readers = readersBefore(db, ref.start, ref.end, before);
      const telling = tellingWords(db, ref.start, ref.end, before);
      const all = earlierMentions({
        together: comingTogether(telling, MOST_PLACES),
        wording: wordingBefore(db, ref.start, ref.end, before),
        readers: opts.wait ? [] : readers,
      });
      const picked = pick(all, opts.limit);
      const listed = cut(all.length, picked.length, 'These are the best supported; raise --limit for the rest.');
      // each word goes by what it means here, and not by what it mostly means
      const say = (key: string): { strongs: string; lemma: string | null; gloss: string | null } => {
        const w = bySense(key);
        const { lemma } = db.prepare(`SELECT lemma FROM study.words WHERE ${w.sql} AND is_default = 1 AND verse_id BETWEEN ? AND ? LIMIT 1`).get(...w.args, ref.start, ref.end) as { lemma: string | null };
        return { strongs: key, lemma, gloss: glossesOf(db, { sql: `${w.sql} AND verse_id BETWEEN ? AND ?`, args: [...w.args, ref.start, ref.end] })[0]?.gloss ?? null };
      };
      const textOf = (m: Mention): string => {
        const text = m.verses.flatMap((id, i) => [...(i > 0 && id > m.verses[i - 1]! + 1 ? ['…'] : []), ...versesFor(tr, id, id).map((v) => v.text.trim())]).join(' ');
        return text.length > MOST_TEXT ? `${text.slice(0, MOST_TEXT - 1)}…` : text;
      };
      const words = wordsSoFar(db, ref.start, ref.end, before, 10);
      const names = namesSoFar(db, ref.start, ref.end, before, 8);
      const places = picked.map((m) => ({
        ref: formatRange(m.start, m.end),
        text: textOf(m),
        ...(m.wording ? { same_wording: m.wording } : {}),
        ...(m.words.length ? { same_words: m.words.slice(0, MOST_WORDS).map(say) } : {}),
        ...(m.votes ? { reader_votes: m.votes } : {}),
      }));

      emit(
        opts,
        { ref: at, note: noteOn(!opts.wait), ...listed, earlier: places, ...(opts.wait ? { links_waiting: readers.length } : {}), words, names },
        () => {
          const why = (p: (typeof places)[number]): string =>
            [
              p.same_wording ? `${p.same_wording.tier}, ${p.same_wording.words} words: “${p.same_wording.shared}”` : '',
              p.same_words ? `shares ${p.same_words.map((w) => `${w.lemma ?? w.strongs} “${w.gloss ?? ''}”`).join(', ')}` : '',
              p.reader_votes ? `linked by readers (${p.reader_votes} votes)` : '',
            ]
              .filter(Boolean)
              .join('; ');
          return [
            places.length ? `Heard before ${at}, in reading order:\n\n${places.map((p) => `${p.ref}  ${why(p)}\n    ${p.text}`).join('\n')}${cutLine(listed)}` : `Nothing earlier is tied to ${at} by its wording${opts.wait ? ' or its words' : ", its words or readers' votes"}.`,
            opts.wait && readers.length ? `${readers.length} link${readers.length === 1 ? '' : 's'} readers made to earlier places wait. Write down what you see first, then ask again without --wait.` : '',
            words.length
              ? `its words so far (verses):\n${table(words.map((w) => [`  ${w.strongs}`, w.lemma ?? '', w.gloss ?? '', w.before ? `${w.before} before, first ${w.first}, latest ${w.latest}` : 'not before this', w.in_the_old_testament ? `in Hebrew ${w.in_the_old_testament.lemma ?? ''} ${w.in_the_old_testament.verses}, first ${w.in_the_old_testament.first}` : '']))}`
              : '',
            names.length ? `its names so far (verses):\n${table(names.map((x) => [`  ${x.name}`, x.kind, x.before ? `${x.before} before, first ${x.first}` : 'not before this']))}` : '',
            noteOn(!opts.wait),
          ]
            .filter(Boolean)
            .join('\n\n');
        },
      );
    });
}
