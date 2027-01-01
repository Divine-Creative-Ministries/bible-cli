/**
 * Word study, in any translation: which Greek or Hebrew word stands behind an
 * English one, what that word does in its sentence, what it means, how it's put
 * into English, and everywhere else it's used.
 *
 * The words themselves are in the Greek and Hebrew pack. What they mean, and how
 * the KJV, WEB and ASV line up with them, is in the words pack (tools/words).
 */
import type { Spot } from '@bible-cli/senses';
import { byBookNum, splitVerseId } from '@divine-creative-ministries/bible-core';
import { alignments, chapterWords, numericStrongs, padStrongs, verseWords, type OrigWord } from './originals.ts';
import { isInstalled, openPack, type TranslationId } from './packs.ts';
import { asPrinted } from './printed.ts';

export interface Span {
  start: number;
  end: number;
}

/** One Greek or Hebrew word of a verse, with the English it became. */
export interface VerseWord extends OrigWord {
  /** "verse:number", its name within the page */
  key: string;
  /** where its English is in the verse. More than one when other words come between: "did not … know" */
  spans: Span[];
  /** its English as one line, '' when it has none of its own */
  eng: string;
}
/** What a verse is being read in: a translation, or the Septuagint with Brenton's English (septuagint.ts). */
export type Version = TranslationId | 'LXX';
export interface Interlinear {
  verseId: number;
  translation: Version;
  text: string;
  words: VerseWord[];
  /** English words the BSB's translators added, which it marks */
  supplied: Span[];
  /** English made from a word that isn't in the Greek or Hebrew here, which happens most in the KJV: only the dictionary has it */
  elsewhere: Array<Span & { strongs: string }>;
}

export const wordsInstalled = (): boolean => isInstalled('originals') && isInstalled('words');
export const wordKey = (w: { verse_id: number; word_num: number }): string => `${w.verse_id}:${w.word_num}`;

/** The numbers in a blob, written seven bits at a time. */
export function* numbers(blob: Uint8Array): Generator<number> {
  let n = 0;
  let shift = 0;
  for (const b of blob) {
    n |= (b & 127) << shift;
    if (b > 127) shift += 7;
    else {
      yield n;
      n = shift = 0;
    }
  }
}
export const unfold = (n: number) => (n & 1 ? -(n + 1) / 2 : n / 2);
/** Pieces of a text, each with a number: how far after the last one it starts, how long it is, and the number as it was written. */
export function runs(blob: Uint8Array): Array<Span & { n: number }> {
  const out: Array<Span & { n: number }> = [];
  const all = [...numbers(blob)];
  let at = 0;
  for (let i = 0; i + 2 < all.length; i += 3) {
    const start = at + all[i]!;
    at = start + all[i + 1]!;
    out.push({ start, end: at, n: all[i + 2]! });
  }
  return out;
}
const readSpans = (blob: Uint8Array): Array<Span & { num: number }> => runs(blob).map(({ start, end, n }) => ({ start, end, num: unfold(n) }));

/** Every Greek or Hebrew word of a verse, in its own order, with its English in the translation being read. */
export async function interlinear(translation: TranslationId, verseId: number): Promise<Interlinear> {
  return (await interlinears(translation, verseId, verseId)).get(verseId) ?? { verseId, translation, text: '', words: [], supplied: [], elsewhere: [] };
}

/** The same for every verse of a chapter. */
export const chapterInterlinear = (translation: TranslationId, book: number, chapter: number): Promise<Map<number, Interlinear>> => {
  const lo = book * 1e6 + chapter * 1e3;
  return interlinears(translation, lo + 1, lo + 999);
};

async function interlinears(translation: TranslationId, from: number, to: number): Promise<Map<number, Interlinear>> {
  const texts = await (await openPack(translation)).getAllAsync<{ verse_id: number; text: string }>('SELECT verse_id, text FROM verses WHERE verse_id BETWEEN ? AND ? ORDER BY verse_id', from, to);
  const made = (text: string, w: OrigWord, spans: Span[]): VerseWord => ({ ...w, key: wordKey(w), spans, eng: spans.map((s) => text.slice(s.start, s.end)).join(' … ') });
  const out = new Map<number, Interlinear>();
  if (translation === 'BSB') {
    const all = await alignments(from, to);
    for (const { verse_id: verseId, text } of texts) {
      const words = new Map<string, VerseWord>();
      const elsewhere: Interlinear['elsewhere'] = [];
      const a = all.get(verseId);
      for (const w of a?.words ?? []) {
        if (!w.surface) {
          if (w.eng && w.strongs) elsewhere.push({ ...w.eng, strongs: w.strongs });
          continue;
        }
        const had = words.get(wordKey(w));
        words.set(wordKey(w), made(text, w, [...(had?.spans ?? []), ...(w.eng ? [w.eng] : [])].sort((x, y) => x.start - y.start)));
      }
      out.set(verseId, { verseId, translation, text, words: [...words.values()], supplied: a?.supplied ?? [], elsewhere });
    }
    return out;
  }
  const db = await openPack('words');
  const [originals, rows, others] = await Promise.all([
    from === to ? verseWords(from).then((w) => new Map([[from, w]])) : chapterWords(Math.floor(from / 1e6), Math.floor(from / 1e3) % 1e3),
    db.getAllAsync<{ verse_id: number; spans: Uint8Array }>('SELECT verse_id, spans FROM links WHERE translation = ? AND verse_id BETWEEN ? AND ?', translation, from, to),
    db.getAllAsync<Span & { verse_id: number; strongs: string }>('SELECT verse_id, start, end, strongs FROM elsewhere WHERE translation = ? AND verse_id BETWEEN ? AND ? ORDER BY verse_id, start', translation, from, to),
  ]);
  const links = new Map(rows.map((r) => [r.verse_id, r.spans]));
  for (const { verse_id: verseId, text: raw } of texts) {
    const { text, moved } = asPrinted(raw);
    const blob = links.get(verseId);
    const spans = moved(blob ? readSpans(blob) : []);
    // these three leave a psalm's title out, so its words are left out too
    const words = (originals.get(verseId) ?? []).filter((w) => w.verse_id === verseId).map((w) => made(text, w, spans.filter((s) => s.num === w.word_num).map(({ start, end }) => ({ start, end }))));
    const elsewhere = others.filter((e) => e.verse_id === verseId).map(({ start, end, strongs }) => ({ start, end, strongs }));
    out.set(verseId, { verseId, translation, text, words, supplied: [], elsewhere: moved(elsewhere) });
  }
  return out;
}

/** One step through a verse in English order: some English, and the word it came from. */
export interface EnglishStep {
  /** where it is in the verse, which no other step shares */
  key: string;
  /** with the punctuation beside it, so the steps read as the verse */
  text: string;
  /** null when no one word here is behind it: the translators added it, or it's put another way */
  word: VerseWord | null;
  /** a word that isn't in the Greek or Hebrew here, which the dictionary has */
  strongs?: string;
}
/** The verse in the order you'd read it in English. A word with its English in two places comes twice, and the ones with none come after. */
export function inEnglishOrder(il: Interlinear): { steps: EnglishStep[]; silent: VerseWord[] } {
  const marks: Array<Span & Pick<EnglishStep, 'word' | 'strongs'>> = [
    ...il.words.flatMap((word) => word.spans.map((s) => ({ start: s.start, end: s.end, word }))),
    ...il.elsewhere.map((e) => ({ start: e.start, end: e.end, word: null, strongs: e.strongs })),
  ].sort((a, b) => a.start - b.start || b.end - a.end);
  const steps: EnglishStep[] = [];
  let at = 0;
  let opening = '';
  /** What's between two words: marks that close the last one, English of its own, and marks that open the next. */
  const between = (to: number) => {
    const [, close, own, open] = /^([^\p{L}\p{N}\s]*)(.*?)([^\p{L}\p{N}\s]*)$/su.exec(il.text.slice(at, to))!;
    const last = steps.at(-1);
    if (last) last.text += close;
    else opening += close;
    if (/[\p{L}\p{N}]/u.test(own!)) {
      const start = at + close!.length + (own!.length - own!.trimStart().length);
      steps.push({ key: String(start), text: opening + own!.trim() + (to === il.text.length ? open : ''), word: null });
      opening = to === il.text.length ? '' : open!;
    } else opening += open;
  };
  for (const m of marks) {
    if (m.start < at) continue;
    between(m.start);
    steps.push({ key: String(m.start), text: opening + il.text.slice(m.start, m.end), word: m.word, ...(m.strongs ? { strongs: m.strongs } : null) });
    opening = '';
    at = m.end;
  }
  between(il.text.length);
  const last = steps.at(-1);
  if (last) last.text += opening;
  const shown = new Set(steps.map((s) => s.word?.key));
  return { steps, silent: il.words.filter((w) => !shown.has(w.key)) };
}

export interface UnderWord {
  key: string;
  surface: string;
  translit: string;
  greek: boolean;
}
export interface UnderStep {
  key: string;
  /** what goes with the word: what it means by itself, or in English order the piece of the verse it's behind */
  text: string;
  word: UnderWord | null;
  strongs?: string;
}
const underWord = (w: OrigWord): UnderWord => ({ key: wordKey(w), surface: w.surface, translit: w.translit, greek: w.lang === 'G' });
/** The Greek or Hebrew of a chapter, verse by verse, to go under its English. In English order the words with no English come last. */
export async function wordsUnder(t: TranslationId, book: number, chapter: number, english: boolean): Promise<Array<{ verse: number; steps: UnderStep[] }>> {
  // a psalm's title is in the BSB's first verse, and nowhere in the other three
  const mine = (w: OrigWord, verse: number) => t === 'BSB' || w.verse_id === verse;
  if (!english) return [...(await chapterWords(book, chapter))].map(([verse, words]) => ({ verse, steps: words.filter((w) => mine(w, verse)).map((w) => ({ key: wordKey(w), text: w.gloss, word: underWord(w) })) }));
  return [...(await chapterInterlinear(t, book, chapter))].map(([verse, il]) => {
    const { steps, silent } = inEnglishOrder(il);
    return { verse, steps: [...steps.map(({ word, ...s }) => ({ ...s, word: word && underWord(word) })), ...silent.map((w) => ({ key: w.key, text: '–', word: underWord(w) }))] };
  });
}

/** What's behind the English at `at`. Null when no one word is, which the page says rather than guess. */
export function wordAt(il: Interlinear, at: number): { word: VerseWord; span: Span } | { strongs: string; span: Span } | { supplied: Span } | null {
  const inside = (s: Span) => at >= s.start && at < s.end;
  for (const word of il.words) {
    const span = word.spans.find(inside);
    if (span) return { word, span };
  }
  const other = il.elsewhere.find(inside);
  if (other) return { strongs: other.strongs, span: { start: other.start, end: other.end } };
  const supplied = il.supplied.find(inside);
  return supplied ? { supplied } : null;
}

// ------------------------------------------------------------------ in the sentence

const ROLE = ['', 'subject', 'verb', 'link', 'object', 'object', 'indirect', 'with', 'about', 'aux'] as const;
export type Role = Exclude<(typeof ROLE)[number], ''>;
export type Roles = Map<string, { role: Role; clause: number }>;

/** What each word of the verse does in its sentence, from the syntax trees. */
export async function verseRoles(verseId: number): Promise<Roles> {
  const row = await (await openPack('words')).getFirstAsync<{ words: Uint8Array }>('SELECT words FROM roles WHERE verse_id = ?', verseId);
  const out: Roles = new Map();
  const all = row ? [...numbers(row.words)] : [];
  for (let i = 0; i + 2 < all.length; i += 3) {
    const role = ROLE[all[i + 1]!];
    if (role) out.set(`${verseId}:${unfold(all[i]!)}`, { role, clause: all[i + 2]! });
  }
  return out;
}

const SMALL = /^(?:article|conjunction|particle|preposition|interjection)/i;
const LEANS = /^(?:adjective|suffix)|genitive|construct$/i;
const VERB = /^verb|participle|infinitive|perfect|aorist|present|future|imperative|wayyiqtol|weyiqtol|jussive|cohortative/i;
/** Those words in English, as the verse has them: "the heavens and the earth". */
function phrase(il: Interlinear, words: VerseWord[]): string {
  const main = words.filter((w) => !SMALL.test(w.parsing));
  // "is my shepherd … I": the longest piece is the word's own
  const spans = main.flatMap((w) => (VERB.test(w.parsing) ? w.spans : [...w.spans].sort((a, b) => b.end - b.start - (a.end - a.start)).slice(0, 1))).sort((a, b) => a.start - b.start);
  if (!spans.length) return main.length ? main.slice(0, 3).map((w) => w.gloss.replace(/<[^>]*>/g, '').trim()).filter(Boolean).join(' ') : '';
  let out = '';
  let end = -1;
  for (const s of spans.slice(0, 5)) {
    const between = end < 0 ? '' : il.text.slice(end, s.start);
    out += (between.length <= 9 && !/[.;:!?]/.test(between) ? between : ' … ') + il.text.slice(s.start, s.end);
    end = s.end;
  }
  return out;
}

/** The word's part in its sentence, in a few plain words: `The object of “loved”`. */
export function partInSentence(il: Interlinear, roles: Roles, key: string): string | null {
  const mine = roles.get(key);
  const me = il.words.findIndex((w) => w.key === key);
  // "the" says nothing here that its noun doesn't
  if (!mine || me < 0 || SMALL.test(il.words[me]!.parsing)) return null;
  const same = (role: Role) => il.words.filter((w) => w.key !== key && roles.get(w.key)?.clause === mine.clause && roles.get(w.key)?.role === role);
  const quoted = (ws: VerseWord[]) => {
    const s = phrase(il, ws);
    return s ? `“${s}”` : '';
  };
  const others = (role: Role) => quoted(same(role));
  // a clause can have "got up and went": the one that carries the sentence, and the nearest of those
  const far = (w: VerseWord) => Math.abs(il.words.indexOf(w) - me) + (/participle|infinitive/i.test(w.parsing) ? 100 : 0);
  const verb = quoted(same('verb').sort((a, b) => far(a) - far(b)).slice(0, 1));
  // "of men" in "fishers of men": a word that leans on another belongs to the whole of it
  const word = il.words[me]!;
  const group = phrase(il, [word, ...same(mine.role)]);
  const part = LEANS.test(word.parsing) && group !== phrase(il, [word]) && group.length < 60 && !group.includes('…') ? `Part of “${group}”, ` : '';
  const as = (s: string) => (part ? part + s[0]!.toLowerCase() + s.slice(1) : s);
  switch (mine.role) {
    case 'verb': {
      const by = others('subject');
      const to = others('object');
      return [by && `Who or what does it: ${by}`, to && `To whom or what: ${to}`].filter(Boolean).join('. ') || null;
    }
    case 'link': {
      const [a, b] = [others('subject'), others('about')];
      return a && b ? `Links ${a} with ${b}` : 'Links two parts of the sentence';
    }
    case 'subject':
      return as(verb ? `The subject of ${verb}` : 'The subject: what this part of the verse is about');
    case 'object':
      return as(verb ? `The object of ${verb}` : 'The object');
    case 'indirect':
      return verb ? `The indirect object of ${verb}: who it’s to or for` : 'The indirect object: who it’s to or for';
    case 'with':
      return verb ? `Goes with ${verb}` : null;
    case 'about': {
      const about = others('subject');
      return about ? `Says something about ${about}` : null;
    }
    case 'aux':
      return null;
  }
}

/** What the grammar's names mean. Keys are the words parsingLabel() uses. */
const FORMS: Record<string, string> = {
  // Hebrew and Aramaic
  qal: 'the plain form of the verb',
  peal: 'the plain form of the verb',
  niphal: 'done to someone, or to oneself',
  piel: 'a stronger form: doing it fully, or making it so',
  pael: 'a stronger form: doing it fully, or making it so',
  pual: 'having it done to you, fully',
  hiphil: 'causing it to happen',
  haphel: 'causing it to happen',
  aphel: 'causing it to happen',
  hophal: 'being caused to do it',
  hithpael: 'done to or for oneself',
  hithpeel: 'done to someone, or to oneself',
  hithpaal: 'done to or for oneself',
  'sequential perfect': 'carries on from what came before: “and will…”',
  wayyiqtol: 'the next step in a story: “and then…”',
  weyiqtol: 'what should follow: “and let…”',
  jussive: 'a wish or a command: “let him…”',
  cohortative: 'a wish of one’s own: “let me…”',
  'infinitive construct': '“to do” it, or “doing” it',
  'infinitive absolute': 'adds force: “surely”',
  'participle passive': 'someone or something it’s been done to',
  construct: 'tied to the next word: “… of”',
  // Greek
  aorist: 'told as one whole event',
  present: 'going on, or true in general',
  future: 'still to come',
  pluperfect: 'had already been done',
  passive: 'done to the subject',
  subjunctive: 'what may or should happen',
  optative: 'a wish, or something possible',
  infinitive: '“to do” it',
  genitive: 'often “of”',
  dative: 'often “to”, “for”, “with” or “in”',
  vocative: 'someone being spoken to',
  comparative: '“more”',
  superlative: '“most”',
  // both
  imperative: 'a command',
  participle: '“doing” it, or the one who does',
};
const BY_LANGUAGE: Record<'G' | 'H', Record<string, string>> = {
  G: { perfect: 'done, with a result that lasts', imperfect: 'was going on, or kept happening' },
  H: { perfect: 'a whole action, usually finished', imperfect: 'not finished: “will”, “may” or “used to”' },
};
/** The word's form, a part at a time, with what each part tells you. */
export function formNotes(w: Pick<OrigWord, 'parsing' | 'lang'>): Array<{ name: string; means: string | null }> {
  const own = BY_LANGUAGE[w.lang === 'G' ? 'G' : 'H'];
  return w.parsing
    .split(' · ')
    .filter(Boolean)
    .map((name) => ({ name, means: own[name.toLowerCase()] ?? FORMS[name.toLowerCase()] ?? null }));
}

// ------------------------------------------------------------------ what it means

/** Dictionary text, in pieces: plain, a meaning, a verse to open, or another word to open. */
export type LexPiece = { t: 'text' | 'bold'; s: string } | { t: 'verse'; v: number; s: string } | { t: 'word'; strongs: string; s: string };
export interface Meaning {
  depth: number;
  label: string;
  /** in a few words; '' when the line has none to give */
  short: string;
  text: string;
}
export interface LexiconEntry {
  pos: string;
  main: string;
  /** its other forms, and words like it in related languages */
  head: string;
  lines: Meaning[];
}
export interface Kin {
  strongs: string;
  lemma: string;
  translit: string;
  means: string;
}
export interface WordStudy {
  /** 'G3306' */
  strongs: string;
  lemma: string;
  translit: string;
  /** Strong's way of saying it: men'-o */
  say: string;
  /** what it means, in a word or two */
  main: string;
  origin: LexPiece[];
  means: LexPiece[];
  /** Strong's list of what the KJV has for it */
  kjv: string;
  /** the words it comes from, and the ones that come from it */
  from: Kin[];
  built: Kin[];
  lexicon: { title: string; about: string; entries: LexiconEntry[] } | null;
}

export const LEXICONS = {
  bdb: { title: 'Brown-Driver-Briggs', about: 'The standard Hebrew lexicon in English for the last century (1906).' },
  tbesg: { title: 'Abbott-Smith', about: 'A Greek lexicon made for students of the New Testament (1922).' },
} as const;

/** Whose work a word study is made of. Their licences ask for it to be said. */
export const credits = (strongs: string): string =>
  strongs.startsWith('G')
    ? 'Strong’s Greek Dictionary, and Abbott-Smith’s lexicon from STEPBible.org (CC BY 4.0). Sentences from MACULA Greek, Clear Bible (CC BY 4.0).'
    : 'Strong’s Hebrew Dictionary from Open Scriptures (CC BY 4.0), and Brown-Driver-Briggs from unfoldingWord (CC BY). Sentences from MACULA Hebrew, Clear Bible (CC BY 4.0).';

/** 'H0430G' → 'H0430', which is how the words pack files them. */
export const filed = (strongs: string) => padStrongs(numericStrongs(strongs));
/** "Gen 1:2", or "1:2" when the last one was in the same book. */
export function shortVerse(v: number, last?: number): string {
  const { bookNum: book, chapter, verse } = splitVerseId(v);
  const at = `${chapter}:${verse}`;
  return last && Math.floor(last / 1e6) === book ? at : `${(byBookNum.get(book)?.osis ?? '').replace(/^(\d)/, '$1 ')} ${at}`;
}
/** Hebrew in an English sentence, with a mark after it. Without one, a number or a comma that follows is laid out as if it were Hebrew too. */
const inEnglish = (s: string) => s.replace(/[\u0590-\u05ff]+(?:\s+[\u0590-\u05ff]+)*/g, '$&\u200e');
/** Dictionary text with its marks read: *bold*, {1001024} for a verse, [[H7218]] for a word. */
export function pieces(text: string, lemma: (strongs: string) => string = (s) => s): LexPiece[] {
  const out: LexPiece[] = [];
  let last: number | undefined;
  let at = 0;
  for (const m of text.matchAll(/\*([^*]+)\*|\{(\d+)\}|\[\[([HG]\d+)\]\]/g)) {
    if (m.index > at) out.push({ t: 'text', s: inEnglish(text.slice(at, m.index)) });
    at = m.index + m[0].length;
    if (m[1]) {
      // a verse can sit inside a bold run
      for (const p of m[1].includes('{') ? pieces(m[1], lemma) : [{ t: 'bold' as const, s: inEnglish(m[1]) }]) out.push(p.t === 'text' ? { ...p, t: 'bold' } : p);
    } else if (m[2]) {
      const v = Number(m[2]);
      out.push({ t: 'verse', v, s: shortVerse(v, last) });
      last = v;
    } else out.push({ t: 'word', strongs: m[3]!, s: lemma(m[3]!) });
  }
  if (at < text.length) out.push({ t: 'text', s: inEnglish(text.slice(at)) });
  return out;
}

interface StrongsRow {
  strongs: string;
  lemma: string;
  translit: string;
  say: string;
  main: string;
  origin: string;
  means: string;
  kjv: string;
  built: string;
}

/**
 * Each word as it's put in a list. Two can be spelled alike and mean the same: a Hebrew word and the
 * Aramaic one in Daniel and Ezra, which says so, or a verb and what's made from it, "to fear" and "fearing".
 */
export function introduce(rows: Array<Omit<Kin, 'means'> & { main: string; means?: string; origin?: string }>): Kin[] {
  const all = rows.map((r) => {
    const [main, full, tail] = [r.main, plain(r.means ?? ''), r.origin?.startsWith('(Aramaic)') ? ', in Aramaic' : ''];
    return { r, main: (main || full) + tail, full: (full || main) + tail };
  });
  const seen = new Map<string, number>();
  for (const { r, main } of all) seen.set(`${r.lemma} ${main}`, (seen.get(`${r.lemma} ${main}`) ?? 0) + 1);
  return all.map(({ r, main, full }) => ({ strongs: r.strongs, lemma: r.lemma, translit: r.translit, means: seen.get(`${r.lemma} ${main}`)! > 1 ? full : main }));
}

/** Everything the dictionaries have on a word. */
export async function studyWord(strongs: string): Promise<WordStudy | null> {
  const id = filed(strongs);
  const db = await openPack('words');
  const row = await db.getFirstAsync<StrongsRow>('SELECT * FROM strongs WHERE strongs = ?', id);
  if (!row) return null;
  const named = [...`${row.origin} ${row.means}`.matchAll(/\[\[([HG]\d+)\]\]/g)].map((m) => m[1]!);
  const roots = [...row.origin.matchAll(/\[\[([HG]\d+)\]\]/g)].map((m) => m[1]!);
  const built = row.built.split(' ').filter(Boolean);
  const want = [...new Set([...named, ...built])];
  const [others, lex] = await Promise.all([
    want.length ? db.getAllAsync<StrongsRow>(`SELECT * FROM strongs WHERE strongs IN (${want.map(() => '?').join(',')})`, ...want) : [],
    db.getFirstAsync<{ source: keyof typeof LEXICONS; entries: string }>('SELECT source, entries FROM lexicon WHERE strongs = ?', id),
  ]);
  const by = new Map(introduce([row, ...others]).map((o) => [o.strongs, o]));
  const kin = (ids: string[]): Kin[] => [...new Set(ids)].flatMap((s) => by.get(s) ?? []);
  const lemma = (s: string) => by.get(s)?.lemma ?? numericStrongs(s);
  return {
    strongs: numericStrongs(id),
    lemma: row.lemma,
    translit: row.translit,
    say: row.say,
    main: row.main,
    origin: pieces(row.origin, lemma),
    means: pieces(row.means, lemma),
    kjv: row.kjv,
    from: kin(roots),
    built: kin(built),
    lexicon: lex ? { ...LEXICONS[lex.source], entries: readEntries(lex.entries) } : null,
  };
}
export const readEntries = (json: string): LexiconEntry[] =>
  (JSON.parse(json) as Array<Omit<LexiconEntry, 'lines'> & { lines: Array<[number, string, string, string]> }>).map((e) => ({ ...e, lines: e.lines.map(([depth, label, short, text]) => ({ depth, label, short, text })) }));
/** The start of a definition, without its marks. */
export const plain = (s: string) => s.replace(/\[\[[^\]]*\]\]/g, '').replace(/^(?:properly|an?|the), /i, '').split(/[;(:]|,? i\.e\./)[0]!.replace(/[\s,]+$/, '');

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
export interface OutlineLine {
  depth: number;
  label: string;
  /** the number this is the first line under, which had nothing beside it to say */
  over?: string;
  says: string;
}
/** The lexicon as a numbered list of meanings. A number with nothing beside it goes on the first line under it: "1 a". */
export function outline(entries: LexiconEntry[]): OutlineLine[] {
  const out: OutlineLine[] = [];
  // words spelled alike are I and II, unless the lexicon has a I and II of its own: "of man", "of God"
  const taken = entries.some((e) => e.lines.some((l) => ROMAN.includes(l.label)));
  for (const [i, e] of entries.entries()) {
    const several = entries.length > 1;
    if (several && e.main) out.push({ depth: 0, ...(taken ? { label: upper(e.main), says: '' } : { label: ROMAN[i] ?? '', says: upper(e.main) }) });
    const down = several && e.main ? 1 : 0;
    let carry: { label: string; depth: number } | null = null;
    let any = false;
    // the levels this line is under. The lexicons sometimes skip one, which would leave a gap
    const under: number[] = [];
    for (const [at, l] of e.lines.entries()) {
      const stem = FORMS[l.label.toLowerCase()];
      const deeper = (e.lines[at + 1]?.depth ?? -1) > l.depth;
      const says = l.short || (stem ? stem : '');
      if (!says) {
        carry = l.label && deeper ? { label: l.label, depth: l.depth } : null;
        continue;
      }
      const over = carry && l.depth > carry.depth && /^[a-z0-9α-ω]{1,2}$/i.test(l.label) ? carry.label : undefined;
      for (const depth of over ? [carry!.depth, l.depth] : [l.depth]) {
        while (under.length && under[under.length - 1]! >= depth) under.pop();
        under.push(depth);
      }
      carry = null;
      any = true;
      // beside a name (“Qal …”) it reads on from it
      out.push({ depth: down + under.length - 1, label: l.label, ...(over ? { over } : null), says: l.label.length > 3 && !/^\d/.test(l.label) ? says : upper(says) });
    }
    if (!any && !several && e.main) out.push({ depth: 0, label: '', says: upper(e.main) });
  }
  // one line that isn't the meaning itself ("the phrase") reads as if it were
  if (out.length === 1 && entries[0]?.main && !out[0]!.says.startsWith(upper(entries[0].main))) return [{ depth: 0, label: '', says: upper(entries[0].main) }, ...out];
  return out;
}

// ------------------------------------------------------------------ how it's put, and where

/** One way a translation puts the word: "say", which is also "said" and "saying". */
export interface Way {
  word: string;
  count: number;
  also: string[];
  /** what kind of English word it's mostly put as, which says what to leave out: "upon you" is "upon" */
  kind: number;
  /** any English with the word in it counts: "cut off" is "cut" */
  part?: boolean;
}
export async function waysPut(translation: TranslationId, strongs: string): Promise<{ total: number; ways: Way[] }> {
  const row = await (await openPack('words')).getFirstAsync<{ total: number; kind: number; ways: string }>('SELECT total, kind, ways FROM renderings WHERE translation = ? AND strongs = ?', translation, filed(strongs));
  return { total: row?.total ?? 0, ways: ((row ? JSON.parse(row.ways) : []) as Array<[string, number, string[]]>).map(([word, count, also]) => ({ word, count, also, kind: row!.kind })) };
}

let small: Promise<Record<string, number>> | null = null;
/** The kinds of small word, 1 to 4, each saying less than the ones above it. The pack was counted with the same list. */
const smallWords = () =>
  (small ??= openPack('words')
    .then((db) => db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = 'says'"))
    .then((r) => JSON.parse(r?.value ?? '{}') as Record<string, number>));
/** An English phrase without the words around the word: "city" for "into the city", "was" for "he was". */
export function putAs(english: string, says: Record<string, number>, kind = 5): string {
  const words = (english.toLowerCase().match(/\p{L}+(?:[’']\p{L}+)*/gu) ?? []).map((w) => w.replace(/[’']s?$/, ''));
  const kinds = words.map((w) => says[w] ?? 5);
  const want = kinds.includes(kind) && !kinds.includes(5) ? kind : Math.max(...kinds);
  // "day by day" is "day"
  return [...new Set(words.filter((_, i) => kinds[i] === want))].join(' ');
}

export interface Place {
  verseId: number;
  /** the Septuagint's own number for it when that's another, and that this is Brenton's English of it */
  ref?: string;
  greek?: boolean;
  text: string;
  /** the word's English in that verse */
  spans: Span[];
}
const CHUNK = 200;
/** Says whether a piece of English puts the word this way. */
export async function fits(way: Way): Promise<(english: string) => boolean> {
  const says = await smallWords();
  const forms = new Set([way.word, ...way.also].map((w) => w.toLowerCase()));
  return (english) => {
    const put = putAs(english, says, way.kind);
    return forms.has(put) || (!!way.part && put.split(' ').some((w) => forms.has(w)));
  };
}

/** Which of the places a word is used to show, some at a time. */
export interface Which {
  /** one book */
  book?: number | null;
  /** where it's put that way */
  way?: Way | null;
  /** these places only, in order: where it means one of the things it can mean */
  only?: readonly Spot[] | null;
  limit?: number;
  after?: number;
}
/** Verses the word is in, with its English marked, some at a time: pass `next` back in to go on. */
export async function placesUsed(strongs: string, translation: TranslationId, opts: Which = {}): Promise<{ places: Place[]; next: number | null }> {
  const { book, way, only, limit = 25 } = opts;
  const id = filed(strongs);
  const [db, bible, right] = await Promise.all([openPack('originals'), openPack(translation), way ? fits(way) : null]);
  const top = book ? book * 1e6 + 999_999 : 99e6;
  let after = opts.after ?? (book ? book * 1e6 - 1 : 0);
  const places: Place[] = [];
  for (;;) {
    // a word a letter was added to is still the word: H0430G. '~' sorts after the letters
    const ids = only
      ? [...new Set(only.map((s) => s.verse))].filter((v) => v > after && v <= top).slice(0, CHUNK).map((verse_id) => ({ verse_id }))
      : await db.getAllAsync<{ verse_id: number }>('SELECT DISTINCT verse_id FROM words WHERE strongs >= ? AND strongs < ? AND is_default = 1 AND verse_id > ? AND verse_id <= ? ORDER BY verse_id LIMIT ?', id, `${id}~`, after, top, CHUNK);
    // a psalm's title is verse 0 there, and part of verse 1 (or nowhere) here
    const verses = [...new Set(ids.map((r) => (r.verse_id % 1000 === 0 ? r.verse_id + 1 : r.verse_id)))];
    if (!verses.length) return { places, next: null };
    const list = verses.map(() => '?').join(',');
    const [texts, spans] = await Promise.all([
      bible.getAllAsync<{ verse_id: number; text: string }>(`SELECT verse_id, text FROM verses WHERE verse_id IN (${list})`, ...verses),
      spansOf(translation, id, verses, list, only),
    ]);
    const textOf = new Map(texts.map((t) => [t.verse_id, t.text]));
    for (const v of verses) {
      const raw = textOf.get(v);
      if (raw === undefined || (opts.after !== undefined && v <= opts.after)) continue;
      const { text, moved } = asPrinted(raw);
      const mine = moved(spans.get(v) ?? []).filter((s) => !right || right(text.slice(s.start, s.end)));
      if (right && !mine.length) continue;
      places.push({ verseId: v, text, spans: mine });
      if (places.length === limit) return { places, next: v };
    }
    if (ids.length < CHUNK) return { places, next: null };
    after = ids[ids.length - 1]!.verse_id;
  }
}

async function spansOf(translation: TranslationId, id: string, verses: number[], list: string, only?: readonly Spot[] | null): Promise<Map<number, Span[]>> {
  // a verse can have the word twice, and mean two things by it: the wind, and the Spirit
  const wanted = only && new Set(only.map((s) => `${s.verse}:${s.word}`));
  const out = new Map<number, Span[]>();
  const add = (v: number, s: Span) => out.set(v, [...(out.get(v) ?? []), s]);
  const db = await openPack('originals');
  if (translation === 'BSB') {
    for (const r of await db.getAllAsync<Span & { verse_id: number; at: number; word_num: number | null }>(`SELECT verse_id, COALESCE(word_verse_id, verse_id) AS at, word_num, eng_start AS start, eng_end AS end FROM bsb_words WHERE verse_id IN (${list}) AND strongs = ? AND kind = 0 ORDER BY verse_id, eng_start`, ...verses, numericStrongs(id)))
      if (!wanted || wanted.has(`${r.at}:${r.word_num}`)) add(r.verse_id, { start: r.start, end: r.end });
    return out;
  }
  const [nums, links] = await Promise.all([
    db.getAllAsync<{ verse_id: number; word_num: number }>(`SELECT verse_id, word_num FROM words WHERE verse_id IN (${list}) AND strongs >= ? AND strongs < ? AND is_default = 1`, ...verses, id, `${id}~`),
    (await openPack('words')).getAllAsync<{ verse_id: number; spans: Uint8Array }>(`SELECT verse_id, spans FROM links WHERE translation = ? AND verse_id IN (${list})`, translation, ...verses),
  ]);
  const mine = new Set(nums.map(wordKey).filter((k) => !wanted || wanted.has(k)));
  for (const l of links) for (const s of readSpans(l.spans)) if (mine.has(`${l.verse_id}:${s.num}`)) add(l.verse_id, { start: s.start, end: s.end });
  return out;
}
