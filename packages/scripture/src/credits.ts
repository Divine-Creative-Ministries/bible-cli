/** Who made what's part of the app itself, and on what terms. The credit for the rest comes with the data: every pack carries its sources. */
export interface Source {
  source_id: string;
  title: string;
  url: string;
  license: string;
  attribution: string;
}

/** The people, places and maps are part of the app, not of a pack, so they're named here. */
export const BUILT_IN: readonly Source[] = [
  {
    source_id: 'facts-names',
    title: 'People and places (STEPBible TIPNR)',
    url: 'https://github.com/STEPBible/STEPBible-Data',
    license: 'CC BY 4.0',
    attribution: 'TIPNR data created by www.STEPBible.org based on work at Tyndale House Cambridge. We put it into plain sentences.',
  },
  {
    source_id: 'facts-places',
    title: 'Where places were (OpenBible.info Bible Geocoding)',
    url: 'https://github.com/openbibleinfo/Bible-Geocoding-Data',
    license: 'CC BY 4.0',
    attribution: 'Where places were, how sure that is, and the outlines of regions, from OpenBible.info. We drew them on our own map.',
  },
  {
    source_id: 'facts-routes',
    title: 'The lines of journeys (Bible Routes by Leen Ritmeyer)',
    url: 'https://github.com/ubsicap/ubs-open-license',
    license: 'CC BY-SA 4.0',
    attribution: '© United Bible Societies 2023. We cut the lines at our stops, joined them and made them simpler. What came of it has the same license.',
  },
  {
    source_id: 'finds',
    title: 'Finds: the words (Tyndale and Wikipedia)',
    url: 'https://en.wikipedia.org',
    license: 'CC BY-SA 4.0',
    attribution: 'Claude, an AI, wrote these words from the Tyndale Open Bible Dictionary and Wikipedia, and checked them against both. Each find leads to both, where they have a page on it.',
  },
  {
    source_id: 'finds-photos',
    title: 'Finds: the photos (Wikimedia Commons)',
    url: 'https://commons.wikimedia.org',
    license: 'Public domain, CC0, CC BY and CC BY-SA',
    attribution: 'Each photo says who took it and under what license, and leads to its own page. We cropped them and made them smaller. Those under CC BY-SA keep that license.',
  },
  {
    source_id: 'facts-land',
    title: 'Coasts, rivers and borders (Natural Earth)',
    url: 'https://www.naturalearthdata.com',
    license: 'Public domain',
    attribution: 'Made with Natural Earth. The coasts and rivers are the ones of today.',
  },
  {
    source_id: 'ready-plans',
    title: 'Reading plans (M’Cheyne, and the Book of Common Prayer)',
    url: 'https://archive.org/details/memoirremainsofr00bona',
    license: 'Public domain',
    attribution: 'Robert Murray M’Cheyne’s calendar of 1842, and the Psalms in thirty days from the Book of Common Prayer of 1662. M’Cheyne read Jeremiah 45 together with chapter 36. Here it follows chapter 44.',
  },
];

/** What to know about the study notes, the dictionary and what's made from them. */
export const ABOUT_NOTES: readonly string[] = [
  'The study notes, book introductions and dictionary are Tyndale House Publishers’ own work, written by evangelical scholars. They’re one view of the text and not the text itself.',
  'The translators’ notes are what each version prints under its own page. They’re in the public domain, and only the ones of the version you’re reading are shown.',
  'Timelines take their dates from these notes and the dictionary, and each one leads to where it was read. Echoes are passages the notes point to that readers of OpenBible.info tie together too, or that share the same Greek words.',
  'The notes were written for the New Living Translation, so the words they quote can differ from yours. We wrote out the short references, left out the pictures and maps, and ended one broken sentence early. The words are theirs.',
];
