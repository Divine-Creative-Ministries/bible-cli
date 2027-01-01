/**
 * Greek and Hebrew words put together from the parts they come in, and tidied
 * for reading. There's no database here, so the server can use it too.
 */
import { parsingLabel } from '@divine-creative-ministries/bible-core';

export interface OrigWord {
  verse_id: number; // our words.verse_id (Psalm titles live at verse 0)
  word_num: number;
  lang: 'H' | 'A' | 'G';
  surface: string; // all morpheme parts joined
  translit: string;
  lemma: string; // main (non-affix) part
  strongs: string; // main part, extended form e.g. 'G3306', 'H0430G'
  gloss: string;
  morph: string;
  parsing: string; // plain-English label (bible-core)
  is_default: boolean;
}

const isAffix = (strongs: string | null) => !!strongs && /^H9\d{3}/.test(strongs);

export interface WordPartRow {
  verse_id: number;
  word_num: number;
  part_num: number;
  lang: 'H' | 'A' | 'G';
  surface: string;
  translit: string | null;
  lemma: string | null;
  strongs: string | null;
  gloss: string | null;
  is_default: number;
  code: string | null;
  pos: string | null;
  person: string | null;
  gender: string | null;
  number_: string | null;
  gcase: string | null;
  tense: string | null;
  voice: string | null;
  mood: string | null;
  stem: string | null;
  state: string | null;
  degree: string | null;
}

/** TAHOT/TAGNT surfaces carry punctuation (λόγος, · ׃ ־ ¶); strip it for display. */
const PUNCT_END = /[\s,.;:·\u0387\u05C3\u05BE\u00B7\u00B6\u037E\u2019'’]+$/u;
const PUNCT_START = /^[\s“‘'(\[]+/u;
const clean = (s: string) => s.replace(PUNCT_START, '').replace(PUNCT_END, '');
/** In a gloss a bracket is part of it: “[was] over” says which word isn't in the original. */
const cleanGloss = (s: string) => s.replace(/^[\s“‘']+/u, '').replace(PUNCT_END, '');
/** TAHOT translit marks syllables (.) and morphemes (/) and capitalises stress: "be./re.Shit" → "bereshit". */
const cleanTranslit = (s: string) => clean(s.replace(/[./]/g, '')).toLowerCase();

const LETTERS: Record<string, string> = { α: 'a', β: 'b', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'ē', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'ph', χ: 'ch', ψ: 'ps', ω: 'ō' };
/** A Greek word in our letters: ἁγίου is "hagiou". */
export function romanize(greek: string): string {
  const s = greek.normalize('NFD').toLowerCase();
  let out = '';
  let rough = false;
  const letters: Array<{ c: string; split: boolean }> = [];
  for (const ch of s) {
    if (LETTERS[ch]) letters.push({ c: ch, split: false });
    else if (ch === '̔') rough = true;
    // two dots keep a vowel apart from the one before it
    else if (ch === '̈' && letters.length) letters[letters.length - 1]!.split = true;
    else if (/['’᾽ʼ]/.test(ch)) letters.push({ c: '’', split: false });
  }
  for (const [i, { c, split }] of letters.entries()) {
    const before = letters[i - 1]?.c ?? '';
    const next = letters[i + 1]?.c ?? '';
    if (c === 'γ' && /[γκξχ]/.test(next)) out += 'n';
    else if (c === 'υ' && !split && (/[αεηο]/.test(before) || (next === 'ι' && !letters[i + 1]!.split))) out += 'u';
    else out += LETTERS[c] ?? c;
  }
  if (rough) return out.startsWith('r') ? `rh${out.slice(1)}` : `h${out}`;
  return out;
}

function joinParts(all: WordPartRow[]): OrigWord {
  // Hebrew parts are pieces of the word. Greek ones are words that ran together (κἀγώ is “and” with “I”),
  // and each has the whole of it, so it's written once. The “and” isn't what you'd study.
  const greek = all[0]!.lang === 'G';
  const main = (greek ? all.find((p) => p.strongs !== 'G2532') : all.find((p) => !isAffix(p.strongs))) ?? all[all.length - 1]!;
  const parts = greek ? [{ ...main, gloss: [...new Set(all.map((p) => p.gloss))].filter(Boolean).join(' ') }] : all;
  const surface = clean(parts.map((p) => p.surface).join(''));
  return {
    verse_id: main.verse_id,
    word_num: main.word_num,
    lang: main.lang,
    surface,
    // the pack's own Greek ones miss a breathing now and then ("ina"), and spell it another way than the dictionary
    translit: greek ? romanize(surface) : cleanTranslit(parts.map((p) => p.translit ?? '').join('')),
    lemma: main.lemma ?? '',
    strongs: main.strongs ?? '',
    gloss: cleanGloss(parts.map((p) => p.gloss).filter(Boolean).join(' ')),
    morph: all.map((p) => p.code).filter(Boolean).join(' + '),
    parsing: parsingLabel({ ...main, number: main.number_ }),
    is_default: all.some((p) => p.is_default === 1),
  };
}

/** Rows in order, a word at a time. */
export function groupWords(rows: WordPartRow[]): OrigWord[] {
  const out: OrigWord[] = [];
  let cur: WordPartRow[] = [];
  for (const r of rows) {
    if (cur.length && (cur[0]!.verse_id !== r.verse_id || cur[0]!.word_num !== r.word_num)) {
      out.push(joinParts(cur));
      cur = [];
    }
    cur.push(r);
  }
  if (cur.length) out.push(joinParts(cur));
  return out;
}
