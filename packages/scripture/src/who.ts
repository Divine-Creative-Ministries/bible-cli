/**
 * Who or where a name is, for the word you're holding: the person, the place, or
 * the people, the tribe or the god the Bible calls by it, with the sentence or two
 * the dictionary opens with. Nothing for a word that isn't a name.
 */
import { everyone, lineOf, meant, sureOfPlace, type Named, type Said } from '@bible-cli/facts';
import { opening, type Dictionary } from '@bible-cli/dictionary';

export type { Said } from '@bible-cli/facts';
export interface Who {
  name: string;
  /** what tells them from others of the name: "Apostle, brother of John" */
  line: string | null;
  /** how the dictionary opens, when it says something by itself */
  short: string | null;
  /** its page: a person or a place, or an article of the dictionary */
  to: { at: 'named' | 'article'; id: string };
}

/**
 * Peoples, groups and gods, which aren't anybody or anywhere, by the article that
 * tells of each and the numbers of its Greek and Hebrew words. Picked by hand:
 * going by the English alone, Gog would be a man of Reuben.
 */
export const ARTICLES: ReadonlyArray<readonly [article: string, name: string, words: string]> = [
  ['PhilistiaPhilistines', 'Philistines', 'H6430 H6429'], ['Jew', 'Jews', 'H3064 H3062 G2453'], ['Samaritans', 'Samaritans', 'G4541'], ['CanaanCanaanite', 'Canaanites', 'H3669 H3667 G5478'], ['Hittites', 'Hittites', 'H2850'], ['Horites', 'Horites', 'H2752'],
  ['EgyptEgyptian', 'Egyptians', 'H4713 H4714 G0124'], ['AssyriaAssyrians', 'Assyrians', 'H0804'], ['ChaldeaChaldeans', 'Chaldeans', 'H3778 H3779 H3679 G5466'], ['MedesMediaMedian', 'Medes', 'H4074 H4075 H4076 H4077 G3370'], ['PersiaPersians', 'Persians', 'H6539 H6540 H6542 H6543'],
  ['Arameans', 'Arameans', 'H0761 H0758'], ['AmmonAmmonites', 'Ammonites', 'H5984 H5983'], ['MoabMoabites', 'Moabites', 'H4125 H4124'], ['EdomEdomites', 'Edomites', 'H0130 H0123'], ['MidianMidianite', 'Midianites', 'H4084 H4092 H4080'], ['AmalekAmalekites', 'Amalekites', 'H6003 H6002'],
  ['Ishmaelite', 'Ishmaelites', 'H3459'], ['Hagrite', 'Hagrites', 'H1905'], ['Cushite', 'Cushites', 'H3569'], ['ArabiaArabs', 'Arabs', 'H6163 G0690'], ['SidonPlaceSidonian', 'Sidonians', 'H6722'], ['ElamPlaceElamites', 'Elamites', 'H5962 G1639'], ['GeshurGeshurites', 'Geshurites', 'H1651'], ['GibeonGibeonites', 'Gibeonites', 'H1393'], ['AnakAnakimAnakites', 'Anakim', 'H6062'],
  ['KohathKohathites', 'Kohathites', 'H6956'], ['GershonGershonites', 'Gershonites', 'H1649'], ['KorahiteKorathite', 'Korahites', 'H7145'], ['LeviTribeof', 'Levites', 'H3881 G3019'], ['NazariteNazirite', 'Nazirites', 'H5139'],
  ['ReubenTribeof', 'Reubenites', 'H7206'], ['GadTribeof', 'Gadites', 'H1425'], ['DanTribeof', 'Danites', 'H1839'], ['BenjaminTribeof', 'Benjamites', 'H1145'], ['SimeonTribeof', 'Simeonites', 'H8099'], ['ManassehTribeof', 'Manassites', 'H4520'],
  ['Pharisees', 'Pharisees', 'G5330'], ['Sadducees', 'Sadducees', 'G4523'], ['Herodians', 'Herodians', 'G2265'], ['Epicureans', 'Epicureans', 'G1946'], ['StoicismStoics', 'Stoics', 'G4770'], ['Christian', 'Christians', 'G5546'], ['Nicolaitans', 'Nicolaitans', 'G3531'], ['Hellenists', 'Hellenists', 'G1675'], ['Zealot', 'Zealot', 'G2208 G2581'],
  ['Pharaoh', 'Pharaoh', 'H6547 G5328'], ['Caesarsthe', 'Caesar', 'G2541'], ['Candace', 'Candace', 'G2582'], ['Satan', 'Satan', 'H7854 G4567'], ['Beelzebul', 'Beelzebul', 'G0954'], ['Gabriel', 'Gabriel', 'H1403 G1043'], ['Apollyon', 'Apollyon', 'G0623'], ['Leviathan', 'Leviathan', 'H3882'], ['RahabMonster', 'Rahab', 'H7294'],
  ['BaalIdol', 'Baal', 'H1168A G0896'], ['BaalBerith', 'Baal-berith', 'H1170'], ['BaalPeor', 'Baal of Peor', 'H1187'], ['BaalZebub', 'Baal-zebub', 'H1176'], ['AsherahAsherimAsheroth', 'Asherah', 'H0842'], ['Ashtoreth', 'Ashtoreth', 'H6253'], ['Molech', 'Molech', 'H4432 G3434'], ['Milcom', 'Milcom', 'H4445'], ['Chemosh', 'Chemosh', 'H3645'], ['Dagon', 'Dagon', 'H1712'],
  ['Bel', 'Bel', 'H1078'], ['NeboDeity', 'Nebo', 'H5015B'], ['Marduk', 'Marduk', 'H4781'], ['Tammuz', 'Tammuz', 'H8542'], ['Nergal', 'Nergal', 'H5370'], ['Nisroch', 'Nisroch', 'H5268'], ['Artemis', 'Artemis', 'G0735'], ['Zeus', 'Zeus', 'G2203'], ['Hermes', 'Hermes', 'G2060'], ['Rephan', 'Rephan', 'G4481'],
];
/** The words of some English that are written like names. */
const NAMES = /\p{Lu}[\p{L}\p{M}’'-]*/gu;
const bare = (s: string) => s.replace(/[’']s?$/, '').toLowerCase();

const byWord = new Map(ARTICLES.flatMap(([article, name, words]) => words.split(' ').map((w) => [w, { article, name }] as const)));
const single = (s: string) => bare(s).replace(/s$/, '');
const byName = new Map(ARTICLES.map(([article, name]) => [single(name), { article, name }] as const));
const ISRAEL = new Set(['H3478', 'H3479', 'G2474', 'G2475']);
/** The people or the god a word names. "Sons of Benjamin" are the Benjamites, and it's only the English that says so. */
const groupOf = (said: Said) => byWord.get(said.strongs) ?? byWord.get(said.strongs.slice(0, 5)) ?? (said.eng.match(NAMES) ?? []).map((w) => byName.get(single(w))).find(Boolean);

const TRIBE: Record<string, string> = { Asher: 'AsherTribe' };
/** What else a tribe's name was the name of. */
const ALSO: Record<string, string> = { Judah: ' After Solomon, the southern kingdom had the name too.', Ephraim: ' The prophets call the northern kingdom that too.' };

/** As much of it as this asks for, so a page can ask whoever has it. */
type Asked = Pick<Dictionary, 'article' | 'about'>;

async function says(book: Asked | null, id: string): Promise<string | null> {
  const article = await book?.article(id).catch(() => null);
  return (article && opening(article.blocks, 300)) || null;
}

async function named(x: Named, book: Asked | null, eng = ''): Promise<Who> {
  const said = new Set((eng.match(NAMES) ?? []).map(bare));
  // you held "Simon", and the page is Peter's
  const other = x.name.split(' ').some((w) => said.has(bare(w))) ? undefined : x.also.find((n) => n.split(' ').every((w) => said.has(bare(w))));
  const unsure = x.what === 'place' && sureOfPlace(x) < 2 ? `Nobody ${sureOfPlace(x) ? 'is sure' : 'knows'} where` : null;
  const line = [other && `Also called ${other}`, lineOf(x, await everyone()), unsure].filter(Boolean).join('. ');
  return { name: x.name, line: line || null, short: (await book?.about(x.id).catch(() => null))?.short ?? null, to: { at: 'named', id: x.id } };
}

/** `book` is the dictionary, when it's here: without it a people or a god has no page. More than one comes back when the name could be any of them, or it's a tribe's and the man's it came from. */
export async function whoIs(said: Said, book: Asked | null): Promise<Who[]> {
  const { all, tribe } = await meant(said);
  if (tribe) {
    const man = all[0]!;
    const father = man.name === 'Ephraim' || man.name === 'Manasseh' ? 'Joseph' : 'Jacob';
    const id = TRIBE[man.name] ?? `${man.name}Tribeof`;
    const him = await named(man, book);
    return !book ? [him] : [{ name: `The tribe of ${man.name}`, line: `The people who came from ${man.name}, son of ${father}.${ALSO[man.name] ?? ''}`, short: await says(book, id), to: { at: 'article', id } }, him];
  }
  if (all.length) return Promise.all(all.map((x) => named(x, book, said.eng)));
  // a name is written like one. "Adversary" is the same Hebrew word as Satan
  if (!book || !/\p{Lu}/u.test(said.eng)) return [];
  const children = /\bIsraelite/.test(said.eng);
  if (children || ISRAEL.has(said.strongs.slice(0, 5))) {
    const id = children ? 'Israelite' : 'IsraelPerson';
    return [{ name: children ? 'Israelites' : 'Israel', line: 'The nation that came from Jacob, whom God named Israel.', short: await says(book, id), to: { at: 'article', id } }];
  }
  const group = groupOf(said);
  if (!group || (group.article === 'Satan' && !/satan/i.test(said.eng))) return [];
  return [{ name: group.name, line: null, short: await says(book, group.article), to: { at: 'article', id: group.article } }];
}
