import { describe, expect, it } from 'vitest';
import { meant, type Said } from '../src/index.ts';

/** A word of a verse, by where its English stands in it. */
function said(verse: number, text: string, eng: string, strongs = '', form = '', nth = 0): Said {
  let start = -1;
  for (let i = 0; i <= nth; i++) start = text.indexOf(eng, start + 1);
  expect(start, eng).toBeGreaterThanOrEqual(0);
  return { verses: [verse], strongs, form, eng, text, spans: [{ start, end: start + eng.length }] };
}
const ids = async (s: Said) => (await meant(s)).all.map((x) => (x.what === 'person' ? x.id : x.name));

const ACTS = 'When they arrived, they went to the upper room where they were staying: Peter and John, James and Andrew, Philip and Thomas, Bartholomew and Matthew, James son of Alphaeus and Simon the Zealot, and Judas son of James.';
const CROSS = 'Among them were Mary Magdalene, Mary the mother of James and Joseph, and the mother of Zebedee’s sons.';

describe('who a word means', () => {
  it('tells three men of one name apart in one verse, by their Greek', async () => {
    expect(await ids(said(44001013, ACTS, 'James', 'G2385G', 'N-NSM-P'))).toEqual(['James@Mat.4.21']);
    expect(await ids(said(44001013, ACTS, 'James', 'G2385H', 'N-NSM-P', 1))).toEqual(['James@Mat.10.3']);
    expect(await ids(said(44001013, ACTS, 'James', 'G2385J', 'N-GSM-P', 2))).toEqual(['James@Luk.6.16']);
  });
  it('offers all three when only the English is known', async () => {
    expect((await ids(said(44001013, ACTS, 'James'))).sort()).toEqual(['James@Luk.6.16', 'James@Mat.10.3', 'James@Mat.4.21']);
  });
  it('reads who somebody is from the words beside the name', async () => {
    expect(await ids(said(40027056, CROSS, 'Mary'))).toEqual(['Mary_Magdalene@Mat.27.56']);
    expect(await ids(said(40027056, CROSS, 'Magdalene', 'G3094', 'N-NSF-LG'))).toEqual(['Mary_Magdalene@Mat.27.56']);
    expect(await ids(said(40027056, CROSS, 'Mary', 'G3137G', 'N-NSF-P', 1))).not.toContain('Mary_Magdalene@Mat.27.56');
  });
  it('knows somebody by a title or another name, and never says who God is', async () => {
    expect(await ids(said(40001016, 'and Jacob the father of Joseph, the husband of Mary, of whom was born Jesus, who is called Christ.', 'Christ', 'G5547', 'N-NSM-T'))).toEqual(['Jesus@Isa.7.14']);
    const genesis = 'This is the account of the heavens and the earth when they were created, in the day that the LORD God made them.';
    expect(await ids(said(1002004, genesis, 'the LORD', 'H3068G', 'Npt'))).toEqual([]);
    expect(await ids(said(1002004, genesis, 'God', 'H0430G', 'Ncmpa'))).toEqual([]);
  });
  it('finds the one a psalm is by, whose title is verse 0', async () => {
    expect(await ids({ ...said(19003001, 'A Psalm of David, when he fled from his son Absalom.', 'of David', 'H1732', 'Npm'), verses: [19003000, 19003001] })).toEqual(['David@Rut.4.17']);
  });
});

describe('where a word means', () => {
  const LAKE = 'As Jesus was walking beside the Sea of Galilee, He saw two brothers, Simon called Peter and his brother Andrew.';
  it('knows a place by its whole name, from any word of it', async () => {
    expect(await ids(said(40004018, LAKE, 'Sea', 'G2281', 'N-ASF'))).toEqual(['Sea of Galilee']);
    expect(await ids(said(40004018, LAKE, 'Galilee', 'G1056', 'N-GSF-L'))).toEqual(['Sea of Galilee']);
  });
  it('leaves a common word alone', async () => {
    expect(await ids(said(40004018, LAKE, 'brothers', 'G0080G', 'N-APM'))).toEqual([]);
  });
});

describe('a name that’s a man’s and a tribe’s', () => {
  it('is the man in Genesis, and the tribe once there is one', async () => {
    const man = await meant(said(1029035, 'So she named him Judah.', 'Judah', 'H3063G', 'Npm'));
    expect(man.tribe).toBe(false);
    const tribe = await meant(said(4001026, 'From the sons of Judah, according to the records of their clans', 'Judah', 'H3063G', 'Npm'));
    expect([tribe.tribe, tribe.all.map((x) => x.name)]).toEqual([true, ['Judah']]);
  });
  it('is still the man where the Bible lists families', async () => {
    expect((await meant(said(40001002, 'Jacob the father of Judah and his brothers', 'Judah', 'G2455N', 'N-ASM-P'))).tribe).toBe(false);
  });
});
