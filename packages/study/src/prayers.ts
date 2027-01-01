/**
 * What you've prayed for, when, and how it was answered. A prayer is a note like
 * any other, with two things more: the days you prayed it, and the day it was
 * answered. Each day is a record of its own, so marking one on your phone and one
 * on your computer keeps both.
 */
import { MAX_PRAYER_ANSWER } from '@bible-cli/api-schema';
import { idFrom } from './edits.ts';
import { bump, type Db } from './host.ts';
import { KEEPS_ITS_DAY, transaction, userDb } from './shelf.ts';

/** The same on every device, so one day is never there twice. */
export const prayedId = (note: string, day: string): string => idFrom(note, day);

/** Marks a day, or takes the mark off, dated `at`. */
export async function markDay(db: Db, note: string, day: string, on: boolean, at: number): Promise<void> {
  await db.runAsync(
    'INSERT INTO prayed (id, note_id, day, created_at, updated_at, deleted_at) VALUES (?,?,?,?,?,?) ON CONFLICT (id) DO UPDATE SET deleted_at = excluded.deleted_at, updated_at = MAX(excluded.updated_at, updated_at + 1)',
    prayedId(note, day), note, day, at, at, on ? null : at,
  );
}

/** You prayed it that day, or you didn't after all. */
export async function setPrayed(note: string, day: string, on: boolean): Promise<void> {
  await transaction(async (db) => {
    const had = await db.getFirstAsync('SELECT 1 AS yes FROM prayed WHERE id = ? AND deleted_at IS NULL', prayedId(note, day));
    if (!!had !== on) await markDay(db, note, day, on, Date.now());
  });
  bump('notes');
}

/** When it was answered, and what happened, if you say. Null when you're still praying for it. */
export async function setAnswered(note: string, answered: { on: string; how: string | null } | null): Promise<void> {
  const how = answered?.how?.trim().slice(0, MAX_PRAYER_ANSWER) || null;
  await (await userDb()).runAsync(`UPDATE notes SET answered_on = ?, answer = ?, ${KEEPS_ITS_DAY}, updated_at = MAX(?, updated_at + 1) WHERE id = ? AND deleted_at IS NULL`, answered?.on ?? null, how, Date.now(), note);
  bump('notes');
}
