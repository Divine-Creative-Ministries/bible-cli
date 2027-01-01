import { asReference, isInstalled, passageName } from '@bible-cli/scripture';
import { byBookNum, lookupBook, makeVerseId } from '@divine-creative-ministries/bible-core';
import { lastPlace, type Place } from '../home.ts';
import { isLight, json } from '../look/print.ts';
import { run } from '../screen/app.ts';
import { Reader, type ReaderHooks } from '../screen/reader.ts';
import { catchUp, keepInStep } from '../step.ts';
import { Problem, read } from './args.ts';
import { passageData, printPassage, version } from './passage.ts';

export async function openReader(at: Place, hooks: ReaderHooks = {}): Promise<void> {
  const { talkAbout } = await import('./ask.ts');
  let reader!: Reader;
  const step = keepInStep((text) => reader.news(text));
  reader = new Reader(at, { ask: talkAbout(step.changed), changed: step.changed, soon: step.soon, ...hooks });
  try {
    await run(reader, isLight());
  } finally {
    await step.end();
  }
}

/** Sent to a file or another program, or in a window that can't be drawn on. */
export const onlyWords = (): boolean => !process.stdout.isTTY || !process.stdin.isTTY || process.env.TERM === 'dumb';

/** `bible open John`: where you stopped in John. `bible open John 3:16`: there. `bible open`: wherever you were last. */
export async function open(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { translation: { type: 'string', short: 't' }, plain: { type: 'boolean' } });
  const said = positionals.join(' ').trim();
  const t = values.translation === undefined ? null : version(values.translation);

  const book = said ? lookupBook(said) : undefined;
  // you may have read on somewhere else
  if (!said || book) await catchUp();
  const last = await lastPlace(book?.bookNum);
  const start = { book: book?.bookNum ?? 43, chapter: 1, verse: 1, translation: 'BSB' as const };
  let at: Place = last ?? start;
  if (said && !book) {
    const to = asReference(said);
    if (!to) throw new Problem(`There’s no place called “${said}”. Try John, John 3, or John 3:16.`);
    if (to.wrong) throw new Problem(to.wrong);
    at = { book: to.book, chapter: to.chapter, verse: to.verse ?? 1, translation: last?.translation ?? 'BSB' };
  }
  const want = t ?? at.translation;
  const shown = isInstalled(want) ? want : 'BSB';
  if (values.json || values.plain || onlyWords()) {
    if (at.chapter > byBookNum.get(at.book)!.chapters) throw new Problem(`${byBookNum.get(at.book)!.name} has ${byBookNum.get(at.book)!.chapters} chapters.`);
    const [from, to] = [makeVerseId(at.book, at.chapter, 1), makeVerseId(at.book, at.chapter, 999)];
    return values.json ? json({ at: passageName(makeVerseId(at.book, at.chapter, at.verse)), ...(await passageData(shown, from, to)) }) : printPassage(shown, from, to);
  }
  await openReader({ ...at, translation: shown });
}
