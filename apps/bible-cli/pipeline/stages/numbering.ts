import type { Database } from 'better-sqlite3';
import * as path from 'node:path';
import { RAW, log, parseStepRef, stepRows, type StepRef } from '../lib.js';

/**
 * Where the Hebrew and the Greek number their verses differently from the English.
 *
 * It belongs to the core database, and is worked out here, for every build of it. It used
 * to be a side effect of reading the original words, so a build of the core database by
 * itself came out with an empty map, and shipped that way up to data-v0.3.0.
 */

/** The verse a row of tagged Greek belongs to: its own number, or the KJV's when ours has no such verse. */
export function greekPlace(ref: StepRef, has: (verseId: number) => boolean): number {
  if (has(ref.verseId) || !ref.native) return ref.verseId;
  return ref.native.bookNum * 1_000_000 + ref.native.chapter * 1_000 + ref.native.verse;
}

export function stageNumbering(core: Database): void {
  const insVerse = core.prepare('INSERT OR IGNORE INTO verses (verse_id, book_num, chapter, verse) VALUES (?,?,?,?)');
  const insMap = core.prepare('INSERT OR IGNORE INTO versification_map (tradition, book_num, chapter, verse, spine_verse_id) VALUES (?,?,?,?,?)');
  const on = core.prepare('SELECT 1 FROM verses WHERE verse_id = ?');
  const has = (v: number): boolean => on.get(v) !== undefined;
  const parts = (v: number): [number, number, number] => [Math.floor(v / 1_000_000), Math.floor((v % 1_000_000) / 1_000), v % 1_000];
  const refs = function* (files: string[]): Generator<StepRef> {
    for (const file of files) {
      for (const cells of stepRows(path.join(RAW, 'stepbible', file), /^[1-9A-Za-z]+\.\d+\.\d+/)) {
        const ref = parseStepRef(cells[0]!);
        if (ref) yield ref;
      }
    }
  };
  core.transaction(() => {
    for (const ref of refs(['TAHOT-1.txt', 'TAHOT-2.txt', 'TAHOT-3.txt', 'TAHOT-4.txt'])) {
      insVerse.run(ref.verseId, ...parts(ref.verseId));
      if (ref.native) insMap.run('Hebrew', ref.native.bookNum, ref.native.chapter, ref.native.verse, ref.verseId);
    }
    for (const ref of refs(['TAGNT-1.txt', 'TAGNT-2.txt'])) {
      const at = greekPlace(ref, has);
      insVerse.run(at, ...parts(at));
      if (at !== ref.verseId) insMap.run('Greek', ...parts(ref.verseId), at);
    }
  })();
  const n = Object.fromEntries((core.prepare('SELECT tradition t, COUNT(*) n FROM versification_map GROUP BY 1').all() as Array<{ t: string; n: number }>).map((r) => [r.t, r.n]));
  log(`numbered differently from the English: ${n.Hebrew ?? 0} Hebrew verses, ${n.Greek ?? 0} Greek`);
}
