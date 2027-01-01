/**
 * The words several passages share, for one story told in more than one place.
 * It goes by the wording and nothing else: the same words in the same order, in
 * one translation. The longest stretch is matched first, and each word at most
 * once in every passage.
 */
import type { BesidePage, CardPassage, Piece } from './page.ts';

/** Words too small to mean anything on their own. "And he was" isn't something two passages share, "and he was baptized" is. */
const SMALL = new Set(
  ('a an the and but or nor so then also even yet of to in on at by for from with into unto upon out up down as if that this these those there here it its he him his she her they them their ' +
    'i me my we us our you your ye thee thou thy thine who whom whose which what when where while is are was were be been being am art do did does doth done has have had hath hast will would shall should may might can could let not no all any one after before about over again now').split(' '),
);
/** Nothing ends with one of these. In "he saw the heavens" and "he saw the Spirit" it's "he saw" that's the same. */
const HANGS = new Set('a an the and but or nor so then of to in on at by for from with into unto upon as that'.split(' '));
/** And nothing starts with one of these. */
const JOINS = new Set('and but or nor so then for that'.split(' '));
/** Words in one scene can be the same as words in another, when there are this many of them. Fewer are only the same by chance. */
const FAR = 3;
/** Longer than this it's a chapter to read, and matching it would be slow. */
const MOST_WORDS = 1500;

interface Token {
  /** as it's compared */
  word: string;
  piece: number;
  from: number;
  to: number;
}
/** Some text on a line of its own, and the scenes of the story it's in. */
export interface Stretch {
  text: string;
  scenes: readonly number[];
  /** what's shared never runs on from one verse into the next */
  verse?: number;
}
/** A piece of text cut where what it shares begins and ends. */
export interface Cut {
  text: string;
  /** how many of the passages have these words, this one counted. 1 when they're its own */
  of: number;
  /** the same number on the same words in the others. 0 when they're its own */
  run: number;
}
export interface Alike {
  /** for each passage, each of its pieces in cuts */
  cuts: Cut[][][];
  /** what's shared, longest first, as the first passage that has it says it */
  shared: Array<{ words: string; in: number[] }>;
}

const tokens = (pieces: readonly Stretch[]): Token[] =>
  pieces.flatMap(({ text }, piece) => [...text.matchAll(/[\p{L}\p{M}\p{N}]+(?:[’'][\p{L}\p{M}]+)*/gu)].map((m) => ({ word: m[0].toLowerCase().replaceAll("'", '’'), piece, from: m.index, to: m.index + m[0].length })));
const means = (all: readonly Token[]) => all.some((t) => !SMALL.has(t.word));

export function alike(passages: ReadonlyArray<readonly Stretch[]>): Alike {
  const all = passages.map((p) => tokens(p).slice(0, MOST_WORDS));
  // every stretch two of them share that doesn't go on at either end
  const runs: Array<{ p: number; q: number; i: number; j: number; n: number; far: boolean; off: number }> = [];
  for (let p = 0; p < all.length; p++)
    for (let q = p + 1; q < all.length; q++) {
      const [a, b] = [all[p]!, all[q]!];
      let above = new Uint16Array(b.length + 1);
      for (let i = 1; i <= a.length; i++) {
        const row = new Uint16Array(b.length + 1);
        for (let j = 1; j <= b.length; j++) {
          if (a[i - 1]!.word !== b[j - 1]!.word) continue;
          const n = (row[j] = above[j - 1]! + 1);
          if (i < a.length && j < b.length && a[i]!.word === b[j]!.word) continue;
          const there = passages[q]![b[j - n]!.piece]!.scenes;
          const far = !passages[p]![a[i - n]!.piece]!.scenes.some((s) => there.includes(s));
          if ((!far || n >= FAR) && means(a.slice(i - n, i))) runs.push({ p, q, i: i - n, j: j - n, n, far, off: Math.abs((i - n) / a.length - (j - n) / b.length) });
        }
        above = row;
      }
    }
  // of two that are as long, the one in the same scene, and then the one that stands at about the same point in both
  runs.sort((x, y) => y.n - x.n || Number(x.far) - Number(y.far) || x.off - y.off);

  /** the places one word stands in, by passage: which of its words it is */
  type Spot = Map<number, number>;
  const spots = all.map((t) => t.map((_, i): Spot => new Map()));
  all.forEach((t, p) => t.forEach((_, i) => spots[p]![i]!.set(p, i)));
  for (const { p, q, i, j, n } of runs) {
    const fits = (k: number) => {
      const [a, b] = [spots[p]![i + k]!, spots[q]![j + k]!];
      return a === b || ![...a.keys()].some((x) => b.has(x));
    };
    for (let k = 0; k < n; k++) {
      if (!fits(k)) continue;
      let end = k;
      while (end < n && fits(end)) end++;
      // what's left of it, once longer ones have had their words, can be too little to mean anything
      if (means(all[p]!.slice(i + k, i + end)))
        for (let x = k; x < end; x++) {
          const [a, b] = [spots[p]![i + x]!, spots[q]![j + x]!];
          if (a === b) continue;
          for (const [r, at] of b) {
            a.set(r, at);
            spots[r]![at] = a;
          }
        }
      k = end;
    }
  }

  // a small word at the end of a stretch goes, where it doesn't go on together with another passage after it
  const loose = (p: number, i: number, step: 1 | -1) => {
    const [s, beside] = [spots[p]![i]!, spots[p]![i + step]];
    if (s.size < 2 || (beside && [...s].some(([r, at]) => r !== p && beside.get(r) === at + step))) return;
    s.delete(p);
    spots[p]![i] = new Map([[p, i]]);
  };
  all.forEach((t, p) => {
    for (let i = t.length - 1; i >= 0; i--) if (HANGS.has(t[i]!.word)) loose(p, i, 1);
    for (let i = 0; i < t.length; i++) if (JOINS.has(t[i]!.word)) loose(p, i, -1);
  });

  const shared: Array<{ from: Spot; n: number }> = [];
  const run = all.map((t) => t.map(() => 0));
  const verseOf = (p: number, i: number) => passages[p]![all[p]![i]!.piece]!.verse;
  /** the words right before these, in every one of the passages that has them */
  const follows = (s: Spot, before: Spot) => s.size === before.size && [...s].every(([p, i]) => before.get(p) === i - 1 && verseOf(p, i) === verseOf(p, i - 1));
  all.forEach((t, p) =>
    t.forEach((_, i) => {
      const s = spots[p]![i]!;
      if (s.size < 2 || run[p]![i]) return;
      const before = i ? spots[p]![i - 1]! : null;
      const goes = !!before && before.size > 1 && follows(s, before);
      if (goes) shared[run[p]![i - 1]! - 1]!.n++;
      else shared.push({ from: s, n: 1 });
      const mine = goes ? run[p]![i - 1]! : shared.length;
      for (const [r, at] of s) run[r]![at] = mine;
    }),
  );

  const cuts = passages.map((pieces, p) =>
    pieces.map(({ text }, piece): Cut[] => {
      const out: Cut[] = [];
      let at = 0;
      const add = (to: number, of: number, r: number) => {
        if (to > at) out.push({ text: text.slice(at, to), of, run: r });
        at = Math.max(at, to);
      };
      all[p]!.forEach((t, i) => {
        if (t.piece !== piece || !run[p]![i]) return;
        const last = out.at(-1);
        const { size } = spots[p]![i]!;
        // the space or the comma inside a stretch belongs to it
        if (last && last.run === run[p]![i] && all[p]![i - 1]?.piece === piece) {
          last.text += text.slice(at, t.to);
          at = t.to;
          return;
        }
        add(t.from, 1, 0);
        add(t.to, size, run[p]![i]!);
      });
      add(text.length, 1, 0);
      return out;
    }),
  );
  const said = ({ from, n }: { from: Spot; n: number }) => {
    const [p, i] = [...from].sort(([a], [b]) => a - b)[0]!;
    const words = all[p]!.slice(i, i + n);
    return words.reduce((s, t, k) => (k && words[k - 1]!.piece === t.piece ? s + passages[p]![t.piece]!.text.slice(words[k - 1]!.to, t.to) : `${s}${k ? ' ' : ''}${passages[p]![t.piece]!.text.slice(t.from, t.to)}`), '');
  };
  return { cuts, shared: shared.map((s) => ({ words: said(s), in: [...s.from.keys()].sort((a, b) => a - b), n: s.n })).sort((a, b) => b.n - a.n).map(({ words, in: at }) => ({ words, in: at })) };
}

/** One passage's part of a scene. */
export interface Scene {
  /** its lines, in cuts. Null when it leaves the scene out */
  lines: Cut[][] | null;
  /** when it leaves it out: the verses that say some of it all the same, in another scene */
  elsewhere: number[];
}
/** Passages side by side, compared as a whole, so that what they share is found wherever it stands. `scenes` has one of each passage in every scene. */
export function compared(parts: BesidePage['parts']): { scenes: Scene[][]; shared: Alike['shared'] } {
  const wide = parts[0]?.at.length ?? 0;
  const versesIn = (p: CardPassage) => p.chapters.flatMap((c) => c.parts.flatMap((x) => (typeof x === 'string' ? [] : (x.slice(1) as Piece[]).map(([v, , text]) => ({ verse: (c.book * 1000 + c.chapter) * 1000 + v, text: text.trim() })))));
  // a verse that's in two scenes is still only one
  const verses = Array.from({ length: wide }, (_, p) => {
    const all = new Map<number, { lines: string[]; scenes: number[] }>();
    parts.forEach(({ at }, scene) => {
      const here = new Map<number, string[]>();
      for (const { verse, text } of at[p] ? versesIn(at[p]) : []) here.set(verse, [...(here.get(verse) ?? []), text]);
      for (const [verse, lines] of here) all.set(verse, { lines, scenes: [...(all.get(verse)?.scenes ?? []), scene] });
    });
    return [...all].sort(([a], [b]) => a - b).flatMap(([verse, { lines, scenes }]) => lines.map((text) => ({ verse, text, scenes })));
  });
  const { cuts, shared } = alike(verses);
  const scenes = parts.map(({ at }, scene) => {
    const said = new Set(verses.flatMap((all, p) => all.flatMap((v, i) => (v.scenes.includes(scene) ? cuts[p]![i]!.map((c) => c.run) : []))));
    said.delete(0);
    return at.map((here, p): Scene => {
      const mine = verses[p]!.map((v, i) => ({ ...v, cuts: cuts[p]![i]! }));
      return here
        ? { lines: mine.filter((v) => v.scenes.includes(scene)).map((v) => v.cuts), elsewhere: [] }
        : { lines: null, elsewhere: [...new Set(mine.filter((v) => v.cuts.some((c) => said.has(c.run))).map((v) => v.verse))] };
    });
  });
  return { scenes, shared };
}
