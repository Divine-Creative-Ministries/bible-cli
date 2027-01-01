/**
 * What the clause data knows beyond the clauses (since data-v0.3.0): who a verb
 * or a pronoun is about when it doesn't say, and which Greek word the Septuagint
 * has for each Hebrew one. Both are MACULA's. Everything here is optional: check
 * hasLinks() first.
 */
import type Database from 'better-sqlite3';
import { formatVerseId } from './canon.js';
import { bySense, glossesOf, oncePerName } from './evidence.js';

/** Where a word is in the words table. */
export const placeOf = (w: { verse_id: number; word_num: number | null; part_num: number | null }): string => `${w.verse_id}:${w.word_num}:${w.part_num}`;

/** A word that says who a verb or a pronoun is about, and where it's written. */
export interface Named {
  surface: string;
  lemma: string | null;
  strongs: string | null;
  english: string | null;
  named_in: string;
}

interface ReferentRow {
  surface: string;
  lemma: string | null;
  strongs: string | null;
  english: string | null;
  at_verse_id: number;
}

export const named = (r: ReferentRow): Named => ({ surface: r.surface, lemma: r.lemma, strongs: r.strongs, english: r.english, named_in: formatVerseId(r.at_verse_id) });

/** "God (Genesis 9:12)" */
export const namedText = (n: Named): string => `${n.english ?? n.surface} (${n.named_in})`;

export const LINKS_NOTE =
  "MACULA's annotators made these links by reading, so they're an interpretation, and a group is sometimes named by one word of it: check them in context.";

/** Who the verbs and pronouns of a stretch are about, by the word's place. */
export function whoIn(db: Database.Database, start: number, end: number): Map<string, Named[]> {
  const out = new Map<string, Named[]>();
  for (const r of db
    .prepare(
      `SELECT DISTINCT verse_id, word_num, part_num, surface, lemma, strongs, english, at_verse_id FROM syntax.referents
       WHERE verse_id BETWEEN ? AND ? AND word_num IS NOT NULL ORDER BY at_verse_id, at_word_num`,
    )
    .iterate(start, end) as Iterable<ReferentRow & { verse_id: number; word_num: number; part_num: number }>) {
    const at = placeOf(r);
    out.set(at, [...(out.get(at) ?? []), named(r)]);
  }
  return out;
}

export const greekKey = (num: number): string => `G${String(num).padStart(4, '0')}`;

/** The Septuagint's word for each Hebrew one in a stretch, by the word's place. */
export function greekIn(db: Database.Database, start: number, end: number): Map<string, { greek: string; strongs: string | null }> {
  const out = new Map<string, { greek: string; strongs: string | null }>();
  for (const r of db
    .prepare('SELECT verse_id, word_num, part_num, greek, greek_num FROM syntax.septuagint WHERE verse_id BETWEEN ? AND ? AND word_num IS NOT NULL')
    .iterate(start, end) as Iterable<{ verse_id: number; word_num: number; part_num: number; greek: string; greek_num: number | null }>) {
    out.set(placeOf(r), { greek: r.greek, strongs: r.greek_num === null ? null : greekKey(r.greek_num) });
  }
  return out;
}

const IN_BOTH = `study.words w JOIN syntax.septuagint s ON s.verse_id = w.verse_id AND s.word_num = w.word_num AND s.part_num = w.part_num`;

export interface Counterpart {
  strongs: string;
  lemma: string | null;
  gloss: string | null;
  n: number;
}

export interface Counterparts {
  /** how many of its uses have a word on the other side */
  matched: number;
  of?: number;
  different_words: number;
  words: Counterpart[];
  /** uses whose Greek is a form the source gives no Strong's number, which can still be one of the words above */
  without_number?: { n: number; forms: Array<{ greek: string; n: number }> };
}

/** For a Hebrew word the Greek ones that translate it, and for a Greek word the Hebrew ones it translates. */
export function counterparts(db: Database.Database, key: string, most = 6): Counterparts | undefined {
  const word = bySense(key, 'w');
  const hebrew = key.startsWith('H');
  const rows = (
    hebrew
      ? db.prepare(`SELECT s.greek_num num, COUNT(*) n FROM ${IN_BOTH} WHERE ${word.sql} AND w.is_default = 1 GROUP BY 1 ORDER BY n DESC, num`).all(...word.args)
      : db
          .prepare(`SELECT w.strongs_num num, COUNT(*) n FROM syntax.septuagint s JOIN study.words w ON s.verse_id = w.verse_id AND s.word_num = w.word_num AND s.part_num = w.part_num
                    WHERE s.greek_num = ? AND w.is_default = 1 AND ${oncePerName('w')} GROUP BY 1 ORDER BY n DESC, num`)
          .all(Number(key.slice(1, 5)))
  ) as Array<{ num: number | null; n: number }>;
  if (rows.length === 0) return undefined;
  const numbered = rows.filter((r): r is { num: number; n: number } => r.num !== null);
  const loose = rows.find((r) => r.num === null)?.n ?? 0;
  const forms = loose
    ? (db
        .prepare(`SELECT s.greek, COUNT(*) n FROM ${IN_BOTH} WHERE ${word.sql} AND w.is_default = 1 AND s.greek_num IS NULL GROUP BY 1 ORDER BY n DESC, 1 LIMIT 6`)
        .all(...word.args) as Array<{ greek: string; n: number }>)
    : [];
  return {
    matched: rows.reduce((s, r) => s + r.n, 0),
    ...(hebrew ? { of: (db.prepare(`SELECT COUNT(*) n FROM study.words w WHERE ${word.sql} AND w.is_default = 1`).get(...word.args) as { n: number }).n } : {}),
    different_words: numbered.length,
    words: numbered.slice(0, most).map(({ num, n }) => describe(db, `${hebrew ? 'G' : 'H'}${String(num).padStart(4, '0')}`, n)),
    ...(loose ? { without_number: { n: loose, forms } } : {}),
  };
}

function describe(db: Database.Database, strongs: string, n: number): Counterpart {
  const w = bySense(strongs);
  const used = db.prepare(`SELECT lemma FROM study.words WHERE ${w.sql} AND is_default = 1 GROUP BY lemma ORDER BY COUNT(*) DESC LIMIT 1`).get(...w.args) as { lemma: string | null } | undefined;
  const filed = db.prepare('SELECT lemma, short_gloss FROM study.lexicon_entries WHERE strongs_num = ? AND strongs GLOB ? AND lemma IS NOT NULL LIMIT 1').get(Number(strongs.slice(1)), `${strongs[0]}*`) as
    | { lemma: string; short_gloss: string | null }
    | undefined;
  return { strongs, lemma: used?.lemma ?? filed?.lemma ?? null, gloss: glossesOf(db, w)[0]?.gloss ?? filed?.short_gloss ?? null, n };
}

/** The field a word's counterparts go under, which says which way round they are. */
export function counterpartField(db: Database.Database, key: string): { in_the_septuagint?: Counterparts; hebrew_it_translates?: Counterparts } {
  const found = counterparts(db, key);
  if (!found) return {};
  return key.startsWith('H') ? { in_the_septuagint: found } : { hebrew_it_translates: found };
}

export function counterpartText(f: { in_the_septuagint?: Counterparts; hebrew_it_translates?: Counterparts }): string {
  const c = f.in_the_septuagint ?? f.hebrew_it_translates;
  if (!c) return '';
  const words = c.words.map((w) => `${w.strongs} ${w.lemma ?? ''} “${w.gloss ?? ''}” ×${w.n}`);
  const more = c.different_words - c.words.length;
  return `${f.in_the_septuagint ? 'in the Septuagint' : 'in the Septuagint it translates'}: ${words.join('; ')}${more > 0 ? ` (and ${more} more)` : ''}${c.without_number ? `; ${c.without_number.n} in forms with no number: ${c.without_number.forms.map((w) => w.greek).join(', ')}` : ''}`;
}

/**
 * The other testament's words for a passage's own. For Hebrew they're the very
 * words the Septuagint has there; a Greek word brings the Hebrew ones it stands
 * for at least one time in six. Each comes with the word it's for, so two words
 * for the same thing count once.
 */
export function acrossLanguages(db: Database.Database, start: number, end: number, keys: string[]): Array<{ strongs: string; for: string }> {
  if (start < 40_000_000) {
    const wanted = new Set(keys);
    const rows = db
      .prepare(`SELECT DISTINCT w.strongs, s.greek_num num FROM ${IN_BOTH} WHERE w.verse_id BETWEEN ? AND ? AND w.is_default = 1 AND s.greek_num IS NOT NULL`)
      .all(start, end) as Array<{ strongs: string; num: number }>;
    return rows.filter((r) => wanted.has(r.strongs)).map((r) => ({ strongs: greekKey(r.num), for: r.strongs }));
  }
  return keys.flatMap((key) => {
    const c = counterparts(db, key, 4);
    return (c?.words ?? []).filter((w) => w.n >= 3 && w.n >= c!.matched / 6).map((w) => ({ strongs: w.strongs, for: key }));
  });
}
