/** Something dug up, and the passages it has to do with */
export interface Find {
  id: string;
  name: string;
  /** one short line under its name */
  what: string;
  /** for putting them in order. Before Christ is less than zero */
  year: number;
  /** when it's from, in words */
  when: string;
  /** what it is, and what's on it */
  about: string;
  /** what it has to do with the Bible, and no more than that */
  means: string;
  /** where scholars differ, or what it doesn't show */
  doubt?: string;
  found: string;
  /** where it's kept today */
  now: string;
  /** first and last verse of each passage. The one it has most to do with is first */
  verses: readonly (readonly [number, number])[];
  /** who it's about, by their id in packages/facts */
  people: readonly string[];
  /** where it's from or what it's about, by the place's id in packages/facts */
  places: readonly string[];
  photo: Photo;
  /** where to read more: Wikipedia's page, and an article in the Tyndale dictionary */
  read: { wiki?: string; article?: string };
}

export interface Photo {
  /** what can be seen in it, for people who can't see it too */
  shows: string;
  /** who took it. "Unknown" when the page doesn't say */
  by: string;
  license: License;
  /** the photo's own page at Wikimedia Commons */
  page: string;
  /** how wide and how high it is */
  size: readonly [number, number];
}

export type License = keyof typeof LICENSES;

/** The licenses the photos come under, and where each can be read. Public domain has none */
export const LICENSES = {
  'Public domain': null,
  'CC0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC BY 2.5': 'https://creativecommons.org/licenses/by/2.5/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC BY-SA 2.0': 'https://creativecommons.org/licenses/by-sa/2.0/',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
} as const;
