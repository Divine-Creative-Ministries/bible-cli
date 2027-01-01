/**
 * Clause-level syntax search over the MACULA treebanks (bible-syntax.db):
 * "who did what to whom" — subject/verb/object/negation constraints resolved
 * against tree-annotated clause roles rather than word proximity.
 */
import type { Command } from 'commander';
import { byBookNum, formatVerseId, splitVerseId } from '../canon.js';
import { hasLinks, openStudy, openSyntax } from '../db/index.js';
import { bySense, isKnown, strongsOf } from '../evidence.js';
import { LINKS_NOTE, named } from '../links.js';
import { emit, emitNone, fail } from '../output.js';
import { parseScope, RefError } from '../refparse/index.js';
import { DEFAULT_TRANSLATION, intOpt, versesFor } from './read.js';

/** Roles a friendly constraint name expands to. */
const ROLE_SETS: Record<string, string[]> = {
  subject: ['s'],
  verb: ['v', 'vc'],
  object: ['o', 'o2'],
  any: ['s', 'v', 'vc', 'o', 'io', 'o2', 'p', 'pp', 'adv', 'aux'],
};

interface Term {
  kind: 'strongs' | 'lemma';
  lang?: 'H' | 'G'; // strongs only
  num?: number;
  strongs?: string; // the number with its letter, when one was given
  norm?: string; // normalized lemma
  raw: string;
}

/** 'H2142' / 'G25' / 'g0026a' -> strongs term; anything else -> lemma term. */
export function parseTerm(input: string): Term {
  const m = input.trim().match(/^([HGhg])(\d{1,4})([A-Za-z]?)$/);
  if (m) {
    const lang = m[1]!.toUpperCase() as 'H' | 'G';
    const num = parseInt(m[2]!, 10);
    return {
      kind: 'strongs',
      lang,
      num,
      ...(m[3] ? { strongs: `${lang}${String(num).padStart(4, '0')}${m[3]}` } : {}),
      raw: input,
    };
  }
  // Lemma: normalize the same way the pipeline does (strip Hebrew pointing /
  // Greek diacritics, fold final sigma, lowercase).
  const norm = input
    .normalize('NFD')
    .replace(/[֑-ׇ̀-ͯ᪰-᫿]/g, '')
    .replace(/ς/g, 'σ')
    .toLowerCase()
    .normalize('NFC')
    .replace(/־/g, ' ')
    .trim();
  return { kind: 'lemma', norm, raw: input };
}

interface RoleRow {
  clause_id: number;
  role: string;
  verse_id: number;
  word_pos: number;
  surface: string;
  lemma: string | null;
  strongs: string | null;
  embedded: number;
  negated: number;
}

interface ClauseRow {
  clause_id: number;
  verse_start: number;
  verse_end: number;
  lang: string;
  kind: string | null;
  rule: string | null;
  negated: number;
}

function refRange(start: number, end: number): string {
  if (start === end) return formatVerseId(start);
  const a = splitVerseId(start);
  const z = splitVerseId(end);
  if (a.bookNum === z.bookNum && a.chapter === z.chapter) return `${formatVerseId(start)}-${z.verse}`;
  return `${formatVerseId(start)} – ${formatVerseId(end)}`;
}

interface Constraint {
  name: string;
  roles: string[];
  term: Term;
}

/**
 * The words that can fill one constraint, as conditions on a row of clause_roles,
 * or of referents, whose word is somewhere else (`verse` is the column for where).
 *
 * A number's letter means one thing in the words table and another in the trees
 * (H2617A there is chesed, and H2617a here is the "shame" of Proverbs 14:34), and
 * the trees have none at all for most words that have one there. So a lettered
 * number is found by the plain one, in the verses where that sense is used.
 */
function wordSql(db: ReturnType<typeof openSyntax>, { term }: Constraint, verse = 'verse_id'): { sql: string; args: unknown[] } {
  if (term.kind === 'lemma') return { sql: '(lemma_norm = ? OR lemma = ?)', args: [term.norm, term.raw] };
  // H and G numbers overlap, and the first letter of the key is which
  const byNumber = { sql: 'strongs_num = ? AND strongs GLOB ?', args: [term.num, `${term.lang}*`] as unknown[] };
  if (!term.strongs) return byNumber;
  const st = strongsOf(openStudy(), term.raw)!;
  if (isKnown(db, st)) {
    const sense = bySense(st.key);
    return { sql: `${byNumber.sql} AND ${verse} IN (SELECT verse_id FROM study.words WHERE ${sense.sql} AND is_default = 1)`, args: [...byNumber.args, ...sense.args] };
  }
  // the trees' own letters, which are small: H1886a is the article
  return { sql: 'strongs = ?', args: [term.strongs.replace(/[A-Z]$/, (l) => l.toLowerCase())] };
}

export function registerSyntaxCommand(program: Command): void {
  program
    .command('syntax')
    .description(
      'Clause search over the MACULA treebanks: who did what to whom. Examples: bible syntax --subject H430 --verb H2142 · bible syntax --verb G4100 --negated',
    )
    .option('--subject <q>', "Strong's number or lemma that must appear in the clause's subject")
    .option('--verb <q>', "Strong's number or lemma of the clause's verb (or copula)")
    .option('--object <q>', "Strong's number or lemma in the clause's (direct or second) object")
    .option('--role-any <q>', "Strong's number or lemma appearing in any role of the clause")
    .option('--negated', 'only clauses the trees mark as negated (Hebrew לא/אל/אין, Greek οὐ/μή family)')
    .option('-b, --book <scope>', "limit scope: book, range, 'ot', 'nt'")
    .option('-l, --limit <n>', 'max clauses listed (default 20)', intOpt, 20)
    .option('--json', 'output JSON')
    .action((opts: { subject?: string; verb?: string; object?: string; roleAny?: string; negated?: boolean; book?: string; limit: number; json?: boolean }) => {
      const constraints: Constraint[] = [];
      for (const [optName, roleKey] of [
        ['subject', 'subject'],
        ['verb', 'verb'],
        ['object', 'object'],
        ['roleAny', 'any'],
      ] as const) {
        const v = opts[optName];
        if (v) constraints.push({ name: roleKey, roles: ROLE_SETS[roleKey]!, term: parseTerm(v) });
      }
      if (constraints.length === 0 && !opts.negated) {
        fail(opts, 'Give at least one constraint: --subject, --verb, --object, --role-any, or --negated. Example: bible syntax --subject H430 --verb H2142');
      }

      const languages = new Set(constraints.map(({ term }) => term.lang ?? (/[\u0590-\u05FF]/.test(term.raw) ? 'H' : 'G')));
      if (languages.size > 1) fail(opts, `That mixes Hebrew and Greek words (${constraints.map((c) => c.term.raw).join(', ')}), and no clause has both.`);

      const db = openSyntax();
      const links = hasLinks();
      const filled = constraints.map((c) => {
        const roles = c.roles.map(() => '?').join(',');
        const word = wordSql(db, c);
        const written = {
          sql: `c.clause_id IN (SELECT clause_id FROM syntax.clause_roles WHERE role IN (${roles}) AND ${word.sql}${c.name === 'verb' && opts.negated ? ' AND negated = 1' : ''})`,
          args: [...c.roles, ...word.args] as unknown[],
        };
        // "I will remember" writes no subject, and "took him" writes no name: who that is comes from the links
        const meant = links && c.name !== 'verb' ? wordSql(db, c, 'at_verse_id') : null;
        return {
          name: c.name,
          raw: c.term.raw,
          written,
          ...(meant
            ? {
                sql: `(${written.sql} OR c.clause_id IN (SELECT clause_id FROM syntax.referents WHERE role IN (${roles}) AND ${meant.sql}))`,
                args: [...written.args, ...c.roles, ...meant.args],
              }
            : written),
          known: () => db.prepare(`SELECT 1 FROM syntax.clause_roles WHERE ${word.sql} LIMIT 1`).get(...word.args) !== undefined,
        };
      });
      const conds = filled.map((f) => f.sql);
      const args = filled.flatMap((f) => f.args);
      // the same with every word written in the clause itself
      const inWords = { conds: filled.map((f) => f.written.sql), args: filled.flatMap((f) => f.written.args) };
      // everything asked for but who does it, for counting the clauses that don't say
      const rest: { conds: string[]; args: unknown[] } = {
        conds: filled.filter((f) => f.name !== 'subject').map((f) => f.sql),
        args: filled.filter((f) => f.name !== 'subject').flatMap((f) => f.args),
      };
      const also = (sql: string, more: unknown[] = []): void => {
        for (const w of [{ conds, args }, inWords, rest]) {
          w.conds.push(sql);
          w.args.push(...more);
        }
      };
      if (opts.negated) also('c.negated = 1');
      if (opts.book) {
        try {
          const scope = parseScope(opts.book);
          // Interval overlap, not containment: a clause can start before the
          // requested range and still have words inside it.
          also('(' + scope.map(() => '(c.verse_end >= ? AND c.verse_start <= ?)').join(' OR ') + ')', scope.flatMap((s) => [s.start, s.end]));
        } catch (e) {
          if (e instanceof RefError) fail(opts, e.message);
          throw e;
        }
      }
      const where = conds.join(' AND ');

      const count = (sql: string, with_: unknown[]): number => (db.prepare(`SELECT COUNT(*) n FROM syntax.clauses c WHERE ${sql}`).get(...with_) as { n: number }).n;
      const total = count(where, args);
      const written = links ? count(inWords.conds.join(' AND '), inWords.args) : total;
      const linkedNote =
        total > written
          ? `${total - written} of the ${total} ${total - written === 1 ? "doesn't" : "don't"} write the word: a verb's ending or a pronoun stands for it, and named_in is where it's written. ${LINKS_NOTE}`
          : undefined;
      // Hebrew and Greek verbs carry their subject, so most clauses never write it.
      // God is written in 4 of the clauses about remembering, and 181 write nobody.
      // The links say who that is in nearly all of them, and older data has none.
      const nobody = (table: string): string => `NOT EXISTS (SELECT 1 FROM syntax.${table} r WHERE r.clause_id = c.clause_id AND r.role = 's')`;
      const unnamed =
        opts.subject && rest.conds.length > 0 ? count([...rest.conds, nobody('clause_roles'), ...(links ? [nobody('referents')] : [])].join(' AND '), rest.args) : 0;
      const unnamedNote = unnamed
        ? `${unnamed} more clause${unnamed === 1 ? ' fits' : 's fit'} everything but the subject and ${unnamed === 1 ? "doesn't" : "don't"} say who it is, so ${unnamed === 1 ? "it isn't" : "they aren't"} counted here. Leave --subject out to read ${unnamed === 1 ? 'it' : 'them'} in context.` +
          (links ? '' : " A newer syntax database knows who most of them are: 'bible db download-syntax'.")
        : undefined;
      const note = [linkedNote, unnamedNote].filter(Boolean).join(' ') || undefined;
      if (total === 0) {
        const typo = filled.find((f) => !f.known());
        if (typo) fail(opts, `'${typo.raw}' isn't in the clause data. Check the Strong's number or the lemma's spelling with 'bible word'.`);
        const each = Object.fromEntries(filled.map((f) => [f.name, count(f.sql, f.args)]));
        emitNone(
          opts,
          { by_book: [], clauses: [], clauses_with_each: each, ...(unnamed ? { subject_not_named: unnamed } : {}) },
          `No clause${opts.book ? ` in ${opts.book}` : ''} has ${filled.length > 1 ? 'all of that at once' : 'that'}${filled.length > 1 ? ` (by themselves, in the whole Bible: ${filled.map((f) => `${f.name} ${f.raw} in ${each[f.name]}`).join(', ')})` : ''}.` +
            (unnamedNote ? ` ${unnamedNote}` : ''),
        );
        return;
      }
      const byBook = db
        .prepare(`SELECT CAST(c.verse_start/1000000 AS INT) book_num, COUNT(*) n FROM syntax.clauses c WHERE ${where} GROUP BY 1 ORDER BY 1`)
        .all(...args) as Array<{ book_num: number; n: number }>;

      const rows = db
        .prepare(`SELECT c.clause_id, c.verse_start, c.verse_end, c.lang, c.kind, c.rule, c.negated FROM syntax.clauses c WHERE ${where} ORDER BY c.verse_start, c.clause_id LIMIT ?`)
        .all(...args, opts.limit + 1) as ClauseRow[];
      const truncated = rows.length > opts.limit;
      const shown = truncated ? rows.slice(0, opts.limit) : rows;

      const roleStmt = db.prepare(
        'SELECT clause_id, role, verse_id, word_pos, surface, lemma, strongs, embedded, negated FROM syntax.clause_roles WHERE clause_id = ? ORDER BY verse_id, word_pos, rowid',
      );
      const meantStmt = links
        ? db.prepare('SELECT DISTINCT role, surface, lemma, strongs, english, at_verse_id FROM syntax.referents WHERE clause_id = ? AND role IS NOT NULL ORDER BY at_verse_id, at_word_num')
        : null;
      const clauses = shown.map((c) => {
        const roleRows = roleStmt.all(c.clause_id) as RoleRow[];
        const byRole = new Map<string, RoleRow[]>();
        for (const r of roleRows) {
          if (!byRole.has(r.role)) byRole.set(r.role, []);
          byRole.get(r.role)!.push(r);
        }
        // When a slot has the clause's own words, drop the embedded duplicates
        // from display; a purely clausal constituent shows its words directly.
        for (const [role, rs] of byRole) {
          if (rs.some((r) => r.embedded === 0)) byRole.set(role, rs.filter((r) => r.embedded === 0));
        }
        const meant = (meantStmt?.all(c.clause_id) ?? []) as Array<Parameters<typeof named>[0] & { role: string }>;
        const slots: Record<string, Array<Record<string, unknown>>> = Object.fromEntries(
          [...byRole.entries()].map(([role, rs]) => [
            role,
            rs.map((r) => ({ surface: r.surface, lemma: r.lemma, strongs: r.strongs, ...(r.embedded ? { embedded: true } : {}) })),
          ]),
        );
        for (const r of meant) (slots[r.role] ??= []).push({ ...named(r) });
        // Verse text: default translation, capped at the clause's first two verses.
        const textEnd = Math.min(c.verse_end, c.verse_start + 1);
        const text = versesFor(DEFAULT_TRANSLATION, c.verse_start, textEnd)
          .map((v) => v.text.trim())
          .join(' ');
        return {
          clause_id: c.clause_id,
          ref: refRange(c.verse_start, c.verse_end),
          verse_start: c.verse_start,
          verse_end: c.verse_end,
          lang: c.lang,
          rule: c.rule,
          negated: c.negated === 1,
          roles: slots,
          text: text || undefined,
        };
      });

      emit(
        opts,
        {
          total,
          truncated,
          hint: truncated ? 'More clauses exist; raise --limit or narrow with --book.' : undefined,
          ...(links ? { written } : {}),
          ...(unnamed ? { subject_not_named: unnamed } : {}),
          ...(note ? { note } : {}),
          by_book: byBook.map((b) => ({ book: byBookNum.get(b.book_num)?.name ?? String(b.book_num), n: b.n })),
          clauses,
        },
        () => {
          const dist = byBook.map((b) => `${byBookNum.get(b.book_num)?.name ?? b.book_num} ${b.n}`).join(', ');
          const lines: string[] = [`${total} clause${total === 1 ? '' : 's'}${total > written ? `, ${written} with the word written in ${written === 1 ? 'it' : 'them'}` : ''}  (${dist})`, ''];
          for (const c of clauses) {
            const flags = [c.negated ? 'negated' : null, c.rule].filter(Boolean).join(', ');
            lines.push(`${c.ref}${flags ? `  [${flags}]` : ''}`);
            for (const role of ['s', 'v', 'vc', 'o', 'o2', 'io', 'p'] as const) {
              const all = c.roles[role] as Array<{ surface: string; strongs: string | null; english?: string | null; named_in?: string }> | undefined;
              if (!all) continue;
              const rs = all.filter((r) => !r.named_in);
              const who = all.filter((r) => r.named_in).map((r) => `${r.english ?? r.surface}${r.strongs ? ` ${r.strongs}` : ''}, named in ${r.named_in}`);
              const label = { s: 'subject', v: 'verb', vc: 'copula', o: 'object', o2: 'object2', io: 'ind.obj', p: 'pred' }[role];
              const capped = rs.slice(0, 12);
              const strongsList = [...new Set(capped.map((r) => r.strongs).filter(Boolean))].join(' ');
              lines.push(
                `  ${label!.padEnd(7)} ${capped.map((r) => r.surface).join(' ')}${rs.length > capped.length ? ' …' : ''}${strongsList ? `  (${strongsList})` : ''}${who.length ? `${rs.length ? '  ' : ''}→ ${who.join('; ')}` : ''}`,
              );
            }
            if (c.text) lines.push(`  ${c.text.length > 220 ? c.text.slice(0, 220) + '…' : c.text}`);
            lines.push('');
          }
          if (truncated) lines.push('… truncated (raise --limit or add --book)');
          if (note) lines.push(note);
          return lines.join('\n');
        },
      );
    });
}
