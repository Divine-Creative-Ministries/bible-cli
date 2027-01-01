/**
 * What each Greek and Hebrew word can mean, and which of its meanings a verse has
 * (data/, made by tools/make.py from the United Bible Societies' dictionaries).
 * There's a file for each hundred of Strong's numbers, so whoever uses this says
 * how to read one.
 */
export const NAMES = { G: 'Dictionary of the Greek New Testament', H: 'Dictionary of Biblical Hebrew' } as const;
const WHOLE = { G: 'UBS Dictionary of the Greek New Testament, © United Bible Societies 2023, adapted from Louw and Nida', H: 'UBS Dictionary of Biblical Hebrew, © United Bible Societies 2026' } as const;
/** Their licence asks for whose it is, under what terms, and that it was changed. */
export const credit = (strongs: string): string => `Meanings by verse adapted from the ${WHOLE[strongs.startsWith('G') ? 'G' : 'H']} (CC BY-SA 4.0).`;

export interface Sense {
  /** its place in the word's list, the one that's meant most often first */
  id: number;
  /** a few words for it, "to overcome" and "to gain control of", which inShort puts together. Empty for the few that only have the sentence */
  short: string[];
  /** what it means, in a sentence. Empty for the few that only have the words */
  says: string;
  /** what the words say one by one, where that's something else: "to lift up (one's) eyes" for "to look up" */
  literally?: string;
  /** the dictionary says nobody is sure */
  unsure?: true;
  /** how many times the Bible has it, by the words the dictionary sorted */
  times: number;
}
/** Where a word stands: the verse, and which word of it, as our Greek and Hebrew counts them. */
export interface Spot {
  verse: number;
  word: number;
}
export interface Meanings {
  senses: Sense[];
  /** The ones it has in a verse. The dictionary sometimes gives two, where either could be meant. None when it doesn't say, or when the word has only one. */
  at(verse: number, word?: number): Sense[];
  /** Everywhere it has one of them. None when the word has only one. */
  spots(id: number): Spot[];
}
/** Reads one file of data/, by its name. */
export type Read = (file: string) => Promise<unknown>;

type Row = Omit<Sense, 'id'> & { at?: string };
/** 'H0430G' and 'H430' → 'H0430' */
const filed = (strongs: string) => strongs.replace(/^([GH])0*(\d+).*$/, (_, l: string, n: string) => l + n.padStart(4, '0'));
export const fileOf = (strongs: string): string => `${filed(strongs).slice(0, 3)}.json`;

/** "1a.3 2.b": how far each verse is after the last one, and which word of it, both in 36s. */
function spotsIn(at: string): Spot[] {
  let verse = 0;
  return at.split(' ').map((one) => {
    const [on, word] = one.split('.') as [string, string];
    return { verse: (verse += parseInt(on, 36)), word: parseInt(word, 36) };
  });
}

export function meanings(read: Read) {
  return {
    /** Null for a name, for the few words the dictionaries don't have yet, and for one that isn't in our Greek and Hebrew. */
    async of(strongs: string): Promise<Meanings | null> {
      const id = filed(strongs);
      // the hundreds there's a file for. Prefixes and endings, "and" and "his", have numbers from 9000
      if (!/^(?:G(?:[0-4]\d|5[0-6]|60)|H(?:[0-7]\d|8[0-6]))\d\d$/.test(id)) return null;
      const rows = ((await read(fileOf(id))) as Record<string, Row[]>)[id];
      if (!rows) return null;
      const senses = rows.map(({ at: _, ...row }, id): Sense => ({ id, ...row }));
      const spots = (id: number) => (rows[id]?.at ? spotsIn(rows[id].at) : []);
      return {
        senses, spots,
        at: (verse, word) => senses.filter((s) => spots(s.id).some((p) => p.verse === verse && (word === undefined || p.word === word))),
      };
    },
  };
}
export type MeaningsOf = ReturnType<typeof meanings>;

/** "to overcome, gain control of": a sense in a few words, `most` of them at the longest. One "to" does for them all. */
export const inShort = ({ short, says }: Pick<Sense, 'short' | 'says'>, most = 3): string => {
  const some = short.slice(0, most);
  return some.map((s, i) => (i && some[0]!.startsWith('to ') ? s.replace(/^to /, '') : s)).join(', ') || says;
};
