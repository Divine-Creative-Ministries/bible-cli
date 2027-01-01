/**
 * The data packs: what they are, and how this package gets at them. The files
 * are built by bible-cli's `pipeline/build-mobile.ts`, and the search, words,
 * lxx and helps ones by tools/search, tools/words, tools/septuagint and tools/helps here. The phone lends
 * expo-sqlite (apps/mobile/src/data/packs.ts), a computer lends node:sqlite
 * (node.ts). Reading never calls a server once a pack is on the device.
 */
export type TranslationId = 'BSB' | 'KJV' | 'WEB' | 'ASV';
export type PackId = TranslationId | 'xref' | 'originals' | 'search' | 'words' | 'lxx' | 'helps';

export interface PackInfo {
  id: PackId;
  file: string;
  title: string;
  short: string;
  /** about how much there is to download (gzipped), in MB */
  sizeMB: number;
  /** the file once it's unpacked, for checking that all of it came */
  bytes: number;
  sha256: string;
  /** comes with the app */
  bundled?: boolean;
  license: string;
}

export const TRANSLATIONS: TranslationId[] = ['BSB', 'KJV', 'WEB', 'ASV'];

export const PACKS: Record<PackId, PackInfo> = {
  BSB: { id: 'BSB', file: 'bible-mobile-BSB.db', title: 'Berean Standard Bible', short: 'BSB', sizeMB: 3.4, bytes: 7806976, sha256: '23e1783431ddfa4b93dca48e654d0fb859f6a1e071c5e63672e065db660e0b4f', bundled: true, license: 'Public domain' },
  KJV: { id: 'KJV', file: 'bible-mobile-KJV.db', title: 'King James Version', short: 'KJV', sizeMB: 3.2, bytes: 7573504, sha256: '6d250a5427a1a7b9ec6402e1839606fe0dc2d646129d76dab5c92e150cc2163a', license: 'Public domain' },
  WEB: { id: 'WEB', file: 'bible-mobile-WEB.db', title: 'World English Bible', short: 'WEB', sizeMB: 3.2, bytes: 7364608, sha256: 'd575a4af6a5bbed45f9d323f43b8285c59828b54bdfa417cba1d8d7ed57beba4', license: 'Public domain' },
  ASV: { id: 'ASV', file: 'bible-mobile-ASV.db', title: 'American Standard Version', short: 'ASV', sizeMB: 3.2, bytes: 7561216, sha256: 'c682c7e6d56ddf8bdacc7d31d11686acdb80d3a6777481b1f9c7207d5c35d38f', license: 'Public domain' },
  xref: { id: 'xref', file: 'bible-mobile-xref.db', title: 'Cross-references', short: 'Xref', sizeMB: 2.5, bytes: 7073792, sha256: '4cd6044cd5d956139f70bdc4b292b5c9a7d357a2ad867bbe2fc90ec64c7a8375', license: 'CC BY (OpenBible.info)' },
  originals: { id: 'originals', file: 'bible-mobile-originals.db', title: 'Greek & Hebrew', short: 'αβ', sizeMB: 25.1, bytes: 82780160, sha256: '77c1babb768af60f9d325656161ae1cf61da638cbae74fffd50322dbb334d302', license: 'CC BY 4.0 (STEPBible) · public domain (BSB tables, BDB)' },
  search: { id: 'search', file: 'bible-mobile-search.db', title: 'Search by meaning', short: 'Find', sizeMB: 6.5, bytes: 9707520, sha256: 'd94c9bbd83704b0d888e929118f6f5f53a0f97ffb299d1ec8bfea6fbe511e451', bundled: true, license: 'CC BY (OpenBible.info)' },
  words: { id: 'words', file: 'bible-mobile-words.db', title: 'Word studies', short: 'Words', sizeMB: 10.7, bytes: 30687232, sha256: 'f98d3132e6259e3db40204c8cb0936d89a68cfe32aa9808c621dafe1fa9f6d40', bundled: true, license: 'CC BY 4.0 (Open Scriptures, STEPBible, MACULA) · public domain' },
  lxx: { id: 'lxx', file: 'bible-mobile-lxx.db', title: 'Septuagint', short: 'LXX', sizeMB: 6.3, bytes: 17526784, sha256: '55eb71bb27b7490e64d1561a9bc5c15124d2ba3a2a1702c48719e103eee0cb23', bundled: true, license: 'Public domain (Brenton) · CC BY 4.0 (Open Scriptures, MACULA)' },
  helps: { id: 'helps', file: 'bible-mobile-helps.db', title: 'Study notes, dictionary and meanings', short: 'Notes', sizeMB: 8.1, bytes: 24305664, sha256: 'eb5216b9b97b860897c2b3dad61a2966ee7174118d47172d6f6f2f709e2c5a88', bundled: true, license: 'CC BY-SA 4.0 (Tyndale House Publishers, United Bible Societies) · CC BY (OpenBible.info) · public domain (translators’ notes, where lines start)' },
};

/** The part of expo-sqlite that's used here. */
export interface PackDb {
  getAllAsync<T>(sql: string, ...args: Array<string | number>): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...args: Array<string | number>): Promise<T | null>;
}
export interface Packs {
  /** rejects when the pack isn't on this device */
  open(id: PackId): Promise<PackDb>;
  installed(id: PackId): boolean;
}

let packs: Packs | null = null;
export function setPacks(p: Packs): void {
  packs = p;
}
function thePacks(): Packs {
  if (!packs) throw new Error('Call setPacks before using @bible-cli/scripture.');
  return packs;
}
export const openPack = (id: PackId): Promise<PackDb> => thePacks().open(id);
export const isInstalled = (id: PackId): boolean => thePacks().installed(id);

export interface Source {
  source_id: string;
  title: string;
  url: string;
  license: string;
  attribution: string;
}
/** Who the texts and tools here came from, and on what terms. Each pack carries its own. */
export async function sources(): Promise<Source[]> {
  const seen = new Map<string, Source>();
  for (const id of (Object.keys(PACKS) as PackId[]).filter(isInstalled)) {
    const db = await openPack(id);
    for (const s of await db.getAllAsync<Source>('SELECT source_id, title, url, license, attribution FROM sources')) seen.set(s.source_id, s);
  }
  return [...seen.values()];
}
