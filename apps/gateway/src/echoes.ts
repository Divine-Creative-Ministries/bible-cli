/**
 * Where else in the Bible a chapter's words are heard, for the card a chat shows
 * (show_echoes). Which passages those are comes from packages/study-notes, where
 * two sources have to agree on each. The words come from the Scripture tools, as
 * they do everywhere else, and what both have in them is picked out here.
 */
import type { EchoesPage, EchoHeard, Place } from '@bible-cli/api-schema';
import { clearest, heardIn, type Heard } from '@bible-cli/scripture/heard';
import { chapterName, passageName } from '@bible-cli/scripture/names';
import type { TranslationId } from '@bible-cli/scripture/packs';
import { tidyQuote, withoutTitle } from '@bible-cli/scripture/tidy';
import { CREDIT, ECHO_CREDIT, type StudyNotes } from '@bible-cli/study-notes';
import { bad, lookUpPassage, type Lookup } from './report.ts';

export async function echoesPage(at: Place, translation: string, from: { look: Lookup; notes: StudyNotes }): Promise<EchoesPage> {
  const [book, chapter] = [Math.floor(at.start / 1e6), Math.floor(at.start / 1000) % 1000];
  const whole = chapterName(book, chapter);
  const found = await from.notes.echoes(book * 1000 + chapter);
  const all = found.filter((e) => e.here >= at.start && e.here <= at.end);
  if (!all.length) {
    return bad(found.length
      ? `Nothing is known to echo ${at.ref} itself. In that chapter it's ${[...new Set(found.map((e) => e.here))].sort((a, b) => a - b).map((v) => passageName(v)).join('; ')}. Ask with "${whole}" to show those.`
      : `There are no echoes of ${whole} that two sources agree on. cross_references finds verses that go with one of its verses, and show_connections shows them.`);
  }
  const text = new Map<number, string>();
  await Promise.all([...new Set(all.flatMap((e) => [e.here, e.there]))].map(async (v) => {
    const [p] = await lookUpPassage(from.look, { start: v, end: v }, [translation]);
    const [row] = p?.verses ?? [];
    if (row) text.set(v, tidyQuote(withoutTitle(translation as TranslationId, v, row.text)));
  }));
  const heard: Heard[] = [];
  const verses = [...new Set(all.map((e) => e.here))].sort((a, b) => a - b).map((here) => {
    const words = text.get(here) ?? '';
    const mine = all.filter((e) => e.here === here).map((e): Heard => ({ ...e, words: heardIn(words, text.get(e.there) ?? '') }));
    heard.push(...mine);
    return { ref: passageName(here), start: here, text: words, heard: mine.map((e): EchoHeard => ({ ref: passageName(e.there), start: e.there, end: e.there, words: e.words })) };
  });
  return { kind: 'echoes', ref: at.end - at.start > 200 || at.ref === whole ? whole : at.ref, book, chapter, translation, verses, lit: clearest(heard), source: `${ECHO_CREDIT} ${CREDIT}` };
}

/** What the card says, for an agent that can't see it. */
export const echoesWords = (page: EchoesPage): string =>
  [
    `# Where else ${page.ref} is heard (${page.translation})`,
    ...page.verses.map((v) => `${v.ref}: ${v.text}\n${v.heard.map((e) => {
      const both = [...new Set(e.words.filter((w) => w.both).map((w) => w.s))];
      return `- ${e.ref}: ${e.words.map((w) => w.s).join('')}${both.length ? ` (both have: ${both.join(', ')})` : ''}`;
    }).join('\n')}`),
    page.source,
  ].join('\n\n');
