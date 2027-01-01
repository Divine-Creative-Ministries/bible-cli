/**
 * What an assistant really read and checked, for a study to say so.
 *
 * A study's own list of what it was made from is the assistant's word for it. These
 * calls all came through here, so we can say it ourselves: which of the chapters it
 * stands on were read whole, which weren't, and what was looked up on the way. The
 * line goes first in what the study was made from, where every app already shows it.
 *
 * What's kept is the tool and the numbers of the chapters, for as long as a report
 * that nobody saved. It goes with the account.
 */
import { didWhat, lastVerse, type Anchor } from '@bible-cli/api-schema';
import { parseRef } from '@divine-creative-ministries/bible-core';
import { chapterName } from '@bible-cli/scripture/names';

export const STUDIED_SCHEMA = `
CREATE TABLE IF NOT EXISTS studied (
  agent_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  tool TEXT NOT NULL,
  start INTEGER,                      -- verse ids: one row for each chapter that came whole (000 to 999), or for the
  end INTEGER                         -- part of one that read brings along because the scene runs over from it
);
CREATE INDEX IF NOT EXISTS studied_by ON studied(agent_id, at);
`;

const STUDIED_KEEP_MS = 7 * 86_400_000;
/** Quiet for longer than this, and what comes next is another study. */
const SITTING_MS = 60 * 60_000;
const MOST_CHAPTERS = 12;
const MOST_CHECKS = 8;

/**
 * What's worth naming beside the reading. A study can be shared, so nothing about the
 * person's own notes is ever in here, only what was looked up in the Bible and about it.
 */
const CHECKS = new Set([
  'search', 'survey', 'compare', 'variants', 'interlinear', 'original', 'lemma', 'word_study', 'morph', 'morph_search', 'syntax_search', 'frequency', 'cooccurrence', 'pattern',
  'earlier_mentions', 'quotations', 'parallels', 'similar_passages', 'cross_references', 'name_lookup', 'word_meanings', 'bible_dictionary', 'study_bible', 'check_study',
]);

const chapterOf = (verse: number): number => Math.floor(verse / 1000);

const wholeChapter = (chapter: number): Anchor => ({ start: chapter * 1000, end: chapter * 1000 + 999 });
const isWhole = ({ start, end }: Anchor): boolean => start % 1000 === 0 && end % 1000 === 999;

/** The chapters that came whole in what read or passage gave back, and the ends of scenes that read brings along with them. */
export function readWhole(tool: string, text: string | undefined): Anchor[] {
  if (tool !== 'read' && tool !== 'passage') return [];
  let said: { chapters?: Array<{ ref?: unknown }>; passages?: Array<{ verses?: Array<{ verse_id?: unknown }> }> };
  try {
    said = JSON.parse(text ?? '');
  } catch {
    return [];
  }
  if (tool === 'read') {
    return (said.chapters ?? []).flatMap(({ ref }) => {
      if (typeof ref !== 'string') return [];
      try {
        const { start, end } = parseRef(ref);
        return ref.includes(':') ? [{ start, end }] : [wholeChapter(chapterOf(start))];
      } catch {
        return [];
      }
    });
  }
  const given = new Map<number, Set<number>>();
  for (const { verse_id } of said.passages?.[0]?.verses ?? []) {
    if (typeof verse_id !== 'number') continue;
    const chapter = chapterOf(verse_id);
    given.set(chapter, (given.get(chapter) ?? new Set()).add(verse_id % 1000));
  }
  return [...given].filter(([chapter, verses]) => {
    const last = lastVerse(Math.floor(chapter / 1000), chapter % 1000);
    // some translations end a chapter a verse sooner, and a psalm's title is verse 0
    return last > 0 && [...verses].filter((v) => v > 0).length >= last - 1;
  }).map(([chapter]) => wholeChapter(chapter));
}

/** "Isaiah 52–53, Psalm 22", in the Bible's order, with the end left off when there are many. */
export function chaptersInWords(chapters: Iterable<number>): string {
  const runs: Array<[number, number]> = [];
  for (const c of [...new Set(chapters)].sort((a, z) => a - z)) {
    const last = runs.at(-1);
    if (last && last[1] === c - 1) last[1] = c;
    else runs.push([c, c]);
  }
  const said = runs.slice(0, MOST_CHAPTERS).map(([a, z]) => `${chapterName(Math.floor(a / 1000), a % 1000)}${z > a ? `–${z % 1000}` : ''}`);
  return `${said.join(', ')}${runs.length > MOST_CHAPTERS ? ` and ${runs.length - MOST_CHAPTERS} more` : ''}`;
}

/** A study's passages, a chapter at a time. */
const byChapter = (anchors: readonly Anchor[]): Anchor[] =>
  anchors.flatMap(({ start, end }) => {
    const out: Anchor[] = [];
    for (let c = chapterOf(start); c <= chapterOf(end); c++) {
      const last = lastVerse(Math.floor(c / 1000), c % 1000);
      if (last) out.push({ start: Math.max(start, c * 1000 + 1), end: Math.min(end, c * 1000 + last) });
      else if (c % 1000) c = (Math.floor(c / 1000) + 1) * 1000; // past the end of a book, on to the next
    }
    return out;
  });

export const ON_RECORD = 'Seen by Bible CLI.';

export interface Studied {
  /** the line for the study, or null when there's nothing to say */
  says: string | null;
  /** chapters it stands on that weren't read whole */
  unread: string | null;
}

export class StudyRecord {
  constructor(private readonly sql: SqlStorage) {}

  add(agentId: string, tool: string, came: readonly Anchor[], now: number): void {
    for (const { start, end } of came.length ? came : [{ start: null, end: null }]) this.sql.exec('INSERT INTO studied (agent_id, at, tool, start, end) VALUES (?, ?, ?, ?, ?)', agentId, now, tool, start, end);
  }

  tidy(now: number): void {
    this.sql.exec('DELETE FROM studied WHERE at <= ?', now - STUDIED_KEEP_MS);
  }

  nextTidy(): number {
    const [first] = this.sql.exec<{ at: number }>('SELECT at FROM studied ORDER BY rowid LIMIT 1').toArray();
    return first ? first.at + STUDIED_KEEP_MS : Infinity;
  }

  /** What this assistant did for a study that stands on these passages. */
  on(agentId: string, anchors: readonly Anchor[], now: number): Studied {
    const steps = this.sql.exec<{ at: number; tool: string; start: number | null; end: number | null }>('SELECT at, tool, start, end FROM studied WHERE agent_id = ? AND at > ? ORDER BY at', agentId, now - STUDIED_KEEP_MS).toArray();
    // back to where it was last quiet for a while
    let since = now;
    for (const { at } of [...steps].reverse()) {
      if (since - at > SITTING_MS) break;
      since = at;
    }
    const came = steps.flatMap(({ start, end, at }) => (start === null || end === null ? [] : [{ start, end, at }]));
    const read = new Map(came.filter(isWhole).map(({ start, at }) => [chapterOf(start), at]));
    const under = byChapter(anchors);
    const whole = under.map((a) => chapterOf(a.start)).filter((c) => read.has(c));
    // Isaiah 52:13–15 is read when 53 is, whose scene starts there
    const not = under.filter((a) => !came.some((r) => r.start <= a.start && a.end <= r.end)).map((a) => chapterOf(a.start));
    const also = [...read].filter(([c, at]) => at >= since && !under.some((a) => chapterOf(a.start) === c)).map(([c]) => c);
    const checks = new Map<string, number>();
    for (const { at, tool } of steps) {
      if (at < since || !CHECKS.has(tool)) continue;
      const { says } = didWhat({ tool, status: 'ok', count: null });
      checks.set(says, (checks.get(says) ?? 0) + 1);
    }
    const parts = [
      whole.length ? `Read whole: ${chaptersInWords(whole)}.` : '',
      not.length ? `Not read whole: ${chaptersInWords(not)}.` : '',
      also.length ? `Also read: ${chaptersInWords(also)}.` : '',
      checks.size ? `Checks: ${[...checks].slice(0, MOST_CHECKS).map(([says, n]) => `${says[0]!.toLowerCase()}${says.slice(1)}${n > 1 ? ` ×${n}` : ''}`).join(', ')}.` : '',
    ].filter(Boolean);
    return { says: parts.length ? `${ON_RECORD} ${parts.join(' ')}` : null, unread: not.length ? chaptersInWords(not) : null };
  }
}
