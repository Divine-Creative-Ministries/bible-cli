/**
 * What a reader has already heard on the way to a passage. Three things point
 * back from it: wording it shares, telling words that come together again, and
 * the links readers have voted for. Each finds places the others miss, so a
 * place that more than one of them finds comes first.
 *
 * It reads no database: what's found is handed in, so the rules can be tested.
 */

export interface Wording {
  tier: string;
  words: number;
  shared: string;
}

export interface Mention {
  start: number;
  end: number;
  /** the telling words both have */
  words: string[];
  wording?: Wording;
  /** how many votes readers' links between here and there have, all together */
  votes?: number;
  /** the verses in it that were found, when that's fewer than all of them */
  verses: number[];
}

/** How many verses in a row count as one place, when words are looked for together. */
const TOGETHER = 5;
/** What each further verse has to add to the score, so that a place isn't stretched to take in one more common word. */
const WORTH_A_VERSE = 1;
/** Two finds this close in one chapter are one place. */
const NEXT_TO = 2;
/** How far past chance words have to be to make a place by themselves: about one stretch of verses in twenty gets this far by luck. */
const PAST_CHANCE = 3;

export interface TellingWord {
  strongs: string;
  name: boolean;
  /** how many verses have it, of how many there are to look in */
  used: number;
  of: number;
  /** the earlier ones */
  verses: number[];
}

const chapterOf = (v: number): number => Math.floor(v / 1000);

/** ln(n choose k) */
function waysToPick(n: number, k: number): number {
  let ways = 0;
  for (let i = 1; i <= k; i++) ways += Math.log((n - k + i) / i);
  return ways;
}

/**
 * The places where words of the passage come within a few verses of each other,
 * and how far past chance that is. A long passage has so many words that some
 * always meet, so what counts is how rare they are together, less the number of
 * ways that many could have been picked from the passage.
 *
 * A name says whose story it is, so names alone don't make a place, and each
 * counts for a quarter.
 */
export function comingTogether(words: TellingWord[], most: number): Found['together'] {
  const at = new Map<number, TellingWord[]>();
  for (const w of words) for (const v of w.verses) at.set(v, [...(at.get(v) ?? []), w]);
  const verses = [...at.keys()].sort((a, z) => a - z);
  const rarity = (w: TellingWord): number => Math.max(0, Math.log(w.of / (TOGETHER * w.used))) * (w.name ? 0.25 : 1);
  // how far past chance the words of these verses are, by the best few of them: the common ones can say less than nothing
  const matchIn = (here: number[]): { words: TellingWord[]; score: number } => {
    const both = [...new Set(here.flatMap((v) => at.get(v)!))].sort((a, z) => rarity(z) - rarity(a));
    let best = { n: 0, score: 0 };
    let sum = 0;
    both.forEach((w, k) => {
      sum += rarity(w);
      const score = sum - waysToPick(words.length, k + 1);
      if (score > best.score) best = { n: k + 1, score };
    });
    return { words: both.slice(0, best.n), score: best.score };
  };
  type Place = Found['together'][number];
  const worth = (p: Place): number => p.score - (p.verses.length - 1) * WORTH_A_VERSE;
  const places = verses.flatMap((start, i): Place[] => {
    const here: number[] = [];
    let best: Place | undefined;
    for (let j = i; j < verses.length && verses[j]! < start + TOGETHER && chapterOf(verses[j]!) === chapterOf(start); j++) {
      here.push(verses[j]!);
      const match = matchIn(here);
      if (match.words.length < 2 || match.words.every((w) => w.name) || match.score <= 0) continue;
      const hits = here.filter((v) => at.get(v)!.some((w) => match.words.includes(w)));
      const place = { start: hits[0]!, end: hits.at(-1)!, verses: hits, words: match.words.map((w) => w.strongs), score: match.score };
      if (!best || worth(place) > worth(best)) best = place;
    }
    return best ? [best] : [];
  });
  const out: Place[] = [];
  for (const p of places.sort((a, z) => worth(z) - worth(a) || a.start - z.start)) {
    if (out.length === most) break;
    if (!out.some((o) => o.start <= p.end && p.start <= o.end)) out.push(p);
  }
  return out;
}

/** One more place from a book that has given some already is worth this much of what it was. */
const SAME_BOOK = 0.85;

export interface Found {
  /** `score` is how far past chance it is, and `verses` the ones with the words */
  together: Array<{ start: number; end: number; verses: number[]; words: string[]; score: number }>;
  wording: Array<{ start: number; end: number } & Wording>;
  readers: Array<{ start: number; end: number; votes: number }>;
}

const upTo = (start: number, end: number): number[] => Array.from({ length: Math.min(end - start + 1, TOGETHER) }, (_, i) => start + i);

/**
 * Everything that was found, a place at a time, the best supported first. A book
 * is full of its own words, so the ones that have given a place already wait
 * behind the ones that haven't: Revelation 22 goes back to Genesis 2.
 */
export function earlierMentions({ together, wording, readers }: Found): Array<Mention & { score: number }> {
  // a formula that's in ten places says that much more quietly that it's this one
  const timesShared = new Map<string, number>();
  for (const w of wording) timesShared.set(w.shared, (timesShared.get(w.shared) ?? 0) + 1);
  const all = [
    ...wording.map((w) => ({ start: w.start, end: w.end, wording: { tier: w.tier, words: w.words, shared: w.shared }, asWording: (1 + 0.3 * Math.min(w.words, 12)) / Math.sqrt(timesShared.get(w.shared)!) })),
    ...together.map((t) => ({ start: t.start, end: t.end, verses: t.verses, words: t.words, asWords: t.score })),
    ...readers.map((r) => ({ start: r.start, end: r.end, votes: r.votes })),
  ].sort((a, z) => a.start - z.start || a.end - z.end) as Array<{ start: number; end: number; verses?: number[]; words?: string[]; wording?: Wording; votes?: number; asWording?: number; asWords?: number }>;

  // Finds that touch are one place. Each way of finding it counts once, by the
  // best it found, but for votes: ten verses of it that readers link are ten links.
  const places: Array<Mention & { asWording: number; asWords: number }> = [];
  for (const m of all) {
    const last = places.at(-1);
    const verses = m.verses ?? upTo(m.start, m.end);
    if (!last || chapterOf(m.start) !== chapterOf(last.end) || m.start > last.end + NEXT_TO) {
      places.push({ start: m.start, end: m.end, verses, words: m.words ?? [], ...(m.wording ? { wording: m.wording } : {}), ...(m.votes ? { votes: m.votes } : {}), asWording: m.asWording ?? 0, asWords: m.asWords ?? 0 });
      continue;
    }
    last.end = Math.max(last.end, m.end);
    last.verses = [...new Set([...last.verses, ...verses])].sort((a, z) => a - z);
    last.words = [...new Set([...last.words, ...(m.words ?? [])])];
    if ((m.asWording ?? 0) > last.asWording) [last.wording, last.asWording] = [m.wording!, m.asWording!];
    last.asWords = Math.max(last.asWords, m.asWords ?? 0);
    if (m.votes) last.votes = (last.votes ?? 0) + m.votes;
  }

  const mostVotes = Math.log(1 + Math.max(...places.map((p) => p.votes ?? 0), 1));
  const perBook = new Map<number, number>();
  return places
    .filter((p) => p.wording || p.votes || p.asWords >= PAST_CHANCE)
    .map(({ asWording, asWords, ...p }) => ({ ...p, score: asWording + Math.min(3, asWords / 4) + (3 * Math.log(1 + (p.votes ?? 0))) / mostVotes }))
    .sort((a, z) => z.score - a.score || a.start - z.start)
    .map((p) => {
      const book = Math.floor(p.start / 1_000_000);
      const nth = perBook.get(book) ?? 0;
      perBook.set(book, nth + 1);
      return { ...p, score: p.score * SAME_BOOK ** nth };
    })
    .sort((a, z) => z.score - a.score || a.start - z.start);
}

/**
 * The best of them, in reading order. A passage in the New Testament has two
 * pasts, so up to half the places are kept for the Old.
 */
export function pick<T extends Mention>(ranked: T[], most: number): T[] {
  const old = ranked.filter((m) => m.start < 40_000_000).slice(0, Math.ceil(most / 2));
  const rest = ranked.filter((m) => !old.includes(m)).slice(0, most - old.length);
  return [...old, ...rest].sort((a, z) => a.start - z.start);
}
