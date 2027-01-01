import { describe, expect, it } from 'vitest';
import { cleanText, parseUsfm } from '../src/parsers/usfm.js';

describe('cleanText', () => {
  it('strips word-level Strong tagging', () => {
    expect(cleanText('\\w In|strong="H8064"\\w* \\w the|strong="H1254"\\w* beginning')).toBe('In the beginning');
  });
  it('strips footnotes completely', () => {
    expect(cleanText('born\\f + \\fr 1:18 \\ft a note about “words”.\\f* Son')).toBe('born Son');
  });
  it('strips cross-references', () => {
    expect(cleanText('written, “Zeal”\\x + \\xo 2:17 \\xt Psalms 69:9\\x* more')).toBe('written, “Zeal” more');
  });
  it('keeps \\add text without leaving an asterisk', () => {
    expect(cleanText('seed, \\add and\\add* fruit-trees')).toBe('seed, and fruit-trees');
  });
  it('keeps nested \\+w inside \\wj', () => {
    expect(cleanText('\\wj “\\+w Take|strong="G2532"\\+w* \\+w these|strong="G3778"\\+w*!”\\wj*')).toBe('“Take these!”');
  });
});

describe('parseUsfm', () => {
  const sample = `\\id PSA Test
\\c 3
\\d A Psalm of David, when he fled.
\\q1
\\v 1 Yahweh, how my adversaries have increased!
\\q2 Many are they who rise up against me.
\\v 2-3 Many there are who say of my soul,
\\c 4
\\s1 A heading to ignore
\\q1
\\v 1 Answer me when I call, God.`;

  it('extracts titles, verses, bridges, chapters', () => {
    const { bookId, verses } = parseUsfm(sample);
    expect(bookId).toBe('PSA');
    expect(verses).toEqual([
      { chapter: 3, verse: 0, text: 'A Psalm of David, when he fled.' },
      { chapter: 3, verse: 1, text: 'Yahweh, how my adversaries have increased! Many are they who rise up against me.' },
      { chapter: 3, verse: 2, endVerse: 3, text: 'Many there are who say of my soul,' },
      { chapter: 4, verse: 1, text: 'Answer me when I call, God.' },
    ]);
  });
});

describe('markers with a longer name than the one they start with', () => {
  // the shapes the World English Bible (Daniel 4, Ezra 4) and the American Standard (Revelation 4) have
  it('leaves nothing of \\pi1, \\mi or \\qc in the words', () => {
    const { verses } = parseUsfm(`\\id DAN Test
\\c 4
\\p
\\v 1 Nebuchadnezzar the king,
\\pi1 to all the peoples, who dwell in all the earth:
\\pi1 Peace be multiplied to you.
\\pi1
\\v 2 It has seemed good to me to show the signs.
\\mi
\\v 3 How great are his signs!
\\mi Peace.
\\pc THIS IS THE KING.
\\qr Selah`);
    expect(verses.map((v) => v.text)).toEqual([
      'Nebuchadnezzar the king, to all the peoples, who dwell in all the earth: Peace be multiplied to you.',
      'It has seemed good to me to show the signs.',
      'How great are his signs! Peace. THIS IS THE KING. Selah',
    ]);
  });

  it('leaves out the letters over the stanzas of Psalm 119, however they’re marked', () => {
    const { verses } = parseUsfm(`\\id PSA Test
\\c 119
\\d ALEPH
\\q1
\\v 1 Blessed are those whose ways are blameless.
\\d \\w HE|strong="H1931"\\w*
\\q1
\\v 2 Blessed are those who keep his statutes.
\\qc ב BETH.
\\v 3 They walk in his ways.
\\d SIN AND SHIN`);
    expect(verses.map((v) => [v.verse, v.text])).toEqual([
      [1, 'Blessed are those whose ways are blameless.'],
      [2, 'Blessed are those who keep his statutes.'],
      [3, 'They walk in his ways.'],
    ]);
  });

  it('keeps a closing line with the verse it closes, and a title before the first', () => {
    const { verses } = parseUsfm(`\\id HAB Test
\\c 3
\\d A prayer.
\\q1
\\v 19 Jehovah, the Lord, is my strength;
\\d For the Chief Musician, on my stringed instruments.
\\c 4
\\d A Psalm.
\\v 1 Answer me.`);
    expect(verses.map((v) => [v.chapter, v.verse, v.text])).toEqual([
      [3, 0, 'A prayer.'],
      [3, 19, 'Jehovah, the Lord, is my strength; For the Chief Musician, on my stringed instruments.'],
      [4, 0, 'A Psalm.'],
      [4, 1, 'Answer me.'],
    ]);
  });
});
