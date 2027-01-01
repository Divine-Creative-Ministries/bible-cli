/**
 * What you do with a report: sentences you mark in your own colors, and what you
 * write or say about it. A mark holds the sentence itself, not where it is, so it
 * shows on a later version of the report that still says the same.
 */
import type { HighlightKey, Note, ReportMark } from '@bible-cli/api-schema';
import { bump } from './host.ts';
import { plainWords } from './reportWords.ts';
import { notesWhere, transaction, userDb } from './shelf.ts';
import { ulid } from './ulid.ts';

/** This version of a report and the ones it took the place of, newest first. */
export async function versionsOf(id: string): Promise<string[]> {
  const rows = await (await userDb()).getAllAsync<{ id: string }>(
    // UNION, not UNION ALL: it stops even if two versions should ever name each other
    'WITH RECURSIVE v (id) AS (SELECT ? UNION SELECT r.replaces FROM research r JOIN v ON r.id = v.id WHERE r.replaces IS NOT NULL) SELECT id FROM v',
    id,
  );
  return rows.map((r) => r.id);
}
const holes = (all: readonly unknown[]) => all.map(() => '?').join(',');

/** What you've marked in a report, on this version or an earlier one. */
export async function marksOn(id: string): Promise<ReportMark[]> {
  const versions = await versionsOf(id);
  const rows = await (await userDb()).getAllAsync<ReportMark>(`SELECT * FROM report_marks WHERE deleted_at IS NULL AND research_id IN (${holes(versions)}) ORDER BY updated_at DESC, id DESC`, ...versions);
  // two devices may each have marked a sentence: the later color stands
  const seen = new Set<string>();
  return rows.filter((m) => !seen.has(m.quote) && seen.add(m.quote));
}

/** Marks sentences of a report, or takes their marks off with null. */
export async function markReport(id: string, quotes: readonly string[], color: HighlightKey | null): Promise<void> {
  const versions = await versionsOf(id);
  const now = Date.now();
  await transaction(async (db) => {
    for (const quote of new Set(quotes.map(plainWords).filter(Boolean))) {
      const had = await db.getAllAsync<{ id: string }>(`SELECT id FROM report_marks WHERE deleted_at IS NULL AND quote = ? AND research_id IN (${holes(versions)}) ORDER BY updated_at DESC, id DESC`, quote, ...versions);
      const [keep, ...rest] = color ? had : [undefined, ...had];
      for (const m of rest) await db.runAsync('UPDATE report_marks SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', now, now, m!.id);
      if (!color) continue;
      if (keep) await db.runAsync('UPDATE report_marks SET color_key = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', color, now, keep.id);
      else await db.runAsync('INSERT INTO report_marks (id, research_id, quote, color_key, created_at, updated_at) VALUES (?,?,?,?,?,?)', ulid(now), id, quote, color, now, now);
    }
  });
  bump('research');
}

/** What you've written or said about a report, oldest first. */
export async function notesForReport(id: string): Promise<Note[]> {
  const versions = await versionsOf(id);
  return notesWhere(`research_id IN (${holes(versions)}) ORDER BY created_at, id`, ...versions);
}
