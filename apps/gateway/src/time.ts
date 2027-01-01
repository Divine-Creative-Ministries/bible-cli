/**
 * When something was, for the timeline a chat shows (show_timeline). The dates
 * are packages/facts' own list, and every one of them has where it was read.
 * The page is only the years: where it all stands is worked out where it's
 * drawn, so a line can be moved along it without asking here again.
 */
import type { Place, TimePage, TimeYears } from '@bible-cli/api-schema';
import type { Dictionary } from '@bible-cli/dictionary';
import { NAME as DICTIONARY } from '@bible-cli/dictionary';
import type { Named } from '@bible-cli/facts';
import { ABOUT_DATES, chartIn, everyIn, lineWords, restOf, stageOf, SURE, whenOf, whenWas, whenWords, whoIn, yearWords, type Seen, type When } from '@bible-cli/facts/time';
import { chapterName, passageName } from '@bible-cli/scripture/names';
import { NAME as NOTES } from '@bible-cli/study-notes';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { naming, whoIs, type NamedAsk } from './named.ts';
import { bad, words } from './report.ts';

/** Both of them, as their license asks. */
const CREDIT = `Adapted from ${NOTES} and ${DICTIONARY}. The original works by Tyndale House Publishers are available for free at http://www.tyndaleopenresources.com.`;

export interface TimeAsk {
  naming: NamedAsk | null;
  /** below 0 for BC */
  year: number | null;
}

const YEAR = /^(?:(AD|CE) ?)?(\d{1,4}) ?(BCE?|AD|CE)?$/;
function yearOf(said: string): number {
  const m = YEAR.exec(said.toUpperCase().replace(/\./g, '').replace(/^(?:ABOUT|AROUND|CIRCA|CA?) /, '').trim());
  const era = m?.[1] ?? m?.[3];
  if (!m || !era || Number(m[2]) === 0) return bad(`'year' needs a year and whether it's BC or AD, e.g. "701 BC" or "AD 49".`);
  return era.startsWith('B') ? -Number(m[2]) : Number(m[2]);
}
/** What time was asked for, checked. `at` is the passage, when there was one. */
export function timing(args: Record<string, unknown>, at: Place | null): TimeAsk {
  const year = words(args.year, 20, "'year'");
  const who = args.name || args.which ? naming(args) : null;
  if (!who && !at && !year) return bad(`Give one of these: 'ref', e.g. "Isaiah 7", 'name', e.g. "Hezekiah", or 'year', e.g. "701 BC".`);
  return { naming: who, year: year ? yearOf(year) : null };
}

const chapterOf = (v: number) => [Math.floor(v / 1e6), Math.floor(v / 1000) % 1000] as const;

/** Whose or which time it is. */
async function what({ naming: who, year }: TimeAsk, at: Place | null): Promise<{ of: string; when: When; about?: Named; chapter?: number; why?: string }> {
  if (who) {
    const [x] = await whoIs(who, at);
    if (x.what === 'place') return bad(`${x.name} is a place, and a timeline is of a person or a passage. show_person_or_place has where it is, and 'ref' takes a passage that happened there.`);
    const own = whenWas(x.id);
    if (own) return { of: x.name, when: own, about: x };
    // the time of the first chapter with a date that has them in it
    const first = x.verses.find((v) => whenOf(...chapterOf(v)));
    if (first === undefined) return bad(`Nobody can say when ${x.name} lived, and none of the chapters that name them has a date.`);
    const chapter = chapterName(...chapterOf(first));
    return { of: x.name, when: whenOf(...chapterOf(first))!, about: x, why: `Nobody knows ${x.name}’s own years. These are the ones of ${chapter}.` };
  }
  if (at) {
    const when = whenOf(...chapterOf(at.start));
    return when ? { of: chapterName(...chapterOf(at.start)), when, chapter: Math.floor(at.start / 1000) } : bad(`Nobody can say when ${chapterName(...chapterOf(at.start))} is from closely enough for a timeline. Say so, and if somebody in it can be dated, ask with 'name'.`);
  }
  const chart = chartIn(year!);
  if (!chart) return bad(`The timelines by year go from 1060 to 400 BC and from 8 BC to AD 100, and ${yearWords(year!)} isn't on them. For anything before the kings, ask with 'ref' or 'name', e.g. "Exodus 14" or "Abraham".`);
  return { of: yearWords(year!), when: { chart, from: year!, to: year!, seen: [] } };
}

/** "the study note on Isaiah 7:14" */
async function readAt(s: Seen, book: Dictionary): Promise<string> {
  if ('verse' in s) return `counted from ${passageName(s.verse)}`;
  if ('note' in s) return `the study note on ${passageName(s.note)}`;
  const [kind, id] = s.page.toString().split(' ') as [string, string];
  if (kind === 'book') return `the introduction to ${byBookNum.get(Number(id))!.name} in the study notes`;
  return `the dictionary’s article “${(await book.article(id).catch(() => null))?.title ?? 'Chronology of the Bible'}”`;
}

export async function timePage(ask: TimeAsk, at: Place | null, from: { book: Dictionary }): Promise<TimePage> {
  const { of, when, about, chapter, why } = await what(ask, at);
  const { seen, ...own } = when;
  const years: TimeYears = { ...own };
  if (ask.year !== null && (ask.naming || at)) {
    if (chartIn(ask.year) !== years.chart) return bad(`${yearWords(ask.year)} isn't on the timeline of ${of}. Leave 'year' out, or ask for it by itself.`);
    years.at = ask.year;
  }
  const read = [...new Set(await Promise.all(seen.slice(0, 3).map((s) => readAt(s, from.book))))];
  return { kind: 'time', of, years, about: about?.id ?? null, chapter: chapter ?? null, why: why ?? null, source: `${read.length ? `These years: ${read.join('; ')}. ` : ''}${CREDIT}` };
}

/** What the card says, for an agent that can't see it: everybody of those years, and who the line stands on. */
export function timeWords(page: TimePage): string {
  const { years: w, of } = page;
  const said = whenWords(w);
  const stage = stageOf(w);
  const at = restOf(w);
  const [from, to] = w.or ? [w.from, w.or] : [w.from, w.to];
  const list = (groups: Array<{ title: string; all: string[] }>) => groups.map((g) => `- ${g.title}: ${g.all.join(', ')}`).join('\n');
  const line = whoIn(w.chart, at).map((g) => ({ title: g.title, all: g.all.map((o) => `${o.maybe ? 'perhaps ' : ''}${o.book ? byBookNum.get(o.book)!.name : o.name}${o.age === undefined ? '' : `, ${o.age} years old`}`) }));
  return [
    `# ${of}${said ? `: ${said[0]!.toLowerCase()}${said.slice(1)}` : w.chart === 'exodus' || page.why ? '' : `: ${w.chart === 'fathers' ? `${from}–${to} years after Abraham’s birth` : `${from}–${to} years from Adam`}`}`,
    page.why ?? '',
    stage ? `${stage.name}. If the Exodus was early: ${stage.early}. If it was late: ${stage.late}.` : '',
    from !== to && !w.or && w.chart !== 'exodus' ? `Everybody at some time in those years:\n${list(everyIn(w.chart, from, to))}` : '',
    w.chart === 'exodus' ? '' : `The line on the card opens at ${lineWords(w.chart, at)}, and crosses:\n${list(from === to ? everyIn(w.chart, at, at) : line)}`,
    w.more ?? '',
    `How sure: ${SURE[w.chart]} bible_dictionary with article: "${ABOUT_DATES[w.chart]}" has how they're worked out.`,
    page.source,
  ].filter(Boolean).join('\n\n');
}
