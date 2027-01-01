/** How a note's text is named, shown and compared, and which folders and verses a page offers beside it. It's kept as Markdown, which every app here and every agent can read. */
import { WIDGET_LIMITS, type Anchor, type Note, type NoteType } from '@bible-cli/api-schema';

export const NOTE_LABEL: Record<NoteType, string> = {
  journal: 'Journal',
  sermon: 'Sermon',
  observation: 'Observation',
  question: 'Question',
  prayer: 'Prayer',
  conclusion: 'Conclusion',
};

/** Bold, italic and struck through, where the marks hug the words: "2 * 3 * 4" and "snake_case" are left alone. */
const HUGS: Array<[RegExp, string]> = [
  [/\*\*(?=\S)((?:[^*\n]|\*(?!\*))+?)(?<=\S)\*\*/g, '$1'],
  [/(?<![\w_])__(?=\S)([^\n]+?)(?<=\S)__(?![\w_])/g, '$1'],
  [/~~(?=\S)([^~\n]+?)(?<=\S)~~/g, '$1'],
  [/(?<![\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])/g, '$1'],
  [/(?<![\w_])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\w_])/g, '$1'],
];

/** A note without its marks, for a few lines of it in a list. Bullets stay, as bullets. */
export function unmarked(md: string): string {
  let text = md
    .replace(/^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, '')
    .replace(/^([ \t]*)#{1,6}[ \t]+/gm, '$1')
    .replace(/^[ \t]*>[ \t]?/gm, '')
    .replace(/^([ \t]*)[-*+][ \t]+(?:\[[ xX]\][ \t]+)?/gm, '$1• ')
    .replace(/!?\[([^\]\n]+)\]\([^)\n]*\)/g, '$1');
  for (const [marks, words] of HUGS) text = text.replace(marks, words);
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

/** The words a widget has room for, on as few lines as they'll go. */
export const noteOpens = (md: string): string => unmarked(md).replace(/\s*\n\s*/g, '\n').slice(0, WIDGET_LIMITS.note).trim();

/** One with only a title is a note that says that. To the other devices, a note with no words in it is one that was emptied (sync.ts). */
export const inWords = <N extends { title?: string | null; body_md: string }>(n: N, spoken: unknown): N => (!spoken && !n.body_md.trim() && n.title?.trim() ? { ...n, title: null, body_md: n.title.trim() } : n);

/** What to call a note in a sentence: its title, or how it begins. */
export function noteName(note: { title: string | null; body_md: string }): string {
  const name = note.title?.trim() || unmarked(note.body_md).split('\n')[0]!.replace(/^• /, '');
  return name.length > 60 ? `${name.slice(0, 61).replace(/\s+\S*$/, '')}…` : name;
}

/** _This_ and __this__ are italic and bold in Markdown, and so are *this* and **this**, which every editor agrees on. */
export const starred = (md: string): string =>
  md.replace(/(?<![\w_\\])__(?=[^\s_])([^\n]+?)(?<=[^\s_])__(?![\w_])/g, '**$1**').replace(/(?<![\w_\\])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\w_])/g, '*$1*');

const lettersIn = (md: string) => md.replace(/^[ \t]*\d+[.)][ \t]+/gm, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
/** Whether a note laid out another way still says the same, letter for letter. */
export const saysTheSame = (a: string, b: string): boolean => lettersIn(a) === lettersIn(b);
/** What an agent did to a note you had, beside its name and the way back. */
export const didToNote = (before: { body_md: string }, now: { body_md: string }): string => (saysTheSame(before.body_md, now.body_md) ? 'laid this out' : 'changed this');

/** How many folders stand in the row over your notes. The rest are behind "More", so a long list never pushes the notes off the page. */
export const FOLDERS_IN_FRONT = 4;

/** The ones in the row: all of them, or the fullest once there are many, and always the one you're in. They keep their order by name. */
export function foldersInFront<F extends { id: string; notes: number }>(folders: readonly F[], open: string | null, most = FOLDERS_IN_FRONT): F[] {
  // "More" takes a place too, so it only comes when it saves some
  if (folders.length <= most + 1) return [...folders];
  const first = [...folders].sort((a, b) => Number(b.id === open) - Number(a.id === open) || b.notes - a.notes).slice(0, most);
  return folders.filter((f) => first.includes(f));
}

/** What another note goes on, when you add one where there are some already: the same verses, or only this one when theirs differ. */
export function anotherOn(notes: ReadonlyArray<Pick<Note, 'anchors'>>, verse: number): Anchor {
  const here = notes.flatMap((n) => n.anchors.find((a) => a.start <= verse && a.end >= verse) ?? []);
  const [first] = here;
  return first && here.every((a) => a.start === first.start && a.end === first.end) ? { start: first.start, end: first.end } : { start: verse, end: verse };
}
