/**
 * Someone or somewhere the Bible names, for a card or a page in a chat
 * (show_person_or_place). Who they were and where it was come from
 * packages/facts, which is scholars' data with a verse for everything it says,
 * and the paragraph about them from packages/dictionary.
 * The words of the verses come from the Scripture tools, like everywhere else.
 */
import { SAID_MAX, type NamedLink, type NamedPage, type PersonFacts, type Place, type PlaceFacts } from '@bible-cli/api-schema';
import { alsoAPeople, alsoOf, byId, called, everyone, everyPlace, familyOf, howSure, journeysOf, lineOf as lineIn, mapOf, nearly, personLine, pinned, placeLine, sameAs, SOURCES, spotLine, stopsAt, sureOfPlace, todayOf, wayOf, type Named, type PlaceMap } from '@bible-cli/facts';
import { lineIn as lineToJesusIn, slim, treeOf, type Drawn, type Tree } from '@bible-cli/facts/family';
import { whenWas, whenWords } from '@bible-cli/facts/time';
import { findsAt, findsOf } from '@bible-cli/finds';
import { CREDIT, NAME, type Dictionary } from '@bible-cli/dictionary';
import { passageName } from '@bible-cli/scripture/names';
import type { PageSources } from './pages.ts';
import { bad, words } from './report.ts';
import { bookOf, inBook, most, titled, verseAt } from './uses.ts';

export interface NamedAsk {
  name: string | null;
  which: string | null;
}
/** Who was asked for, checked. */
export function naming(args: Record<string, unknown>): NamedAsk {
  const [name, which] = [words(args.name, SAID_MAX, "'name'"), words(args.which, SAID_MAX, "'which'")];
  if (!name && !which) return bad(`'name' needs a person, a people or a place, e.g. "Barnabas" or "Mount Sinai".`);
  return { name: name || null, which: which || null };
}

/** others of the name a card can turn to */
const OTHERS = 30;
/** and how many an agent gets to pick from when nobody has the name it gave */
const NEARLY = 8;

export const lineOf = async (x: Named): Promise<string | null> => lineIn(x, await everyone());
/** What the dictionary says about them. One that can't be read takes nothing else with it. */
export async function aboutIn(book: Dictionary, id: string) {
  try {
    return await book.about(id);
  } catch (err) {
    console.error('the dictionary couldn’t be read', err);
    return null;
  }
}
const linkTo = async (x: Named): Promise<NamedLink> => ({ id: x.id, name: x.name, line: await lineOf(x), ref: passageName(x.verses[0]!) });
/** "Mary, sister of Martha (first in Luke 10:39), which: Mary@Luk.10.39" */
export const linkLine = (l: NamedLink) => `${l.name}${l.line ? `, ${l.line[0]!.toLowerCase()}${l.line.slice(1)}` : ''} (first in ${l.ref}), which: "${l.id}"`;

/** The one it is, and the others it might have been. */
export async function whoIs({ name, which }: NamedAsk, at: Place | null): Promise<[Named, ...Named[]]> {
  if (which) {
    const x = await byId(which);
    if (!x) return bad(`'which' "${which}" isn't anyone or anywhere here. Give 'name' instead.`);
    const same = await called(name ?? x.name, at);
    return [x, ...same.filter((s) => s.id !== x.id)];
  }
  const [first, ...rest] = await called(name!, at);
  if (first) return [first, ...rest];
  const near = await Promise.all((await nearly(name!)).slice(0, NEARLY).map(linkTo));
  return bad(`Nobody and nowhere here goes by “${name}”.${near.length ? ` It could be one of these:\n${near.map((l) => `- ${linkLine(l)}`).join('\n')}` : ''}\nThis has the people, peoples and places the Bible names, and not God, angels, or groups like the Pharisees. show_everywhere finds every verse that says a word.`);
}

async function personFacts(x: Extract<Named, { what: 'person' }>): Promise<PersonFacts> {
  const all = await everyone();
  const family = familyOf(x).map(({ title, ties }) => ({
    title, who: ties.map((t): NamedLink => ({ id: all[t.who]!.id, name: all[t.who]!.name, line: null, ref: passageName(t.verse), ...(t.maybe ? { maybe: true as const } : {}) })),
  }));
  // the line has it already when there was nothing else to say, and Judah is his own
  const years = whenWas(x.id);
  const when = years && (whenWords(years) ?? `Lived ${years.to - years.from} years`);
  return { what: x.sex === 'people' ? 'people' : 'person', ...(when ? { when } : {}), tribe: x.tribe === x.name || personLine(x, all)?.includes(' tribe of ') ? null : x.tribe, note: alsoAPeople(x), family };
}
async function placeFacts(x: Extract<Named, { what: 'place' }>): Promise<PlaceFacts> {
  const same = sameAs(x, await everyPlace());
  const spots = x.says ? [] : pinned(x);
  return { what: 'place', sure: sureOfPlace(x), how: howSure(x), today: todayOf(x), way: wayOf(x), same: same && (await linkTo(same)), spots: spots.length > 1 || sureOfPlace(x) < 2 ? spots.map(spotLine) : [] };
}

/** The journeys they were on, or the ones that stopped there. */
function journeysFor(x: Named): NamedPage['journeys'] {
  const all = x.what === 'place' ? stopsAt(x.slug).map(({ journey: { id, name }, stop }) => ({ id, name, stop: stop + 1 })) : journeysOf(x.id).map(({ id, name }) => ({ id, name }));
  return all.length ? all : undefined;
}

/** What to underline in a verse: the whole name, the other ones, and then the first word of a long one. */
const namesOf = (x: Named) => [...new Set([x.name, ...x.also, ...(x.what === 'person' ? x.finds : []), ...(x.what === 'person' ? [x.name.split(' ')[0]!] : [x.name.replace(/^(?:Mount|Sea of|Valley of|Plains of|Wilderness of) /, '')])])].sort((a, b) => b.length - a.length);

export async function namedPage(ask: NamedAsk, at: Place | null, translation: string, from: Pick<PageSources, 'look' | 'chapters' | 'book'>): Promise<NamedPage> {
  const [x, ...others] = await whoIs(ask, at);
  const about = await aboutIn(from.book, x.id);
  const books = new Array<number>(66).fill(0);
  for (const v of x.verses) books[bookOf(v) - 1]!++;
  const near = at ? bookOf(at.start) : 0;
  const book = books[near - 1] ? near : most(books);
  const there = new Map(x.verses.filter((v) => bookOf(v) === book).map((v) => [v, new Set<string>()]));
  const uses = await inBook(book, there, verseAt(at, book), false, translation, from);
  const names = namesOf(x);
  const journeys = journeysFor(x);
  const finds = (x.what === 'place' ? findsAt(x.slug) : findsOf(x.id)).map(({ id, name }) => ({ id, name }));
  const said = new RegExp(`(?<!\\p{L})(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?!\\p{L})`, 'gu');
  return {
    kind: 'named', id: x.id, name: x.name, translation, total: x.verses.length, books,
    line: x.what === 'person' ? await lineOf(x) : placeLine(x),
    also: alsoOf(x),
    about: about && { from: NAME, article: about.article.id, short: about.short, long: about.long },
    facts: x.what === 'person' ? await personFacts(x) : await placeFacts(x),
    ...(journeys ? { journeys } : {}), ...(finds.length ? { finds } : {}),
    // a translation leaves a verse out here and there
    uses: titled({ ...uses, verses: uses.verses.filter((u) => u.text).map((u) => ({ ...u, forms: [...new Set(u.text.match(said) ?? [])] })) }, translation),
    others: await Promise.all(others.slice(0, OTHERS).map(linkTo)),
    source: [x.what === 'place' && !x.says && (x.spots.length || x.shape) ? `${SOURCES.place} ${SOURCES.map}` : SOURCES[x.what], about ? CREDIT : ''].filter(Boolean).join(' '),
  };
}

/** The map that goes beside the page of a place. */
export async function mapFor(page: NamedPage, at: Place | null): Promise<PlaceMap | null> {
  const x = page.facts.what === 'place' ? await byId(page.id) : null;
  return x?.what === 'place' ? mapOf(x, at?.start) : null;
}

/** The family that goes beside the page of a person, with who of them is in the line to Jesus. */
export interface FamilyBeside {
  tree: Tree<Drawn>;
  line: string[];
}
export async function familyFor(page: NamedPage): Promise<FamilyBeside | null> {
  const [x, all] = page.facts.what === 'person' ? await Promise.all([byId(page.id), everyone()]) : [null, []];
  const tree = x?.what === 'person' ? treeOf(x, all) : null;
  return tree && { tree: slim(tree), line: lineToJesusIn(tree, all) };
}

/** What the card says, for an agent that can't see it. */
export function namedWords(page: NamedPage): string {
  const { facts: f, uses } = page;
  const kin = f.what === 'place' ? [] : f.family.map((g) => `${g.title}: ${g.who.map((w) => `${w.maybe ? 'perhaps ' : ''}${w.name} (${w.ref})`).join(', ')}`);
  const known = f.what === 'place'
    ? [`How sure: ${f.how}`, f.spots.length ? `On the map: ${f.spots.length > 1 ? f.spots.map((s, i) => `${i + 1}. ${s}`).join('; ') : f.spots[0]}` : '', f.today ? `Today: ${f.today}` : '', f.way ? `From Jerusalem: ${f.way}` : '', f.same ? `${f.sure === 3 ? 'Another' : 'Likely another'} name for ${f.same.name}` : '']
    : [f.when ? `When: ${f.when} (show_timeline has everybody who was there)` : '', f.tribe ? `Tribe: ${f.tribe}` : '', ...kin, f.note ?? ''];
  return [
    `# ${page.name}${page.line ? `: ${page.line}` : ''}`,
    [page.also.length ? `Also called ${page.also.join(', ')}` : '', ...known, page.journeys ? `Journeys: ${page.journeys.map((j) => `${j.name}${j.stop ? `, stop ${j.stop}` : ''}`).join('; ')} (show_journey has the map: ${page.journeys.map((j) => `journey: "${j.id}"`).join(', ')})` : '', page.finds ? `Finds: ${page.finds.map((f) => `${f.name} (${f.id})`).join(', ')} (show_find has the photos, with which: the id)` : ''].filter(Boolean).join('\n'),
    page.about ? `From the ${page.about.from} (bible_dictionary with article: "${page.about.article}" has the rest):\n> ${page.about.long}` : '',
    `Named in ${page.total.toLocaleString('en-US')} ${page.total === 1 ? 'verse' : 'verses'}. The verses here:\n${uses?.verses.slice(0, 10).map((u) => `- ${u.ref}: ${u.text}`).join('\n')}`,
    page.others.length ? `Others of the same name. If you meant one of them, ask again with which:\n${page.others.slice(0, NEARLY).map((l) => `- ${linkLine(l)}`).join('\n')}` : '',
    page.source,
  ].filter(Boolean).join('\n\n');
}
