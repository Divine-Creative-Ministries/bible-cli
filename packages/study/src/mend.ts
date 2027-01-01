/**
 * What two devices changed without hearing of each other. Of most records the
 * later change stands, and that's fine for a place in a plan or the name of a
 * color. It isn't for something you wrote, so here both are kept.
 *
 * Every device comes to the same result by itself, or only the one that still
 * has something to send does anything, so they never go back and forth.
 */
import type { Anchor, QuestionAnswer } from '@bible-cli/api-schema';
import { sha256 } from '@noble/hashes/sha2.js';
import type { Db, Value } from './host.ts';
import { unmarked } from './noteWords.ts';
import { ulid } from './ulid.ts';

type Row = Record<string, Value>;
/** `add`: what goes into the version that stands. `copy`: a record of its own for what it would have written over. */
export interface Both {
  add?: Row;
  copy?: Row;
}

const text = (x: Value | undefined): string => (typeof x === 'string' ? x.trim() : '');

/**
 * What's written in a record, each part as a short mark that's the same on every
 * device. `synced` has those of the version that this device and the others both
 * had last. So of two that changed it since, it's known which wrote in it, and
 * which only moved it, hid it or put it in a folder.
 */
const mark = (...of: Array<Value | undefined>): string => Array.from(sha256(new TextEncoder().encode(JSON.stringify(of.map((x) => (typeof x === 'string' ? x.trim() : (x ?? '')))))).slice(0, 6), (b) => b.toString(16).padStart(2, '0')).join('');
export const noteMarks = (r: Row): string => `${mark(r.title, r.body_md)}/${mark(r.answered_on, r.answer)}`;
export const questionMarks = (r: Row): string => mark(r.answer ? (JSON.parse(r.answer as string) as QuestionAnswer).body_md : '');
/** For each part: `other` when only that version has something new in it, `both` when it's in each, or nobody can tell any more, and null when there's nothing in the other one to keep. */
function newIn(marks: (r: Row) => string, stands: Row, other: Row, was: string | null): Array<'other' | 'both' | null> {
  const [a, b, w] = [marks(stands).split('/'), marks(other).split('/'), was?.split('/')];
  return b.map((m, i) => (m === a[i] || m === w?.[i] ? null : a[i] === w?.[i] ? 'other' : 'both'));
}
const lines = (t: string): string[] => t.split('\n').map((l) => l.trim()).filter(Boolean);
/** Whether `there` says something that would be gone with only `mine`. With `was`, what both began from: a line that was in that, and isn't in `mine`, was taken out on purpose. */
export function wouldLose(there: string, mine: string, was = ''): boolean {
  const [has, had] = [new Set(lines(mine)), new Set(lines(was))];
  return lines(there).some((l) => !has.has(l) && !had.has(l) && !mine.includes(l));
}
/** Two texts as one, and only once what's in both. */
const joined = (a: string, b: string): string => (a.includes(b) ? a : b.includes(a) ? b : `${a}\n\n${b}`);

/** What the other version of a note is called, so you can tell the two apart in a list. */
export const otherVersion = (title: string | null, body: string): string => `${title?.trim() || unmarked(body).split('\n')[0]!.slice(0, 60).trim() || 'A note'} (other version)`;
/** A note's other version as a note of its own. Its recordings stay with the first one. */
export const asItsOwn = (r: Row): Row => ({
  ...r,
  title: otherVersion(r.title as string | null, text(r.body_md)),
  spoken: 0,
  earlier: null,
  written_at: r.written_at ?? r.updated_at ?? null,
});

/** `was`: the marks of what both began from, when that's known. */
export function bothNotes(stands: Row, other: Row, was: string | null): Both {
  const [words, answer] = newIn(noteMarks, stands, other, was);
  const add: Row = {};
  let copy: Row | undefined;
  if (words === 'other') {
    for (const c of ['title', 'body_md', 'earlier', 'written_at']) add[c] = other[c] ?? null;
    if (other.spoken) add.spoken = other.spoken;
  } else if (words && wouldLose(text(other.body_md), text(stands.body_md))) copy = { ...asItsOwn(other), agent_visible: Math.min(Number(stands.agent_visible), Number(other.agent_visible)) };
  if (answer === 'other') Object.assign(add, { answered_on: other.answered_on ?? null, answer: other.answer ?? null });
  else if (answer && text(other.answer)) {
    const both = joined(text(stands.answer), text(other.answer));
    if (both !== text(stands.answer)) Object.assign(add, { answer: both, answered_on: stands.answered_on ?? other.answered_on ?? null });
  }
  return { add, ...(copy ? { copy } : {}) };
}

export function bothQuestions(stands: Row, other: Row, was: string | null): Both {
  const [who] = newIn(questionMarks, stands, other, was);
  if (!who || !other.answer) return {};
  // a question nobody had answered there
  if (!stands.answer) return { add: { answer: other.answer, status: 'answered' } };
  if (who === 'other') return { add: { answer: other.answer } };
  const [a, b] = [JSON.parse(stands.answer as string) as QuestionAnswer, JSON.parse(other.answer as string) as QuestionAnswer];
  const body_md = joined(a.body_md.trim(), b.body_md.trim());
  if (body_md === a.body_md.trim()) return {};
  const has = (r: Anchor) => a.refs.some((x) => x.start === r.start && x.end === r.end);
  return { add: { answer: JSON.stringify({ ...a, body_md, refs: [...a.refs, ...b.refs.filter((r) => !has(r))], sources: [...new Set([...a.sources, ...b.sources])] }) } };
}

type Hl = { id: string; verse_start: number; verse_end: number; color_key: string; tags: string; created_at: number; updated_at: number };
/**
 * A verse wears one color. Two devices that each changed part of the same
 * highlight leave it with two, and then the one you put on it last stays. The
 * rest of the other keeps its color. Goes by nothing but the records, ids
 * included, so each of your devices ends up with the same ones.
 */
export async function mendHighlights(db: Db): Promise<void> {
  const all = await db.getAllAsync<Hl>('SELECT id, verse_start, verse_end, color_key, tags, created_at, updated_at FROM highlights WHERE deleted_at IS NULL ORDER BY verse_start, id');
  for (let i = 0; i < all.length; ) {
    const some = [all[i]!];
    let end = all[i++]!.verse_end;
    while (i < all.length && all[i]!.verse_start <= end) {
      end = Math.max(end, all[i]!.verse_end);
      some.push(all[i++]!);
    }
    if (some.length > 1) await apart(db, some);
  }
}
async function apart(db: Db, some: Hl[]): Promise<void> {
  const last = [...some].sort((a, b) => b.created_at - a.created_at || b.updated_at - a.updated_at || (a.id < b.id ? 1 : -1));
  const at = Math.max(...some.map((h) => h.updated_at)) + 1;
  const pieces = new Map<Hl, Array<[number, number]>>(some.map((h) => [h, []]));
  for (let v = some[0]!.verse_start, was: Hl | undefined; v <= Math.max(...some.map((h) => h.verse_end)); v++) {
    const on = last.find((h) => h.verse_start <= v && v <= h.verse_end);
    if (on && on === was) pieces.get(on)!.at(-1)![1] = v;
    else if (on) pieces.get(on)!.push([v, v]);
    was = on;
  }
  for (const [h, [first, ...more]] of pieces) {
    if (!first) await db.runAsync('UPDATE highlights SET deleted_at = ?, updated_at = ? WHERE id = ?', at, at, h.id);
    else if (first[0] !== h.verse_start || first[1] !== h.verse_end) await db.runAsync('UPDATE highlights SET verse_start = ?, verse_end = ?, updated_at = ? WHERE id = ?', ...first, at, h.id);
    for (const [a, z] of more) {
      const id = ulid(h.created_at, sha256(new TextEncoder().encode(`${h.id}/${a}`)).slice(0, 10));
      await db.runAsync('INSERT OR REPLACE INTO highlights (id, verse_start, verse_end, color_key, tags, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', id, a, z, h.color_key, h.tags, h.created_at, at);
    }
  }
}
