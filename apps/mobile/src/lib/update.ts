/**
 * What biblecli.org/latest.json says about the newest version, checked before
 * any of it is believed. The file is the same for everyone who asks for it.
 */
export interface Update {
  /** the number that goes up with every version we send out */
  build: number;
  version: string;
  /** what's new, in a few words each. Three at most */
  news: string[];
  /** where the phone gets it */
  get: string;
  /** versions below this one would lose something, or have stopped working */
  oldest: number;
}

/** Only to the two places Apple puts apps, and Google's. A link from a file is never opened as it comes. */
const STORES = /^(itms-beta:\/\/beta\.itunes\.apple\.com|https:\/\/(testflight|apps)\.apple\.com|https:\/\/play\.google\.com)\//;
const build = (x: unknown): number => (typeof x === 'number' && Number.isInteger(x) && x > 0 && x < 1e6 ? x : 0);
const words = (x: unknown, most: number): string => (typeof x === 'string' && x.trim().length <= most ? x.trim() : '');

/** The part of the file for this kind of phone. Null when there isn't one, or it says something it shouldn't. */
export function readUpdate(file: unknown, os: string): Update | null {
  const all = file && typeof file === 'object' ? (file as Record<string, unknown>) : {};
  if (!Object.hasOwn(all, os) || !all[os] || typeof all[os] !== 'object') return null;
  const x = all[os] as Record<string, unknown>;
  const [newest, version, get] = [build(x.build), words(x.version, 20), words(x.get, 200)];
  if (!newest || !version || !STORES.test(get)) return null;
  const oldest = build(x.oldest);
  return {
    build: newest,
    version,
    news: (Array.isArray(x.news) ? x.news : []).map((n) => words(n, 90)).filter(Boolean).slice(0, 3),
    get,
    // nobody is ever asked for a version that isn't out
    oldest: oldest <= newest ? oldest : 0,
  };
}
