/**
 * Greek & Hebrew queries over bible-mobile-originals.db: verse interlinear,
 * BSB ⇄ original alignment (tap/long-press an English word), word sheet
 * (parsing, lexicon, BSB renderings, distribution, occurrences).
 */
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { isInstalled, openPack } from './packs.ts';
import { groupWords, romanize, type OrigWord, type WordPartRow } from './parts.ts';

export { romanize, type OrigWord };

export interface AlignedWord extends OrigWord {
  src_idx: number;
  /** offsets into the BSB verse text; null when untranslated / merged */
  eng: { start: number; end: number } | null;
  kind: 'span' | 'untranslated' | 'merged' | 'unlocated';
  bsbStrongs: string | null; // 'G3306' (numeric) as in the BSB tables
}

export interface VerseAlignment {
  verseId: number;
  words: AlignedWord[]; // original order
  supplied: Array<{ start: number; end: number }>;
}

const KINDS = ['span', 'untranslated', 'merged', 'unlocated'] as const;

/** 'H430' → 'H0430' (extended Strong's prefix used by words/lexicon). */
export function padStrongs(s: string): string {
  const m = s.match(/^([HG])(\d+)([A-Za-z]?)$/);
  return m ? `${m[1]}${m[2]!.padStart(4, '0')}${m[3] ?? ''}` : s;
}
/** 'H0430G' → 'H430' */
export function numericStrongs(s: string): string {
  const m = s.match(/^([HG])0*(\d+)/);
  return m ? `${m[1]}${m[2]}` : s;
}
const WORD_SQL = `SELECT w.verse_id, w.word_num, w.part_num, w.lang, w.surface, w.translit, w.lemma, w.strongs, w.gloss, w.is_default,
                         m.code, m.pos, m.person, m.gender, m.number_, m.gcase, m.tense, m.voice, m.mood, m.stem, m.state, m.degree
                    FROM words w LEFT JOIN morphs m ON m.morph_id = w.morph_id`;

/** Words of one verse in source order (default reading stream). Psalm v1 includes the title words (verse 0). */
export async function verseWords(verseId: number): Promise<OrigWord[]> {
  const db = await openPack('originals');
  const lo = verseId % 1000 === 1 && Math.floor(verseId / 1e6) === 19 ? verseId - 1 : verseId;
  const rows = await db.getAllAsync<WordPartRow>(
    `${WORD_SQL} WHERE w.verse_id BETWEEN ? AND ? AND w.is_default = 1 ORDER BY w.verse_id, w.word_num, w.part_num`,
    lo,
    verseId,
  );
  return groupWords(rows);
}

/** BSB alignment for a verse: original words (original order) with their English spans. */
export async function verseAlignment(verseId: number): Promise<VerseAlignment> {
  return (await alignments(verseId, verseId)).get(verseId) ?? { verseId, words: [], supplied: [] };
}

/** The same for every verse from one to another, which the BSB's tables have. */
export async function alignments(from: number, to: number): Promise<Map<number, VerseAlignment>> {
  const db = await openPack('originals');
  const al = await db.getAllAsync<{ verse_id: number; src_idx: number; strongs: string | null; word_num: number | null; word_verse_id: number | null; eng_start: number | null; eng_end: number | null; kind: number }>(
    'SELECT verse_id, src_idx, strongs, word_num, word_verse_id, eng_start, eng_end, kind FROM bsb_words WHERE verse_id BETWEEN ? AND ? ORDER BY verse_id, src_idx',
    from,
    to,
  );
  const supplied = await db.getAllAsync<{ verse_id: number; eng_start: number; eng_end: number }>('SELECT verse_id, eng_start, eng_end FROM bsb_supplied WHERE verse_id BETWEEN ? AND ? ORDER BY verse_id, eng_start', from, to);
  const lo = al.reduce((least, a) => Math.min(least, a.word_verse_id ?? from), from);
  const rows = await db.getAllAsync<WordPartRow>(`${WORD_SQL} WHERE w.verse_id BETWEEN ? AND ? ORDER BY w.verse_id, w.word_num, w.part_num, w.is_default DESC`, lo, to);
  const byKey = new Map(groupWords(rows).map((w) => [`${w.verse_id}:${w.word_num}`, w]));
  const out = new Map<number, VerseAlignment>();
  const at = (verseId: number) => {
    let v = out.get(verseId);
    if (!v) out.set(verseId, (v = { verseId, words: [], supplied: [] }));
    return v;
  };
  for (const a of al) {
    const w = a.word_num != null ? byKey.get(`${a.word_verse_id ?? a.verse_id}:${a.word_num}`) : undefined;
    const base: OrigWord = w ?? {
      verse_id: a.verse_id, word_num: -a.src_idx, lang: a.strongs?.startsWith('G') ? 'G' : 'H', surface: '', translit: '', lemma: '',
      strongs: a.strongs ? padStrongs(a.strongs) : '', gloss: '', morph: '', parsing: '', is_default: false,
    };
    at(a.verse_id).words.push({
      ...base,
      src_idx: a.src_idx,
      eng: a.eng_start != null && a.eng_end != null ? { start: a.eng_start, end: a.eng_end } : null,
      kind: KINDS[a.kind] ?? 'unlocated',
      bsbStrongs: a.strongs,
    });
  }
  for (const s of supplied) at(s.verse_id).supplied.push({ start: s.eng_start, end: s.eng_end });
  return out;
}

export interface LexEntry {
  lexicon_id: string;
  title: string;
  lemma: string | null;
  translit: string | null;
  short_gloss: string | null;
  definition: string | null;
}

export async function lexiconEntries(strongs: string): Promise<LexEntry[]> {
  const db = await openPack('originals');
  const exact = await db.getAllAsync<LexEntry>(
    `SELECT e.lexicon_id, l.title, e.lemma, e.translit, e.short_gloss, e.definition
       FROM lexicon e JOIN lexicons l USING (lexicon_id) WHERE e.strongs = ?
      ORDER BY CASE e.lexicon_id WHEN 'bdb' THEN 0 WHEN 'tbesg' THEN 1 WHEN 'dodson' THEN 2 ELSE 3 END`,
    strongs,
  );
  if (exact.length) return exact;
  const num = parseInt(strongs.slice(1), 10);
  const lang = strongs[0] === 'G' ? 'G' : 'H';
  return db.getAllAsync<LexEntry>(
    `SELECT e.lexicon_id, l.title, e.lemma, e.translit, e.short_gloss, e.definition
       FROM lexicon e JOIN lexicons l USING (lexicon_id) WHERE e.strongs_num = ? AND l.lang LIKE '%' || ? || '%' LIMIT 3`,
    num,
    lang,
  );
}

/** "BSB translates μένω as": rendering counts from the BSB tables. */
export async function bsbRenderings(strongs: string, limit = 8): Promise<Array<{ rendering: string; count: number }>> {
  const db = await openPack('originals');
  return db.getAllAsync('SELECT rendering, count FROM bsb_renderings WHERE strongs = ? ORDER BY count DESC LIMIT ?', numericStrongs(strongs), limit);
}

const prefixRange = (strongs: string) => {
  const base = padStrongs(numericStrongs(strongs)).replace(/[A-Za-z]$/, '');
  return [base, base + '~'] as const; // '~' sorts after letter suffixes
};

/**
 * A name of two words, like Beth-el, has a row for each, both with the name's
 * own number. Counting rows has it twice as often as the Bible says it, so the
 * second half isn't counted. The Scripture tools count the same way.
 */
const ONCE_PER_NAME = `NOT (w.lang IN ('H','A') AND (w.lemma LIKE '% %' OR w.lemma LIKE '%־%') AND EXISTS (
      SELECT 1 FROM words half WHERE half.verse_id = w.verse_id AND half.word_num = w.word_num - 1
        AND half.strongs = w.strongs AND half.is_default = 1))`;

export async function distribution(strongs: string): Promise<{ total: number; verses: number; byBook: Array<{ book: number; name: string; n: number }> }> {
  const db = await openPack('originals');
  const [lo, hi] = prefixRange(strongs);
  const rows = await db.getAllAsync<{ book: number; n: number; v: number }>(
    `SELECT verse_id / 1000000 AS book, COUNT(*) AS n, COUNT(DISTINCT verse_id) AS v
       FROM words w WHERE strongs >= ? AND strongs < ? AND is_default = 1 AND ${ONCE_PER_NAME} GROUP BY book ORDER BY book`,
    lo,
    hi,
  );
  return {
    total: rows.reduce((a, r) => a + r.n, 0),
    verses: rows.reduce((a, r) => a + r.v, 0),
    byBook: rows.map((r) => ({ book: r.book, name: byBookNum.get(r.book)?.name ?? '', n: r.n })),
  };
}

/** Verses where this word occurs, optionally only where BSB renders it as `rendering`. */
export async function occurrences(strongs: string, opts: { rendering?: string; limit?: number } = {}): Promise<number[]> {
  const db = await openPack('originals');
  const [lo, hi] = prefixRange(strongs);
  const ids = await db.getAllAsync<{ verse_id: number }>(
    `SELECT DISTINCT verse_id FROM words WHERE strongs >= ? AND strongs < ? AND is_default = 1 ORDER BY verse_id LIMIT ?`,
    lo,
    hi,
    opts.rendering ? 5000 : (opts.limit ?? 200),
  );
  if (!opts.rendering) return ids.map((r) => (r.verse_id % 1000 === 0 ? r.verse_id + 1 : r.verse_id));
  // filter by BSB rendering: needs the BSB text of each verse's span
  const bsb = await openPack('BSB');
  const out: number[] = [];
  const want = opts.rendering.toLowerCase();
  const num = numericStrongs(strongs);
  for (const { verse_id } of ids) {
    const v = verse_id % 1000 === 0 ? verse_id + 1 : verse_id;
    const spans = await db.getAllAsync<{ eng_start: number; eng_end: number }>(
      'SELECT eng_start, eng_end FROM bsb_words WHERE verse_id = ? AND strongs = ? AND kind = 0',
      v,
      num,
    );
    if (!spans.length) continue;
    const t = await bsb.getFirstAsync<{ text: string }>('SELECT text FROM verses WHERE verse_id = ?', v);
    if (t && spans.some((s) => t.text.slice(s.eng_start, s.eng_end).toLowerCase() === want)) out.push(v);
    if (out.length >= (opts.limit ?? 200)) break;
  }
  return out;
}

export const originalsInstalled = () => isInstalled('originals');

/** All default-stream words of a chapter, grouped by verse (interlinear view). Titles (v0) fold into v1. */
export async function chapterWords(book: number, chapter: number): Promise<Map<number, OrigWord[]>> {
  const db = await openPack('originals');
  const lo = book * 1e6 + chapter * 1e3;
  const rows = await db.getAllAsync<WordPartRow>(
    `${WORD_SQL} WHERE w.verse_id BETWEEN ? AND ? AND w.is_default = 1 ORDER BY w.verse_id, w.word_num, w.part_num`,
    lo,
    lo + 999,
  );
  const out = new Map<number, OrigWord[]>();
  for (const w of groupWords(rows)) {
    const v = w.verse_id % 1000 === 0 ? w.verse_id + 1 : w.verse_id;
    out.set(v, [...(out.get(v) ?? []), w]);
  }
  return out;
}
