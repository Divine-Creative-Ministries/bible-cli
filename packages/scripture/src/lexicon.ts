/**
 * The dictionary from the English side. Type "imagination" and see every Hebrew and Greek word a
 * translation puts that way, with how often. A Greek or Hebrew word itself can be typed too, in its
 * own letters or ours, or by its Strong's number.
 */
import { padStrongs } from './originals.ts';
import { isInstalled, openPack, TRANSLATIONS, type TranslationId } from './packs.ts';
import { introduce, type Kin, type Way } from './words.ts';

/** A word that English one is put for. */
export interface Behind extends Kin {
  /** how often it's put with that English, in any of its forms */
  count: number;
  /** each form, the most used first: fear 91, feared 24 */
  said: Array<{ word: string; count: number }>;
}
interface StrongsRow {
  strongs: string;
  lemma: string;
  translit: string;
  main: string;
  origin: string;
  means: string;
}
const COLUMNS = 'strongs, lemma, translit, main, origin, means';

const typed = (q: string) => q.trim().toLowerCase().replace(/[‘’]/g, "'").replace(/'s?$/, '');
/** The word a form belongs to, as the pack files it: "imaginations" and "imagined" are under "imagin". */
async function stemOf(word: string): Promise<string | null> {
  if (!/^\p{L}[\p{L}']*$/u.test(word)) return null;
  const row = await (await openPack('words')).getFirstAsync<{ stem: string }>('SELECT stem FROM written WHERE word = ?', word);
  return row?.stem ?? null;
}
function readBehind(words: string): Array<Pick<Behind, 'strongs' | 'count' | 'said'>> {
  return words.split(';').map((one) => {
    const [strongs = '', ...rest] = one.split(' ');
    const said: Behind['said'] = [];
    for (let i = 0; i + 1 < rest.length; i += 2) said.push({ word: rest[i]!, count: Number(rest[i + 1]) });
    return { strongs, said, count: said.reduce((a, s) => a + s.count, 0) };
  });
}

/** What each translation puts as this English word. All four are known, downloaded or not. */
async function everywhere(english: string): Promise<Map<TranslationId, Array<Pick<Behind, 'strongs' | 'count' | 'said'>>>> {
  const stem = await stemOf(typed(english));
  const rows = stem ? await (await openPack('words')).getAllAsync<{ translation: TranslationId; words: string }>('SELECT translation, words FROM behind WHERE stem = ?', stem) : [];
  return new Map(rows.map((r) => [r.translation, readBehind(r.words)]));
}
/** With who each word is, the one put that way most first. */
async function introduced(list: Array<Pick<Behind, 'strongs' | 'count' | 'said'>>): Promise<Behind[]> {
  const db = await openPack('words');
  const rows: StrongsRow[] = [];
  for (let i = 0; i < list.length; i += 200) {
    const some = list.slice(i, i + 200);
    rows.push(...(await db.getAllAsync<StrongsRow>(`SELECT ${COLUMNS} FROM strongs WHERE strongs IN (${some.map(() => '?').join(',')})`, ...some.map((b) => b.strongs))));
  }
  const by = new Map(introduce(rows).map((k) => [k.strongs, k]));
  return list
    .flatMap((b) => {
      const k = by.get(b.strongs);
      return k ? [{ ...k, count: b.count, said: b.said }] : [];
    })
    .sort((a, b) => b.count - a.count);
}

export interface LookUp {
  /** every Hebrew and Greek word the translation puts as this English one */
  behind: Behind[];
  /** the words it is in Hebrew or Greek itself: agape, ἀγάπη, G26 */
  written: Kin[];
  /** how many are behind it in each translation, for choosing between them */
  counts: Record<TranslationId, number>;
}
/** With fewer uses than this, an English word may only be part of a name: hesed is in Ben-hesed. */
const COMMON = 4;
/** Everything there is for one word somebody typed, whichever language it's in. */
export async function lookUp(word: string, translation: TranslationId): Promise<LookUp> {
  const counts = Object.fromEntries(TRANSLATIONS.map((t) => [t, 0])) as LookUp['counts'];
  if (!isInstalled('words')) return { behind: [], written: [], counts };
  const all = await everywhere(word);
  for (const [t, list] of all) counts[t] = list.length;
  // "amen" is English and Greek, but "fear" only sounds like something else
  const english = [...all.values()].some((list) => list.reduce((a, b) => a + b.count, 0) >= COMMON);
  return { behind: await introduced(all.get(translation) ?? []), written: await wordsWritten(word, english), counts };
}
/** That English as one way of putting a word, so its verses can be kept to it. Null when the translation never puts it so. */
export async function wayInEnglish(english: string, strongs: string, translation: TranslationId): Promise<Way | null> {
  const word = typed(english);
  const id = padStrongs(strongs).replace(/[A-Za-z]$/, '');
  const mine = (await everywhere(english)).get(translation)?.find((b) => b.strongs === id);
  if (!mine) return null;
  const kind = await (await openPack('words')).getFirstAsync<{ kind: number }>('SELECT kind FROM renderings WHERE translation = ? AND strongs = ?', translation, id);
  return { word, count: mine.count, also: mine.said.map((s) => s.word).filter((w) => w !== word), kind: kind?.kind ?? 5, part: true };
}

// ------------------------------------------------------------------ by the word itself

/** Close enough to find it by: chesed, hesed and khesed are one word, and so are kurios and kyrios. */
export function bySound(s: string): string {
  return s
    .normalize('NFD')
    .replace(/ᵉ/g, 'e')
    .replace(/ç/g, 's')
    .replace(/ç/gi, 's')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/ch|kh/g, 'h')
    .replace(/ph/g, 'f')
    .replace(/t[sz]/g, 'z')
    .replace(/th/g, 't')
    .replace(/[cq]/g, 'k')
    .replace(/ow/g, 'o')
    .replace(/uw/g, 'u')
    .replace(/iy/g, 'i')
    .replace(/[vw]/g, 'b')
    .replace(/y/g, 'u')
    .replace(/(.)\1+/g, '$1')
    .replace(/(.)h$/, '$1');
}
/** Its letters without accents or vowel points, as they're typed. */
const letters = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[^א-תα-ωΑ-Ω]/g, '')
    .toLowerCase()
    .replace(/ς/g, 'σ');
const latin = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[^A-Za-z]/g, '')
    .toLowerCase();

let spellings: Promise<{ rows: StrongsRow[]; sound: Map<string, number[]>; own: Map<string, number[]> }> | null = null;
/** Every word by its sound and by its letters. There are 14,000, so it's done once, when somebody types one. */
const everySpelling = () =>
  (spellings ??= openPack('words')
    .then((db) => db.getAllAsync<StrongsRow>(`SELECT ${COLUMNS} FROM strongs`))
    .then((rows) => {
      const [sound, own] = [new Map<string, number[]>(), new Map<string, number[]>()];
      const add = (m: Map<string, number[]>, k: string, i: number) => void (k && (m.get(k)?.push(i) ?? m.set(k, [i])));
      rows.forEach((r, i) => {
        add(sound, bySound(r.translit), i);
        add(own, letters(r.lemma), i);
      });
      return { rows, sound, own };
    })
    .catch((e) => {
      spellings = null;
      throw e;
    }));
/** For tests, which lend other packs. */
export const forgetSpellings = (): void => void (spellings = null);

/**
 * The words somebody means by writing one: its number (G26), its letters (ἀγάπη, חסד), or its sound (agape, hesed).
 * `sure` leaves out the ones that only sound alike, for when the English is a word too.
 */
export async function wordsWritten(query: string, sure = false): Promise<Kin[]> {
  const q = query.trim();
  if (!isInstalled('words') || q.length < 2) return [];
  const number = /^([GH])\s?0*(\d{1,4})$/i.exec(q);
  if (number) {
    const row = await (await openPack('words')).getFirstAsync<StrongsRow>(`SELECT ${COLUMNS} FROM strongs WHERE strongs = ?`, padStrongs(`${number[1]!.toUpperCase()}${number[2]}`));
    return introduce(row ? [row] : []);
  }
  if (/\s/.test(q)) return [];
  const mine = letters(q);
  const all = await everySpelling();
  if (mine) return introduce((all.own.get(mine) ?? []).map((i) => all.rows[i]!));
  if (!/^[\p{Script=Latin}\p{M}'’ʼʻ-]+$/u.test(q) || latin(q).length < 2) return [];
  const same = (all.sound.get(bySound(q)) ?? []).map((i) => all.rows[i]!);
  const exact = same.filter((r) => latin(r.translit) === latin(q));
  return introduce((sure || exact.length ? exact : same).slice(0, 12));
}
