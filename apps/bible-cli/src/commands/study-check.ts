import type { Command } from 'commander';
import type Database from 'better-sqlite3';
import { formatRange } from '@divine-creative-ministries/bible-core/format';
import { alreadyLinked, type AlreadyLinked } from '../already.js';
import { formatVerseId } from '../canon.js';
import { hasLinks, openCore, openStudy } from '../db/index.js';
import { bySense, glossesOf, IS_CONTENT, IS_NAME, IS_WORD, plainGloss } from '../evidence.js';
import { emit, fail } from '../output.js';
import { eachRef } from '../refs.js';
import { RefError } from '../refparse/index.js';
import { chapterList, chapterOf, readingOf, stillToDo, type Chapter, type CheckNote, type Range, type Reading, type SeenAgain } from '../study/check.js';
import { defaultSession, loadSession, NOTE_STATUSES, NOTE_TYPES, resolveScope, StudyError, type NoteStatus, type NoteType } from '../study/session.js';
import { DEFAULT_TRANSLATION, refOrFail, versesFor } from './read.js';

/** How often a word can be used and still say something about the verses that share it. */
const NOT_EVERYWHERE = 400;
const MOST_NOTES = 50;
const MOST_VERSES = 30; // under one reference
const MOST_IN_A_NOTE = 100;
const NOTE = "An empty still_to_do means the study was read, anchored and tested. It doesn't mean it's right.";
const ON_NEW =
  "already_linked is whether readers' votes or shared wording tie a finding's passages together. A passage in not_linked may be the study's own find, so it needs the most evidence. Say that it isn't in the links kept here, and never that it's new or that nobody has seen it.";

/** Exact verses for a list of references. */
function versesOf(opts: { json?: boolean }, refs: string, whose: string): number[] {
  const ids = eachRef(refs)
    .flatMap((part) => {
      const ref = refOrFail(opts, part);
      const rows = openCore().prepare('SELECT verse_id FROM verses WHERE verse_id BETWEEN ? AND ? ORDER BY verse_id').all(ref.start, ref.end) as Array<{ verse_id: number }>;
      if (rows.length === 0) fail(opts, `${whose}: no verses found for '${part}'.`);
      if (rows.length > MOST_VERSES) fail(opts, `${whose}: '${part}' is ${rows.length} verses. Name the ones the note is about, at most ${MOST_VERSES} together.`);
      return rows.map((r) => r.verse_id);
    });
  if (ids.length === 0) fail(opts, `${whose} has no verses. Every note is about particular verses: give them in refs.`);
  const all = [...new Set(ids)].sort((a, z) => a - z);
  if (all.length > MOST_IN_A_NOTE) fail(opts, `${whose} is about ${all.length} verses. Name the ${MOST_IN_A_NOTE} or fewer it stands on.`);
  return all;
}

/** A notebook handed over as JSON, with a plain sentence for whatever's wrong with it. */
function handedOver(opts: { json?: boolean }, raw: string): CheckNote[] {
  let given: unknown;
  try {
    given = JSON.parse(raw);
  } catch {
    fail(opts, '--notes must be JSON: [{"type":"observation","text":"…","refs":"Ruth 1:8"}]');
  }
  if (!Array.isArray(given) || given.length === 0) fail(opts, '--notes must be a list with at least one note.');
  if (given.length > MOST_NOTES) fail(opts, `--notes has ${given.length} notes. Send at most ${MOST_NOTES}: the ones the answer stands on.`);
  const notes = given.map((n: Record<string, unknown> | null, i): CheckNote => {
    const whose = `Note #${i + 1}`;
    const type = n?.type as NoteType;
    if (!NOTE_TYPES.includes(type)) fail(opts, `${whose}: type must be one of ${NOTE_TYPES.join(', ')}.`);
    if (typeof n!.text !== 'string' || !n!.text.trim()) fail(opts, `${whose} has no text.`);
    if (typeof n!.refs !== 'string') fail(opts, `${whose} has no verses. Every note is about particular verses: give them in refs, like "Ruth 1:8, Ruth 2:20".`);
    if (n!.status !== undefined && !NOTE_STATUSES.includes(n!.status as NoteStatus)) fail(opts, `${whose}: status must be one of ${NOTE_STATUSES.join(', ')}.`);
    return {
      id: i + 1,
      type,
      text: n!.text.trim(),
      refs: versesOf(opts, n!.refs, whose),
      ...(n!.against !== undefined && n!.against !== null ? { against: Number(n!.against) } : {}),
      ...(type === 'pattern' ? { status: (n!.status as NoteStatus | undefined) ?? 'open' } : {}),
    };
  });
  for (const n of notes) {
    if (n.type !== 'counterexample') continue;
    if (notes[(n.against ?? 0) - 1]?.type !== 'pattern') {
      fail(opts, `Note #${n.id} is a counterexample, so 'against' must be the number of the pattern it tests, counting the notes from 1.`);
    }
  }
  return notes;
}

function chaptersIn(ranges: Range[]): Chapter[] {
  const out = new Map<number, number[]>();
  const verses = openCore().prepare('SELECT verse_id FROM verses WHERE verse_id BETWEEN ? AND ? AND verse > 0 ORDER BY verse_id');
  // "Ruth, Ruth 1" is Ruth, and its verses are counted once
  let done = 0;
  for (const r of [...ranges].sort((a, z) => a.start - z.start)) {
    const from = Math.max(r.start, done + 1);
    done = Math.max(done, r.end);
    for (const { verse_id } of verses.iterate(from, r.end) as Iterable<{ verse_id: number }>) {
      const at = chapterOf(verse_id);
      const have = out.get(at);
      if (have) have.push(verse_id);
      else out.set(at, [verse_id]);
    }
  }
  return [...out].map(([id, ids]) => ({ id, verses: ids }));
}

const scopes = (opts: { json?: boolean }, raw: string): Range[] =>
  eachRef(raw)
    .flatMap((part) => {
      try {
        return resolveScope(part);
      } catch (e) {
        if (e instanceof RefError || e instanceof StudyError) fail(opts, e.message);
        throw e;
      }
    });

interface Shared {
  strongs: string;
  find: { sql: string; args: unknown[] };
  n: number;
  verses: number[];
  name: boolean;
  across: boolean;
}

/**
 * The words a pattern's verses have in common, and where else two of them come
 * together. It's the question a reader of the whole Bible asks next: where have
 * I heard this before? A pattern with verses in both Testaments shares Greek
 * words with the Hebrew ones the Septuagint puts them for.
 */
function seenAgain(db: Database.Database, refs: number[]): SeenAgain {
  const among = refs.map(() => '?').join(',');
  const has = new Map<string, Set<number>>();
  const add = (strongs: string, verse: number): void => void has.set(strongs, (has.get(strongs) ?? new Set()).add(verse));
  const names = new Set<string>();
  for (const w of db
    .prepare(
      `SELECT verse_id, CASE WHEN lang = 'G' THEN 'G' ELSE 'H' END || printf('%04d', strongs_num) strongs, MAX(${IS_NAME}) name FROM study.words
       WHERE verse_id IN (${among}) AND is_default = 1 AND strongs_num IS NOT NULL AND ${IS_WORD} AND ${IS_CONTENT} GROUP BY 1, 2`,
    )
    .all(...refs) as Array<{ verse_id: number; strongs: string; name: number }>) {
    add(w.strongs, w.verse_id);
    if (w.name) names.add(w.strongs);
  }
  const across = new Set<string>();
  if (hasLinks() && refs.some((v) => v < 40_000_000) && refs.some((v) => v > 40_000_000)) {
    for (const l of db
      .prepare(`SELECT DISTINCT verse_id, printf('H%04d', strongs_num) hebrew, printf('G%04d', greek_num) greek FROM syntax.septuagint WHERE verse_id IN (${among}) AND greek_num IS NOT NULL AND strongs_num IS NOT NULL`)
      .all(...refs) as Array<{ verse_id: number; hebrew: string; greek: string }>) {
      if (!has.has(l.greek)) continue;
      add(l.greek, l.verse_id);
      across.add(l.greek);
      // it's one word shared, and it goes by the Greek
      has.get(l.hebrew)?.delete(l.verse_id);
    }
  }

  const shared: Shared[] = [...has]
    .filter(([, at]) => at.size > 1)
    .map(([strongs, at]) => {
      const find = bySense(strongs);
      const verses = (db.prepare(`SELECT DISTINCT verse_id FROM study.words WHERE ${find.sql} AND is_default = 1`).all(...find.args) as Array<{ verse_id: number }>).map((r) => r.verse_id);
      return { strongs, find, n: at.size, verses, name: names.has(strongs), across: across.has(strongs) };
    })
    .sort((a, z) => Number(a.name) - Number(z.name) || z.n - a.n || a.verses.length - z.verses.length);
  const telling = shared.filter((w) => w.verses.length <= NOT_EVERYWHERE).slice(0, 8);
  for (const w of telling) {
    if (w.across) w.verses.push(...(db.prepare('SELECT DISTINCT verse_id FROM syntax.septuagint WHERE greek_num = ?').all(Number(w.strongs.slice(1))) as Array<{ verse_id: number }>).map((r) => r.verse_id));
  }

  const lemmaOf = (w: Shared): string | null => (db.prepare(`SELECT lemma FROM study.words WHERE ${w.find.sql} AND is_default = 1 AND lemma IS NOT NULL LIMIT 1`).get(...w.find.args) as { lemma: string } | undefined)?.lemma ?? null;
  const said = (w: Shared): SeenAgain['words'][number] => {
    const gloss = glossesOf(db, w.find)[0]?.gloss;
    return { strongs: w.strongs, lemma: lemmaOf(w), gloss: gloss ? plainGloss(gloss) : null, in_your_verses: w.n, verses_in_bible: w.verses.length };
  };
  const words = telling.map(said);

  // A word in all of the pattern's verses is more of the pattern than one in two
  // of them. Names say whose story it is, so by themselves they aren't it coming again.
  const at = new Map<number, { weight: number; words: string[]; more: boolean }>();
  telling.forEach((w, i) =>
    w.verses.forEach((v) => {
      const here = at.get(v) ?? { weight: 0, words: [], more: false };
      at.set(v, { weight: here.weight + (w.name ? w.n / 4 : w.n), words: [...here.words, words[i]!.lemma ?? w.strongs], more: here.more || !w.name });
    }),
  );
  const mine = new Set(refs);
  const together = [...at].filter(([v, here]) => here.words.length > 1 && here.more && !mine.has(v)).sort((a, z) => z[1].weight - a[1].weight || a[0] - z[0]);
  return {
    words,
    common: shared.filter((w) => w.verses.length > NOT_EVERYWHERE && !telling.includes(w)).slice(0, 4).map(said),
    elsewhere: { total: together.length, verses: together.slice(0, 12).map(([verse_id, here]) => ({ verse_id, words: here.words })) },
  };
}

/** "Genesis 22:1-3, Genesis 22:8" */
function refsText(ids: number[]): string {
  const runs: Array<[number, number]> = [];
  for (const id of ids) {
    const last = runs[runs.length - 1];
    if (last && last[1] === id - 1) last[1] = id;
    else runs.push([id, id]);
  }
  return runs.map(([a, z]) => formatRange(a, z)).join(', ');
}

/** What a study puts forward, which is what can be somebody else's find already. */
const isFinding = (n: CheckNote): boolean => (n.type === 'pattern' || n.type === 'conclusion') && n.status !== 'refuted';

function linkedText({ by_readers, by_wording, not_linked }: AlreadyLinked): string {
  const found = [
    ...by_readers.map((r) => `${r.from} and ${r.to} by readers (${r.votes} votes)`),
    ...by_wording.map((w) => `${w.from} and ${w.to} by wording (${w.tier})`),
  ];
  return [found.length ? `already linked: ${found.join('; ')}` : '', not_linked.length ? `not linked here to the rest: ${not_linked.join(', ')}` : ''].filter(Boolean).join('  |  ');
}

const short = (text: string, most: number): string => (text.length > most ? `${text.slice(0, most - 1)}…` : text);

export function registerStudyCheck(study: Command): void {
  study
    .command('check')
    .description(
      "Hold a study up to the text before you answer with it: the verses beside each note, where a pattern's words come together again, and what's unread or untested. Checks a session's notebook, or one given with --notes.",
    )
    .option('--notes <json>', `the whole notebook as JSON, when it isn't in a session: [{"type","text","refs","against"?,"status"?}]`)
    .option('--read <passages>', "what was read through, with --notes: 'Ruth; Genesis 38'")
    .option('--scope <passages>', "what the study is about, with --notes: 'Ruth'")
    .option('--name <session>', 'session to check (default: most recently updated)')
    .option('--json', 'output JSON')
    .action((opts: { notes?: string; read?: string; scope?: string; name?: string; json?: boolean }) => {
      let notes: CheckNote[];
      let read: Range[];
      let scope: { name: string; ranges: Range[] } | undefined;
      if (opts.notes !== undefined) {
        notes = handedOver(opts, opts.notes);
        read = opts.read ? scopes(opts, opts.read) : [];
        scope = opts.scope ? { name: opts.scope, ranges: scopes(opts, opts.scope) } : undefined;
      } else {
        if (opts.read || opts.scope) fail(opts, '--read and --scope go with --notes. A session knows both by itself.');
        try {
          const s = opts.name ? loadSession(opts.name) : defaultSession();
          notes = s.notes.map((n) => ({ id: n.id, type: n.type, text: n.text, refs: n.refs, ...(n.links ? { against: n.links[0] } : {}), ...(n.status ? { status: n.status } : {}) }));
          read = [...new Set(s.read_log.map((r) => r.unit))].map((i) => s.units[i]!);
          scope = { name: s.scope.input, ranges: s.scope.ranges };
        } catch (e) {
          if (e instanceof StudyError) fail(opts, e.message);
          throw e;
        }
        if (notes.length === 0) fail(opts, 'The notebook is empty. Read, and write down what you see: bible study note "…" --type observation');
      }

      const db = openStudy();
      const chapters = [...new Set(notes.flatMap((n) => n.refs).map(chapterOf))].map((c) => ({ start: c * 1000, end: c * 1000 + 999 }));
      const noted = readingOf(chaptersIn(chapters), read);
      const about: (Reading & { name: string }) | undefined = scope && { name: scope.name, ...readingOf(chaptersIn(scope.ranges), read) };
      const again = new Map(notes.filter((n) => n.type === 'pattern' && n.status !== 'refuted' && n.refs.length > 1).map((n) => [n.id, seenAgain(db, n.refs)]));
      const todo = stillToDo({ notes, noted, ...(about ? { scope: about } : {}), seenAgain: again });

      const shown = notes.map((n) => {
        const seen = again.get(n.id);
        const linked = isFinding(n) ? alreadyLinked(db, n.refs) : undefined;
        return {
          id: n.id,
          type: n.type,
          ...(n.status ? { status: n.status } : {}),
          ...(n.against !== undefined ? { against: n.against } : {}),
          text: short(n.text, 160),
          refs: refsText(n.refs),
          verses: n.refs.slice(0, 4).flatMap((id) => versesFor(DEFAULT_TRANSLATION, id, id)).map((v) => ({ ref: formatVerseId(v.verse_id), text: short(v.text.trim(), 300) })),
          ...(n.refs.length > 4 ? { more_verses: n.refs.length - 4 } : {}),
          ...(seen
            ? {
                shared_words: seen.words,
                ...(seen.common.length ? { common_words_shared: seen.common.map(({ strongs, lemma, gloss, in_your_verses }) => ({ strongs, lemma, gloss, in_your_verses })) } : {}),
                together_elsewhere: { total: seen.elsewhere.total, verses: seen.elsewhere.verses.map((v) => ({ ref: formatVerseId(v.verse_id), words: v.words })) },
              }
            : {}),
          ...(linked ? { already_linked: linked } : {}),
        };
      });
      const reading = about ?? noted;
      emit(
        opts,
        {
          still_to_do: todo,
          read: {
            ...(about ? { scope: about.name } : {}),
            chapters: reading.chapters,
            read: reading.read,
            ...(reading.not_read.length ? { not_read: chapterList(reading.not_read) } : {}),
            ...(reading.partly.length ? { partly_read: chapterList(reading.partly) } : {}),
          },
          notes: shown,
          ...(shown.some((n) => n.already_linked) ? { on_what_is_new: ON_NEW } : {}),
          note: NOTE,
        },
        () => {
          const lines = [todo.length ? 'STILL TO DO' : 'Nothing left to do that this can see.', ...todo.map((t) => `  - ${t}`), ''];
          for (const n of shown) {
            lines.push(`#${n.id} ${n.type}${n.status ? ` (${n.status})` : ''}${n.against ? ` against #${n.against}` : ''}: ${n.text}`);
            for (const v of n.verses) lines.push(`    ${v.ref}  ${v.text}`);
            if (n.more_verses) lines.push(`    … ${n.more_verses} more verses`);
            if (n.shared_words?.length) lines.push(`    shared: ${n.shared_words.map((w) => `${w.lemma ?? ''} ${w.strongs} “${w.gloss ?? ''}” in ${w.in_your_verses} of yours, ${w.verses_in_bible} in the Bible`).join('; ')}`);
            if (n.common_words_shared?.length) lines.push(`    common words shared: ${n.common_words_shared.map((w) => `${w.lemma ?? ''} ${w.strongs} “${w.gloss ?? ''}” in ${w.in_your_verses} of yours`).join('; ')}`);
            if (n.together_elsewhere?.total) lines.push(`    together in ${n.together_elsewhere.total} other verse${n.together_elsewhere.total === 1 ? '' : 's'}: ${n.together_elsewhere.verses.map((v) => v.ref).join(', ')}`);
            if (n.already_linked) lines.push(`    ${linkedText(n.already_linked)}`);
          }
          lines.push('', ...(shown.some((n) => n.already_linked) ? [ON_NEW] : []), NOTE);
          return lines.join('\n');
        },
      );
    });
}
