/**
 * Dictionary forms the tagged Hebrew gives wrongly, put right by hand.
 *
 * TAHOT writes each word's dictionary form beside its number. For a few senses it has
 * a neighbour's: 512 places tagged H1419 "great" carry גַּל, "heap", though the same
 * number elsewhere, the word's own letters and the dictionary all say גָּדוֹל. Only slips
 * that all three agree on are here. A different form of the same word is left as it is.
 */
export const LEMMA_FIXES: ReadonlyArray<{ strongs: string; was: string; is: string; means: string }> = [
  { strongs: 'H1419A', was: 'גַּל', is: 'גָּדוֹל', means: 'great' },
  { strongs: 'H1419K', was: 'גַּל', is: 'גָּדוֹל', means: 'great, old' },
  { strongs: 'H5145G', was: 'נָסָה', is: 'נֵ֫זֶר', means: 'consecration' },
  { strongs: 'H5145H', was: 'נָסָה', is: 'נֵ֫זֶר', means: 'crown' },
  { strongs: 'H5145I', was: 'נָסָה', is: 'נֵ֫זֶר', means: 'consecrated hair' },
  { strongs: 'H8042G', was: 'יְמָנִי', is: 'שְׂמָאלִי', means: 'left' },
  { strongs: 'H8042H', was: 'יְמָנִי', is: 'שְׂמָאלִי', means: 'north' },
];

const bySense = new Map(LEMMA_FIXES.map((f) => [f.strongs, f]));

/** The dictionary form to keep for a word: the source's own, unless it's one of the slips above. */
export function lemmaFor(strongs: string | undefined, lemma: string | null): string | null {
  const fix = strongs ? bySense.get(strongs) : undefined;
  return fix && lemma?.normalize('NFC') === fix.was.normalize('NFC') ? fix.is : lemma;
}
