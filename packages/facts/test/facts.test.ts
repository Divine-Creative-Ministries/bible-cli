import { describe, expect, it } from 'vitest';
import { alsoAPeople, byId, called, everyone, everyPlace, familyOf, howSure, mapOf, nearly, personLine, pinned, placeLine, sameAs, sureOf, sureOfPlace, todayOf, wayOf, type Person, type Place } from '../src/index.ts';

const at = (v: number) => ({ start: v, end: v });
const first = async (name: string, v?: number) => (await called(name, v ? at(v) : null))[0]!;
const person = async (name: string, v?: number) => {
  const x = await first(name, v);
  expect(x.what).toBe('person');
  return x as Person;
};
const place = async (name: string, v?: number) => {
  const x = (await called(name, v ? at(v) : null)).find((n): n is Place => n.what === 'place');
  expect(x, name).toBeTruthy();
  return x!;
};
const line = async (name: string, v?: number) => personLine(await person(name, v), await everyone());

describe('saying who somebody is', () => {
  it('tells a king by his land and the king before him', async () => {
    const all = await everyone();
    const is = (id: string) => personLine(all.find((p) => p.id === id)!, all);
    // two of a name, in the same years
    expect(is('Ahaziah@1Ki.22.40')).toBe('King of Israel, son of Ahab');
    expect(is('Ahaziah@2Ki.8.24')).toBe('King of Judah, son of Jehoram');
    expect(is('Josiah@1Ki.13.2')).toBe('King of Judah, son of Amon');
    // his father was another Ahijah than the prophet of those years
    expect(is('Baasha@1Ki.15.16')).toBe('King of Israel, father of Elah');
    expect(is('Zerubbabel@1Ch.3.19')).toBe('Governor, son of Shealtiel');
    // Luke's list has a Zerubbabel, son of a Shealtiel, too, and Matthew's has a Jacob, father of a Joseph
    expect(is('Zerubbabel@Luk.3.27')).toBe('father of Rhesa');
    expect(is('Jacob@Mat.1.15')).toBe('son of Matthan');
    // 1 Kings 4:5 doesn't say which Nathan it means
    expect(is('Nathan@2Sa.7.2')).toBe('Prophet');
    // the verses with Judah in them mostly mean the tribe
    expect(is('Joseph@Gen.30.24')).toBe('son of Jacob');
    expect(is('Tamar@Gen.38.6')).toBe('mother of Perez');
    expect(is('Jesus@Isa.7.14')).toBe('The Christ, son of Mary');
  });
  it('has a man for every husband and a woman for every wife', async () => {
    const all = await everyone();
    for (const p of all) for (const t of p.family) if (t.kin === 'husband' || t.kin === 'wife') expect([all[t.who]!.sex, p.sex], `${p.id} and ${all[t.who]!.id}`).toEqual(t.kin === 'wife' ? ['f', 'm'] : ['m', 'f']);
  });
});

describe('finding someone', () => {
  it('tells people of one name apart by the passage', async () => {
    // Mary of Bethany sits at Jesus' feet, and Mary Magdalene stands at the tomb
    expect(await line('Mary', 42010039)).toMatch(/^sister of (Martha|Lazarus)$/i);
    expect((await person('Mary', 43020018)).name).toBe('Mary Magdalene');
    expect(await line('Mary', 42001030)).toBe('mother of Jesus');
    expect((await person('Joseph', 1037003)).id).not.toBe((await person('Joseph', 40001020)).id);
  });
  it('takes the best known one without a passage', async () => {
    expect(await line('David')).toMatch(/^King/);
    expect((await first('Bethlehem')).verses.length).toBeGreaterThan(30);
  });
  it('knows them by their other names', async () => {
    const paul = await person('Paul');
    expect((await person('Saul', 44009004)).id).toBe(paul.id);
    expect((await person('Cephas')).id).toBe((await person('Peter')).id);
    expect((await person('Israel', 1035010)).name).toBe('Jacob');
  });
  it('minds neither capitals, accents, nor "the"', async () => {
    const a = await place('great sea');
    expect((await place('The Great Sea')).id).toBe(a.id);
  });
  it('takes a name the way people say it', async () => {
    const id = async (name: string) => (await first(name))?.id;
    for (const [said, plainly] of [
      ['Simon Peter', 'Peter'], ['Christ Jesus', 'Jesus'], ['Pontius Pilate', 'Pilate'], ['King David', 'David'], ['Saint Paul', 'Paul'], ['Saul of Tarsus', 'Paul'], ['Jesus of Nazareth', 'Jesus'], ['John Mark', 'Mark'],
      ['Mt. Sinai', 'Mount Sinai'], ['Garden of Gethsemane', 'Gethsemane'], ['Dead Sea', 'Salt Sea'], ['Mediterranean Sea', 'Great Sea'], ['Land of Goshen', 'Goshen'], ['Ur of the Chaldeans', 'Ur'],
    ] as const) expect(await id(said), said).toBe(await id(plainly));
    expect(await line('James son of Zebedee')).toBe('Apostle, brother of John');
    expect(await line('Mary the mother of Jesus')).toBe('mother of Jesus');
    expect(await line('Mary of Bethany')).toMatch(/^sister of/);
    expect((await place('Bethlehem in Judah')).id).toBe((await place('Bethlehem', 40002001)).id);
    expect((await place('Bethlehem in Zebulun')).id).toBe((await place('Bethlehem', 6019015)).id);
  });
  it('finds nobody rather than somebody close', async () => {
    for (const name of ['Gandalf', '  ', 'God', 'Philip the deacon', 'Mary mother of Nimrod', 'King']) expect(await called(name), name).toEqual([]);
    expect((await nearly('Philip the deacon')).map((x) => x.name)).toEqual(expect.arrayContaining(['Philip', 'Philip the Evangelist']));
    expect(await nearly('God')).toEqual([]);
    // a slip of the pen
    expect((await nearly('Bethlehm'))[0]!.name).toBe('Bethlehem');
    expect((await nearly('Nebuchadnezer'))[0]!.name).toBe('Nebuchadnezzar');
    expect((await nearly('Capernum'))[0]!.name).toBe('Capernaum');
  });
  it('takes the ids the Scripture tools write', async () => {
    const barnabas = await person('Barnabas');
    expect((await byId(`${barnabas.id}-Col`))?.id).toBe(barnabas.id);
    expect(await byId('nobody@Gen.1.1')).toBeNull();
  });
});

describe('what is said of people', () => {
  it('says only what a verse says', async () => {
    expect(await line('Pilate')).toBe('Governor');
    expect(await line('Isaiah', 23001001)).toMatch(/^Prophet/);
    const jesus = await person('Jesus');
    const kin = Object.fromEntries(familyOf(jesus).map((g) => [g.title, g.ties]));
    const all = await everyone();
    // Joseph is never called his father without a word about it
    expect(kin['Parents']!.map((t) => [all[t.who]!.name, t.kin])).toEqual(expect.arrayContaining([['Mary', 'mother'], ['Joseph', 'stepfather']]));
    expect(kin['Wives'] ?? kin['Wife']).toBeUndefined();
  });
  it('says so when a man’s name is also his people’s', async () => {
    expect(alsoAPeople(await person('Judah', 1029035))).toMatch(/tribe.*kingdom/);
    expect(alsoAPeople(await person('Paul'))).toBeNull();
  });
  it('has a verse for every tie, and both ends of it', async () => {
    const all = await everyone();
    const bad: string[] = [];
    for (const [i, p] of all.entries()) {
      for (const t of p.family) {
        if (!all[t.who] || t.who === i || t.verse < 1_001_001 || t.verse > 66_022_021) bad.push(p.id);
        // "Canaan was the father of the Amorites" isn't told from their side
        else if (all[t.who]!.sex !== 'people' && p.sex !== 'people' && !all[t.who]!.family.some((back) => back.who === i)) bad.push(`${p.id} → ${all[t.who]!.id}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('what is said of places', () => {
  it('says how sure it is, and never more than the scholars are', async () => {
    const wording = (await everyPlace()).map((p) => ({ p, sure: sureOf(p.spots[0]), says: howSure(p) }));
    expect(wording.filter(({ sure, says }) => sure < 3 && /We know|^It was (?!most likely)/.test(says)).map(({ p }) => p.slug)).toEqual([]);
    expect(wording.filter(({ sure, says }) => sure === 0 && !says.startsWith('Nobody knows')).map(({ p }) => p.slug)).toEqual([]);
    expect(wording.filter(({ says }) => /undefined|null|\s{2}|\bin Valley/.test(says)).map(({ p }) => p.slug)).toEqual([]);
    expect(howSure(await place('Eden', 1002008))).toMatch(/^Nobody knows where it was/);
    expect(howSure(await place('Mount Sinai'))).toBe('Nobody is sure where it was. 12 places have been suggested, and the map has the 5 suggested most.');
    // a number it says is one you can count: what was suggested, and what's on the map
    for (const { p, says } of wording) {
      const [, all] = /(\d+) places have been suggested/.exec(says) ?? [];
      const [, more] = /(\d+) other places have/.exec(says) ?? [];
      const [, there] = /the map has the (\d+)/i.exec(says) ?? [];
      if (all) expect([p.name, Number(all)]).toEqual([p.name, p.many]);
      if (more) expect([p.name, Number(more)]).toEqual([p.name, p.many - 1]);
      if (there) expect([p.name, Number(there)]).toEqual([p.name, pinned(p).length]);
    }
  });
  it('tells where it is from Jerusalem, only when that is known', async () => {
    expect(wayOf(await place('Bethlehem'))).toBe('5 miles (8 km) south of Jerusalem');
    expect(wayOf(await place('Mount Sinai'))).toBeNull();
    expect(wayOf(await place('Galilee'))).toBeNull();
    expect(wayOf(await place('Jerusalem'))).toBeNull();
  });
  it('says what is there today', async () => {
    expect(todayOf(await place('Ephesus'))).toMatch(/Turkey$/);
    expect(todayOf(await place('Shechem'))).toBe('Tell Balatah, in the West Bank');
    // which country the Old City is in is argued over, so nothing is said
    expect(todayOf(await place('Jerusalem'))).toBe('Jerusalem');
    expect(todayOf(await place('Eden', 1002008))).toBeNull();
  });
  it('doesn’t make a find of what is a reading of the text', async () => {
    const babylon = await place('Babylon', 66014008);
    expect(howSure(babylon)).toMatch(/^Most scholars read this as a name for Rome\. Others/);
    expect([wayOf(babylon), todayOf(babylon), sureOfPlace(babylon), await mapOf(babylon)]).toEqual([null, null, 2, null]);
    expect(sameAs(babylon, await everyPlace())?.name).toBe('Rome');
    // and asking about Rome doesn't bring it up
    expect((await called('Rome')).map((x) => x.name)).toEqual(['Rome']);
    // the Babylon of Daniel is in Iraq
    expect(todayOf(await place('Babylon', 27001001))).toMatch(/Iraq$/);
  });
  it('tells towns of one name apart', async () => {
    const towns = (await called('Bethlehem')).filter((x): x is Place => x.what === 'place');
    expect(towns.length).toBeGreaterThan(1);
    expect(placeLine(await place('Antioch', 44013014))).not.toBe(placeLine(await place('Antioch', 44011026)));
    expect((await place('Bethlehem', 6019015)).id).not.toBe((await place('Bethlehem', 40002001)).id);
  });
  it('has every place in a verse, and on the globe', async () => {
    const bad = (await everyPlace()).filter((p) => !p.verses.length || p.verses.some((v, i) => i > 0 && v <= p.verses[i - 1]!) || p.spots.some((s) => Math.abs(s.at[0]) > 180 || Math.abs(s.at[1]) > 90 || s.sure < 0));
    expect(bad.map((p) => p.slug)).toEqual([]);
  });
});
