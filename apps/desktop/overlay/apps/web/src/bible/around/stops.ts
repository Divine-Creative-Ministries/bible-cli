/**
 * The pages around a passage, and the ones for looking around without one. A
 * place opens over its passage, and an article over the place. Beside the page
 * they lie on each other, and in a room of their own each has an address.
 */
export interface Range {
  start: number;
  end: number;
}
export type Stop =
  /** a whole chapter */
  | { at: 'chapter'; book: number; chapter: number }
  /** the verses that were picked, or a passage something led to */
  | { at: 'verses'; verses: readonly number[] | Range }
  /** a person or a place, and the verse it was met in */
  | { at: 'named'; id: string; from?: number | undefined }
  /** a journey on its map, at one of its stops, counted from 0 */
  | { at: 'journey'; id: string; stop?: number | undefined }
  /** something dug up, and the verse it was met in */
  | { at: 'find'; id: string; from?: number | undefined }
  | { at: 'essay' | 'article'; id: string }
  /** looking around without a passage: the ways in, all of time, everybody or everywhere, those of one name, and the finds */
  | { at: 'browse' | 'time' | 'finds' }
  | { at: 'every'; of: 'people' | 'places' }
  | { at: 'called'; name: string }
  | { at: 'book'; book: number };

/** An id has an @ and dots in it, "John@Mat.4.21", and they can stay as they are. */
const safe = (s: string) => encodeURIComponent(s).replaceAll('%40', '@');
const read = (s: string | undefined): string | null => {
  try {
    return (s && decodeURIComponent(s)) || null;
  } catch {
    return null;
  }
};

/** Its address. A passage has the one it has in the Bible. */
export function pathOf(stop: Stop): string {
  switch (stop.at) {
    case 'named':
      return `/browse/who/${safe(stop.id)}`;
    case 'journey':
      return `/browse/journeys/${safe(stop.id)}${stop.stop ? `/${stop.stop + 1}` : ''}`;
    case 'find':
      return `/browse/finds/${safe(stop.id)}`;
    case 'essay':
    case 'article':
      return `/browse/${stop.at}s/${safe(stop.id)}`;
    case 'time':
    case 'finds':
      return `/browse/${stop.at}`;
    case 'every':
      return `/browse/${stop.of}`;
    case 'called':
      return `/browse/called/${safe(stop.name)}`;
    case 'book':
      return `/browse/books/${stop.book}`;
    default:
      return '/browse';
  }
}
/** What an address opens, from the parts after "browse". Null when it's nothing. */
export function stopAt([kind, one, more]: readonly string[]): Stop | null {
  const id = read(one);
  if (!kind) return { at: 'browse' };
  if (kind === 'finds') return id ? { at: 'find', id } : { at: 'finds' };
  if (!id) return kind === 'time' ? { at: kind } : kind === 'people' || kind === 'places' ? { at: 'every', of: kind } : null;
  const n = Number(more);
  if (kind === 'who') return { at: 'named', id };
  if (kind === 'journeys') return { at: 'journey', id, ...(Number.isInteger(n) && n > 1 ? { stop: n - 1 } : null) };
  if (kind === 'essays') return { at: 'essay', id };
  if (kind === 'articles') return { at: 'article', id };
  if (kind === 'called') return { at: 'called', name: id };
  const book = Number(id);
  return kind === 'books' && Number.isInteger(book) && book >= 1 && book <= 66 ? { at: 'book', book } : null;
}

/** What each page turned out to be called, for the way back to it. A passage is called what it is in the Bible. */
const names = new Map<string, string>();
export const nameStop = (stop: Stop, name: string): void => void (stop.at !== 'chapter' && stop.at !== 'verses' && names.set(pathOf(stop), name));
export const stopName = (stop: Stop): string => names.get(pathOf(stop)) ?? 'Browse';
