import { describe, expect, it } from 'vitest';
import { calledWords, listed, namesakes, PEOPLE_SORTS, PLACE_SORTS, sought } from '../src/browse.ts';
import { everyone, everyPlace, type Person, type Place } from '../src/index.ts';

const [people, places] = await Promise.all([everyone(), everyPlace()]);
const names = (all: readonly (Person | Place)[], most = 8) => all.slice(0, most).map((x) => x.name);
const sort = (key: string) => PEOPLE_SORTS.find((s) => s.key === key)!;

describe('everybody and everywhere', () => {
  it('has all of them, the ones named most first', () => {
    expect(listed(people)).toHaveLength(people.length);
    expect(names(listed(people), 3)).toEqual(['Jesus', 'David', 'Moses']);
    expect(names(listed(places), 2)).toEqual(['Jerusalem', 'Egypt']);
  });
  it('has only one sort of them, by what a verse says they were', () => {
    expect(names(listed(people, sort('rulers')), 3)).toEqual(['David', 'Saul', 'Solomon']);
    expect(names(listed(people, sort('apostles')), 2)).toEqual(['Paul', 'Peter']);
    // everybody who has a book of the prophets, and those a verse calls one
    expect(names(listed(people, sort('prophets')), 60)).toEqual(expect.arrayContaining(['Isaiah', 'Jeremiah', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Miriam', 'Anna']));
    expect(listed(people, sort('women')).every((p) => p.sex === 'f')).toBe(true);
    expect(names(listed(people, sort('priests')), 30)).toEqual(expect.arrayContaining(['Aaron', 'Caiaphas']));
    for (const s of PEOPLE_SORTS) expect(listed(people, s).length, s.key).toBeGreaterThan(5);
    for (const s of PLACE_SORTS) expect(listed(places, s).length, s.key).toBeGreaterThan(20);
    // a place is of one sort only
    for (const p of places) expect(PLACE_SORTS.filter((s) => s.has(p)).length, p.name).toBeLessThan(2);
  });
  it('finds a name by how it starts, however it’s written', () => {
    expect(names(listed(people, null, 'barn'))).toEqual(['Barnabas']);
    expect(names(listed(people, null, 'magdal'))).toEqual(['Mary Magdalene']);
    expect(names(listed(places, null, 'the red'), 1)).toEqual(['Red Sea']);
    expect(names(listed(places, null, 'beth-l'), 1)).toEqual(['Bethlehem']);
    // the name itself before another somebody goes by
    expect(names(listed(people, null, 'israel'), 1)).toEqual(['Jacob']);
    expect(listed(people, sort('women'), 'mary').length).toBeGreaterThan(4);
    expect(names(listed(people, sort('women'), 'mary')).every((n) => n.startsWith('Mary'))).toBe(true);
  });
  it('finds nobody for what isn’t a name', () => {
    expect(listed(people, null, 'zzz')).toEqual([]);
    expect(listed(people, null, 'Иисус')).toEqual([]);
    expect(listed(people, null, '  ')).toHaveLength(people.length);
  });
});

describe('a name in the search', () => {
  const says = async (said: string) => calledWords(await sought(said), said);
  it('is everybody and everywhere that goes by it', async () => {
    expect(await says('mary')).toBe('6 people called Mary');
    expect(await says('Antioch')).toBe('2 places called Antioch');
    expect(await says('dan')).toBe('2 people and places called Dan');
    expect((await sought('mary')).map((x) => x.name)).toContain('Mary Magdalene');
  });
  it('leaves out the ones who only have it as another name', async () => {
    // Barnabas was called Joseph, and Joshua is Jesus in Greek
    expect(names(await sought('Joseph'), 99)).not.toContain('Barnabas');
    expect(names(await sought('jesus'))).toEqual(['Jesus']);
    // when nobody has it as their own, those are who's meant
    expect(names(await sought('Israel'))).toEqual(['Jacob']);
    expect(names(await sought('king david'))).toEqual(['David']);
  });
  it('is nobody for a word, even one that’s somebody’s name', async () => {
    for (const word of ['love', 'faith', 'the', 'don’t worry about tomorrow', 'son of God', '', '  ', 'לחם']) expect(await sought(word), word).toEqual([]);
    // there's a king So, a city No and a desert of Sin, which a list of the places still has
    for (const word of ['so', 'No', 'Sin ', 'on']) expect(await sought(word), word).toEqual([]);
    expect(await namesakes('Sin')).not.toEqual([]);
  });
  it('says a name the way it’s written, however it was typed', async () => {
    expect(await says('HEROD')).toBe('3 people called Herod');
    expect(calledWords(await sought('king herod'), 'king herod')).toMatch(/^\d people called King Herod$/);
  });
});
