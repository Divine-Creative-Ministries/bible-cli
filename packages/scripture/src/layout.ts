import { doubtedAt } from '@bible-cli/footnotes';
import type { ChapterData, ParagraphMark } from './bible.ts';

export interface Piece {
  verseId: number;
  showNumber: boolean;
  text: string;
  /** offset of this piece within the verse text (for word alignment lookups) */
  offset: number;
}

export type Block =
  | { kind: 'heading'; key: string; text: string }
  | { kind: 'para'; key: string; style: ParagraphMark['style']; pieces: Piece[]; /** a line that a new stanza starts with, or the next part of a list, when there's one before it to stand apart from */ stanza?: boolean };
/** What a reader draws: the page, and the line over a passage that some early manuscripts don't have. */
export type PageBlock = Block | { kind: 'doubted'; key: string; text: string; /** the verse it's over */ verse: number };

/** A line of a poem, or an entry in a list: the next one stands close under it. */
export const isLine = (b: { style: ParagraphMark['style'] }): boolean => b.style === 'q1' || b.style === 'q2';

/** Whether the next line follows close under this one. */
export const goesOn = (b: PageBlock, next: PageBlock | undefined): boolean => b.kind === 'para' && isLine(b) && !(next?.kind === 'para' && (next.stanza || !isLine(next)));

/** The marks fall on a line's first letter, so an opening quote or bracket before it has to come along. */
function lineStart(text: string, at: number): number {
  while (at > 0 && '“‘('.includes(text[at - 1]!)) at--;
  return at;
}

/**
 * Turn a chapter into display blocks: section headings, prose paragraphs and
 * the lines of poems and lists, where its publisher starts them.
 */
export function layoutChapter(ch: ChapterData, opts: { versePerLine: boolean; headings: boolean }): Block[] {
  const blocks: Block[] = [];
  const marks = new Map<number, ParagraphMark[]>();
  for (const m of ch.paragraphs) marks.set(m.verse_id, [...(marks.get(m.verse_id) ?? []), m]);
  let cur: Extract<Block, { kind: 'para' }> | null = null;
  const open = (style: ParagraphMark['style'], key: string, stanza?: boolean) => {
    const before = blocks[blocks.length - 1];
    cur = { kind: 'para', key, style, pieces: [], ...(stanza && before?.kind === 'para' && isLine(before) ? { stanza } : {}) };
    blocks.push(cur);
    return cur;
  };
  for (const v of ch.verses) {
    if (opts.headings) {
      for (const [i, h] of (ch.headings.get(v.verse_id) ?? []).entries()) {
        blocks.push({ kind: 'heading', key: `h${v.verse_id}-${i}`, text: h });
        cur = null;
      }
    }
    const vm = (marks.get(v.verse_id) ?? []).filter((m) => m.eng_offset < v.text.length).map((m) => ({ ...m, eng_offset: lineStart(v.text, m.eng_offset) }));
    if (opts.versePerLine) {
      open('p', `v${v.verse_id}`).pieces.push({ verseId: v.verse_id, showNumber: true, text: v.text, offset: 0 });
      continue;
    }
    const cuts = [...new Set([0, ...vm.map((m) => m.eng_offset)])].sort((a, b) => a - b);
    cuts.forEach((start, i) => {
      const end = cuts[i + 1] ?? v.text.length;
      const mark = vm.find((m) => m.eng_offset === start);
      let para: Extract<Block, { kind: 'para' }> = cur ?? open(mark?.style ?? 'p', `p${v.verse_id}-${start}`);
      if (mark && (para.pieces.length > 0 || para.style !== mark.style)) para = open(mark.style, `p${v.verse_id}-${start}`, mark.stanza);
      const text = v.text.slice(start, end).replace(/^\s+/, start > 0 ? '' : '');
      if (text) para.pieces.push({ verseId: v.verse_id, showNumber: start === 0, text, offset: start });
    });
  }
  return blocks;
}

/**
 * Breaks the page after each of these verses, so something can open right under
 * the words it's about. What follows a verse in the middle of a paragraph
 * becomes a paragraph of its own.
 */
export function splitAfter(blocks: Block[], verses: ReadonlySet<number>): Block[] {
  if (!verses.size) return blocks;
  const ends = lastOffsets(blocks);
  return blocks.flatMap((b): Block[] => {
    if (b.kind !== 'para') return [b];
    const parts: Block[] = [];
    let from = 0;
    b.pieces.forEach((p, i) => {
      if (i === b.pieces.length - 1 || !verses.has(p.verseId) || ends.get(p.verseId) !== p.offset) return;
      parts.push({ ...b, key: from ? `${b.key}+${from}` : b.key, pieces: b.pieces.slice(from, i + 1) });
      from = i + 1;
    });
    return from ? [...parts, { ...b, key: `${b.key}+${from}`, pieces: b.pieces.slice(from) }] : [b];
  });
}

/**
 * Says so over a passage that some early manuscripts don't have, and again at the
 * top of a chapter it goes on in. It's over the passage's heading too, and one
 * that starts inside a paragraph starts one of its own.
 */
export function withDoubted(blocks: Block[]): PageBlock[] {
  const verses = blocks.flatMap((b) => (b.kind === 'para' ? b.pieces.map((p) => p.verseId) : []));
  const verse = verses.find((v) => doubtedAt(v));
  if (!verse) return blocks;
  const before = verses[verses.indexOf(verse) - 1];
  const out: PageBlock[] = before ? splitAfter(blocks, new Set([before])) : [...blocks];
  let at = out.findIndex((b) => b.kind === 'para' && b.pieces[0]?.verseId === verse);
  while (out[at - 1]?.kind === 'heading') at--;
  out.splice(at, 0, { kind: 'doubted', key: `d${verse}`, text: doubtedAt(verse)!.says, verse });
  return out;
}

/** Where each verse's last piece starts: poetry breaks a verse into several. */
export function lastOffsets(blocks: readonly PageBlock[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const b of blocks) if (b.kind === 'para') for (const p of b.pieces) out.set(p.verseId, Math.max(out.get(p.verseId) ?? 0, p.offset));
  return out;
}

/** The notes in a chapter, by the verse each one is marked on: the last it's about here. Your own come before what an agent left. `verses` are the chapter's, in order. */
export function notesByVerse<N extends { anchors: ReadonlyArray<{ start: number; end: number }>; source: { kind: string } }>(notes: readonly N[], verses: readonly number[]): Map<number, N[]> {
  const out = new Map<number, N[]>();
  const [first, last] = [verses[0], verses[verses.length - 1]];
  if (first === undefined || last === undefined) return out;
  const chapter = Math.floor(first / 1000);
  const agents = (n: N) => Number(n.source.kind === 'agent');
  for (const n of [...notes].sort((a, b) => agents(a) - agents(b)))
    for (const a of n.anchors) {
      if (a.end < chapter * 1000 || a.start > chapter * 1000 + 999) continue;
      const at = Math.max(first, Math.min(a.end, last));
      const here = out.get(at);
      if (!here) out.set(at, [n]);
      else if (!here.includes(n)) here.push(n);
    }
  return out;
}

const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}’'\-]*|[^\p{L}\p{N}]+/gu;

/** Split text into word / non-word tokens with offsets. */
export function tokens(text: string): Array<{ t: string; at: number; word: boolean }> {
  const out: Array<{ t: string; at: number; word: boolean }> = [];
  for (const m of text.matchAll(WORD_RE)) out.push({ t: m[0], at: m.index!, word: /^[\p{L}\p{N}]/u.test(m[0]) });
  return out;
}
