/**
 * The Septuagint: the Old Testament as Greek speakers had it before Christ, and as the New
 * Testament mostly quotes it. A verse of it reads like any other here, a word at a time with its
 * English (Brenton's). It ties the two Testaments together: which Hebrew word a Greek one stands
 * for, everywhere a Greek word is used in the whole Bible, and the verses that share its wording.
 *
 * The text and its links are in the lxx pack (tools/septuagint).
 */
import type { Meanings } from '@bible-cli/senses';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { helpsInstalled, theMeanings } from './helps.ts';
import { wayInEnglish } from './lexicon.ts';
import { distribution, romanize, verseWords } from './originals.ts';
import { isInstalled, openPack, type TranslationId } from './packs.ts';
import { filed, fits, interlinear, introduce, LEXICONS, numbers, placesUsed, readEntries, runs, studyWord, unfold, waysPut, wordKey, type Interlinear, type Kin, type Place, type Span, type VerseWord, type Way, type Which, type WordStudy } from './words.ts';

export const septuagintInstalled = (): boolean => isInstalled('lxx');
/** The first book of the New Testament. */
const MATTHEW = 40;
export const inOldTestament = (verseId: number): boolean => verseId < MATTHEW * 1e6;

/**
 * Whether it has a number people can look up. Strong stopped at 5624 in Greek and 8674 in Hebrew.
 * Later lists go on from there, each its own way, and a few words here are in none of them.
 */
export const numbered = (strongs: string): boolean => {
  const m = /^([GH])0*(\d+)/.exec(strongs);
  return !!m && Number(m[2]) <= (m[1] === 'G' ? 5624 : 8674);
};

interface VerseRow {
  verse_id: number;
  ref: string;
  greek: string;
  english: string;
  words: Uint8Array;
  spans: Uint8Array;
  added: Uint8Array;
  hebrew: Uint8Array;
}
interface WordRow {
  strongs: string;
  lemma: string;
  translit: string;
  main: string;
  /** only the dictionary's own words have these */
  origin?: string;
  means?: string;
}
const strongsOf = (n: number) => (n ? `G${String(n).padStart(4, '0')}` : '');
export interface GreekVerse {
  il: Interlinear;
  /** its number in the Septuagint when that's another: "39:7" for Psalm 40:6 */
  ref: string;
  /** the Hebrew words each Greek one stands for, both by their keys */
  hebrew: Map<string, string[]>;
}
const greekKey = (verseId: number, i: number) => `lxx:${verseId}:${i + 1}`;
export const isGreekKey = (key: string): boolean => key.startsWith('lxx:');

/** The verse in the Septuagint. Null when its Greek doesn't have the verse, which is so for a few hundred. */
export async function greekVerse(verseId: number): Promise<GreekVerse | null> {
  const db = await openPack('lxx');
  const row = await db.getFirstAsync<VerseRow>('SELECT * FROM verses WHERE verse_id = ?', verseId);
  if (!row) return null;
  const at = runs(row.words).map(({ start, end, n }) => ({ start, end, strongs: strongsOf(n) }));
  const ids = [...new Set(at.map((w) => w.strongs).filter(Boolean))];
  const known = new Map((await db.getAllAsync<WordRow>(`SELECT strongs, lemma, translit, main FROM words WHERE strongs IN (${ids.map(() => '?').join(',')})`, ...ids)).map((w) => [w.strongs, w]));
  const english = runs(row.spans);
  const words = at.map(({ start, end, strongs }, i): VerseWord => {
    const surface = row.greek.slice(start, end);
    const w = known.get(strongs);
    const spans = english.filter((s) => s.n === i).map((s) => ({ start: s.start, end: s.end }));
    return {
      verse_id: verseId,
      word_num: i + 1,
      lang: 'G',
      surface,
      translit: romanize(surface),
      lemma: w?.lemma ?? '',
      strongs,
      gloss: w?.main ?? '',
      morph: '',
      parsing: '',
      is_default: true,
      key: greekKey(verseId, i),
      spans,
      eng: spans.map((s) => row.english.slice(s.start, s.end)).join(' … '),
    };
  });
  const supplied: Span[] = [];
  const all = [...numbers(row.added)];
  for (let i = 0, end = 0; i + 1 < all.length; i += 2) {
    const start = end + all[i]!;
    end = start + all[i + 1]!;
    supplied.push({ start, end });
  }
  const hebrew = new Map<string, string[]>();
  const links = [...numbers(row.hebrew)];
  for (let i = 0; i + 2 < links.length; i += 3) {
    const key = greekKey(verseId, links[i + 2]!);
    hebrew.set(key, [...(hebrew.get(key) ?? []), `${links[i + 1] ? verseId - 1 : verseId}:${unfold(links[i]!)}`]);
  }
  return { il: { verseId, translation: 'LXX', text: row.english, words, supplied, elsewhere: [] }, ref: row.ref, hebrew };
}

/** The same word in the other one: what the Greek has for a Hebrew word of the verse, or the Hebrew one of its Greek words is for. */
export function twinsOf(key: string, il: Interlinear, greek: GreekVerse | null): VerseWord[] {
  if (!greek) return [];
  const keys = isGreekKey(key) ? (greek.hebrew.get(key) ?? []) : [...greek.hebrew].flatMap(([g, hs]) => (hs.includes(key) ? [g] : []));
  const there = isGreekKey(key) ? il.words : greek.il.words;
  return keys.flatMap((k) => there.find((w) => w.key === k) ?? []);
}

// ------------------------------------------------------------------ a word, across both Testaments

/** A word in the other language, and how often the two are the same word. */
export interface Counterpart extends Kin {
  count: number;
}
async function counterparts(json: string | undefined, pack: 'lxx' | 'words'): Promise<Counterpart[]> {
  const list = JSON.parse(json ?? '[]') as Array<[string, number]>;
  if (!list.length) return [];
  const marks = list.map(() => '?').join(',');
  const rows = await (await openPack(pack)).getAllAsync<WordRow>(`SELECT ${pack === 'lxx' ? 'strongs, lemma, translit, main FROM words' : 'strongs, lemma, translit, main, origin, means FROM strongs'} WHERE strongs IN (${marks})`, ...list.map(([s]) => s));
  const by = new Map(introduce(rows).map((k) => [k.strongs, k]));
  return list.flatMap(([strongs, count]) => {
    const k = by.get(strongs);
    return k ? [{ ...k, translit: k.translit || romanize(k.lemma), count }] : [];
  });
}
/** The other side of a word: the Greek a Hebrew word became in the Septuagint, or the Hebrew a Greek one stands for there. */
export async function acrossTestaments(strongs: string): Promise<Counterpart[]> {
  if (!septuagintInstalled()) return [];
  const id = filed(strongs);
  const db = await openPack('lxx');
  if (id.startsWith('G')) return counterparts((await db.getFirstAsync<{ hebrew: string }>('SELECT hebrew FROM words WHERE strongs = ?', id))?.hebrew, 'words');
  return counterparts((await db.getFirstAsync<{ greek: string }>('SELECT greek FROM hebrew WHERE strongs = ?', id))?.greek, 'lxx');
}

/** What the dictionaries have on a word, with the ones that are only in the Septuagint. */
export async function studyAnyWord(strongs: string): Promise<WordStudy | null> {
  const study = await studyWord(strongs);
  if (study || !strongs.startsWith('G') || !septuagintInstalled()) return study;
  const w = await (await openPack('lxx')).getFirstAsync<WordRow & { entries: string | null }>('SELECT strongs, lemma, translit, main, entries FROM words WHERE strongs = ?', filed(strongs));
  if (!w) return null;
  return {
    strongs: w.strongs,
    lemma: w.lemma,
    translit: w.translit || romanize(w.lemma),
    say: '',
    main: w.main,
    origin: [],
    means: [],
    kjv: '',
    from: [],
    built: [],
    lexicon: w.entries ? { ...LEXICONS.tbesg, entries: readEntries(w.entries) } : null,
  };
}

export type Distribution = Awaited<ReturnType<typeof distribution>> & {
  /** how many of those are in the Greek Old Testament */
  septuagint: number;
};
/** How often a word is used, by book. For a Greek word that's the whole Bible: the Septuagint, then the New Testament. */
export async function wholeBible(strongs: string): Promise<Distribution> {
  const here = await distribution(strongs);
  const old = await septuagintVerses(strongs);
  if (!old.length) return { ...here, septuagint: 0 };
  const books = new Map<number, number>();
  for (const [v, n] of old) books.set(Math.floor(v / 1e6), (books.get(Math.floor(v / 1e6)) ?? 0) + n);
  const septuagint = old.reduce((a, [, n]) => a + n, 0);
  return {
    total: septuagint + here.total,
    verses: old.length + here.verses,
    byBook: [...[...books].map(([book, n]) => ({ book, name: byBookNum.get(book)?.name ?? '', n })), ...here.byBook],
    septuagint,
  };
}
/** [verse, how many times], in order. */
async function septuagintVerses(strongs: string): Promise<Array<[number, number]>> {
  if (!strongs.startsWith('G') || !septuagintInstalled()) return [];
  const row = await (await openPack('lxx')).getFirstAsync<{ verses: Uint8Array }>('SELECT verses FROM words WHERE strongs = ?', filed(strongs));
  const all = row ? [...numbers(row.verses)] : [];
  const out: Array<[number, number]> = [];
  for (let i = 0, v = 0; i + 1 < all.length; i += 2) out.push([(v += all[i]!), all[i + 1]!]);
  return out;
}
/** How Brenton's English puts a word, for the ones no other translation here has. */
export async function brentonPuts(strongs: string): Promise<{ total: number; ways: Way[] }> {
  if (!strongs.startsWith('G') || !septuagintInstalled()) return { total: 0, ways: [] };
  const row = await (await openPack('lxx')).getFirstAsync<{ total: number; kind: number; ways: string }>('SELECT total, kind, ways FROM words WHERE strongs = ?', filed(strongs));
  return { total: row?.total ?? 0, ways: ((row ? JSON.parse(row.ways) : []) as Array<[string, number, string[]]>).map(([word, count, also]) => ({ word, count, also, kind: row!.kind })) };
}

/** Everything there is on a word, for its own page. */
export interface WordFound {
  study: WordStudy | null;
  /** everything it can mean, and where it means which. Null for a name, and for a word the dictionaries don't have */
  meanings: Meanings | null;
  all: Distribution;
  /** by the translation, or by Brenton for a word only the Septuagint has */
  put: { by: TranslationId | 'LXX'; ways: Way[] };
  /** the way it was looked up by, which is one of those */
  way: Way | null;
  /** the word in the other language */
  across: Counterpart[];
}
/** `english` is the word it was looked up by. */
export async function findWord(strongs: string, translation: TranslationId, english?: string): Promise<WordFound> {
  const [study, meanings, all, put, way, across] = await Promise.all([
    studyAnyWord(strongs),
    helpsInstalled() ? theMeanings().of(strongs).catch(() => null) : null,
    wholeBible(strongs),
    waysPut(translation, strongs),
    english ? wayInEnglish(english, strongs, translation) : null,
    // the rest of the page is worth having without it
    acrossTestaments(strongs).catch(() => []),
  ]);
  if (!put.ways.length && !way) return { study, meanings, all, put: { by: 'LXX', ways: (await brentonPuts(strongs)).ways }, way, across };
  // the English it was looked up by is one of the ways, even when it's rare or part of a longer one
  const ways = way ? [way, ...put.ways.filter((w) => w.word.toLowerCase() !== way.word)].sort((a, b) => b.count - a.count) : put.ways;
  return { study, meanings, all, put: { by: translation, ways }, way, across };
}

const CHUNK = 100;
/** With more than this many verses, one way of putting a word is only looked for when the pack says Brenton has it. */
const MANY = 1500;
/** placesUsed for the whole Bible: a Greek word's verses in the Septuagint come first, in Brenton's English. */
export async function placesAnywhere(strongs: string, translation: TranslationId, opts: Which = {}): Promise<{ places: Place[]; next: number | null }> {
  const { book, way, only, after = 0, limit = 25 } = opts;
  const testament = MATTHEW * 1e6;
  // the meanings are sorted by verse in the New Testament's Greek and not in the Septuagint's
  const old = !only && after < testament && !(book && book >= MATTHEW) ? (await septuagintVerses(strongs)).filter(([v]) => v > after && (!book || Math.floor(v / 1e6) === book)) : [];
  const places: Place[] = [];
  const right = way ? await fits(way) : null;
  const ways = right && old.length > MANY ? (await brentonPuts(strongs)).ways : null;
  if (old.length && (!ways || ways.some((w) => [w.word, ...w.also].some((x) => right!(x))))) {
    const db = await openPack('lxx');
    const id = filed(strongs);
    for (let i = 0; i < old.length; i += CHUNK) {
      const ids = old.slice(i, i + CHUNK).map(([v]) => v);
      const rows = await db.getAllAsync<VerseRow>(`SELECT verse_id, ref, english, words, spans FROM verses WHERE verse_id IN (${ids.map(() => '?').join(',')}) ORDER BY verse_id`, ...ids);
      for (const r of rows) {
        const mine = new Set(runs(r.words).flatMap((w, i) => (strongsOf(w.n) === id ? [i] : [])));
        const spans = runs(r.spans).filter((s) => mine.has(s.n) && (!right || right(r.english.slice(s.start, s.end))));
        if (right && !spans.length) continue;
        places.push({ verseId: r.verse_id, ref: r.ref, greek: true, text: r.english, spans: spans.map(({ start, end }) => ({ start, end })) });
        if (places.length === limit) return { places, next: r.verse_id };
      }
    }
  }
  if (book && book < MATTHEW && strongs.startsWith('G')) return { places, next: null };
  if (!isInstalled('originals')) return { places, next: null };
  const rest = await placesUsed(strongs, translation, { book, way, only, limit: limit - places.length, ...(after ? { after } : null) });
  return { places: [...places, ...rest.places], next: rest.next };
}

// ------------------------------------------------------------------ the same words in both

/** A verse in the other Testament that says something with the same Greek words. */
export interface Echo {
  verseId: number;
  ref: string;
  /** the run of Greek it shares, as that verse has it, and which parts of it are the same words */
  greek: string;
  lit: Span[];
  /** that verse in English, with the same words marked: Brenton's for the Old Testament, the page's translation for the New */
  english: string;
  spans: Span[];
  /** the words of this verse it shares, by their keys */
  mine: Set<string>;
}
/** From a New Testament verse, the Septuagint verses it shares wording with; from an Old Testament one, the New Testament verses that do. The closest first. */
export async function echoes(verseId: number, translation: TranslationId): Promise<Echo[]> {
  if (!septuagintInstalled()) return [];
  const db = await openPack('lxx');
  const old = inOldTestament(verseId);
  const rows = await db.getAllAsync<{ nt: number; ot: number; nt_words: Uint8Array; ot_words: Uint8Array }>(`SELECT nt, ot, nt_words, ot_words FROM quotes WHERE ${old ? 'ot' : 'nt'} = ? ORDER BY score DESC, nt, ot`, verseId);
  const out: Echo[] = [];
  for (const r of rows) {
    const nt = new Set([...numbers(r.nt_words)].map((n) => `${r.nt}:${unfold(n)}`));
    const ot = new Set([...numbers(r.ot_words)].map((i) => greekKey(r.ot, i)));
    if (!old) {
      const v = await greekVerse(r.ot);
      if (v) out.push({ verseId: r.ot, ref: v.ref, ...run(v.il.words, ot), english: v.il.text, spans: merged(v.il.words.filter((w) => ot.has(w.key))), mine: nt });
      continue;
    }
    if (!isInstalled('originals')) continue;
    const il = isInstalled(translation) && isInstalled('words') ? await interlinear(translation, r.nt) : null;
    const words = il?.words ?? (await verseWords(r.nt)).map((w) => ({ ...w, key: wordKey(w), spans: [], eng: '' }));
    out.push({ verseId: r.nt, ref: '', ...run(words, nt), english: il?.text ?? '', spans: merged(words.filter((w) => nt.has(w.key))), mine: ot });
  }
  return out;
}
/** The words from the first that's shared to the last. */
function run(words: VerseWord[], shared: Set<string>): { greek: string; lit: Span[] } {
  const first = words.findIndex((w) => shared.has(w.key));
  const last = words.findLastIndex((w) => shared.has(w.key));
  let greek = '';
  const lit: Span[] = [];
  for (const w of first < 0 ? [] : words.slice(first, last + 1)) {
    if (greek) greek += ' ';
    if (shared.has(w.key)) lit.push({ start: greek.length, end: greek.length + w.surface.length });
    greek += w.surface;
  }
  return { greek, lit };
}
const merged = (words: VerseWord[]): Span[] => words.flatMap((w) => w.spans).sort((a, b) => a.start - b.start);

/** Whose work the Septuagint here is made of. */
export const SEPTUAGINT_CREDIT =
  'The Septuagint in Greek and in English, edited and translated by Sir Lancelot Brenton (1851), from eBible.org. Tied to the Hebrew with MACULA Hebrew, Clear Bible (CC BY 4.0), and to the dictionary with the Open Scriptures Septuagint Project and STEPBible.org (CC BY 4.0).';
