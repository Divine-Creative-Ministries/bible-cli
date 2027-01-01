/**
 * The words two verses share, for the echoes (echoes.ts): which ones, picked out
 * of the verse they're heard in, and which echo says best what one is. Only
 * words, so the server that draws them in a chat can use it as well.
 */
import type { Echo } from '@bible-cli/study-notes';

/** Some words of a verse. `both` are the ones the other verse has too. */
export interface Said {
  s: string;
  both?: true;
}
export interface Heard extends Echo {
  words: Said[];
}
/** A verse here, and everywhere it's heard. */
export interface Echoing {
  verse: number;
  words: string;
  /** the strongest first */
  heard: Heard[];
}

// ---------------------------------------------------------------- words two verses share

/** Words too common to tie one verse to another. */
const COMMON = new Set(
  `a about above according after again against all also am among an and another any are as at away be became because become been before began behold being below beside between beyond both but by came can cannot come comes coming could day days did do does done down each even ever every everyone everything for from gave get give given go god goes going gone good great had has hast hath have having he her here hers him himself his hold how i if in indeed into is it its itself just keep know known lest let like lord made make makes making man many may me men might mine more most much must my myself neither no nor not nothing now o of off on one ones only or other others our ours out over own people place put said same saw saying says say see seen set shall shalt she should since so some someone something such surely take taken than that the thee their them themselves then there therefore these they thine thing things this those thou though through thus thy till to together too took toward two under until unto up upon us very was way we went were what whatever when where which while who whoever whom whose why will wilt with within without would ye yes yet you your yours yourselves years time truly tell told men's ones' hath doth`.split(/\s+/),
);
/** So that "branches" and "branch", "hated" and "hate" are the same word. Rough, and only ever used on both alike. */
export function stem(word: string): string {
  let w = word.toLowerCase().replace(/[’']s?$/, '');
  if (w.length > 4) w = w.replace(/(?:ies|ied)$/, 'y').replace(/(?:sses)$/, 'ss').replace(/(?:ches|shes|xes)$/, (e) => e.slice(0, -2)).replace(/(?<![su])s$/, '');
  if (w.length > 5) w = w.replace(/(?:ing|eth|est)$/, '');
  if (w.length > 4) w = w.replace(/ed$/, '');
  // "stopped" is "stop"
  w = w.replace(/([bdgmnprt])\1$/, '$1');
  return w.length > 3 ? w.replace(/e$/, '') : w;
}
const WORD = /[\p{L}\p{M}]+(?:[’'][\p{L}]+)?/gu;
const stemsOf = (text: string) => new Set([...text.matchAll(WORD)].map(([w]) => w).filter((w) => !COMMON.has(w.toLowerCase())).map(stem));

/** As much of a verse as is shown. */
const LONG = 150;
/** And as much when nothing in it can be picked out: then only the reader can see what ties the two together, so they get nearly all of them whole. */
const WHOLE = 340;

/** Words a saying neither starts nor ends with: "the dust of the" is "dust". */
const LOOSE = new Set('a an and as at because but by for from in into its of on or that the to unto upon with'.split(' '));
/**
 * Which words of `there` stand in `here` too, one after another in the same
 * order: "My God, my God, why have You forsaken me" is one saying, though
 * "forsaken" is the only word in it that isn't everywhere.
 */
function sayings(here: readonly string[], there: readonly string[], rare: (i: number) => boolean): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < there.length; i++) {
    let longest = 0;
    for (let j = 0; j < here.length; j++) {
      let n = 0;
      while (i + n < there.length && here[j + n] === there[i + n]) n++;
      longest = Math.max(longest, n);
    }
    const run = Array.from({ length: longest }, (_, n) => i + n);
    if (longest < 4 || !run.some(rare)) continue;
    while (LOOSE.has(there[run[0]!]!)) run.shift();
    while (LOOSE.has(there[run.at(-1)!]!)) run.pop();
    for (const n of run) out.add(n);
  }
  return out;
}

/** The words of `there`, with the ones `here` has too picked out. A long verse is cut to where those are. */
export function heardIn(here: string, there: string, long = LONG): Said[] {
  const wanted = stemsOf(here);
  const found = [...there.matchAll(WORD)];
  const rare = (i: number) => !COMMON.has(found[i]![0].toLowerCase()) && wanted.has(stem(found[i]![0]));
  const said = sayings([...here.matchAll(WORD)].map(([w]) => stem(w)), found.map(([w]) => stem(w)), rare);
  const words = found.map((m, i) => ({ at: m.index, end: m.index + m[0].length, both: rare(i) || said.has(i), said: said.has(i) }));
  let [from, to] = [0, there.length];
  const marks = words.filter((w) => w.both);
  if (!marks.length) long = Math.max(long, WHOLE);
  if (there.length > long * 1.2) {
    // the run with the most of them in it, and the first when they're even
    let best = { from: 0, n: marks.filter((m) => m.end <= long).length };
    for (const m of marks) {
      // it starts where a sentence or a part of one does, when there's one close enough before
      const breaks = [...there.slice(0, m.at).matchAll(/(?:[.;:,!?—]+”?|”)\s*/g)].map((b) => b.index + b[0].length).filter((b) => m.at - b < long / 2);
      const start = breaks[0] ?? words.find((w) => m.at - w.at < long / 3)!.at;
      const n = marks.filter((o) => o.at >= start && o.end <= start + long).length;
      if (n > best.n) best = { from: start, n };
    }
    from = best.from;
    if (there.length - from <= long * 1.2) to = there.length;
    else {
      const stops = [...there.slice(from, from + long).matchAll(/[.;!?]”?(?=\s)/g)].map((b) => from + b.index + b[0].length).filter((b) => b - from > long * 0.6);
      to = stops.at(-1) ?? words.filter((w) => w.end <= from + long).at(-1)!.end;
    }
  }
  const out: Said[] = [];
  const add = (s: string, both: boolean) => {
    if (!s) return;
    const last = out.at(-1);
    if (last && !!last.both === both) last.s += s;
    else out.push(both ? { s, both: true } : { s });
  };
  if (from) add('… ', false);
  let at = from;
  words.forEach((w, i) => {
    if (w.at < from || w.end > to || !w.both) return;
    // what's between two words of one saying belongs to it
    add(there.slice(at, w.at), w.said && !!words[i - 1]?.said && at > from);
    add(there.slice(w.at, w.end), true);
    at = w.end;
  });
  const rest = there.slice(at, to);
  add(to < there.length ? `${rest.replace(/[\s,;:—–-]+$/, '')}${/[.!?]”?$/.test(rest) ? ' …' : '…'}` : rest, false);
  return out;
}

/** As many shared words as make it plain that one verse has the other in mind. */
const PLAIN = 3;
const isNew = (verse: number) => verse >= 40_000_000;
/**
 * The one that's lit first, because it says best what an echo is: the one with
 * the most words in both, and the first of them when they're even. One that goes
 * from the Old Testament to the New, or back, comes before one that stays: in
 * Romans 1 that's "the righteous will live by faith", from Habakkuk.
 */
export function clearest(heard: readonly Heard[]): number {
  const n = heard.map((h) => new Set(h.words.filter((w) => w.both).flatMap((w) => [...w.s.matchAll(WORD)].map(([one]) => stem(one)))).size);
  const over = n.map((words, i) => (words >= PLAIN && isNew(heard[i]!.here) !== isNew(heard[i]!.there) ? words : 0));
  const from = over.some(Boolean) ? over : n;
  return Math.max(0, from.indexOf(Math.max(...from)));
}
