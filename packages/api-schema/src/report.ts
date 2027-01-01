/**
 * Study reports: what an agent worked out with you, laid out in a small set of
 * parts that every Bible CLI surface knows how to draw (a chat, the phone, the
 * terminal, the desktop).
 *
 * An agent names a passage or a word; it never supplies the words of the Bible
 * or a count. The gateway looks those up, so a report can't misquote Scripture.
 *
 * A report is a piece of research with `blocks`. `body_md` is always there too,
 * written from the blocks, for anything that can only show text.
 */
import type { Anchor } from './records.ts';

export const REPORT_BLOCK_TYPES = ['text', 'idea', 'scripture', 'compare', 'word', 'outline', 'thread', 'table', 'questions'] as const;
export type ReportBlockType = (typeof REPORT_BLOCK_TYPES)[number];

/** How sure a claim is: it's in the text, it was counted, or it's a reading of it. */
export const CERTAINTIES = ['observed', 'pattern', 'inference'] as const;
export type Certainty = (typeof CERTAINTIES)[number];

/** A passage with the name to show for it. */
export interface Place extends Anchor {
  ref: string;
}
export interface ReportItem {
  text: string;
  at?: Place;
}
/** A Greek or Hebrew word as the original-language text has it. */
export interface WordFacts {
  strongs: string;
  lemma: string;
  translit: string | null;
  gloss: string | null;
  total: number;
  /** how often in each book; index 0 is Genesis */
  books: number[];
}

export type ReportBlock =
  | { type: 'text'; heading?: string; label?: Certainty; text: string }
  /** the one thing to take away */
  | { type: 'idea'; text: string; at?: Place }
  | { type: 'scripture'; heading?: string; at: Place; translation: string; mark?: string[]; note?: string }
  | { type: 'compare'; heading?: string; at: Place; translations: string[]; note?: string }
  | { type: 'word'; heading?: string; word: WordFacts; at?: Place; note?: string }
  /** how one passage is built, part by part */
  | { type: 'outline'; heading?: string; items: ReportItem[] }
  /** passages across the Bible that belong together; the first is where you start */
  | { type: 'thread'; heading?: string; items: ReportItem[] }
  | { type: 'table'; heading?: string; columns: string[]; rows: string[][] }
  | { type: 'questions'; heading?: string; items: ReportItem[] };

export interface Report {
  title: string;
  summary: string | null;
  anchors: Anchor[];
  refs: string[];
  tags: string[];
  /** what it was made from: tools, lexicons, books */
  sources: string[];
  blocks: ReportBlock[];
}

/** The words of a passage, looked up for whoever is showing it. */
export interface PassageText {
  ref: string;
  translation: string;
  verses: Array<{ id: number; text: string }>;
}
export const passageKey = (at: Anchor, translation: string): string => `${at.start}-${at.end}-${translation}`;

/** What the view in a chat is given (a tool result's structuredContent). */
export interface ShownReport {
  report: Report;
  /** by `passageKey` */
  passages: Record<string, PassageText>;
  /** what to pass to save_report; null for one that's already kept */
  draft_id: string | null;
  /** the saved report, once it is one */
  id: string | null;
  status: 'draft' | 'saved' | 'pending_approval';
  /** who made it, for one that's saved */
  by: string | null;
  app_url: string | null;
}

export const REPORT_LIMITS = {
  title: 120,
  summary: 280,
  blocks: 30,
  heading: 120,
  text: 4000,
  note: 1200,
  items: 20,
  itemText: 600,
  columns: 4,
  rows: 16,
  cell: 300,
  mark: 6,
  /** verses in one passage */
  verses: 40,
  /** passages whose words are looked up */
  passages: 16,
  words: 8,
  sources: 20,
  /** the whole report, as JSON */
  size: 60_000,
} as const;

/** The view a chat app loads to draw a report. */
export const REPORT_VIEW_URI = 'ui://bible-cli/report';
export const REPORT_VIEW_MIME = 'text/html;profile=mcp-app';

/** A verse cut at the words a report points to: the odd pieces are those words. Whole words only, in any case. */
export function markParts(text: string, mark: readonly string[] = []): string[] {
  const words = mark.filter((m) => m.trim());
  if (!words.length) return [text];
  const found = words.map((m) => m.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length);
  return text.split(new RegExp(`(?<![\\p{L}])(${found.join('|')})(?![\\p{L}])`, 'giu'));
}

/** Every passage whose words a report shows, with the translations it shows them in. */
export function passagesIn(blocks: readonly ReportBlock[]): Array<{ at: Place; translation: string }> {
  const out = new Map<string, { at: Place; translation: string }>();
  for (const b of blocks) {
    if (b.type !== 'scripture' && b.type !== 'compare') continue;
    for (const translation of b.type === 'compare' ? b.translations : [b.translation]) out.set(passageKey(b.at, translation), { at: b.at, translation });
  }
  return [...out.values()];
}

type Loose = Record<string, unknown>;
const isObject = (x: unknown): x is Loose => typeof x === 'object' && x !== null && !Array.isArray(x);
const said = (x: unknown): string | undefined => (typeof x === 'string' && x.trim() ? x : undefined);
const inBible = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1_000_000 && (x as number) <= 66_999_999;
const placeIn = (x: unknown): Place | undefined => (isObject(x) && inBible(x.start) && inBible(x.end) && x.end >= x.start && said(x.ref) ? { ref: said(x.ref)!, start: x.start, end: x.end } : undefined);
const entries = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const saidAll = (x: unknown): string[] => entries(x).filter((s): s is string => !!said(s));

function readBlock(x: unknown): ReportBlock | null {
  if (!isObject(x)) return null;
  const heading = said(x.heading);
  const note = said(x.note);
  const at = placeIn(x.at);
  const more = { ...(heading ? { heading } : {}), ...(note ? { note } : {}), ...(at ? { at } : {}) };
  const items = entries(x.items).flatMap((i): ReportItem[] => (isObject(i) && said(i.text) ? [{ text: said(i.text)!, ...(placeIn(i.at) ? { at: placeIn(i.at)! } : {}) }] : []));
  switch (x.type) {
    case 'text':
      return said(x.text) ? { ...(heading ? { heading } : {}), type: 'text', text: said(x.text)!, ...(CERTAINTIES.includes(x.label as Certainty) ? { label: x.label as Certainty } : {}) } : null;
    case 'idea':
      return said(x.text) ? { type: 'idea', text: said(x.text)!, ...(at ? { at } : {}) } : null;
    case 'scripture':
      return at ? { ...more, at, type: 'scripture', translation: said(x.translation) ?? 'BSB', ...(saidAll(x.mark).length ? { mark: saidAll(x.mark) } : {}) } : null;
    case 'compare':
      return at && saidAll(x.translations).length ? { ...more, at, type: 'compare', translations: saidAll(x.translations) } : null;
    case 'word': {
      const w = x.word;
      if (!isObject(w) || !said(w.strongs) || !said(w.lemma) || typeof w.total !== 'number' || entries(w.books).length !== 66 || !entries(w.books).every((n) => typeof n === 'number')) return null;
      return { ...more, type: 'word', word: { strongs: said(w.strongs)!, lemma: said(w.lemma)!, translit: said(w.translit) ?? null, gloss: said(w.gloss) ?? null, total: w.total, books: w.books as number[] } };
    }
    case 'outline':
    case 'thread':
    case 'questions':
      return items.length ? { ...(heading ? { heading } : {}), type: x.type, items } : null;
    case 'table': {
      const columns = entries(x.columns).filter((c): c is string => typeof c === 'string');
      const rows = entries(x.rows).filter((r): r is string[] => Array.isArray(r) && r.length === columns.length && r.every((c) => typeof c === 'string'));
      return columns.length > 1 && rows.length ? { ...(heading ? { heading } : {}), type: 'table', columns, rows } : null;
    }
    default:
      return null;
  }
}

/** Stands in for a part this version can't draw. The app puts a way to update under it. */
export const NEWER_PART = 'This part needs a newer version of Bible CLI.';

/**
 * The parts of a report read back from storage, a backup file or a newer
 * gateway. One this version can't draw becomes a line that says so, because a
 * report with a silent hole in it would mislead. Null when there's no report.
 */
export function readBlocks(x: unknown): ReportBlock[] | null {
  const all = entries(x).slice(0, REPORT_LIMITS.blocks);
  const read = all.map(readBlock);
  if (!read.some(Boolean)) return null;
  return read.map((b, i): ReportBlock => {
    if (b) return b;
    const raw = all[i];
    const heading = isObject(raw) ? said(raw.heading) : undefined;
    return { ...(heading ? { heading } : {}), type: 'text', text: NEWER_PART };
  });
}

/** The books a report touches, as numbers for the fan (index 0 is Genesis). */
export function booksIn(anchors: readonly Anchor[]): number[] {
  const books = new Array<number>(66).fill(0);
  for (const a of anchors) for (let b = Math.floor(a.start / 1e6); b <= Math.floor(a.end / 1e6) && b <= 66; b++) books[b - 1]! += 1;
  return books;
}

export const wordLine = (w: WordFacts): string =>
  [`${w.lemma}${w.translit ? ` (${w.translit})` : ''}`, w.strongs, w.gloss ? `“${w.gloss}”` : null, `${w.total.toLocaleString('en-US')} ${w.total === 1 ? 'time' : 'times'} in ${w.books.filter(Boolean).length} ${w.books.filter(Boolean).length === 1 ? 'book' : 'books'}`]
    .filter(Boolean)
    .join(', ');

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
const quoted = (s: string) => s.split('\n').map((l) => `> ${l}`).join('\n');

/**
 * The report as Markdown. With `passages`, the verses are written out; without,
 * they're named, because the reader has the text already.
 */
export function reportMarkdown(blocks: readonly ReportBlock[], passages: Record<string, PassageText> = {}): string {
  const words = (at: Place, translation: string) => {
    const p = passages[passageKey(at, translation)];
    return p ? p.verses.map((v) => (p.verses.length > 1 ? `${v.id % 1000} ${v.text}` : v.text)).join(' ') : null;
  };
  const items = (list: ReportItem[], numbered: boolean) => list.map((i, n) => `${numbered ? `${n + 1}.` : '-'} ${i.at ? `${i.at.ref}: ` : ''}${i.text}`).join('\n');
  return blocks
    .map((b) => {
      const out: Array<string | null | undefined> = ['heading' in b && b.heading ? `## ${b.heading}` : null];
      switch (b.type) {
        case 'text':
          out.push(`${b.label ? `${b.label.toUpperCase()}: ` : ''}${b.text}`);
          break;
        case 'idea':
          out.push(`**${b.text}**${b.at ? ` (${b.at.ref})` : ''}`);
          break;
        case 'scripture': {
          const text = words(b.at, b.translation);
          out.push(text ? `${quoted(text)}\n> ${b.at.ref}, ${b.translation}` : `${b.at.ref} (${b.translation})`, b.note);
          break;
        }
        case 'compare':
          out.push(b.at.ref, b.translations.map((t) => `- ${t}${words(b.at, t) ? `: ${words(b.at, t)}` : ''}`).join('\n'), b.note);
          break;
        case 'word':
          out.push(wordLine(b.word), b.note);
          break;
        case 'outline':
        case 'thread':
          out.push(items(b.items, false));
          break;
        case 'questions':
          out.push(items(b.items, true));
          break;
        case 'table':
          out.push([b.columns, b.columns.map(() => '---'), ...b.rows].map((r) => `| ${r.map(cell).join(' | ')} |`).join('\n'));
          break;
      }
      return out.filter(Boolean).join('\n\n');
    })
    .join('\n\n');
}

/** The tool's input. One flat shape for every part: some apps can't read a choice between shapes. */
export const REPORT_INPUT = {
  title: { type: 'string', maxLength: REPORT_LIMITS.title },
  summary: { type: 'string', maxLength: REPORT_LIMITS.summary, description: 'One or two sentences: what this found.' },
  refs: { type: 'array', items: { type: 'string' }, description: 'The main passages it is about, e.g. ["John 15:1-11"]. Taken from the blocks when left out.' },
  blocks: {
    type: 'array',
    minItems: 1,
    maxItems: REPORT_LIMITS.blocks,
    description:
      'The report, in order. Each part has a type and the fields that type uses:\n' +
      '- text: text (Markdown), label? (observed = in the text, pattern = counted, inference = your reading)\n' +
      '- idea: text (the one thing to take away; use once), ref?\n' +
      '- scripture: ref, translation?, mark? (words in the verse to underline), note?\n' +
      '- compare: ref, translations?, note?\n' +
      '- word: strongs, ref?, note? (Bible CLI adds the word, its meaning and where it falls in all 66 books)\n' +
      '- outline: items [{ref, text}] (how one passage is built)\n' +
      '- thread: items [{ref, text}] (passages across the Bible that belong together, starting passage first)\n' +
      '- table: columns, rows\n' +
      '- questions: items [{text, ref?}] (to think or talk about)\n' +
      'Every part except idea can have a heading. Never type out Bible text or counts: give the ref or Strong’s number and Bible CLI fills them in.',
    items: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: [...REPORT_BLOCK_TYPES] },
        heading: { type: 'string', maxLength: REPORT_LIMITS.heading },
        text: { type: 'string', maxLength: REPORT_LIMITS.text },
        label: { type: 'string', enum: [...CERTAINTIES] },
        ref: { type: 'string', description: 'e.g. "John 15:4-5"' },
        translation: { type: 'string', enum: ['BSB', 'KJV', 'WEB', 'ASV'] },
        translations: { type: 'array', items: { type: 'string', enum: ['BSB', 'KJV', 'WEB', 'ASV'] } },
        mark: { type: 'array', maxItems: REPORT_LIMITS.mark, items: { type: 'string' } },
        note: { type: 'string', maxLength: REPORT_LIMITS.note },
        strongs: { type: 'string', description: 'e.g. "G3306" or "H2617"' },
        items: {
          type: 'array',
          maxItems: REPORT_LIMITS.items,
          items: { type: 'object', properties: { ref: { type: 'string' }, text: { type: 'string', maxLength: REPORT_LIMITS.itemText } }, required: ['text'] },
        },
        columns: { type: 'array', maxItems: REPORT_LIMITS.columns, items: { type: 'string' } },
        rows: { type: 'array', maxItems: REPORT_LIMITS.rows, items: { type: 'array', items: { type: 'string' } } },
      },
      required: ['type'],
    },
  },
  tags: { type: 'array', items: { type: 'string' } },
  sources: { type: 'array', items: { type: 'string' }, description: 'What it was made from: lexicons, books, what you counted. Which chapters you read whole and what you checked goes in by itself.' },
  replaces: { type: 'string', description: 'The id of a saved report this is a new version of. The old one is kept.' },
  question_id: { type: 'string', description: 'A question on the user’s board this answers.' },
} as const;
