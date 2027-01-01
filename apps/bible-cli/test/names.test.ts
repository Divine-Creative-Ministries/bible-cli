import { describe, expect, it } from 'vitest';
import { whatNameIs } from '../src/commands/discover.js';

describe('what bible name says somebody was', () => {
  it.each([
    ['Levite living at the time of Divided Monarchy', 'Zebadiah', 'Levite'],
    ["Judge living before Israel's Monarchy", 'Ehud', 'Judge'],
    ['Flood survivor living at the time before the Flood', 'Shem', 'Flood survivor'],
    ["David's son", 'Amnon', "David's son"],
    ['Man who lived in Senaah@Ezr.2.35-Neh before the time of Exile and Return', 'Hassenaah', 'Man who lived in Senaah'],
    ['Eber@Gen.10.21-Luk   עֵבֶר (Eber, H5677)   People from Eber@Gen.10.21-Luk', 'Hebrews', 'People from Eber'],
    ['People from Arvad(?)', 'Arvadite', 'People from Arvad'],
    ['Aijalon', 'Aijalon', null],
    [null, 'Aijalon', null],
  ])('%s', (meta, name, what) => expect(whatNameIs(meta, name)).toBe(what));
});
