import type { Command } from 'commander';
import { byBookNum, formatVerseId } from '../canon.js';
import { formatRange } from '@divine-creative-ministries/bible-core/format';
import { openCore, openStudy } from '../db/index.js';
import { bySense, corpusCounts, cut, cutLine, IS_NAME, IS_WORD, isKnown, oncePerName, plainGloss, strongsOf, type Strongs } from '../evidence.js';
import { emit, emitNone, fail, table } from '../output.js';
import { WAIT } from '../wait.js';
import { DEFAULT_TRANSLATION, intOpt, refOrFail, resolveTranslations, versesFor, ftsTableFor } from './read.js';

const bookName = (n: number): string => byBookNum.get(n)?.name ?? `book${n}`;

function strongsOrFail(opts: { json?: boolean }, db: ReturnType<typeof openStudy>, input: string): Strongs {
  const st = strongsOf(db, input);
  if (!st) fail(opts, `'${input}' is not a Strong's number like H2617 or G26.`);
  if (!isKnown(db, st)) fail(opts, `'${input}' isn't a number any lexicon here has. Check it with 'bible word'.`);
  return st;
}

export function registerAnalysisCommands(program: Command): void {
  program
    .command('xref')
    .description('Ranked cross-references. Example: bible xref "Isa 53:5" --text --min-votes 20')
    .argument('<ref>', 'source reference (verse or short range)')
    .option('--min-votes <n>', 'minimum helpfulness votes (default 5)', intOpt, 5)
    .option('--text', 'include the target verse text')
    .option('-t, --translation <id>', `translation for --text (default ${DEFAULT_TRANSLATION})`)
    .option('--reverse', 'also list verses that reference THIS verse')
    .option('-l, --limit <n>', 'max results (default 20)', intOpt, 20)
    .option(...WAIT)
    .option('--json', 'output JSON')
    .action(
      (
        refArg: string,
        opts: { minVotes: number; text?: boolean; translation?: string; reverse?: boolean; limit: number; wait?: boolean; json?: boolean },
      ) => {
        const ref = refOrFail(opts, refArg);
        const db = openCore();
        if (opts.wait) {
          const at = formatRange(ref.start, ref.end);
          const { n } = db.prepare('SELECT COUNT(*) n FROM cross_refs WHERE from_verse_id BETWEEN ? AND ? AND votes >= ?').get(ref.start, ref.end, opts.minVotes) as { n: number };
          emit(opts, { ref: at, links_waiting: n }, () => `${n} cross-reference${n === 1 ? '' : 's'} for ${at}. Read it first, and write down what you see. Then ask again without --wait.`);
          return;
        }
        const rows = db
          .prepare(
            `SELECT from_verse_id, to_verse_start, to_verse_end, votes FROM cross_refs
             WHERE from_verse_id BETWEEN ? AND ? AND votes >= ? ORDER BY votes DESC LIMIT ?`,
          )
          .all(ref.start, ref.end, opts.minVotes, opts.limit) as Array<{
          from_verse_id: number;
          to_verse_start: number;
          to_verse_end: number;
          votes: number;
        }>;
        const count = (sql: string, ...args: number[]): number => (db.prepare(`SELECT COUNT(*) n FROM cross_refs WHERE ${sql}`).get(...args) as { n: number }).n;
        const from = 'from_verse_id BETWEEN ? AND ?';
        const listed = cut(count(`${from} AND votes >= ?`, ref.start, ref.end, opts.minVotes), rows.length, 'More cross-references exist; raise --limit.');
        // what the votes keep out is said as well, since the default already keeps some out
        const fewerVotes = count(`${from} AND votes < ?`, ref.start, ref.end, opts.minVotes);
        const reverse = opts.reverse
          ? (db
              .prepare(
                `SELECT from_verse_id, votes FROM cross_refs
                 WHERE to_verse_start <= ? AND to_verse_end >= ? AND votes >= ? ORDER BY votes DESC LIMIT ?`,
              )
              .all(ref.end, ref.start, opts.minVotes, opts.limit) as Array<{ from_verse_id: number; votes: number }>)
          : [];
        const reversed = cut(
          opts.reverse ? count('to_verse_start <= ? AND to_verse_end >= ? AND votes >= ?', ref.end, ref.start, opts.minVotes) : 0,
          reverse.length,
          'More verses point here; raise --limit.',
        );
        const at = formatRange(ref.start, ref.end);
        if (rows.length === 0 && reverse.length === 0) {
          emitNone(
            opts,
            { ref: at, cross_references: [], ...(opts.reverse ? { referenced_by: [] } : {}), with_fewer_votes: fewerVotes },
            `No cross-references at or above ${opts.minVotes} votes for ${at}.` + (fewerVotes ? ` ${fewerVotes} have fewer: lower --min-votes to see them.` : ''),
          );
          return;
        }
        const tr = resolveTranslations(opts, opts.translation)[0]!;
        const textFor = (a: number, z: number): string | undefined =>
          opts.text ? versesFor(tr, a, z).map((v) => v.text).join(' ') : undefined;

        emit(
          opts,
          {
            ref: at,
            ...listed,
            with_fewer_votes: fewerVotes,
            cross_references: rows.map((r) => ({
              from: formatVerseId(r.from_verse_id),
              to: formatRange(r.to_verse_start, r.to_verse_end),
              votes: r.votes,
              ...(opts.text ? { text: textFor(r.to_verse_start, r.to_verse_end) } : {}),
            })),
            ...(opts.reverse
              ? {
                  referenced_by_total: reversed.total,
                  referenced_by_truncated: reversed.truncated,
                  referenced_by: reverse.map((r) => ({
                    from: formatVerseId(r.from_verse_id),
                    votes: r.votes,
                    ...(opts.text ? { text: textFor(r.from_verse_id, r.from_verse_id) } : {}),
                  })),
                }
              : {}),
          },
          () =>
            table(
              rows.map((r) => [
                formatRange(r.to_verse_start, r.to_verse_end),
                `${r.votes}`,
                textFor(r.to_verse_start, r.to_verse_end) ?? '',
              ]),
            ) +
            cutLine(listed) +
            (fewerVotes ? `\n${fewerVotes} more have fewer than ${opts.minVotes} votes (--min-votes)` : '') +
            (reverse.length
              ? `\n\nreferenced by:\n` + table(reverse.map((r) => [formatVerseId(r.from_verse_id), `${r.votes}`, textFor(r.from_verse_id, r.from_verse_id) ?? ''])) + cutLine(reversed)
              : ''),
        );
      },
    );

  program
    .command('freq')
    .description("Frequency distribution. Examples: bible freq --strongs H2617 --by-book · bible freq --word covenant -t KJV")
    .option('--strongs <id>', "Strong's number (true token counts from tagged text)")
    .option('--lemma <l>', 'original-language lemma')
    .option('--word <w>', 'English word (counts verses containing it, per translation)')
    .option('-t, --translation <id>', `translation for --word (default ${DEFAULT_TRANSLATION})`)
    .option('--by-book', 'group by book (default)')
    .option('--by-testament', 'group by testament')
    .option('--json', 'output JSON')
    .action((opts: { strongs?: string; lemma?: string; word?: string; translation?: string; byBook?: boolean; byTestament?: boolean; json?: boolean }) => {
      const groupExpr = opts.byTestament
        ? "CASE WHEN verse_id < 40000000 THEN 'OT' ELSE 'NT' END"
        : 'CAST(verse_id/1000000 AS INT)';
      const label = (g: string | number): string => (typeof g === 'number' ? bookName(g) : String(g));

      if (opts.strongs || opts.lemma) {
        const db = openStudy();
        let where: string;
        let args: unknown[];
        if (opts.strongs) {
          ({ sql: where, args } = bySense(strongsOrFail(opts, db, opts.strongs).key));
        } else {
          const norm = opts.lemma!.normalize('NFD').replace(/[֑-ׇ̀-ͯ]/g, '').replace(/ς/g, 'σ').toLowerCase().normalize('NFC');
          where = '(lemma_norm = ? OR lemma = ?)';
          args = [norm, opts.lemma];
        }
        const rows = db
          .prepare(
            `SELECT ${groupExpr} g, COUNT(*) n FROM study.words WHERE ${where} AND is_default=1 AND ${oncePerName()} GROUP BY g ORDER BY MIN(verse_id)`,
          )
          .all(...args) as Array<{ g: number | string; n: number }>;
        if (rows.length === 0) {
          if (!opts.strongs) fail(opts, `'${opts.lemma}' isn't a word in the Hebrew or Greek text. Check the spelling.`);
          emitNone(opts, { query: opts.strongs, distribution: [] }, `${opts.strongs} is in the lexicon, but not in the default Hebrew or Greek text.`);
          return;
        }
        const total = rows.reduce((s, r) => s + r.n, 0);
        emit(opts, { query: opts.strongs ?? opts.lemma, total, distribution: rows.map((r) => ({ group: label(r.g), count: r.n })) }, () =>
          [`${total} occurrences`, ...rows.map((r) => `  ${label(r.g).padEnd(16)} ${String(r.n).padStart(5)}  ${'█'.repeat(Math.max(1, Math.round((r.n / total) * 60)))}`)].join('\n'),
        );
        return;
      }

      if (opts.word) {
        const db = openCore();
        const tr = resolveTranslations(opts, opts.translation)[0]!;
        const fts = ftsTableFor(tr);
        const ftsBare = fts.replace('user.', '');
        const rows = db
          .prepare(
            `SELECT ${groupExpr} g, COUNT(*) n FROM ${fts} WHERE ${ftsBare} MATCH ? AND translation_id = ? GROUP BY g ORDER BY MIN(verse_id)`,
          )
          .all(`"${opts.word.replace(/"/g, '')}"`, tr) as Array<{ g: number | string; n: number }>;
        if (rows.length === 0) {
          emitNone(opts, { word: opts.word, translation: tr, total_verses: 0, distribution: [] }, `No verse in ${tr} has '${opts.word}'. Only that exact form was looked for; 'bible search --stem --count' counts the others.`);
          return;
        }
        const total = rows.reduce((s, r) => s + r.n, 0);
        emit(
          opts,
          { word: opts.word, translation: tr, total_verses: total, note: 'counts are verses containing the word', distribution: rows.map((r) => ({ group: label(r.g), verses: r.n })) },
          () =>
            [`${total} verses contain '${opts.word}' in ${tr}`, ...rows.map((r) => `  ${label(r.g).padEnd(16)} ${String(r.n).padStart(5)}  ${'█'.repeat(Math.max(1, Math.round((r.n / total) * 60)))}`)].join('\n'),
        );
        return;
      }
      fail(opts, 'Give one of --strongs, --lemma, or --word. Example: bible freq --strongs H2617 --by-book');
    });

  program
    .command('cooccur')
    .description("Co-occurrence analysis. Examples: bible cooccur --strongs H2617 --strongs H1285 · bible cooccur 'Rom 3:21-26'")
    .argument('[ref]', 'profile mode: list the distinctive vocabulary of a passage')
    .option('--strongs <id...>', "two or more Strong's numbers: find verses containing all of them")
    .option('--window <w>', "'verse' (default) or 'chapter'", 'verse')
    .option('-l, --limit <n>', 'max results (default 30)', intOpt, 30)
    .option('--json', 'output JSON')
    .action((refArg: string | undefined, opts: { strongs?: string[]; window: string; limit: number; json?: boolean }) => {
      const db = openStudy();

      if (opts.strongs && opts.strongs.length >= 2) {
        const words = opts.strongs.map((s) => bySense(strongsOrFail(opts, db, s).key));
        const unit = opts.window === 'chapter' ? 'CAST(verse_id/1000 AS INT)' : 'verse_id';
        const having = (w: { sql: string }): string => `SELECT DISTINCT ${unit} u FROM study.words WHERE ${w.sql} AND is_default=1`;
        const all = (db.prepare(`${words.map(having).join(' INTERSECT ')} ORDER BY u`).all(...words.flatMap((w) => w.args)) as Array<{ u: number }>).map((r) => r.u);
        // how many have each word by itself, which is what "together" is measured against
        const each = words.map((w, i) => ({ strongs: opts.strongs![i]!, [`${opts.window}s`]: (db.prepare(`SELECT COUNT(*) n FROM (${having(w)})`).get(...w.args) as { n: number }).n }));
        if (all.length === 0) {
          emitNone(opts, { strongs: opts.strongs, window: opts.window, each, by_book: [], locations: [] }, `No ${opts.window} has all of ${opts.strongs.join(', ')}.`);
          return;
        }
        const books = new Map<number, number>();
        for (const u of all) {
          const b = Math.floor(u / (opts.window === 'chapter' ? 1_000 : 1_000_000));
          books.set(b, (books.get(b) ?? 0) + 1);
        }
        const shown = all.slice(0, opts.limit);
        const listed = cut(all.length, shown.length, `Only the first ${shown.length} are listed, in Bible order; by_book counts them all. Raise --limit for the rest.`);
        const fmt = (u: number): string => (opts.window === 'chapter' ? formatVerseId(u * 1000 + 1).replace(/:1$/, '') : formatVerseId(u));
        emit(
          opts,
          {
            strongs: opts.strongs,
            window: opts.window,
            ...listed,
            each,
            by_book: [...books].map(([b, n]) => ({ book: bookName(b), n })),
            locations: shown.map(fmt),
          },
          () =>
            [
              `${all.length} ${opts.window}${all.length === 1 ? ' has' : 's have'} all of ${opts.strongs!.join(' + ')}:`,
              `  (${[...books].map(([b, n]) => `${bookName(b)} ${n}`).join(', ')})`,
              ...shown.map((u) => `  ${fmt(u)}`),
            ].join('\n') + cutLine(listed),
        );
        return;
      }

      if (!refArg) fail(opts, "Give a passage (profile mode) or at least two --strongs. Example: bible cooccur --strongs H2617 --strongs H1285");
      const ref = refOrFail(opts, refArg!);
      // Profile: lemmas in the passage, with corpus frequency — rare words are thematically loaded.
      const all = corpusCounts(db);
      const words = new Map<string, { strongs: string; lemma: string | null; gloss: string | null; name: boolean; in_passage: number }>();
      for (const w of db
        .prepare(
          `SELECT strongs, lemma, gloss, ${IS_NAME} name FROM study.words
           WHERE verse_id BETWEEN ? AND ? AND is_default=1 AND strongs IS NOT NULL AND ${IS_WORD}
           ORDER BY verse_id, word_num, part_num`,
        )
        .iterate(ref.start, ref.end) as Iterable<{ strongs: string; lemma: string | null; gloss: string | null; name: number }>) {
        const known = words.get(w.strongs);
        if (known) known.in_passage++;
        else words.set(w.strongs, { strongs: w.strongs, lemma: w.lemma, gloss: plainGloss(w.gloss ?? '') || null, name: w.name === 1, in_passage: 1 });
      }
      if (words.size === 0) fail(opts, `No tagged words found in '${refArg}'.`);
      const ranked = [...words.values()]
        .map((w) => ({ ...w, in_corpus: all.count(w.strongs) }))
        .sort((a, z) => a.in_corpus - z.in_corpus || z.in_passage - a.in_passage);
      const shown = ranked.slice(0, opts.limit);
      const listed = cut(ranked.length, shown.length, 'Only the rarest words are listed; raise --limit for the more common ones.');
      emit(
        opts,
        {
          ref: formatRange(ref.start, ref.end),
          note: "sorted rarest-first: low corpus counts mark distinctive vocabulary. name: true marks a proper name, which is often rare without meaning anything by it",
          ...listed,
          vocabulary: shown.map(({ name, ...w }) => ({ ...w, ...(name ? { name } : {}) })),
        },
        () =>
          `Distinctive vocabulary of ${refArg} (rarest first):\n` +
          table([['strongs', 'lemma', 'gloss', 'here', 'corpus'], ...shown.map((r) => [r.strongs, r.lemma ?? '', (r.gloss ?? '').slice(0, 28), String(r.in_passage), String(r.in_corpus)])]) +
          cutLine(listed),
      );
    });
}
