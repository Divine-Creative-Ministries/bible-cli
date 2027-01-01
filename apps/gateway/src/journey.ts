/**
 * The way somebody went, for the map a chat shows (show_journey). The stops are
 * packages/facts' own list, each with the verse that says they came there, and
 * the line between them is a scholar's. The words come from the Scripture tools,
 * as they do everywhere else.
 */
import { JOURNEY_IDS, SAID_MAX, type JourneyPage, type JourneyStopAt, type NamedLink, type Place } from '@bible-cli/api-schema';
import { byId, everyPlace, journeyById, JOURNEYS, journeysIn, mapOfWay, SOURCES, stopPlace, stopsLine, sureOfPlace, type Journey, type PlaceMap } from '@bible-cli/facts';
import { wayWords } from '@bible-cli/facts/time';
import { passageName, wayName } from '@bible-cli/scripture/names';
import type { TranslationId } from '@bible-cli/scripture/packs';
import { tidyQuote, withoutTitle } from '@bible-cli/scripture/tidy';
import { CREDIT } from '@bible-cli/study-notes';
import { lineOf } from './named.ts';
import { bad, lookUpPassage, oneOf, words, type Lookup } from './report.ts';

export interface JourneyAsk {
  journey: Journey;
  /** how much of it the passage tells, with its stops counted from 0 */
  here: { ref: string; stops: number[] } | null;
  /** the stop to open at, and null for wherever that is */
  stop: string | null;
  /** other journeys the passage is on */
  also: Journey[];
}

const EVERY = `These are here: ${JOURNEYS.map((j) => `${j.id} (${j.name}, ${wayName(j.start, j.end)})`).join(', ')}.`;

/** Which journey was asked for, checked. A passage finds its own, and with two on it the one it tells more of. */
export function journeying(args: Record<string, unknown>, at: Place | null): JourneyAsk {
  const which = args.journey === undefined || args.journey === '' ? null : args.journey;
  if (which !== null && !oneOf(JOURNEY_IDS, which)) return bad(`'journey' must be one of: ${JOURNEY_IDS.join(', ')}.`);
  if (!which && !at) return bad(`Give 'ref', e.g. "Acts 16", or 'journey'. ${EVERY}`);
  const stop = words(args.stop, SAID_MAX, "'stop'") ?? null;
  const named = which && journeyById(which);
  const told = at ? journeysIn(at.start, at.end).sort((a, b) => b.legs.length - a.legs.length) : [];
  const on = named ? told.find((o) => o.journey === named) : told[0];
  const journey = named || on?.journey;
  if (!journey) return bad(`${at!.ref} isn't on any of the journeys. ${EVERY}`);
  if (at && !on) return bad(`${at.ref} isn't part of ${journey.name}, which is told in ${wayName(journey.start, journey.end)}. Leave 'ref' out to show all of it.`);
  // where a passage takes it up is the first place it says they went to
  const stops = on ? on.stops.filter((i) => i >= (on.legs[0] ?? 0)) : [];
  return { journey, here: on ? { ref: at!.ref, stops: stops.length ? stops : on.stops } : null, stop, also: told.filter((o) => o.journey !== journey).map((o) => o.journey) };
}

/** "the Red Sea" and "Red Sea" are one place, and so are "Mt. Sinai" and "Mount Sinai". */
const plain = (s: string) => s.toLowerCase().replace(/^the /, '').replace(/^mt\.? /, 'mount ').replace(/[’'-]/g, ' ').trim();
/** Where on it a stop is. With the name of one they came to twice, it's the time the passage tells of. */
function stopNamed(said: string, stops: ReadonlyArray<{ name: string; all: string[] }>, here: readonly number[]): number {
  const n = /^\d+$/.test(said) ? Number(said) - 1 : NaN;
  if (n >= 0 && n < stops.length) return n;
  const found = stops.flatMap((s, i) => (s.all.some((a) => plain(a) === plain(said)) ? [i] : []));
  return found.find((i) => here.includes(i)) ?? found[0] ?? bad(`“${said}” isn't a stop on this journey. Its stops: ${stops.map((s, i) => `${i + 1}. ${s.name}`).join(', ')}.`);
}

export async function journeyPage({ journey, here, stop, also }: JourneyAsk, translation: string, look: Lookup): Promise<JourneyPage> {
  const [places, who] = await Promise.all([everyPlace(), Promise.all(journey.who.map((id) => byId(id)))]);
  const all = journey.stops.map((_, i) => stopPlace(journey, i, places));
  const at = stop ? stopNamed(stop, all.map((s) => ({ name: s.name, all: [s.name, s.it.name, s.stands.name, ...s.it.also] })), here?.stops ?? []) : (here?.stops[0] ?? 0);
  const text = new Map<number, string>();
  await Promise.all([...new Set(journey.stops.map((s) => s.verse))].map(async (v) => {
    const [p] = await lookUpPassage(look, { start: v, end: v }, [translation]);
    const [row] = p?.verses ?? [];
    if (row) text.set(v, tidyQuote(withoutTitle(translation as TranslationId, v, row.text)));
  }));
  return {
    kind: 'journey', id: journey.id, name: journey.name, ref: wayName(journey.start, journey.end), when: wayWords(journey), translation, at, here,
    stops: all.map(({ it, stands, name }, i): JourneyStopAt => {
      const { verse } = journey.stops[i]!;
      return { name, which: it.id, ...(stands !== it ? { stands: stands.name } : sureOfPlace(it) < 2 ? { unsure: true as const } : {}), ref: passageName(verse), start: verse, text: text.get(verse) ?? '' };
    }),
    who: await Promise.all(who.flatMap((x) => (x ? [x] : [])).map(async (x): Promise<NamedLink> => ({ id: x.id, name: x.name, line: await lineOf(x), ref: passageName(x.verses[0]!) }))),
    also: also.map(({ id, name }) => ({ id, name })), more: journey.more ?? null,
    source: `${SOURCES.route} ${SOURCES.map} ${SOURCES.place} The years are read from the study notes. ${CREDIT}`,
  };
}

/** The map that goes beside it. A passage opens on its own part of the way, and a journey by itself on all of it. */
export async function wayFor(page: JourneyPage): Promise<PlaceMap> {
  const [first] = page.here?.stops ?? [];
  // with where they set out from for the first of them
  const map = await mapOfWay(journeyById(page.id)!, first === undefined ? [page.at] : [...(first ? [first - 1] : []), ...page.here!.stops]);
  return page.here ? { ...map, start: 0 } : map;
}

/** What the card says, for an agent that can't see it. The verses are there for the part it was asked about, and the stop it opens at. */
export function journeyWords(page: JourneyPage): string {
  const journey = journeyById(page.id)!;
  const said = new Set(page.here?.stops ?? []).add(page.at);
  return [
    `# ${page.name}: ${page.ref}, ${page.when[0]!.toLowerCase()}${page.when.slice(1)} (${page.translation})`,
    page.here ? `${page.here.ref} has ${lower(stopsLine({ journey, stops: page.here.stops, legs: [] }))}.` : '',
    `Who went: ${page.who.map((w) => w.name).join(', ')}`,
    `Its stops. The card opens at number ${page.at + 1}.\n${page.stops.map((s, i) => `${i + 1}. ${s.name}${s.stands ? ` (most likely ${s.stands})` : s.unsure ? ' (nobody is sure where)' : ''}, ${s.ref}${said.has(i) && s.text ? `: ${s.text}` : ''}`).join('\n')}`,
    page.more ?? '',
    page.also.length ? `${page.here!.ref} is also on ${page.also.map((j) => `${j.name} (journey: "${j.id}")`).join(' and ')}.` : '',
    page.source,
  ].filter(Boolean).join('\n\n');
}
const lower = (s: string) => `${s[0]!.toLowerCase()}${s.slice(1)}`;
