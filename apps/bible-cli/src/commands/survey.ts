import type { Command } from 'commander';
import { formatRange } from '@divine-creative-ministries/bible-core/format';
import { byBookNum, formatVerseId } from '../canon.js';
import { DataError, hasLinks, openLxx, openStudy } from '../db/index.js';
import {
  bySense,
  corpusCounts,
  glossesOf,
  IS_CONTENT,
  IS_WORD,
  isKnown,
  oncePerName,
  PART_OF_A_NAME,
  plainKey,
  sensesOf,
  standingWords,
  standsOut,
  strongsOf,
  WEAK_NOTE,
  wordsBehind,
} from '../evidence.js';
import { counterpartField, counterpartText, type Counterparts } from '../links.js';
import { emit, emitNone, fail, table } from '../output.js';
import { parseRef, RefError } from '../refparse/index.js';
import { WAIT } from '../wait.js';
import { quotationsOf, whatNameIs, type Quotation } from './discover.js';
import { spelledLike } from './originals.js';
import { DEFAULT_TRANSLATION, ftsTableFor, intOpt, resolveTranslations } from './read.js';

type Db = ReturnType<typeof openStudy>;

const bookName = (n: number): string => byBookNum.get(n)?.name ?? `book${n}`;

interface Dossier {
  strongs: string;
  lemma: string | null;
  translit: string | null;
  short_gloss: string | null;
  total: number;
  verses: number;
  by_testament: { OT: number; NT: number };
  books: number;
  top_books: Array<{ book: string; n: number }>;
  top_chapters: Array<{ ref: string; n: number }>;
  gloss_range: Array<{ gloss: string; n: number }>;
  different_glosses: number;
  senses?: Array<{ strongs: string; gloss: string | null; n: number }>;
  in_the_septuagint?: Counterparts;
  hebrew_it_translates?: Counterparts;
  collocates: Array<{ strongs: string; lemma: string | null; gloss: string | null; together: number }>;
  first_occurrences: string[];
}

/** Everything the text itself says about one word: how much, where, in what senses and in what company. */
function dossierOf(db: Db, key: string, limit: number): Dossier {
  const word = bySense(key);
  const used = `${word.sql} AND is_default = 1 AND ${oncePerName()}`;
  const head = db
    .prepare(
      `SELECT lemma, translit, short_gloss FROM study.lexicon_entries
       WHERE strongs_num = ? AND strongs GLOB ? AND lexicon_id IN ('bdb','tbesg','dodson','affixes','tagged')
       ORDER BY strongs = ? DESC, lexicon_id IN ('bdb','tbesg') DESC, lemma IS NULL, strongs LIMIT 1`,
    )
    .get(Number(plainKey(key).slice(1)), `${key[0]}*`, key) as { lemma: string | null; translit: string | null; short_gloss: string | null } | undefined;
  const perChapter = db
    .prepare(`SELECT CAST(verse_id/1000 AS INT) c, COUNT(*) n, COUNT(DISTINCT verse_id) v FROM study.words WHERE ${used} GROUP BY 1`)
    .all(...word.args) as Array<{ c: number; n: number; v: number }>;
  const total = perChapter.reduce((s, r) => s + r.n, 0);
  const verses = perChapter.reduce((s, r) => s + r.v, 0);
  const books = new Map<number, number>();
  for (const r of perChapter) books.set(Math.floor(r.c / 1000), (books.get(Math.floor(r.c / 1000)) ?? 0) + r.n);
  const inNT = perChapter.filter((r) => r.c >= 40_000).reduce((s, r) => s + r.n, 0);
  const glosses = glossesOf(db, word);
  const senses = key === plainKey(key) ? sensesOf(db, key) : [];

  // The company it keeps: words that share its verses far more than their own use would have them do.
  const corpus = corpusCounts(db);
  const side = key.startsWith('H') ? 'verse_id < 40000000' : 'verse_id >= 40000000';
  const allVerses = (db.prepare(`SELECT COUNT(*) n FROM verses WHERE ${side}`).get() as { n: number }).n;
  const company = (
    db
      .prepare(
        `WITH here AS (SELECT DISTINCT verse_id FROM study.words WHERE ${word.sql} AND is_default = 1)
         SELECT w.strongs, MAX(w.lemma) lemma, COUNT(DISTINCT w.verse_id) together
         FROM here CROSS JOIN study.words w ON w.verse_id = here.verse_id
         WHERE w.is_default = 1 AND w.strongs IS NOT NULL AND ${IS_WORD} AND ${IS_CONTENT} AND w.strongs_num != ?
         GROUP BY w.strongs HAVING together >= 3`,
      )
      .all(...word.args, Number(plainKey(key).slice(1))) as Array<{ strongs: string; lemma: string | null; together: number }>
  )
    .map((c) => ({ c, score: standsOut(c.together, verses, corpus.count(c.strongs), allVerses) }))
    .filter((x) => x.score > 0)
    .sort((a, z) => z.score - a.score)
    .slice(0, limit)
    .map(({ c }) => ({ strongs: c.strongs, lemma: c.lemma, gloss: glossesOf(db, bySense(c.strongs))[0]?.gloss ?? null, together: c.together }));

  return {
    strongs: key,
    lemma: head?.lemma ?? (db.prepare(`SELECT lemma FROM study.words WHERE ${word.sql} AND lemma IS NOT NULL LIMIT 1`).get(...word.args) as { lemma: string } | undefined)?.lemma ?? null,
    translit: head?.translit ?? null,
    short_gloss: head?.short_gloss ?? glosses[0]?.gloss ?? null,
    total,
    verses,
    by_testament: { OT: total - inNT, NT: inNT },
    books: books.size,
    top_books: [...books].sort((a, z) => z[1] - a[1]).slice(0, limit).map(([b, n]) => ({ book: bookName(b), n })),
    top_chapters: [...perChapter].sort((a, z) => z.n - a.n).slice(0, 5).filter((r) => r.n > 1).map((r) => ({ ref: `${bookName(Math.floor(r.c / 1000))} ${r.c % 1000}`, n: r.n })),
    gloss_range: glosses.slice(0, limit),
    different_glosses: glosses.length,
    ...(senses.length ? { senses } : {}),
    ...(hasLinks() ? counterpartField(db, key) : {}),
    collocates: company,
    first_occurrences: (
      db.prepare(`SELECT DISTINCT verse_id FROM study.words WHERE ${word.sql} AND is_default = 1 ORDER BY verse_id LIMIT ?`).all(...word.args, limit) as Array<{ verse_id: number }>
    ).map((r) => formatVerseId(r.verse_id)),
  };
}

const dossierText = (d: Dossier): string =>
  [
    `${d.strongs}  ${d.lemma ?? ''} ${d.translit ? `(${d.translit})` : ''} — ${d.short_gloss ?? ''}`,
    `occurrences: ${d.total} in ${d.verses} verse${d.verses === 1 ? '' : 's'} of ${d.books} book${d.books === 1 ? '' : 's'}  |  OT ${d.by_testament.OT} / NT ${d.by_testament.NT}`,
    `most in: ${d.top_books.map((b) => `${b.book} ${b.n}`).join(', ')}` + (d.top_chapters.length ? `  |  ${d.top_chapters.map((c) => `${c.ref} ×${c.n}`).join(', ')}` : ''),
    d.gloss_range.length ? `glossed: ${d.gloss_range.map((g) => `${g.gloss} ×${g.n}`).join('; ')}${d.different_glosses > d.gloss_range.length ? ` (and ${d.different_glosses - d.gloss_range.length} more)` : ''}` : '',
    d.senses ? `senses: ${d.senses.map((s) => `${s.strongs} “${s.gloss ?? ''}” ×${s.n}`).join('; ')}` : '',
    counterpartText(d),
    d.collocates.length ? 'keeps company with:\n' + table(d.collocates.map((c) => [`  ${c.strongs}`, c.lemma ?? '', c.gloss ?? '', `${c.together} shared verses`])) : '',
    `first: ${d.first_occurrences.slice(0, 5).join('; ')}`,
  ]
    .filter(Boolean)
    .join('\n');

/**
 * bible survey — the discovery-first entry point of the study lane: one call
 * returning the corpus's own structure for a topic before any interpretation.
 */
export function registerSurveyCommand(program: Command): void {
  program
    .command('survey')
    .description(
      "Corpus dossier for a topic — run this FIRST in any study. Accepts a Strong's number, original-language lemma, English word, or passage. Example: bible survey chesed · bible survey 'Isaiah 53' · bible survey covenant",
    )
    .argument('<query>', "Strong's number (H2617/G26), lemma, English word, or reference")
    .option('-t, --translation <id>', `translation for English-word statistics (default ${DEFAULT_TRANSLATION})`)
    .option('-l, --limit <n>', 'items per section (default 8)', intOpt, 8)
    .option(...WAIT)
    .option('--json', 'output JSON')
    .action((query: string, opts: Opts) => {
      const db = openStudy();
      const st = strongsOf(db, query);
      if (st) return surveyNumber(db, query, st.key, isKnown(db, st), opts);
      try {
        const ref = parseRef(query);
        return surveyPassage(db, ref.start, ref.end, opts);
      } catch (e) {
        if (!(e instanceof RefError)) throw e;
      }
      surveyWord(db, query.trim(), opts);
    });
}

type Opts = { translation?: string; limit: number; wait?: boolean; json?: boolean };

function surveyNumber(db: Db, query: string, key: string, known: boolean, opts: Opts): void {
  if (!known) fail(opts, `'${query}' isn't a number any lexicon here has. Check it with 'bible word'.`);
  const d = dossierOf(db, key, opts.limit);
  if (d.total === 0) {
    emitNone(opts, { query, mode: 'strongs', dossier: d }, `${key} is in the lexicon, but not in the default Hebrew or Greek text.`);
    return;
  }
  // where readers go from the verse that leans on the word most
  const word = bySense(key);
  const { verse_id } = db.prepare(`SELECT verse_id FROM study.words WHERE ${word.sql} AND is_default = 1 GROUP BY verse_id ORDER BY COUNT(*) DESC, verse_id LIMIT 1`).get(...word.args) as { verse_id: number };
  const links = db
    .prepare('SELECT to_verse_start s, to_verse_end e, votes FROM cross_refs WHERE from_verse_id = ? ORDER BY votes DESC LIMIT 5')
    .all(verse_id) as Array<{ s: number; e: number; votes: number }>;
  emit(
    opts,
    {
      query,
      mode: 'strongs',
      dossier: d,
      ...(opts.wait ? {} : { top_verse_cross_refs: links.map((x) => ({ from: formatVerseId(verse_id), to: formatRange(x.s, x.e), votes: x.votes })) }),
      next_steps: [
        ...d.top_chapters.slice(0, 1).map((c) => `bible read "${c.ref}" — the chapter that uses it most`),
        `bible word ${key} — full lexicon entries`,
        `bible lemma ${key} --book <range> — occurrences in a scope`,
        `bible quotes "<ref>" — how the other testament takes up a passage`,
      ],
    },
    () => dossierText(d),
  );
}

function surveyPassage(db: Db, start: number, end: number, opts: Opts): void {
  const L = opts.limit;
  const at = formatRange(start, end);
  const { verses } = db.prepare('SELECT COUNT(*) verses FROM verses WHERE verse_id BETWEEN ? AND ?').get(start, end) as { verses: number };
  if (verses === 0) fail(opts, `No verses found for '${at}'.`);
  const vocab = standingWords(db, start, end, { names: false }).get(0) ?? [];
  const nLinks = (db.prepare('SELECT COUNT(*) n FROM cross_refs WHERE from_verse_id BETWEEN ? AND ?').get(start, end) as { n: number }).n;
  const links = db
    .prepare('SELECT from_verse_id f, to_verse_start s, to_verse_end e, votes FROM cross_refs WHERE from_verse_id BETWEEN ? AND ? ORDER BY votes DESC LIMIT ?')
    .all(start, end, L) as Array<{ f: number; s: number; e: number; votes: number }>;
  let quotes: Quotation[] | null = null;
  try {
    openLxx();
    quotes = quotationsOf(db, start, end, ['quotation', 'allusion']);
  } catch (e) {
    if (!(e instanceof DataError)) throw e; // the Septuagint is an optional download
  }
  const names = db
    .prepare(
      `SELECT n.display_name, n.kind, n.meta, COUNT(*) here FROM study.words w
       JOIN study.name_strongs ns ON ns.strongs = w.strongs JOIN study.names n ON n.name_id = ns.name_id
       WHERE w.verse_id BETWEEN ? AND ? AND w.is_default = 1 AND w.strongs NOT IN (${PART_OF_A_NAME.map((k) => `'${k}'`).join(',')}) AND ${oncePerName('w')}
       GROUP BY n.name_id ORDER BY here DESC, MIN(w.verse_id), n.name_id`,
    )
    .all(start, end) as Array<{ display_name: string; kind: string; meta: string | null; here: number }>;
  const people = names.map((n) => ({ display_name: n.display_name, kind: n.kind, description: n.kind === 'place' ? null : whatNameIs(n.meta, n.display_name), here: n.here }));

  const totals = { distinctive_vocabulary: vocab.length, ...(opts.wait ? {} : { top_cross_refs: nLinks }), ...(quotes ? { quotation_links: quotes.length } : {}), named_entities: people.length };
  const shown = {
    vocab: vocab.slice(0, L),
    quotes: (quotes ?? []).slice(0, L).map((r) => ({
      nt: formatVerseId(r.nt_verse_id),
      ot: r.spine_ot_verse_id ? formatVerseId(r.spine_ot_verse_id) : `${bookName(r.lxx_book_num)} ${r.lxx_chapter}:${r.lxx_verse} (LXX)`,
      tier: r.tier,
      strength: `${r.run_len}w`,
      shared_text: r.shared_text,
      ...(r.weak ? { weak: true } : {}),
    })),
    names: people.slice(0, L),
  };
  emit(
    opts,
    {
      query: at,
      mode: 'passage',
      passage: { ref: at, verses },
      note:
        `Each section lists its strongest ${L}; totals says how many there are, and a higher limit lists more. ` +
        'distinctive_vocabulary is the nouns, verbs and adjectives used far more here than in the rest of the Bible, by how surprising that is.' +
        (quotes === null ? " There are no quotation_links because the Septuagint isn't downloaded ('bible db download-lxx')." : shown.quotes.some((q) => q.weak) ? ` In quotation_links, ${WEAK_NOTE}` : ''),
      totals,
      distinctive_vocabulary: shown.vocab,
      ...(opts.wait ? { links_waiting: nLinks } : { top_cross_refs: links.map((x) => ({ from: formatVerseId(x.f), to: formatRange(x.s, x.e), votes: x.votes })) }),
      quotation_links: shown.quotes,
      named_entities: shown.names,
      next_steps: [
        `bible read "${at}" — read all of it before anything else, and what's around it`,
        `bible compare "<verse>" -t all — check divergence at key verses`,
        `bible word <strongs> — study the load-bearing words above`,
        opts.wait ? `bible quotes "${at}" — where its own wording comes back` : `bible quotes "${at}" and bible xref "<verse>" --text — follow the strongest connections`,
      ],
    },
    () =>
      [
        `${at} — ${verses} verses`,
        `\ndistinctive vocabulary (${vocab.length}, strongest first):`,
        table(shown.vocab.map((v) => [`  ${v.strongs}`, v.lemma ?? '', (v.gloss ?? '').slice(0, 24), `here ${v.here}`, `corpus ${v.corpus}`])),
        opts.wait ? (nLinks ? `\n${nLinks} cross-references wait: 'bible xref', once you've read it and written down what you see` : '') : links.length ? `\ntop cross-references (of ${nLinks}):\n` + table(links.map((x) => [`  ${formatVerseId(x.f)}`, '→', formatRange(x.s, x.e), `${x.votes} votes`])) : '',
        shown.quotes.length ? `\nquotation links (of ${quotes!.length}):\n` + table(shown.quotes.map((q) => [`  ${q.nt}`, '⇐', q.ot, q.tier, q.weak ? 'weak' : ''])) : '',
        shown.names.length ? `\nnames (${people.length}): ${shown.names.map((n) => `${n.display_name} (${n.kind}) ×${n.here}`).join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
  );
}

function surveyWord(db: Db, query: string, opts: Opts): void {
  const L = opts.limit;
  const tr = resolveTranslations(opts, opts.translation)[0]!;
  const phrase = `"${query.replace(/'/g, '’').replace(/"/g, '')}"`;
  const hits = (stem: boolean): { sql: string; args: unknown[] } => {
    const fts = ftsTableFor(tr, stem);
    return { sql: `SELECT DISTINCT verse_id FROM ${fts} WHERE ${fts.replace('user.', '')} MATCH ? AND translation_id = ?`, args: [phrase, tr] };
  };
  const versesWith = (h: { sql: string; args: unknown[] }): number => (db.prepare(`SELECT COUNT(*) n FROM (${h.sql})`).get(...h.args) as { n: number }).n;
  const english = versesWith(hits(false));

  // The same letters can be a Hebrew or Greek word: "chesed", "agape", and "sin",
  // which is a desert. A word written in its own script is that word. One in ours
  // is whichever the Bible uses more, and the other is still named.
  const norm = query.normalize('NFD').replace(/[֑-ׇ̀-ͯ]/g, '').replace(/ς/g, 'σ').toLowerCase().normalize('NFC');
  const written = (
    db.prepare('SELECT DISTINCT strongs FROM study.words WHERE (lemma_norm = ? OR lemma = ?) AND strongs IS NOT NULL').all(norm, query) as Array<{ strongs: string }>
  ).map((r) => plainKey(r.strongs));
  const originals = [...new Set(written.length ? written : norm.replace(/[^a-z]/g, '').length >= 3 ? spelledLike(db, query) : [])]
    .map((key) => {
      const w = bySense(key);
      const { n } = db.prepare(`SELECT COUNT(DISTINCT verse_id) n FROM study.words WHERE ${w.sql} AND is_default = 1`).get(...w.args) as { n: number };
      return { key, n };
    })
    .filter((o) => o.n > 0)
    .sort((a, z) => z.n - a.n);
  const named = (list: typeof originals): Array<{ strongs: string; lemma: string | null; gloss: string | null; verses: number }> =>
    list.map(({ key, n }) => {
      const w = bySense(key);
      const { lemma } = db.prepare(`SELECT lemma FROM study.words WHERE ${w.sql} AND is_default = 1 LIMIT 1`).get(...w.args) as { lemma: string | null };
      return { strongs: key, lemma, gloss: glossesOf(db, w)[0]?.gloss ?? null, verses: n };
    });

  if (originals.length > 0 && (written.length > 0 || originals[0]!.n > english)) {
    const dossiers = originals.slice(0, 4).map((o) => dossierOf(db, o.key, L));
    const others = named(originals.slice(4));
    emit(
      opts,
      {
        query,
        mode: 'lemma-or-translit',
        ...(english ? { as_english: { translation: tr, verses: english } } : {}),
        dossiers,
        ...(others.length ? { other_matches: others } : {}),
        next_steps: dossiers.map((d) => `bible word ${d.strongs} — full lexicon entries`),
      },
      () => dossiers.map(dossierText).join('\n\n') + (others.length ? `\n\nalso spelled this way: ${others.map((o) => `${o.strongs} ${o.lemma ?? ''} “${o.gloss ?? ''}”`).join(', ')}` : ''),
    );
    return;
  }

  if (english === 0) {
    const elsewhere = db
      .prepare('SELECT translation_id t, COUNT(DISTINCT verse_id) n FROM verse_fts WHERE verse_fts MATCH ? GROUP BY 1 ORDER BY n DESC')
      .all(phrase) as Array<{ t: string; n: number }>;
    fail(
      opts,
      elsewhere.length
        ? `'${query}' isn't in ${tr}, but it's in ${elsewhere.map((e) => `${e.t} (${e.n} verse${e.n === 1 ? '' : 's'})`).join(', ')}. Ask again with --translation ${elsewhere[0]!.t}.`
        : `'${query}' is not a Strong's number, a parseable reference, or a word found in ${tr}. Try a different form, or 'bible word ${query}' for lexicon lookup.`,
    );
  }

  const otherForms = Math.max(0, versesWith(hits(true)) - english);
  const dist = db
    .prepare(`SELECT CAST(verse_id/1000000 AS INT) b, COUNT(*) n FROM (${hits(false).sql}) GROUP BY b ORDER BY n DESC`)
    .all(...hits(false).args) as Array<{ b: number; n: number }>;
  const behind = wordsBehind(db, hits(false));
  // a third of the verses is more than company: one of the words it translates
  const dossiers = (['OT', 'NT'] as const).flatMap((t) => behind.filter((w) => w.testament === t && w.n >= w.of / 3).slice(0, 2)).map((w) => dossierOf(db, w.strongs, L));
  const also = named(originals);
  emit(
    opts,
    {
      query,
      mode: 'english',
      translation: tr,
      verses_containing: english,
      with_other_forms: english + otherForms,
      books: dist.length,
      distribution: dist.slice(0, L).map((d) => ({ book: bookName(d.b), verses: d.n })),
      underlying_original_words: behind,
      note:
        "underlying_original_words: found by which words share the English word's verses in each testament (n of its verses there), so the first is usually what's translated and a later one can be only its company. " +
        (behind.length ? 'A translation uses one English word for several, and several for one: follow the Hebrew and Greek words, not only the English.' : 'No Hebrew or Greek word stands behind enough of these verses to name one.'),
      dossiers,
      ...(also.length ? { spelled_the_same: also } : {}),
      next_steps: [
        `bible search "${query}" --book <range> — see the hits in a scope`,
        ...dossiers.map((d) => `bible lemma ${d.strongs} — every use of ${d.lemma ?? d.strongs}, however it's translated`),
        ...(otherForms ? [`bible search "${query}" --stem --count — with the ${otherForms} verses that have other forms of the word`] : []),
      ],
    },
    () =>
      [
        `'${query}' in ${tr}: ${english} verses of ${dist.length} books` + (otherForms ? ` (${otherForms} more have other forms of it)` : ''),
        'most in: ' + dist.slice(0, L).map((d) => `${bookName(d.b)} ${d.n}`).join(', '),
        behind.length ? `\nwords behind it:\n` + table(behind.map((u) => [`  ${u.strongs}`, u.lemma ?? '', u.gloss ?? '', `${u.n} of ${u.of} ${u.testament} verses`])) : '',
        ...dossiers.map((d) => '\n' + dossierText(d)),
        also.length ? `\nalso spelled this way: ${also.map((o) => `${o.strongs} ${o.lemma ?? ''} “${o.gloss ?? ''}”`).join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
  );
}
