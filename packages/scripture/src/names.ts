import { byBookNum, formatRange } from '@divine-creative-ministries/bible-core';

/** "Psalm 23", never "Psalms 23". The book on its own keeps its full name. */
export const chapterBook = (book: number): string => (book === 19 ? 'Psalm' : (byBookNum.get(book)?.name ?? ''));
export const chapterName = (book: number, chapter: number): string => `${chapterBook(book)} ${chapter}`;
/** "John 3:16–17", "Psalm 119:105", but "Psalms 1–3" for a run of them. */
export const passageName = (start: number, end = start): string => plainRef(formatRange(start, end));
/** For what goes on from one book into another: "Exodus 12:37 to Joshua 4:19". */
export const wayName = (start: number, end: number): string => (Math.floor(start / 1e6) === Math.floor(end / 1e6) ? passageName(start, end) : `${passageName(start)} to ${passageName(end)}`);
export const plainRef = (ref: string): string => ref.replace(/\bPsalms (?=\d+(:|$))/g, 'Psalm ');
