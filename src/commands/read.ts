import { Command, InvalidArgumentError } from 'commander';
import { byBookNum, formatVerseId, splitVerseId } from '../canon.js';
import { hasUserDb, openCore, verseTextsSource } from '../db/index.js';
import { emit, fail, table } from '../output.js';
import { parseRef, parseScope, RefError } from '../refparse/index.js';
import { eachRef } from '../refs.js';
import { paragraphsAround } from '../scene.js';

export const DEFAULT_TRANSLATION = (process.env.BIBLE_TRANSLATION ?? 'BSB').trim().toUpperCase();

/** Commander parser: positive integer option values only. */
export function intOpt(value: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new InvalidArgumentError('expected a non-negative integer');
  return n;
}

interface VerseText {
  verse_id: number;
  translation_id: string;
  text: string;
  bridge_end: number | null;
}

/** "Genesis 15:6; Psalm 106:31": every part of it is a passage. */
function isSeveral(refs: string): boolean {
  const parts = eachRef(refs);
  try {
    parts.forEach(parseRef);
  } catch {
    return false;
  }
  return parts.length > 1;
}

export function refOrFail(opts: { json?: boolean }, ref: string): ReturnType<typeof parseRef> {
  let parsed: ReturnType<typeof parseRef>;
  try {
    parsed = parseRef(ref);
  } catch (e) {
    if (e instanceof RefError) {
      if (isSeveral(ref)) fail(opts, `That's several passages, and this takes one at a time. passage, read, original and interlinear take several.`);
      fail(opts, e.message, { suggestions: e.suggestions });
    }
    throw e;
  }
  // Validate explicit verse endpoints against the spine (sentinel 0/999
  // endpoints from chapter/book forms are internal and skipped).
  try {
    const db = openCore();
    const exists = db.prepare('SELECT 1 FROM verses WHERE verse_id = ?');
    // Explicit 'end' resolves to the chapter's real last verse.
    if (parsed.explicitEnd) {
      for (const key of ['start', 'end'] as const) {
        if (parsed[key] % 1000 === 999) {
          const max = db
            .prepare('SELECT MAX(verse_id) m FROM verses WHERE verse_id BETWEEN ? AND ?')
            .get(parsed[key] - 999, parsed[key]) as { m: number | null };
          if (max.m) parsed[key] = max.m;
        }
      }
    }
    for (const id of parsed.kind === 'verse' ? [parsed.start] : parsed.kind === 'range' ? [parsed.start, parsed.end] : []) {
      const v = id % 1000;
      if (v === 999) continue;
      if (v === 0 && !parsed.explicitTitle) continue;
      if (v === 0 && parsed.explicitTitle) {
        if (!exists.get(id)) {
          fail(opts, `${parsed.book.name} ${Math.floor((id % 1_000_000) / 1_000)} has no superscription (titles exist mainly in Psalms).`);
        }
        continue;
      }
      if (!exists.get(id)) {
        const { bookNum, chapter } = { bookNum: Math.floor(id / 1_000_000), chapter: Math.floor((id % 1_000_000) / 1_000) };
        const max = (db.prepare('SELECT MAX(verse_id % 1000) m FROM verses WHERE book_num = ? AND chapter = ?').get(bookNum, chapter) as { m: number | null }).m;
        fail(
          opts,
          max
            ? `${parsed.book.name} ${chapter} has ${max} verses; verse ${v} does not exist.`
            : `${parsed.book.name} has no chapter ${chapter}.`,
        );
      }
    }
  } catch (e) {
    // No local database yet: skip existence validation, let the command's own
    // db access produce the helpful download message. Anything else is real.
    if (!(e instanceof Error && e.constructor.name === 'DataError')) throw e;
  }
  return parsed;
}

export function knownTranslations(): string[] {
  const sql = hasUserDb()
    ? 'SELECT translation_id FROM translations UNION SELECT translation_id FROM user.translations ORDER BY translation_id'
    : 'SELECT translation_id FROM translations ORDER BY translation_id';
  return (openCore().prepare(sql).all() as Array<{ translation_id: string }>).map((r) => r.translation_id);
}

/** Translation ids that live in the imported bible-user.db (empty set if none). */
export function userTranslations(): Set<string> {
  if (!hasUserDb()) return new Set();
  return new Set(
    (openCore().prepare('SELECT translation_id FROM user.translations').all() as Array<{ translation_id: string }>).map((r) => r.translation_id),
  );
}

/** FTS table holding a given translation ('verse_fts' vs the user db's). */
export function ftsTableFor(translation: string, stem = false): string {
  const base = stem ? 'verse_fts_stem' : 'verse_fts';
  return userTranslations().has(translation) ? `user.${base}` : base;
}

export function resolveTranslations(opts: { json?: boolean }, spec: string | undefined): string[] {
  const known = knownTranslations();
  if (!spec) {
    if (!known.includes(DEFAULT_TRANSLATION)) {
      fail(opts, `BIBLE_TRANSLATION='${DEFAULT_TRANSLATION}' is not available. Available: ${known.join(', ')}.`);
    }
    return [DEFAULT_TRANSLATION];
  }
  if (spec.toLowerCase() === 'all') return known;
  const ids = spec.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  for (const id of ids) {
    if (!known.includes(id)) {
      fail(opts, `Unknown translation '${id}'. Available: ${known.join(', ')} (or 'all').`);
    }
  }
  return ids;
}

export function versesFor(translation: string, start: number, end: number): VerseText[] {
  const db = openCore();
  return db
    .prepare(
      `SELECT verse_id, translation_id, text, bridge_end FROM ${verseTextsSource()}
       WHERE translation_id = ? AND (verse_id BETWEEN ? AND ?
         OR (bridge_end IS NOT NULL AND verse_id < ? AND bridge_end >= ?))
       ORDER BY verse_id`,
    )
    .all(translation, start, end, start, start) as VerseText[];
}

/** How many passages, and verses of several passages, come in one answer. */
const MOST_PASSAGES = 60;
const MOST_AT_ONCE = 600;

/** "Exodus 32:7-14; Jonah 3" as its passages. One by itself is left as it was written. */
export function severalRefs(opts: { json?: boolean }, refs: string): string[] {
  const parts = eachRef(refs);
  if (parts.length > MOST_PASSAGES) fail(opts, `That's ${parts.length} passages. Ask for ${MOST_PASSAGES} or fewer at once.`);
  return parts.length > 1 ? [...new Set(parts)] : [refs];
}

/** The chapters some of whose verses were asked for, the way read takes them. */
function partsOfChapters(refs: Array<ReturnType<typeof parseRef>>): string {
  const chapters = refs.filter((r) => r.kind === 'verse' || r.kind === 'range').flatMap((r) => [r.start, r.end]).map((id) => {
    const { bookNum, chapter } = splitVerseId(id);
    const book = byBookNum.get(bookNum)!;
    return book.chapters === 1 ? book.name : `${book.name} ${chapter}`;
  });
  return [...new Set(chapters)].slice(0, 8).join('; ');
}

const shortRef = (verseId: number): string => {
  const { chapter, verse } = splitVerseId(verseId);
  return verse === 0 ? `${chapter}:t` : `${chapter}:${verse}`;
};

export function registerReadCommands(program: Command): void {
  program
    .command('passage')
    .description('Read a passage, or several. Examples: bible passage "John 3:16-18" · bible passage "Exodus 32:7-14; Jonah 3" · bible passage "Psalm 23" -t BSB · bible passage "Gen 1:1" --context 2')
    .argument('<ref>', 'reference, e.g. "John 3:16-18", "jn 3 16", "Psalm 23", "Gen 1-3", or several: "Ruth 1:8, 2:20; Genesis 24:27"')
    .option('-t, --translation <ids>', `translation(s), comma-separated or 'all' (default ${DEFAULT_TRANSLATION})`)
    .option('-c, --context <n>', 'include N verses of surrounding context', intOpt)
    .option('--json', 'output JSON')
    .action((refArg: string, opts: { translation?: string; context?: number; json?: boolean }) => {
      const parts = severalRefs(opts, refArg);
      const refs = parts.map((part) => refOrFail(opts, part));
      const translations = resolveTranslations(opts, opts.translation);
      const ranges = refs.map((ref): { start: number; end: number } => {
        let { start, end } = ref;
        if (!opts.context || ref.kind === 'book') return { start, end };
        // Walk the spine, not verse-id arithmetic — context crosses chapters.
        const db = openCore();
        const before = db
          .prepare('SELECT MIN(verse_id) v FROM (SELECT verse_id FROM verses WHERE verse_id < ? AND book_num = ? ORDER BY verse_id DESC LIMIT ?)')
          .get(start, ref.book.bookNum, opts.context) as { v: number | null };
        const after = db
          .prepare('SELECT MAX(verse_id) v FROM (SELECT verse_id FROM verses WHERE verse_id > ? AND book_num = ? ORDER BY verse_id LIMIT ?)')
          .get(end, ref.book.bookNum, opts.context) as { v: number | null };
        if (before.v !== null) start = before.v;
        if (after.v !== null) end = after.v;
        return { start, end };
      });
      // each verse once, in the order it was asked for
      const versesIn = (t: string): VerseText[] => [...new Map(ranges.flatMap(({ start, end }) => versesFor(t, start, end)).map((v) => [v.verse_id, v])).values()];
      const found = translations.map((t) => ({ translation: t, verses: versesIn(t) }));
      const most = Math.max(...found.map((f) => f.verses.length));
      if (parts.length > 1 && most > MOST_AT_ONCE) fail(opts, `That's ${most} verses. Ask for ${MOST_AT_ONCE} or fewer at once, or use read, which gives whole books a part at a time.`);
      const result = found.map((f) => ({
        translation: f.translation,
        verses: f.verses.map((v) => ({
          ref: formatVerseId(v.verse_id),
          verse_id: v.verse_id,
          text: v.text,
          ...(v.bridge_end ? { bridged_through: formatVerseId(v.bridge_end) } : {}),
        })),
      }));
      if (result.every((r) => r.verses.length === 0)) {
        fail(opts, `No text found for '${refArg}'. The verse may not exist in ${translations.join('/')}.`);
      }
      const partly = partsOfChapters(refs);
      const paragraph = partly && refs.length <= 8 ? paragraphsAround(refs.filter((r) => r.kind === 'verse' || r.kind === 'range')) : undefined;
      const name = refs.map((ref) => formatVerseId(ref.start) + (ref.end !== ref.start ? ` – ${formatVerseId(ref.end)}` : '')).join('; ');
      emit(opts, { ref: name, ...(partly ? { whole: `For what a verse means, read its whole chapter: read "${partly}"` } : {}), ...(paragraph ? { paragraph } : {}), passages: result }, () =>
        result
          .map((r) => {
            let book = -1;
            return r.verses
              .flatMap((v) => {
                const { bookNum } = splitVerseId(v.verse_id);
                const line = `  ${shortRef(v.verse_id)}  ${v.text}`;
                if (bookNum === book) return [line];
                book = bookNum;
                return [`[${r.translation}] ${byBookNum.get(bookNum)!.name}`, line];
              })
              .join('\n');
          })
          .join('\n\n'),
      );
    });

  program
    .command('search')
    .description('Full-text search. Examples: bible search "living water" · bible search "covenant" --book Genesis --count · bible search "mercy endures" -t KJV --stem')
    .argument('<query>', 'words or "quoted phrase"; supports FTS5 syntax (AND, OR, NOT, NEAR)')
    .option('-t, --translation <ids>', `translation(s) (default ${DEFAULT_TRANSLATION})`)
    .option('-b, --book <scope>', "limit to book/range/testament: 'Isaiah', 'Gen-Deu', 'ot', 'nt'")
    .option('--phrase', 'treat the query as an exact phrase')
    .option('--stem', 'stemmed search (matches loved/loving/loves for love)')
    .option('--count', 'print only the match count')
    .option('-l, --limit <n>', 'max results (default 20)', intOpt, 20)
    .option('--json', 'output JSON')
    .action(
      (
        query: string,
        opts: {
          translation?: string;
          book?: string;
          phrase?: boolean;
          stem?: boolean;
          count?: boolean;
          limit: number;
          json?: boolean;
        },
      ) => {
        const db = openCore();
        const translations = resolveTranslations(opts, opts.translation);
        // Imported translations live in a second FTS index (user db); search
        // whichever side(s) the selected translations belong to and merge.
        const userSet = userTranslations();
        // Note: FTS5's MATCH/snippet() take the BARE table name even when the
        // FROM clause is schema-qualified (user.verse_fts).
        const bare = opts.stem ? 'verse_fts_stem' : 'verse_fts';
        const sides = [
          { table: bare, bare, trs: translations.filter((t) => !userSet.has(t)) },
          { table: `user.${bare}`, bare, trs: translations.filter((t) => userSet.has(t)) },
        ].filter((s) => s.trs.length > 0);
        // Plain word queries get each token quoted so apostrophes/hyphens
        // (God's, Baal-zebub) don't trip FTS5 syntax; explicit operators pass
        // through. Source texts use typographic apostrophes (U+2019), so
        // normalize ASCII ' to match the index.
        const q = query.replace(/'/g, '’');
        const hasOperators = /["*()^]|\b(AND|OR|NOT|NEAR)\b/.test(q);
        const match = opts.phrase
          ? `"${q.replace(/"/g, '""')}"`
          : hasOperators
            ? q
            : q.trim().split(/\s+/).map((t) => `"${t.replace(/"/g, '""')}"`).join(' ');

        let scope: Array<{ start: number; end: number }> = [{ start: 0, end: 99_999_999 }];
        if (opts.book) {
          try {
            scope = parseScope(opts.book);
          } catch (e) {
            if (e instanceof RefError) fail(opts, e.message);
            throw e;
          }
        }
        const scopeSql = scope.map(() => '(verse_id BETWEEN ? AND ?)').join(' OR ');
        const scopeArgs = scope.flatMap((s) => [s.start, s.end]);

        try {
          const verses = new Set<number>();
          let hits = 0;
          for (const side of sides) {
            const trSql = side.trs.map(() => '?').join(',');
            const rows = db
              .prepare(`SELECT verse_id FROM ${side.table} WHERE ${side.bare} MATCH ? AND translation_id IN (${trSql}) AND (${scopeSql})`)
              .all(match, ...side.trs, ...scopeArgs) as Array<{ verse_id: number }>;
            hits += rows.length;
            for (const r of rows) verses.add(r.verse_id);
          }
          if (opts.count) {
            emit(opts, { query, matching_verses: verses.size, translation_hits: hits, translations }, () =>
              `${verses.size} matching verses` + (hits !== verses.size ? ` (${hits} translation renderings)` : ''),
            );
            return;
          }
          const rows = sides
            .flatMap((side) => {
              const trSql = side.trs.map(() => '?').join(',');
              return db
                .prepare(
                  `SELECT verse_id, translation_id, snippet(${side.bare}, 0, '>>', '<<', '…', 32) snip
                   FROM ${side.table} WHERE ${side.bare} MATCH ? AND translation_id IN (${trSql}) AND (${scopeSql})
                   ORDER BY verse_id LIMIT ?`,
                )
                .all(match, ...side.trs, ...scopeArgs, opts.limit + 1) as Array<{
                verse_id: number;
                translation_id: string;
                snip: string;
              }>;
            })
            .sort((a, b) => a.verse_id - b.verse_id || a.translation_id.localeCompare(b.translation_id))
            .slice(0, opts.limit + 1);
          const truncated = rows.length > opts.limit;
          const shown = truncated ? rows.slice(0, opts.limit) : rows;
          emit(
            opts,
            {
              query,
              translations,
              matching_verses: verses.size,
              count_shown: shown.length,
              truncated,
              hint: truncated ? `These are the first ${shown.length}, in Bible order; raise --limit or narrow with --book.` : undefined,
              results: shown.map((r) => ({
                ref: formatVerseId(r.verse_id),
                verse_id: r.verse_id,
                translation: r.translation_id,
                snippet: r.snip,
              })),
            },
            () =>
              table(shown.map((r) => [formatVerseId(r.verse_id), `[${r.translation_id}]`, r.snip])) +
              (truncated ? `\n… ${verses.size} verses match (raise --limit or narrow with --book)` : ''),
          );
        } catch (e) {
          if (e instanceof Error && (e.constructor.name === 'SqliteError' || /fts5/.test(e.message))) {
            fail(opts, `Cannot parse search query '${query}' (${e.message.replace(/^.*: /, '')}). Try --phrase for literal text, or quote special characters.`);
          }
          throw e;
        }
      },
    );

  program
    .command('compare')
    .description('Compare a verse across translations. Example: bible compare "Rom 8:1" -t all')
    .argument('<ref>', 'reference (single verse or short range)')
    .option('-t, --translation <ids>', "translations to compare (default 'all')")
    .option('--json', 'output JSON')
    .action((refArg: string, opts: { translation?: string; json?: boolean }) => {
      const ref = refOrFail(opts, refArg);
      const translations = resolveTranslations(opts, opts.translation ?? 'all');
      const nInRange = (openCore().prepare('SELECT COUNT(*) n FROM verses WHERE verse_id BETWEEN ? AND ?').get(ref.start, ref.end) as { n: number }).n;
      if (nInRange > 10) fail(opts, `compare works best on short passages (${nInRange} verses requested, max 10). Narrow the range.`);
      const out = [] as Array<{ ref: string; verse_id: number; renderings: Record<string, string> }>;
      for (let id = ref.start; id <= ref.end; id++) {
        const renderings: Record<string, string> = {};
        for (const t of translations) {
          const rows = versesFor(t, id, id);
          if (rows.length > 0) renderings[t] = rows[0]!.text;
        }
        if (Object.keys(renderings).length > 0) out.push({ ref: formatVerseId(id), verse_id: id, renderings });
      }
      if (out.length === 0) fail(opts, `No text found for '${refArg}'.`);
      emit(opts, { comparisons: out }, () =>
        out
          .map((v) => [v.ref, ...translations.filter((t) => v.renderings[t]).map((t) => `  ${t.padEnd(4)} ${v.renderings[t]}`)].join('\n'))
          .join('\n\n'),
      );
    });
}
