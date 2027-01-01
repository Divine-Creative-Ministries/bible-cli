/**
 * Recordings. Each belongs to a note, which has its words once they've been
 * written down, and can be corrected without touching what was said. The sound
 * is kept in pieces in the same database as everything else: your devices share
 * it, locked like the rest, and agents are never given it.
 */
import type { Voice } from '@bible-cli/api-schema';
import { joined } from './edits.ts';
import { bump, type Value } from './host.ts';
import { eraseVoices, KEEPS_ITS_DAY, kvGet, kvSet, transaction, userDb } from './shelf.ts';
import { ulid } from './ulid.ts';
import { toBytes, toText } from './vault.ts';

/** Bytes in a piece: about half a minute of speech, and quick to lock on a phone. A multiple of 3, so each piece is text by itself. */
export const VOICE_PIECE = 96_000;
/** Steps in a recording's shape. */
export const SHAPE_STEPS = 60;

/**
 * Keeps a recording with its note. `read` gives the sound a piece at a time, so
 * a long one is never all in memory. All of it is kept or none of it. `at` is when
 * it was made, for one that took a while to get here.
 */
export async function saveVoice(v: { note_id: string; seconds: number; shape: string; bytes: number; at?: number }, read: (from: number, length: number) => Promise<Uint8Array> | Uint8Array): Promise<string> {
  const now = Date.now();
  const id = ulid(now);
  const parts = Math.max(1, Math.ceil(v.bytes / VOICE_PIECE));
  await transaction(async (db) => {
    const note = await db.getFirstAsync('SELECT id FROM notes WHERE id = ? AND deleted_at IS NULL', v.note_id);
    if (!note) throw new Error('That note is gone.');
    await db.runAsync('INSERT INTO voices (id, note_id, seconds, shape, parts, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', id, v.note_id, v.seconds, v.shape, parts, v.at ?? now, now);
    for (let n = 0; n < parts; n++) {
      const piece = await read(n * VOICE_PIECE, Math.min(VOICE_PIECE, v.bytes - n * VOICE_PIECE));
      await db.runAsync('INSERT INTO voice_parts (id, voice_id, n, data, created_at, updated_at) VALUES (?,?,?,?,?,?)', ulid(now), id, n, toText(piece), now, now);
    }
    await db.runAsync('UPDATE notes SET spoken = 1, written_at = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', v.at ?? null, now, v.note_id);
  });
  bump('notes');
  return id;
}

/** A recording, and how many of its pieces have reached this device. */
export type VoiceHere = Voice & { here: number };
const WITH_HERE = 'SELECT v.*, (SELECT COUNT(*) FROM voice_parts p WHERE p.voice_id = v.id AND p.deleted_at IS NULL) AS here FROM voices v WHERE v.deleted_at IS NULL';

export async function voicesOf(noteId: string): Promise<VoiceHere[]> {
  return (await userDb()).getAllAsync<VoiceHere>(`${WITH_HERE} AND v.note_id = ? ORDER BY v.created_at, v.id`, noteId);
}
export async function getVoice(id: string): Promise<VoiceHere | null> {
  return (await userDb()).getFirstAsync<VoiceHere>(`${WITH_HERE} AND v.id = ?`, id);
}
/** How long the recordings of each note are together, for a list of notes. */
export async function spokenSeconds(): Promise<Map<string, number>> {
  const rows = await (await userDb()).getAllAsync<{ note_id: string; s: number }>('SELECT note_id, SUM(seconds) AS s FROM voices WHERE deleted_at IS NULL GROUP BY note_id');
  return new Map(rows.map((r) => [r.note_id, r.s]));
}
/** One piece of the sound. Null when it hasn't reached this device yet. */
export async function voicePiece(id: string, n: number): Promise<Uint8Array | null> {
  const r = await (await userDb()).getFirstAsync<{ data: string }>('SELECT data FROM voice_parts WHERE voice_id = ? AND n = ? AND deleted_at IS NULL', id, n);
  return r && toBytes(r.data);
}

/** Leaves out the ones whose note is deleted: they're only here in case it's put back. */
const OF_NOTES = 'voice_id IN (SELECT v.id FROM voices v JOIN notes n ON n.id = v.note_id WHERE n.deleted_at IS NULL)';
/** Every piece of every recording as it's stored, for a backup, one at a time. */
export async function* voicePieces(): AsyncGenerator<Record<string, Value>> {
  const db = await userDb();
  for (let after = ''; ; ) {
    const row = await db.getFirstAsync<Record<string, Value>>(`SELECT * FROM voice_parts WHERE deleted_at IS NULL AND id > ? AND ${OF_NOTES} ORDER BY id`, after);
    if (!row) return;
    yield row;
    after = String(row.id);
  }
}
/** Characters all of that comes to, before any of it is read. */
export const voiceSize = async (): Promise<number> => (await (await userDb()).getFirstAsync<{ n: number | null }>(`SELECT SUM(LENGTH(data)) AS n FROM voice_parts WHERE deleted_at IS NULL AND ${OF_NOTES}`))?.n ?? 0;

/** Deletes one recording and keeps its words. A note with nothing else in it goes too; says whether it did. */
export async function deleteVoice(id: string): Promise<{ noteGone: boolean }> {
  const now = Date.now();
  let noteGone = false;
  await transaction(async (db) => {
    const v = await db.getFirstAsync<{ note_id: string }>('SELECT note_id FROM voices WHERE id = ?', id);
    await eraseVoices(db, 'id = ?', [id], now);
    if (!v || (await db.getFirstAsync('SELECT id FROM voices WHERE note_id = ? AND deleted_at IS NULL', v.note_id))) return;
    const note = await db.getFirstAsync<{ body_md: string }>('SELECT body_md FROM notes WHERE id = ? AND deleted_at IS NULL', v.note_id);
    noteGone = !note?.body_md.trim();
    await db.runAsync(`UPDATE notes SET spoken = 0, written_at = NULL, updated_at = MAX(?, updated_at + 1)${noteGone ? ', deleted_at = ?' : ''} WHERE id = ? AND deleted_at IS NULL`, now, ...(noteGone ? [now] : []), v.note_id);
  });
  bump('notes');
  return { noteGone };
}

export const withWords = joined;

/** Puts a recording's words in its note, after anything there. Once only, however often it's asked. They're from when they were said, so the note keeps its day. */
export async function writeWords(voiceId: string, words: string): Promise<boolean> {
  const now = Date.now();
  let wrote = false;
  await transaction(async (db) => {
    const v = await db.getFirstAsync<{ note_id: string; heard: number }>('SELECT note_id, heard FROM voices WHERE id = ? AND deleted_at IS NULL', voiceId);
    if (!v || v.heard) return;
    await db.runAsync('UPDATE voices SET heard = 1, updated_at = MAX(?, updated_at + 1) WHERE id = ?', now, voiceId);
    const note = words.trim() ? await db.getFirstAsync<{ body_md: string }>('SELECT body_md FROM notes WHERE id = ? AND deleted_at IS NULL', v.note_id) : null;
    if (note) await db.runAsync(`UPDATE notes SET body_md = ?, ${KEEPS_ITS_DAY}, updated_at = MAX(?, updated_at + 1) WHERE id = ?`, withWords(note.body_md, words), now, v.note_id);
    wrote = !!note;
  });
  await stopWaiting(voiceId);
  bump('notes');
  return wrote;
}

// what was recorded here and still has to be written down. Only this device tries, so two never write the same words
export const toHear = async (): Promise<string[]> => (await kvGet<string[]>('toHear')) ?? [];
export async function waitToHear(id: string): Promise<void> {
  await kvSet('toHear', [...new Set([...(await toHear()), id])]);
}
export async function stopWaiting(id: string): Promise<void> {
  const all = await toHear();
  if (all.includes(id)) await kvSet('toHear', all.filter((x) => x !== id));
}

/** Loudness from start to end as digits. `levels` are decibels, 0 the loudest; anything under -50 is as good as silence. */
export function shapeOf(levels: readonly number[], steps = SHAPE_STEPS): string {
  if (!levels.length) return '';
  const count = Math.min(steps, levels.length);
  const peaks = Array.from({ length: count }, (_, i) => {
    const some = levels.slice(Math.floor((i * levels.length) / count), Math.max(Math.floor(((i + 1) * levels.length) / count), Math.floor((i * levels.length) / count) + 1));
    return Math.max(0, (Math.max(...some.map((x) => (Number.isFinite(x) ? x : -160))) + 50) / 50);
  });
  // someone speaking softly still has a shape
  const top = Math.max(...peaks, 0.2);
  return peaks.map((p) => Math.min(9, Math.round((p / top) * 9))).join('');
}

/** "0:42", "12:05" */
export const runTime = (seconds: number): string => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
/** "42 seconds", "1 minute 5 seconds": how a screen reader should say it. */
export function runTimeSaid(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const n = (x: number, one: string) => (x ? [`${x} ${one}${x === 1 ? '' : 's'}`] : []);
  return [...n(Math.floor(s / 60), 'minute'), ...n(s % 60, 'second')].join(' ') || '0 seconds';
}
