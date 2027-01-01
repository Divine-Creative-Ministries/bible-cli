/**
 * The Tyndale Open Study Notes (packages/study-notes) for agents: study_bible
 * reads what they say on a passage, the introduction to a book, or one of their
 * essays. On a passage it has the translators' own notes too (packages/footnotes).
 * The app shows the same words under "Around this passage".
 *
 * The study notes on a passage wait until the agent has said what it saw there
 * itself. Whoever reads the notes first mostly finds what the notes found, and
 * the point of all this is a reader who starts from the text. Somebody who asks
 * for the notes gets them, and the translators' notes, which are about the words
 * and not what they mean, never wait.
 */
import { byBookNum, parseRef, RefError, type ParsedRef } from '@divine-creative-ministries/bible-core';
import { partOf, type Block } from '@bible-cli/dictionary';
import { footnotes, lettersIn, VERSIONS, type Version } from '@bible-cli/footnotes';
import { passageName } from '@bible-cli/scripture/names';
import { CREDIT, NAME, pieces, studyNotes, WORDING, type Block as MarkedBlock, type EssayName, type StudyNotes } from '@bible-cli/study-notes';
import type { Env } from './env.ts';
import { library, partLine } from './library.ts';
import { bad, words } from './report.ts';

/** Four of the 66 books stay at hand. */
const files = library('study-notes', 'book-', 4);
/** These are small, and a book of one version is a file. */
const theirs = library('footnotes', 'book-', 8);

export interface StudyBibleAsk {
  passage: { ref: ParsedRef; said: string } | null;
  book: { num: number; name: string } | null;
  essay: string | null;
  /** whose own notes come with a passage */
  translation: Version;
  part: number;
  /** what the agent saw in the passage before it asked */
  saw: string | null;
  /** the notes can come: it has looked for itself, or the user asked for them, or they've begun */
  open: boolean;
}
/** The notes, for one request. */
export const notesIn = (env: Env): StudyNotes => studyNotes(files(env));
const ASK_MAX = 80;
const SAW_MAX = 2000;
/** Less than this is "I read it", and not something anyone saw. */
const SAW_LEAST = 60;
const inBible = (said: string): ParsedRef => {
  try {
    return parseRef(said);
  } catch (err) {
    if (err instanceof RefError) return bad(err.message);
    throw err;
  }
};
export function studyBibleAsk(args: Record<string, unknown>): StudyBibleAsk {
  const [passage, book, essay] = (['passage', 'book', 'essay'] as const).map((k) => words(args[k], ASK_MAX, `'${k}'`)) as Array<string | undefined>;
  const part = args.part ?? 1;
  if (!Number.isInteger(part) || (part as number) < 1) return bad(`'part' is a number from 1.`);
  const translation = (args.translation ?? 'BSB') as Version;
  if (!Object.hasOwn(VERSIONS, translation)) return bad(`'translation' is one of ${Object.keys(VERSIONS).join(', ')}.`);
  const saw = words(args.what_you_see, SAW_MAX, `'what_you_see'`) ?? null;
  if (args.asked_for_notes !== undefined && typeof args.asked_for_notes !== 'boolean') return bad(`'asked_for_notes' is true or false.`);
  const open = saw !== null || args.asked_for_notes === true || (part as number) > 1;
  const ask: StudyBibleAsk = { passage: null, book: null, essay: null, translation, part: part as number, saw, open };
  if (essay) return { ...ask, essay };
  if (!passage && !book) return bad(`Give one of these: 'passage', e.g. "John 4:7-15" or "John 4", 'book', e.g. "John", or 'essay', e.g. "Living Water".`);
  const said = (passage ?? book)!;
  const ref = inBible(said);
  // every verse of a long book is more than anyone asked for, and what it's about is in its introduction
  if (passage && (ref.kind !== 'book' || ref.book.chapters === 1)) {
    if (saw && (saw.length < SAW_LEAST || !/\d/.test(saw))) return bad(`'what_you_see' is what you saw in ${said} yourself, in a few sentences with their verses: what’s said twice, what changes, what’s odd, what you can’t explain.`);
    return { ...ask, passage: { ref, said } };
  }
  return { ...ask, book: { num: ref.book.bookNum, name: ref.book.name } };
}

/** The notes' marks for whoever reads them as text: the verse's own words are bold, and what leads somewhere says how to get there. */
const said = (marked: string): string =>
  pieces(marked)
    .map((p) => {
      if (p.t === 'said') return `**${p.s}**`;
      if (p.t === 'italic') return `_${p.s}_`;
      if (p.t === 'essay') return `${p.s} (essay: "${p.id}")`;
      if (p.t === 'book') return `${p.s} (book: "${byBookNum.get(p.book)!.name}")`;
      return p.s;
    })
    .join('');
const read = (blocks: readonly MarkedBlock[]): Block[] => blocks.map(([how, marked]) => [how, said(marked)]);
const written = (blocks: readonly Block[]): string => blocks.map(([how, text]) => (typeof how === 'number' ? `${'#'.repeat(how + 1)} ${text}` : how === 'q' ? `> ${text}` : how === 'l' ? `- ${text}` : text)).join('\n\n').replace(/^(- .*)\n\n(?=- )/gm, '$1\n');
const listed = (essays: readonly EssayName[]) => essays.map((e) => `- ${e.title}, ${e.kind === 'theme' ? 'a theme' : 'a person'} in ${byBookNum.get(e.book)!.name} (essay: "${e.id}")`).join('\n');

/** The page, a part of it at a time. */
function page(title: string, opens: string[], blocks: Block[], { part }: StudyBibleAsk, again: string, after: string[]): string {
  const at = partOf({ id: '', title, blocks }, part);
  return [`# ${title}`, ...(at.part === 1 ? opens : []), written(at.blocks), '---', partLine(at.part, at.parts, again), ...after, `${CREDIT} ${WORDING}`].filter(Boolean).join('\n\n');
}

async function onPassage(notes: StudyNotes, env: Env, { ref, said: asked }: NonNullable<StudyBibleAsk['passage']>, ask: StudyBibleAsk): Promise<string> {
  const { book, start, end, kind } = ref;
  // on a verse or two, the note on just that comes before the one on the story it's in
  const [{ notes: found, themes, people }, own] = await Promise.all([notes.around(ref, end - start < 3), footnotes(theirs(env)).on(ask.translation, { start, end })]);
  const name = kind === 'book' ? book.name : passageName(start, end);
  const intro = `The introduction to ${book.name}: ask with book: "${book.name}".`;
  const essays = [...themes, ...people];
  const wider = kind === 'chapter' || kind === 'book' ? '' : ` All of the chapter's: ask with passage: "${book.name} ${Math.floor(start / 1000) % 1000}".`;
  if (!found.length && !own.length && !essays.length) return bad(`The ${NAME} have nothing on ${name}.${wider} ${intro}`);
  const letters = lettersIn(own).join(' ');
  const waiting = !ask.open && found.length + essays.length > 0;
  const blocks: Block[] = [
    ...(own.length ? [[1, `The translators’ own notes in the ${VERSIONS[ask.translation]}`] as Block] : []),
    ...own.map(({ version, verse, on, words }): Block => ['l', `${passageName(verse)}${on ? `, on “${on}”` : ''}${version === ask.translation ? '' : `, in the ${VERSIONS[version]}`}: ${said(words)}`]),
    ...(letters ? [['p', letters] as Block] : []),
  ];
  if (waiting) {
    const chapter = kind === 'book' ? book.name : `${book.name} ${Math.floor(start / 1000) % 1000}`;
    const how = `There are study notes on ${name} too, and they wait until you’ve looked for yourself. Read ${chapter} with the Scripture tools. Then ask again with the same passage and what_you_see: a few sentences on what you saw, with their verses. If the user asked for the study notes themselves, ask again with asked_for_notes: true.`;
    const at = partOf({ id: '', title: name, blocks }, 1);
    return [`# ${name}`, written(at.blocks), at.parts > 1 ? 'There are more of these: ask about fewer verses.' : '', '---', how].filter(Boolean).join('\n\n');
  }
  blocks.push(
    ...(own.length && found.length ? [[1, 'The study notes'] as Block] : []),
    ...found.flatMap((n): Block[] => [[2, n.on], ...n.points.map((p): Block => [n.points.length > 1 ? 'l' : 'p', said(p)])]),
  );
  const opens = ask.saw ? [`What you saw first: ${ask.saw.replace(/\s+/g, ' ')}`] : [];
  const compare = 'These are one group of scholars’ reading, and not what your answer stands on. Where they saw something you didn’t, go back to the verse. If it’s there, show it from the verse, and if it isn’t, leave it out. Where you saw something they don’t mention, test it against the text, and don’t drop it because it isn’t here.';
  return page(`Study notes on ${name}`, opens, blocks, ask, `passage: "${asked}"${ask.translation === 'BSB' ? '' : `, translation: "${ask.translation}"`}`, [compare, essays.length ? `Essays here:\n${listed(essays)}` : '', `${intro}${wider}`]);
}

async function introduction(notes: StudyNotes, { num, name }: NonNullable<StudyBibleAsk['book']>, ask: StudyBibleAsk): Promise<string> {
  const { title, purpose, author, date, setting, blocks } = await notes.intro(num);
  const known = [['Purpose', purpose], ['Author', author], ['Date', date], ['Setting', setting]].filter(([, x]) => x).map(([k, x]) => `- ${k}: ${said(x!)}`).join('\n');
  return page(title === name ? `Introduction to ${name}` : title, [known], read(blocks), ask, `book: "${name}"`, [`The notes on its verses: ask with passage, e.g. "${name} 1".`]);
}

async function essayOn(notes: StudyNotes, asked: string, ask: StudyBibleAsk): Promise<string> {
  const found = await notes.find(asked);
  if (!found.length) return bad(`None of the ${NAME}' essays is on “${asked}”. They have one word or two for a title, like "Living Water" or "Nicodemus". bible_dictionary has many more topics.`);
  const called = found.filter((e) => e.id === asked || e.title.toLowerCase() === asked.toLowerCase());
  const [one] = called.length ? called : found;
  if (called.length !== 1 && found.length > 1) return `More than one of the ${NAME}' essays could be meant by “${asked}”. Ask again with the one you want:\n${listed(called.length ? called : found)}`;
  const { id, title, start, end, blocks, more } = (await notes.essay(one!.id))!;
  const further = more.length ? `Read more about it in ${more.map((p) => passageName(p.start, p.end)).join('; ')}.` : '';
  return page(title, [`An essay at ${passageName(start, end)}.`], read(blocks), ask, `essay: "${id}"`, [further]);
}

export async function readStudyBible(ask: StudyBibleAsk, env: Env): Promise<string> {
  const notes = notesIn(env);
  if (ask.essay) return essayOn(notes, ask.essay, ask);
  return ask.passage ? onPassage(notes, env, ask.passage, ask) : introduction(notes, ask.book!, ask);
}
