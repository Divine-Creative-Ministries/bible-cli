import { Command, InvalidArgumentError } from 'commander';
import type Database from 'better-sqlite3';
import * as fs from 'node:fs';
import { formatRange } from '@divine-creative-ministries/bible-core/format';
import { byBookNum, formatVerseId } from '../canon.js';
import { hasLinks, openLxx, openStudy, studyPath } from '../db/index.js';
import { acrossTestaments, byKey, bySense, chanceInGreek, chanceWithin, corpusCounts, cut, cutLine, IS_WORD, oncePerName, PART_OF_A_NAME, WEAK_NOTE } from '../evidence.js';
import { acrossLanguages } from '../links.js';
import { emit, emitNone, fail, table } from '../output.js';
import { WAIT } from '../wait.js';
import { intOpt, refOrFail, resolveTranslations, versesFor } from './read.js';

const lxxRef = (b: number, c: number, v: number): string =>
  `${byBookNum.get(b)?.name ?? b} ${c}:${v} (LXX)`;

export interface Quotation {
  nt_verse_id: number;
  lxx_book_num: number;
  lxx_chapter: number;
  lxx_verse: number;
  spine_ot_verse_id: number | null;
  tier: string;
  match_level: string;
  run_len: number;
  shared_rare: number;
  shared_text: string;
  weak: boolean;
}

const TIER_ORDER = ['quotation', 'parallel', 'allusion', 'echo'];
const byStrength = <T extends { weak: boolean; tier: string; run_len: number }>(a: T, z: T): number =>
  Number(a.weak) - Number(z.weak) || TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(z.tier) || z.run_len - a.run_len;

/**
 * Every place this passage shares Greek with the other testament, the strongest
 * first. An echo is a run of three, or no run at all, so the shortest run asked
 * for only holds for the other two.
 */
export function quotationsOf(db: Database.Database, start: number, end: number, tiers: string[], minWords = 4): Quotation[] {
  const side = start >= 40_000_000 ? 'nt_verse_id' : 'spine_ot_verse_id';
  const rows = db
    .prepare(
      `SELECT * FROM lxx.nt_quotations WHERE ${side} BETWEEN ? AND ? AND tier IN (${tiers.map(() => '?').join(',')}) AND (tier = 'echo' OR run_len >= ?)
       ORDER BY nt_verse_id, lxx_book_num, lxx_chapter, lxx_verse`,
    )
    .all(start, end, ...tiers, minWords) as Array<Omit<Quotation, 'weak'>>;
  // how common the words are is counted in the tagged text, which not everybody has
  const counted = fs.existsSync(studyPath()) ? openStudy() : null;
  return rows
    .map((r) => ({ ...r, weak: counted !== null && r.run_len > 0 && chanceInGreek(counted, r.match_level, r.shared_text) }))
    .sort((a, z) => byStrength(a, z) || z.shared_rare - a.shared_rare);
}

/**
 * What TIPNR says somebody was: "Levite", "David's son". Its plain line, and not
 * the descriptions an AI wrote for it. That line also dates everyone, to one of a
 * few ages and often to the wrong one, and for a place it's only the name again.
 */
export function whatNameIs(meta: string | null, name: string): string | null {
  const what = (meta ?? '')
    .split(/\t|\s{3,}/)
    .at(-1)!
    .replace(/ (?:living )?(?:at the time of|at the time before|before) .*$/, '')
    // ids of others, "Senaah@Ezr.2.35-Neh", and TIPNR's mark for a guess
    .replace(/@[\w.]+(?:-\w*)?|\(\?\)/g, '')
    .replace('feastival', 'festival')
    .trim();
  return what && what !== name ? what : null;
}

export function registerDiscoverCommands(program: Command): void {
  program
    .command('quotes')
    .description(
      'OT-in-NT parallels computed from the Greek (LXX vs NT), in confidence tiers: quotation (5+ word run), allusion (4-word run), echo (shared rare vocabulary). Example: bible quotes "Rev 1:7"',
    )
    .argument('<ref>', 'reference (NT or OT)')
    .option('--tier <t>', "minimum tier: 'quotation' | 'allusion' | 'echo' (default: allusion — echoes are speculative)", 'allusion')
    .option('--min-words <n>', 'minimum shared word run for run tiers (default 4)', (v) => { const n = intOpt(v); if (n < 4) throw new InvalidArgumentError('minimum is 4 — shorter runs are not indexed'); return n; }, 4)
    .option('--text', 'include the English text of the counterpart verses')
    .option('-t, --translation <id>', 'translation for --text')
    .option('-l, --limit <n>', 'max results (default 25)', intOpt, 25)
    .option(...WAIT)
    .option('--json', 'output JSON')
    .action((refArg: string, opts: { tier: string; minWords: number; text?: boolean; translation?: string; limit: number; wait?: boolean; json?: boolean }) => {
      const ref = refOrFail(opts, refArg);
      const db = openLxx();
      const tr = opts.text ? resolveTranslations(opts, opts.translation)[0]! : null;
      const isNT = ref.start >= 40_000_000;
      const TIER_RANK: Record<string, number> = { quotation: 3, allusion: 2, echo: 1 };
      const minRank = TIER_RANK[opts.tier.toLowerCase()];
      if (!minRank) fail(opts, `Unknown tier '${opts.tier}'. Options: quotation, allusion, echo.`);
      const tiers = Object.entries(TIER_RANK).filter(([, r]) => r >= minRank).map(([t]) => t);

      const all = quotationsOf(db, ref.start, ref.end, tiers, opts.minWords);
      const rows = all.slice(0, opts.limit);
      const listed = cut(all.length, rows.length, 'More shared wording exists; raise --limit.');
      const at = formatRange(ref.start, ref.end);
      // a quotation in words of its own shares no run of Greek, and people found those by reading
      const linked = acrossTestaments(db, ref.start, ref.end, opts.wait ? Infinity : 5);
      const readers = opts.wait ? [] : linked;
      const alsoLinked = {
        ...(opts.wait ? { links_waiting: linked.length } : { also_linked_by_readers: readers }),
        ...(readers.length ? { also_linked_note: "Cross-references to the other testament, by readers' votes and not from the wording. A quotation that doesn't follow the Septuagint shows up here and not above." } : {}),
      };
      const readerLines = readers.length ? `\n\nlinked by readers, whatever the wording:\n` + table(readers.map((r) => [`  ${r.from}`, '~', r.to, `${r.votes} votes`])) : opts.wait && linked.length ? `\n\n${linked.length} link${linked.length === 1 ? '' : 's'} readers made to the other testament wait. Write down what you see first, then ask again without --wait.` : '';

      if (rows.length === 0) {
        const note =
          `No wording shared with the Septuagint at tier '${opts.tier}' or above for ${at}.` +
          (minRank > 1 ? ' --tier echo looks for shorter runs and shared rare words.' : '');
        emit(opts, { ref: at, direction: isNT ? 'nt-quoting-ot' : 'ot-quoted-in-nt', parallels: [], ...alsoLinked, total: 0, note }, () => note + readerLines);
        return;
      }
      const textOf = (id: number | null): string | undefined =>
        opts.text && tr && id ? versesFor(tr, id, id).map((v) => v.text).join(' ') : undefined;
      const strength = (r: Quotation): string =>
        (r.run_len > 0 ? `${r.run_len}w` : `echo:${r.shared_rare}`) + (r.match_level === 'lemma' ? '≈' : '') + (r.weak ? ' weak' : '');

      emit(
        opts,
        {
          ref: at,
          direction: isNT ? 'nt-quoting-ot' : 'ot-quoted-in-nt',
          note: `Computed parallels. quotation = 5+ shared-word run (verbatim); allusion = 4+ word/lemma run; echo = 3-lemma run or shared rare vocabulary (speculative). match_level 'lemma' means the inflections differ. ${WEAK_NOTE} Verify by reading both contexts.`,
          ...listed,
          weak: all.filter((r) => r.weak).length,
          parallels: rows.map((r) => ({
            nt: formatVerseId(r.nt_verse_id),
            lxx: lxxRef(r.lxx_book_num, r.lxx_chapter, r.lxx_verse),
            ot_spine: r.spine_ot_verse_id ? formatVerseId(r.spine_ot_verse_id) : null,
            tier: r.tier,
            match_level: r.match_level,
            shared_words: r.run_len,
            shared_rare: r.shared_rare,
            shared_text: r.shared_text,
            ...(r.weak ? { weak: true } : {}),
            ...(opts.text ? { nt_text: textOf(r.nt_verse_id), ot_text: textOf(r.spine_ot_verse_id) } : {}),
          })),
          ...alsoLinked,
        },
        () =>
          table(
            rows.map((r) => [
              formatVerseId(r.nt_verse_id),
              '⇐',
              r.spine_ot_verse_id ? formatVerseId(r.spine_ot_verse_id) : lxxRef(r.lxx_book_num, r.lxx_chapter, r.lxx_verse),
              r.tier,
              strength(r),
              `“${r.shared_text.length > 55 ? r.shared_text.slice(0, 52) + '…' : r.shared_text}”`,
            ]),
          ) + cutLine(listed) + readerLines + (opts.text ? '\n\n' + rows.map((r) => `${formatVerseId(r.nt_verse_id)}: ${textOf(r.nt_verse_id) ?? ''}\n  ⇐ ${r.spine_ot_verse_id ? formatVerseId(r.spine_ot_verse_id) : lxxRef(r.lxx_book_num, r.lxx_chapter, r.lxx_verse)}: ${textOf(r.spine_ot_verse_id) ?? '(LXX only)'}`).join('\n\n') : ''),
      );
    });

  program
    .command('parallels')
    .description(
      'Inner-biblical parallels within a testament, computed from original-language lemma runs (Kings↔Chronicles, Psalm doublets, Synoptics, Jude↔2 Peter), in confidence tiers: parallel (5+ lemma run), allusion (4), echo (3 rare lemmas). Example: bible parallels "2 Kings 19:1"',
    )
    .argument('<ref>', 'reference (verse or range)')
    .option('--tier <t>', "minimum tier: 'parallel' | 'allusion' | 'echo' (default: allusion — echoes are speculative)", 'allusion')
    .option('--no-text', 'omit the counterpart passage text')
    .option('-t, --translation <id>', 'translation for counterpart text (default BSB)')
    .option('-l, --limit <n>', 'max results (default 15)', intOpt, 15)
    .option('--json', 'output JSON')
    .action((refArg: string, opts: { tier: string; text: boolean; translation?: string; limit: number; json?: boolean }) => {
      const ref = refOrFail(opts, refArg);
      const db = openStudy();
      // Graceful failure on a study database predating the parallels data release.
      if (!db.prepare("SELECT 1 FROM study.sqlite_master WHERE type='table' AND name='text_parallels'").get()) {
        fail(opts, `This study database predates computed parallels. Update it: delete bible-study.db from 'bible db path' and run 'bible db download'.`);
      }
      const tr = opts.text ? resolveTranslations(opts, opts.translation)[0]! : null;
      const TIER_RANK: Record<string, number> = { parallel: 3, allusion: 2, echo: 1 };
      const minRank = TIER_RANK[opts.tier.toLowerCase()];
      if (!minRank) fail(opts, `Unknown tier '${opts.tier}'. Options: parallel, allusion, echo.`);
      const tiers = Object.entries(TIER_RANK).filter(([, r]) => r >= minRank).map(([t]) => t);

      interface Row {
        corpus: string;
        a_start: number;
        a_end: number;
        b_start: number;
        b_end: number;
        tier: string;
        run_len: number;
        shared_lemmas: string;
        n_verses: number;
        weak: boolean;
      }
      const tierSql = tiers.map(() => '?').join(',');
      const found = db
        .prepare(
          `SELECT corpus, a_start, a_end, b_start, b_end, tier, run_len, shared_lemmas, n_verses
           FROM study.text_parallels
           WHERE ((a_end >= ? AND a_start <= ?) OR (b_end >= ? AND b_start <= ?)) AND tier IN (${tierSql})
           ORDER BY a_start, b_start`,
        )
        .all(ref.start, ref.end, ref.start, ref.end, ...tiers) as Array<Omit<Row, 'weak'>>;
      // several verses in a row that match aren't chance, however plain their words
      const all = found
        .map((r) => ({ ...r, weak: r.n_verses === 1 && chanceWithin(db, r.corpus, r.shared_lemmas) }))
        .sort((a, z) => byStrength(a, z) || z.n_verses - a.n_verses);
      const rows = all.slice(0, opts.limit);
      const listed = cut(all.length, rows.length, 'More parallels exist; raise --limit.');
      const at = formatRange(ref.start, ref.end);

      if (rows.length === 0) {
        emitNone(
          opts,
          { ref: at, parallels: [] },
          `No wording shared within the testament at tier '${opts.tier}' or above for ${at}.` +
            (minRank > 1 ? ' --tier echo looks for shorter runs of rare words.' : '') +
            ` 'bible quotes' has links to the other testament, and 'bible xref' links without shared wording.`,
        );
        return;
      }
      // Present the side that overlaps the query as 'self', the other as the parallel.
      const sided = rows.map((r) => {
        const aHit = r.a_end >= ref.start && r.a_start <= ref.end;
        const [selfStart, selfEnd, otherStart, otherEnd] = aHit
          ? [r.a_start, r.a_end, r.b_start, r.b_end]
          : [r.b_start, r.b_end, r.a_start, r.a_end];
        return { ...r, selfStart, selfEnd, otherStart, otherEnd };
      });
      const textOf = (start: number, end: number): string | undefined =>
        tr ? versesFor(tr, start, end).map((v) => v.text).join(' ') : undefined;

      emit(
        opts,
        {
          ref: at,
          note: `Computed within-testament parallels from shared original-language lemma runs. parallel = 5+ lemma run (near-verbatim); allusion = 4-lemma run; echo = 3-lemma run of rare words (speculative). Ranges merge consecutive pairing verses. ${WEAK_NOTE} Verify by reading both contexts.`,
          ...listed,
          weak: all.filter((r) => r.weak).length,
          parallels: sided.map((r) => ({
            self: formatRange(r.selfStart, r.selfEnd),
            parallel: formatRange(r.otherStart, r.otherEnd),
            corpus: r.corpus,
            tier: r.tier,
            run_len: r.run_len,
            n_verses: r.n_verses,
            shared_lemmas: r.shared_lemmas,
            ...(r.weak ? { weak: true } : {}),
            ...(opts.text ? { text: textOf(r.otherStart, r.otherEnd) } : {}),
          })),
        },
        () =>
          table(
            sided.map((r) => [
              formatRange(r.selfStart, r.selfEnd),
              '⇔',
              formatRange(r.otherStart, r.otherEnd),
              r.tier,
              `${r.run_len}w` + (r.n_verses > 1 ? `×${r.n_verses}v` : '') + (r.weak ? ' weak' : ''),
              `“${r.shared_lemmas.length > 45 ? r.shared_lemmas.slice(0, 42) + '…' : r.shared_lemmas}”`,
            ]),
          ) +
          cutLine(listed) +
          (opts.text
            ? '\n\n' +
              sided
                .map((r) => {
                  const t = textOf(r.otherStart, r.otherEnd) ?? '';
                  return `${formatRange(r.otherStart, r.otherEnd)}: ${t.length > 300 ? t.slice(0, 297) + '…' : t}`;
                })
                .join('\n\n')
            : ''),
      );
    });

  program
    .command('similar')
    .description(
      'Passages sharing distinctive vocabulary with a passage (idf-weighted lemma overlap; lexical, not semantic). Example: bible similar "Isa 53:3-7"',
    )
    .argument('<ref>', 'reference (verse or short passage)')
    .option('--cross-language', "look in the other testament, by the Septuagint's Greek for each Hebrew word")
    .option('-l, --limit <n>', 'max results (default 15)', intOpt, 15)
    .option('--json', 'output JSON')
    .action((refArg: string, opts: { crossLanguage?: boolean; limit: number; json?: boolean }) => {
      const ref = refOrFail(opts, refArg);
      const db = openStudy();

      // Distinctive lemmas of the passage: corpus frequency <= 400, weighted 1/ln(freq+1).
      const corpus = corpusCounts(db);
      const seed = db
        .prepare(`SELECT DISTINCT strongs FROM study.words WHERE verse_id BETWEEN ? AND ? AND is_default=1 AND strongs IS NOT NULL AND ${IS_WORD}`)
        .all(ref.start, ref.end) as Array<{ strongs: string }>;
      const at = formatRange(ref.start, ref.end);
      interface Term {
        strongs: string;
        freq: number;
        /** the passage's own word this stands for: two Greek words for one Hebrew one are one thing shared */
        of: string;
        find: { sql: string; args: unknown[] };
      }
      const distinctive = (t: Term): boolean => t.freq > 0 && t.freq <= 400;
      // The other testament has other words, so the Septuagint's take the place of these.
      const across = opts.crossLanguage && hasLinks();
      const terms: Term[] = (
        across
          ? acrossLanguages(db, ref.start, ref.end, seed.map((s) => s.strongs)).map((x) => {
              const find = bySense(x.strongs);
              const { n } = db.prepare(`SELECT COUNT(*) n FROM study.words WHERE ${find.sql} AND is_default = 1`).get(...find.args) as { n: number };
              return { strongs: x.strongs, freq: n, of: x.for, find };
            })
          : seed.map((s) => ({ strongs: s.strongs, freq: corpus.count(s.strongs), of: s.strongs, find: byKey(s.strongs) }))
      ).filter(distinctive);
      if (terms.length === 0) {
        emitNone(
          opts,
          { ref: at, results: [] },
          across
            ? `The Septuagint has no Greek word for ${at} that the other testament uses rarely enough to mean anything. Try a longer passage.`
            : `Every word in ${at} is used more than 400 times, so shared vocabulary says nothing here. Try a longer passage.`,
        );
        return;
      }

      if (opts.crossLanguage && !across) {
        // without the Septuagint's words only names can be followed, which the lexicons link
        const bridge = db.prepare(
          `SELECT target k FROM study.lexicon_links WHERE strongs = ? AND rel LIKE '%greek%'
           UNION SELECT strongs k FROM study.lexicon_links WHERE target = ? AND rel LIKE '%greek%'`,
        );
        for (const t of [...terms]) {
          for (const { k } of bridge.all(t.strongs, t.strongs) as Array<{ k: string }>) {
            const bridged = { strongs: k, freq: corpus.count(k), of: t.strongs, find: byKey(k) };
            if (distinctive(bridged) && !terms.some((x) => x.strongs === k)) terms.push(bridged);
          }
        }
      }

      // Score candidate verses by summed idf of shared distinctive lemmas.
      const scores = new Map<number, { score: number; shared: Set<string>; of: Set<string> }>();
      // the rarest first, so that a word with two on the other side counts as the rarer
      for (const t of [...terms].sort((a, z) => a.freq - z.freq)) {
        const w = 1 / Math.log(t.freq + 2);
        for (const row of db.prepare(`SELECT DISTINCT verse_id FROM study.words WHERE ${t.find.sql} AND is_default = 1`).all(...t.find.args) as Array<{ verse_id: number }>) {
          if (row.verse_id >= ref.start && row.verse_id <= ref.end) continue; // exclude self
          let sc = scores.get(row.verse_id);
          if (!sc) {
            sc = { score: 0, shared: new Set(), of: new Set() };
            scores.set(row.verse_id, sc);
          }
          // one word can stand for two here, and two for one there; either way it's one word shared
          if (sc.shared.has(t.strongs) || sc.of.has(t.of)) continue;
          sc.shared.add(t.strongs);
          sc.of.add(t.of);
          sc.score += w;
        }
      }
      const all = [...scores.entries()].filter(([, v]) => v.shared.size >= 2).sort((a, z) => z[1].score - a[1].score || a[0] - z[0]);
      const ranked = all.slice(0, opts.limit);
      const listed = cut(all.length, ranked.length, 'Ranked by shared rare words, so the rest share less; raise --limit for them.');
      if (ranked.length === 0) {
        emitNone(opts, { ref: at, results: [] }, `No verse${across ? ' of the other testament' : ''} shares 2 or more distinctive words with ${at}. Try a longer passage${opts.crossLanguage ? '' : ' or --cross-language'}.`);
        return;
      }

      const lemmas = new Map<string, { lemma: string; gloss: string } | undefined>();
      const lemmaOf = (key: string): { lemma: string; gloss: string } | undefined => {
        if (!lemmas.has(key)) {
          const k = across ? bySense(key) : byKey(key);
          lemmas.set(key, db.prepare(`SELECT lemma, gloss FROM study.words WHERE ${k.sql} AND lemma IS NOT NULL LIMIT 1`).get(...k.args) as { lemma: string; gloss: string } | undefined);
        }
        return lemmas.get(key);
      };
      emit(
        opts,
        {
          ref: at,
          ...listed,
          method:
            'idf-weighted shared distinctive vocabulary (lexical overlap, not semantic similarity)' +
            (across ? ", in the other testament's verses: Hebrew and Greek words are matched the way the Septuagint translates them" : ''),
          results: ranked.map(([vid, v]) => ({
            ref: formatVerseId(vid),
            verse_id: vid,
            score: Math.round(v.score * 100) / 100,
            shared: [...v.shared].map((s) => {
              const l = lemmaOf(s);
              return { strongs: s, lemma: l?.lemma, gloss: l?.gloss };
            }),
          })),
        },
        () =>
          table(
            ranked.map(([vid, v]) => [
              formatVerseId(vid),
              v.score.toFixed(2),
              [...v.shared]
                .map((s) => lemmaOf(s)?.lemma ?? s)
                .join(' '),
            ]),
          ) + cutLine(listed),
      );
    });

  program
    .command('name')
    .description('Who/what is this? Individualised persons and places. Example: bible name Zechariah')
    .argument('<query>', 'a proper name (English)')
    .option('-l, --limit <n>', 'max individuals listed (default 12)', intOpt, 12)
    .option('--json', 'output JSON')
    .action((query: string, opts: { limit: number; json?: boolean }) => {
      const db = openStudy();
      const rows = db
        .prepare(
          `SELECT name_id, kind, unique_name, display_name, ustrong, meta, display_name = ? COLLATE NOCASE exact
           FROM study.names WHERE display_name = ? COLLATE NOCASE OR display_name LIKE ? ESCAPE '\\' COLLATE NOCASE ORDER BY name_id`,
        )
        .all(query, query, `${query.replace(/[%_\\]/g, '\\$&')}%`) as Array<{
          name_id: number;
          kind: string;
          unique_name: string;
          display_name: string;
          ustrong: string | null;
          meta: string | null;
          exact: number;
        }>;
      if (rows.length === 0) {
        emitNone(opts, { query, individuals: [] }, `No person or place named '${query}' found. Names follow ESV spelling (e.g. 'Zechariah', 'Beersheba').`);
        return;
      }
      const strongsOf = db.prepare('SELECT strongs FROM study.name_strongs WHERE name_id = ?');
      const everyone = rows.map((r) => {
        const strongs = (strongsOf.all(r.name_id) as Array<{ strongs: string }>).map((x) => x.strongs);
        let total = 0;
        let firstV: number | null = null;
        let lastV: number | null = null;
        for (const s of strongs) {
          if (PART_OF_A_NAME.includes(s)) continue;
          const k = byKey(s);
          const u = db
            .prepare(`SELECT COUNT(*) n, MIN(verse_id) first_v, MAX(verse_id) last_v FROM study.words WHERE ${k.sql} AND is_default=1 AND ${oncePerName()}`)
            .get(...k.args) as { n: number; first_v: number | null; last_v: number | null };
          total += u.n;
          if (u.first_v && (!firstV || u.first_v < firstV)) firstV = u.first_v;
          if (u.last_v && (!lastV || u.last_v > lastV)) lastV = u.last_v;
        }
        const { meta, exact, ...name } = r;
        return { exact, of: { ...name, description: r.kind === 'place' ? null : whatNameIs(meta, r.display_name), strongs, occurrences: total, first: firstV ? formatVerseId(firstV) : null, last: lastV ? formatVerseId(lastV) : null } };
      });
      // the ones by exactly this name, and of those the ones the Bible says the most about
      everyone.sort((a, z) => z.exact - a.exact || z.of.occurrences - a.of.occurrences || a.of.name_id - z.of.name_id);
      const enriched = everyone.slice(0, opts.limit).map((e) => e.of);
      const listed = cut(everyone.length, enriched.length, 'More people or places have this name, each named less often; raise --limit for them.');
      emit(opts, { query, ...listed, individuals: enriched }, () =>
        enriched
          .map(
            (e) =>
              `${e.display_name} (${e.kind})${e.description ? ` — ${e.description}` : ''}\n` +
              `  id: ${e.unique_name}  strongs: ${e.strongs.join(', ')}\n` +
              `  ${e.occurrences} occurrences` +
              (e.first ? `, ${e.first} → ${e.last}` : ''),
          )
          .join('\n\n') + cutLine(listed),
      );
    });
}
