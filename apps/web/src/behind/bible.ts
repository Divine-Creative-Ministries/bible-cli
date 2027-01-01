/**
 * The Bible, for the window: what's asked of it is answered in this tab, from
 * files the browser keeps. They come the first time something needs them, so
 * opening a chapter takes one translation and not everything there is.
 */
import type { Asks } from '@bible-cli/asks';
import { isInstalled, setPacks, TRANSLATIONS, type PackId } from '@bible-cli/scripture/packs';
import sources from '../data/sources.json';
import { webPacks } from './packs.ts';

export const PACKS_URL = import.meta.env.VITE_PACKS_URL ?? 'https://packs.biblecli.org/2';

/** What an answer can't do without, and what makes it fuller once it's here. */
const NEEDS: Partial<Record<keyof Asks, { first?: PackId[]; then?: PackId[] }>> = {
  find: { first: ['search'] },
  compare: { then: TRANSLATIONS },
  links: { first: ['xref'] },
  verseWords: { first: ['originals', 'words'], then: ['lxx', 'helps'] },
  wordsUnder: { first: ['originals', 'words'] },
  word: { first: ['originals', 'words'], then: ['lxx', 'helps'] },
  places: { first: ['originals', 'words'], then: ['lxx', 'helps'] },
  lookUp: { first: ['words'], then: ['lxx'] },
  written: { first: ['helps'] },
  echoes: { first: ['helps'] },
  intro: { first: ['helps'] },
  essay: { first: ['helps'] },
  article: { first: ['helps'] },
  tells: { first: ['helps'] },
};
/** The ones a tab answers by itself. The rest are about your study, and go to the tab that has it open. */
const HERE = new Set<string>(['chapter', 'search', 'find', 'searchByBook', 'quote', 'quotes', 'verses', 'compare', 'links', 'verseWords', 'wordsUnder', 'word', 'places', 'lookUp', 'today', 'posterWords', 'passagesFor', 'written', 'echoes', 'intro', 'essay', 'article', 'tells', 'sources', 'packs', 'getPack', 'scope'] satisfies Array<keyof Asks>);
export const isBible = (name: string): boolean => HERE.has(name);

/** `coming` hears how much of one is here, from 0 to 1, and null once it is. `fuller` hears that something can be answered better now. */
export function openBible(coming: (id: PackId, done: number | null) => void, fuller: () => void) {
  const packs = webPacks(PACKS_URL, (id) => get(id));
  setPacks(packs);

  const shown = new Set<PackId>();
  function get(id: PackId): Promise<void> {
    if (packs.installed(id)) return Promise.resolve();
    // one voice for each, however many are waiting for it
    const first = !shown.has(id);
    shown.add(id);
    let said = -1;
    return packs
      .get(id, first ? (done) => {
        const part = Math.floor(done * 100);
        if (part !== said) coming(id, (said = part) / 100);
      } : undefined)
      .finally(() => {
        if (first) shown.delete(id), coming(id, null);
      });
  }
  /** what's fetched on the side, one after another so it never holds up what somebody is waiting for */
  let line: Promise<unknown> = Promise.resolve();
  const lined = new Set<PackId>();
  function soon(ids: PackId[]): void {
    for (const id of ids) {
      if (packs.installed(id) || lined.has(id)) continue;
      lined.add(id);
      line = line.then(() => get(id)).then(fuller, () => undefined).finally(() => lined.delete(id));
    }
  }

  return {
    ready: packs.ready,
    get,
    /** Everything the question needs is here once this is done. */
    async ahead(name: string): Promise<void> {
      await packs.ready;
      const need = NEEDS[name as keyof Asks];
      if (need?.first) await Promise.all(need.first.map(get));
      if (need?.then) soon(need.then);
    },
    here: (): PackId[] => (Object.keys(SIZES) as PackId[]).filter(isInstalled),
  };
}
/** only for the names of them all */
const SIZES: Record<PackId, true> = { BSB: true, KJV: true, WEB: true, ASV: true, xref: true, originals: true, search: true, words: true, lxx: true, helps: true };
export const allSources = sources;
