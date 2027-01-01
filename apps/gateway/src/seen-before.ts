/**
 * check_study, with one more thing beside each finding: whether scholars tie its
 * passages together too. The Scripture server has already said whether readers or
 * shared wording do (`already_linked`). A note in the Tyndale Open Study Notes
 * that's on one of them and sends its reader to another counts here.
 *
 * It's there for credit, and so that nobody calls a find new that isn't. What the
 * note says never comes with it. A study should stand on what it saw in the text,
 * and an assistant that's handed a scholar's words at the end leans on them.
 */
import { byBookNum, parseRef } from '@divine-creative-ministries/bible-core';
import { passageName } from '@bible-cli/scripture/names';
import { NAME, pieces, type Passage, type StudyNotes } from '@bible-cli/study-notes';
import type { Env } from './env.ts';
import { notesIn } from './study-bible.ts';

/** The findings an answer would stand on, and the chapters each has the most to do with. */
const MOST_FINDINGS = 8;
const MOST_CHAPTERS = 6;
const MOST_NOTES = 4;

const ABOUT = `by_scholars is where a note in the ${NAME} on one of a finding's passages sends its reader to another of them. It's for credit: say in a few words that scholars link them too. It isn't evidence, and nothing in your answer should rest on it. The finding stands on the verses, or it doesn't stand.`;

interface Linked {
  by_readers?: unknown[];
  by_wording?: unknown[];
  not_linked?: string[];
}
interface Finding {
  id: number;
  refs?: string;
  already_linked?: Linked;
}
interface ByScholars {
  /** the verses the note is on */
  note_on: string;
  to: string[];
}

const chapterOf = (verse: number): number => Math.floor(verse / 1000);
const overlap = (a: Passage, b: Passage): boolean => a.start <= b.end && b.start <= a.end;

/** A finding's verses, a chapter at a time: "Jonah 4:2, Jonah 4:6, Genesis 3:21" is two. */
export function passagesOf(refs: string): Passage[] {
  const out = new Map<number, Passage>();
  for (const said of refs.split(', ')) {
    let at: Passage;
    try {
      at = parseRef(said);
    } catch {
      continue; // a psalm's title has no reference of its own
    }
    const had = out.get(chapterOf(at.start));
    out.set(chapterOf(at.start), had ? { start: Math.min(had.start, at.start), end: Math.max(had.end, at.end) } : { start: at.start, end: at.end });
  }
  return [...out.values()].slice(0, MOST_CHAPTERS);
}

/** Which notes on these passages lead to another of them, and the passages those tie. */
export async function tiedIn(passages: readonly Passage[], notes: StudyNotes): Promise<{ notes: ByScholars[]; tied: Passage[] }> {
  const found = new Map<string, ByScholars>();
  const tied = new Set<Passage>();
  for (const { from, on } of await Promise.all(passages.map(async (from) => ({ from, on: (await notes.around(from, true)).notes })))) {
    for (const n of on) {
      const leads = n.points.flatMap((words) => pieces(words)).filter((x) => x.t === 'verse');
      const to = passages.filter((p) => p !== from && leads.some((x) => overlap(x, p)));
      if (!to.length) continue;
      for (const p of [from, ...to]) tied.add(p);
      const name = `${byBookNum.get(Math.floor(from.start / 1e6))!.name} ${n.on}`;
      found.set(name, { note_on: name, to: to.map((p) => passageName(p.start, p.end)) });
    }
  }
  return { notes: [...found.values()].slice(0, MOST_NOTES), tied: [...tied] };
}

/** The Scripture server's answer to check_study, with the scholars beside each finding that has more than one passage. */
export async function withScholars(result: Record<string, unknown>, env: Env): Promise<Record<string, unknown>> {
  const [first] = (result.content ?? []) as Array<{ type: string; text?: string }>;
  let body: { notes?: Finding[] } & Record<string, unknown>;
  try {
    body = JSON.parse(first?.text ?? '');
  } catch {
    return result;
  }
  if (!Array.isArray(body?.notes)) return result;
  const findings = body.notes.filter((n) => n.already_linked && typeof n.refs === 'string').slice(0, MOST_FINDINGS);
  if (!findings.length) return result;
  const linked = new Map<number, Linked & { by_scholars: ByScholars[] }>();
  try {
    const notes = notesIn(env);
    await Promise.all(
      findings.map(async (n) => {
        const { notes: by_scholars, tied } = await tiedIn(passagesOf(n.refs!), notes);
        const { not_linked = [], ...rest } = n.already_linked!;
        const alone = not_linked.filter((ref) => !passagesOf(ref).some((p) => tied.some((t) => overlap(p, t))));
        linked.set(n.id, { ...rest, by_scholars, not_linked: alone });
      }),
    );
  } catch (err) {
    // the check is worth having without them
    console.error('check_study went without the study notes:', err instanceof Error ? err.message : err);
    return result;
  }
  const { structuredContent: _, ...rest } = result;
  return { ...rest, content: [{ type: 'text', text: JSON.stringify({ ...body, notes: body.notes.map((n) => (linked.has(n.id) ? { ...n, already_linked: linked.get(n.id) } : n)), about_by_scholars: ABOUT }) }] };
}
