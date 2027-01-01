/**
 * Something dug up that a passage has to do with, for the card a chat shows
 * (show_find). The list and the photos are packages/finds'. The photos are
 * copied to public/finds when the gateway starts (scripts/library.mjs), and the
 * words of the verses come from the Scripture tools, as they do everywhere else.
 */
import { SAID_MAX, type FindPage, type NamedLink, type Place } from '@bible-cli/api-schema';
import { byId, everyPlace, type Named } from '@bible-cli/facts';
import { findById, findsIn, findsNamed, FINDS, FINDS_CREDIT, inTime, licenseAt, metIn, photoLine, type Find } from '@bible-cli/finds';
import { passageName } from '@bible-cli/scripture/names';
import type { TranslationId } from '@bible-cli/scripture/packs';
import { tidyPassage, withoutTitle } from '@bible-cli/scripture/tidy';
import { lineOf } from './named.ts';
import { bad, lookUpPassage, words, type Lookup } from './report.ts';

export interface FindAsk {
  find: Find;
  /** the passage of it that was asked about comes first */
  first: number;
  /** others it could have been, or that the same passage has */
  also: Find[];
}

/** others a card has room for */
const ALSO = 5;
const EVERY = `These are here: ${inTime(FINDS).map((f) => f.name.replace(/^The /, '')).join(', ')}.`;

/** Which find was asked for, checked. A passage has its own, and a name beats the passage. */
export function finding(args: Record<string, unknown>, at: Place | null): FindAsk {
  const which = words(args.which, SAID_MAX, "'which'"), name = words(args.name, SAID_MAX, "'name'");
  if (!which && !name && !at) return bad(`Give 'name', e.g. "Pilate Stone", or 'ref', e.g. "John 18". ${EVERY}`);
  const here = at ? findsIn(at.start, at.end) : [];
  const all = which ? [findById(which)].filter((f) => !!f) : name ? findsNamed(name) : here;
  const [find] = all;
  if (!find) return bad(which ? `No find has the id “${which}”. ${EVERY}` : name ? `No find here is called “${name}”. ${EVERY}` : `Nothing here was found that has to do with ${at!.ref}. ${EVERY}`);
  const met = at ? metIn(find, at.start, at.end) : undefined;
  const first = met ? find.verses.findIndex(([a, z]) => a <= met && z >= met) : 0;
  return { find, first, also: [...new Set([...(which || !name ? here : []), ...all])].filter((f) => f !== find).slice(0, ALSO) };
}

const linkTo = async (x: Named): Promise<NamedLink> => ({ id: x.id, name: x.name, line: await lineOf(x), ref: passageName(x.verses[0]!) });

export async function findPage({ find: f, first, also }: FindAsk, translation: string, look: Lookup, home: string): Promise<FindPage> {
  const [people, places, verses] = await Promise.all([
    Promise.all(f.people.map((id) => byId(id))),
    everyPlace(),
    Promise.all([f.verses[first]!, ...f.verses.filter((_, i) => i !== first)].map(async ([start, end]) => {
      const [p] = await lookUpPassage(look, { start, end }, [translation]);
      const said = p?.verses ?? [], tidy = tidyPassage(said.map((v) => withoutTitle(translation as TranslationId, v.id, v.text)));
      return { ref: passageName(start, end), translation, verses: said.map((v, i) => ({ id: v.id, text: tidy[i]! })) };
    })),
  ]);
  const { shows, page, size: [wide, high] } = f.photo;
  return {
    kind: 'find', id: f.id, name: f.name, what: f.what, when: f.when, about: f.about, means: f.means, doubt: f.doubt ?? null, found: f.found, now: f.now, translation,
    photo: { src: `${home}/finds/${f.id}.webp`, shows, wide, high, by: photoLine(f), page, license: licenseAt(f) },
    verses,
    who: await Promise.all([...people, ...f.places.map((slug) => places.find((p) => p.slug === slug))].flatMap((x) => (x ? [linkTo(x)] : []))),
    also: also.map(({ id, name }) => ({ id, name })),
    wiki: f.read.wiki ?? null, article: f.read.article ?? null, source: FINDS_CREDIT,
  };
}

/** What the card says, for an agent that can't see it. */
export const findWords = (page: FindPage): string =>
  [
    `# ${page.name}: ${page.what}`,
    page.about, page.means,
    [`From: ${page.when}`, `Found: ${page.found}`, `Now: ${page.now}`, page.doubt ? `How sure we are: ${page.doubt}` : ''].filter(Boolean).join('\n'),
    `The photo: ${page.photo.shows}. ${page.photo.by}, ${page.photo.page}`,
    `Its passages (${page.translation}):\n${page.verses.map((p) => `- ${p.ref}: ${p.verses.map((v) => v.text).join(' ')}`).join('\n')}`,
    page.also.length ? `Others: ${page.also.map((f) => `${f.name} (which: "${f.id}")`).join(', ')}` : '',
    [page.article ? `More in the dictionary: bible_dictionary with article: "${page.article}"` : '', page.wiki ? `More at ${page.wiki}` : ''].filter(Boolean).join('\n'),
    page.source,
  ].filter(Boolean).join('\n\n');
