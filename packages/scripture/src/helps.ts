/**
 * The study notes, the translators' notes, the dictionary and what each Greek and
 * Hebrew word means in each verse, on this device (the "helps" pack, made by tools/helps.
 * Where the lines start is in it too: lines.ts). They read their files as they do on a
 * server; here a file is a row.
 */
import { dictionary, type Dictionary } from '@bible-cli/dictionary';
import { footnotes, type Footnotes } from '@bible-cli/footnotes';
import { meanings, type MeaningsOf } from '@bible-cli/senses';
import { studyNotes, type StudyNotes } from '@bible-cli/study-notes';
import { isInstalled, openPack } from './packs.ts';

export const helpsInstalled = (): boolean => isInstalled('helps');

/** Files that were read lately, taken apart already. */
const shelf = new Map<string, unknown>();
/** how many of the big ones stay on it: the books you're in and the articles you've opened, and the words you've held */
const KEPT = 8;
const BIG = [/\/(?:book|text)-/, /^senses\//];

const from = (work: 'study-notes' | 'footnotes' | 'dictionary' | 'senses') => async (file: string): Promise<unknown> => {
  const name = `${work}/${file}`;
  let got = shelf.get(name);
  if (got === undefined) {
    const row = await (await openPack('helps')).getFirstAsync<{ json: string }>('SELECT json FROM files WHERE name = ?', name);
    if (!row) throw new Error(`${name} isn’t in the study notes and dictionary`);
    got = JSON.parse(row.json) as unknown;
  }
  // the ones used last go last
  shelf.delete(name);
  shelf.set(name, got);
  for (const kind of BIG) {
    const big = [...shelf.keys()].filter((k) => kind.test(k));
    if (big.length > KEPT) shelf.delete(big[0]!);
  }
  return got;
};

/** Each holds on to what it reads, so take one for a page and let it go with the page. */
export const theNotes = (): StudyNotes => studyNotes(from('study-notes'));
export const theFootnotes = (): Footnotes => footnotes(from('footnotes'));
export const theMeanings = (): MeaningsOf => meanings(from('senses'));
export const theDictionary = (): Dictionary => dictionary(from('dictionary'));
