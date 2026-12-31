/**
 * Whether what a study has put together is together already, in what's kept here:
 * readers' votes, and wording that two places share. It can say that a link is
 * there. It can't say that one is new, only that it isn't in these.
 */
import type Database from 'better-sqlite3';
import { formatRange } from '@divine-creative-ministries/bible-core/format';
import { DataError, openLxx } from './db/index.js';
import { chanceInGreek, chanceWithin } from './evidence.js';

interface Passage {
  start: number;
  end: number;
}

export interface AlreadyLinked {
  by_readers: Array<{ from: string; to: string; votes: number }>;
  by_wording: Array<{ from: string; to: string; tier: string; shared: string }>;
  /** the ones none of that ties to any of the others */
  not_linked: string[];
}

const MOST = 6;

/** A note's verses, as passages: what's in one chapter is one, since a chapter is read whole anyway. */
function passagesOf(refs: number[]): Passage[] {
  const chapters = new Map<number, Passage>();
  for (const v of refs) {
    const c = Math.floor(v / 1000);
    const has = chapters.get(c);
    if (has) has.end = v;
    else chapters.set(c, { start: v, end: v });
  }
  return [...chapters.values()];
}

const among = (refs: number[], p: Passage): number[] => refs.filter((v) => p.start <= v && v <= p.end);

/** Undefined when the verses are all in one chapter, where there's nothing to link. `refs` are in order. */
export function alreadyLinked(db: Database.Database, refs: number[]): AlreadyLinked | undefined {
  const passages = passagesOf(refs);
  if (passages.length < 2) return undefined;
  const marks = refs.map(() => '?').join(',');
  const at = (v: number): number => passages.findIndex((p) => p.start <= v && v <= p.end);
  const tied = new Set<number>();
  const readers = new Map<string, { a: number; b: number; to: Passage; from: number; votes: number }>();
  for (const r of db.prepare(`SELECT from_verse_id f, to_verse_start s, to_verse_end e, votes FROM cross_refs WHERE from_verse_id IN (${marks}) AND votes > 0`).iterate(...refs) as Iterable<{
    f: number;
    s: number;
    e: number;
    votes: number;
  }>) {
    const a = at(r.f);
    passages.forEach((p, b) => {
      if (a === b || !among(refs, p).some((v) => r.s <= v && v <= r.e)) return;
      tied.add(a).add(b);
      const pair = `${Math.min(a, b)}:${Math.max(a, b)}`;
      if ((readers.get(pair)?.votes ?? 0) < r.votes) readers.set(pair, { a, b, from: r.f, to: { start: r.s, end: r.e }, votes: r.votes });
    });
  }

  const wording: Array<{ from: Passage; to: Passage; tier: string; shared: string; words: number }> = [];
  const share = (from: Passage, to: Passage, tier: string, words: number, shared: string, chance: () => boolean): void => {
    const [a, b] = [passages.findIndex((p) => among(refs, p).some((v) => from.start <= v && v <= from.end)), passages.findIndex((p) => among(refs, p).some((v) => to.start <= v && v <= to.end))];
    if (a < 0 || b < 0 || a === b || chance()) return;
    tied.add(a).add(b);
    wording.push({ from, to, tier, shared, words });
  };
  const whole = { start: refs[0]!, end: refs.at(-1)! };
  for (const r of db
    .prepare('SELECT corpus, a_start, a_end, b_start, b_end, tier, run_len, shared_lemmas, n_verses FROM study.text_parallels WHERE a_end >= ? AND a_start <= ? AND b_end >= ? AND b_start <= ?')
    .iterate(whole.start, whole.end, whole.start, whole.end) as Iterable<{ corpus: string; a_start: number; a_end: number; b_start: number; b_end: number; tier: string; run_len: number; shared_lemmas: string; n_verses: number }>) {
    share({ start: r.a_start, end: r.a_end }, { start: r.b_start, end: r.b_end }, r.tier, r.run_len, r.shared_lemmas, () => r.n_verses === 1 && chanceWithin(db, r.corpus, r.shared_lemmas));
  }
  if (whole.start < 40_000_000 && whole.end > 40_000_000 && hasSeptuagint()) {
    for (const r of db.prepare(`SELECT nt_verse_id n, spine_ot_verse_id o, tier, match_level, run_len, shared_text FROM lxx.nt_quotations WHERE nt_verse_id IN (${marks}) AND spine_ot_verse_id IN (${marks})`).iterate(...refs, ...refs) as Iterable<{
      n: number;
      o: number;
      tier: string;
      match_level: string;
      run_len: number;
      shared_text: string;
    }>) {
      share({ start: r.o, end: r.o }, { start: r.n, end: r.n }, r.tier, r.run_len, r.shared_text, () => r.run_len > 0 && chanceInGreek(db, r.match_level, r.shared_text));
    }
  }

  return {
    by_readers: [...readers.values()].sort((a, z) => z.votes - a.votes).slice(0, MOST).map((r) => ({ from: formatRange(r.from), to: formatRange(r.to.start, r.to.end), votes: r.votes })),
    by_wording: wording.sort((a, z) => z.words - a.words).slice(0, MOST).map((w) => ({ from: formatRange(w.from.start, w.from.end), to: formatRange(w.to.start, w.to.end), tier: w.tier, shared: w.shared })),
    not_linked: passages.flatMap((p, i) => (tied.has(i) ? [] : [formatRange(p.start, p.end)])),
  };
}

/** The Septuagint is an optional download. */
function hasSeptuagint(): boolean {
  try {
    openLxx();
    return true;
  } catch (e) {
    if (e instanceof DataError) return false;
    throw e;
  }
}
