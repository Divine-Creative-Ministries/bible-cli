/**
 * The six digits emailed to someone, and how many guesses they're worth (pure:
 * tested in Node). A million codes is few enough to guess, so what keeps them
 * safe is the counting, and it's done per address rather than per browser:
 * starting again doesn't buy more guesses.
 *
 * It's counted twice. Whoever asks has a small share, going by the connection
 * they're on, and everyone together has a larger one. With only the second,
 * anybody could use up someone else's day and keep them out.
 */
import { sameDigest } from './util.ts';

/** How long a try at logging in lasts, and so its code. */
export const TRY_TTL_MS = 10 * 60_000;
/** One code gives a few slips of the thumb. */
const GUESSES_A_CODE = 5;
/** From one connection, for one address. */
const MINE = { codesAnHour: 5, codesADay: 10, guessesADay: 10 };
/** For one address, from everywhere. All those wrong guesses are at best a chance in 25,000 a day. */
const ALL = { codesADay: 30, guessesADay: 40 };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** `by`: the connection it came from, as a keyed hash that only means something for this address */
export interface Counted {
  at: number;
  by: string;
}
export interface Codes {
  /** what's been sent and not used, by the try that asked. Only the hash is kept */
  open: Record<string, { hash: string; until: number; left: number }>;
  sent: Counted[];
  wrong: Counted[];
}
export const NO_CODES: Codes = { open: {}, sent: [], wrong: [] };

/** Six digits, each as likely as the next. */
export function sixDigits(random: () => number = () => crypto.getRandomValues(new Uint32Array(1))[0]!): string {
  const limit = 4_294_967_296 - (4_294_967_296 % 1_000_000);
  let n: number;
  do n = random();
  while (n >= limit);
  return String(n % 1_000_000).padStart(6, '0');
}

/** What a person types, with the space some of them put in the middle. */
export const tidyDigits = (x: unknown): string | null => (typeof x === 'string' && x.length <= 20 && /^\d{6}$/.test(x.replace(/[\s-]/g, '')) ? x.replace(/[\s-]/g, '') : null);

const fresh = (c: Codes, now: number): Codes => ({
  open: Object.fromEntries(Object.entries(c.open).filter(([, o]) => o.until > now)),
  sent: c.sent.filter((x) => x.at > now - DAY),
  wrong: c.wrong.filter((x) => x.at > now - DAY),
});
const guessedOut = (c: Codes, by: string): boolean => c.wrong.length >= ALL.guessesADay || c.wrong.filter((x) => x.by === by).length >= MINE.guessesADay;

/** Room for another one? Null when this address has had enough for now, or whoever is asking has. */
export function addCode(was: Codes, tryId: string, hash: string, by: string, now: number): Codes | null {
  const c = fresh(was, now);
  const mine = c.sent.filter((x) => x.by === by);
  if (c.sent.length >= ALL.codesADay || mine.length >= MINE.codesADay || mine.filter((x) => x.at > now - HOUR).length >= MINE.codesAnHour || guessedOut(c, by)) return null;
  return { open: { ...c.open, [tryId]: { hash, until: now + TRY_TTL_MS, left: GUESSES_A_CODE } }, sent: [...c.sent, { at: now, by }], wrong: c.wrong };
}

export type Guess = { is: 'right' } | { is: 'wrong'; left: number } | { is: 'expired' } | { is: 'too_many' };

export function guess(was: Codes, tryId: string, hash: string, by: string, now: number): { codes: Codes; guess: Guess } {
  const c = fresh(was, now);
  const at = c.open[tryId];
  if (!at) return { codes: c, guess: { is: 'expired' } };
  if (guessedOut(c, by)) return { codes: c, guess: { is: 'too_many' } };
  const { [tryId]: _, ...others } = c.open;
  // whoever opens the address is who it belongs to, so what was guessed before doesn't count against them
  if (sameDigest(at.hash, hash)) return { codes: { ...c, open: others, wrong: [] }, guess: { is: 'right' } };
  const left = at.left - 1;
  return { codes: { ...c, open: left ? { ...others, [tryId]: { ...at, left } } : others, wrong: [...c.wrong, { at: now, by }] }, guess: left ? { is: 'wrong', left } : { is: 'expired' } };
}

/** When nothing here matters any more. */
export const codesUntil = (c: Codes): number => Math.max(0, ...[...c.sent, ...c.wrong].map((x) => x.at + DAY));

/** An address we can send to, the same way each time it's typed. */
export function tidyEmail(x: unknown): string | null {
  if (typeof x !== 'string' || x.length > 254) return null;
  const s = x.trim().toLowerCase();
  // no spaces, quotes or angle brackets: this goes in a header
  return /^[^\s@<>"(),:;\\[\]]{1,64}@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z0-9-]{2,63}$/.test(s) && !s.includes('..') ? s : null;
}
