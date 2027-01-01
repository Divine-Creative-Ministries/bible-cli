import type { Command } from 'commander';
import { BOOKS, byBookNum, makeVerseId, splitVerseId } from '../canon.js';
import { DataError, openCore, openStudy, verseTextsSource } from '../db/index.js';
import { standingWords, type StandingWord } from '../evidence.js';
import { emit, fail, table } from '../output.js';
import { RefError } from '../refparse/index.js';
import { asMarked, hasParagraphs, markedBy, paragraphOf, paragraphStarts, rangeText, wholeScenes } from '../scene.js';
import { chapterList, type Range } from '../study/check.js';
import { DEFAULT_TRANSLATION, intOpt, refOrFail, resolveTranslations, severalRefs } from './read.js';

/**
 * Reading commands: sequential digestion rather than targeted queries.
 * `read` pages through the text in context-window-sized chunks; `outline`
 * shows a whole book's shape in one call. Together they support the human
 * pattern of study — read first, let themes emerge, then interrogate.
 */

export interface ChapterText {
  bookNum: number;
  chapter: number;
  text: string; // flowed text with [v] markers (or bare flowing text)
  chars: number;
  first: number; // the verses it has, which may not be the whole chapter
  last: number;
}

import { chunkChapters } from '@divine-creative-ministries/bible-core/units';
export { chunkChapters };

/** About 9,000 tokens: most letters in one call, and no more than an assistant takes back in one. */
const READ_CHARS = 36_000;

/**
 * Load verse text grouped into flowed chapters, with ¶ on a new line where the text
 * starts a paragraph. With `bare` the text carries no verse numbers, paragraph marks or
 * superscription brackets — flowing text only (used by `study --bare` blind reading).
 */
export function loadChapters(translation: string, start: number, end: number, opts: { bare?: boolean } = {}): ChapterText[] {
  const db = openCore();
  const rows = db
    .prepare(
      `SELECT verse_id, text FROM ${verseTextsSource()}
       WHERE translation_id = ? AND verse_id BETWEEN ? AND ? ORDER BY verse_id`,
    )
    .all(translation, start, end) as Array<{ verse_id: number; text: string }>;
  const starts = opts.bare ? new Set<number>() : paragraphStarts(start, end);
  const byChapter = new Map<number, ChapterText>();
  for (const r of rows) {
    const { bookNum, chapter, verse } = splitVerseId(r.verse_id);
    const key = bookNum * 1000 + chapter;
    const mark = starts.has(r.verse_id) ? '¶ ' : '';
    const said = opts.bare ? r.text : verse === 0 ? `⟨${r.text}⟩` : `${mark}[${verse}] ${r.text}`;
    const c = byChapter.get(key);
    if (!c) byChapter.set(key, { bookNum, chapter, text: said, chars: 0, first: r.verse_id, last: r.verse_id });
    else {
      c.text += (mark ? '\n' : ' ') + said;
      c.last = r.verse_id;
    }
  }
  return [...byChapter.values()].map((c) => ({ ...c, chars: c.text.length }));
}

const chapterName = (verseId: number): string => {
  const { bookNum, chapter } = splitVerseId(verseId);
  const book = byBookNum.get(bookNum)!;
  return book.chapters === 1 ? book.name : `${book.name} ${chapter}`;
};

/** A chapter that was asked for, or the part of a neighbour that belongs to its scene, and why. */
type Piece = ChapterText & { because?: string };

/**
 * The chapters asked for, with the rest of the scene where a chapter line cuts one in two.
 * Isaiah 53 comes with 52:13–15, because the Hebrew has them as one paragraph.
 */
function inScenes(translation: string, asked: Range[]): Piece[] {
  const chapters = new Map<number, ChapterText>();
  for (const r of asked) for (const c of loadChapters(translation, r.start, r.end)) chapters.set(Math.floor(c.first / 1000), c);
  const out = new Map<number, Piece>();
  const add = (pieces: Piece[]): void => pieces.forEach((c) => out.has(c.first) || out.set(c.first, c));
  const rest = (start: number, end: number, because: string): Piece[] =>
    loadChapters(translation, start, end)
      .filter((c) => !chapters.has(Math.floor(c.first / 1000)))
      .map((c) => ({ ...c, because }));
  for (const r of asked) {
    const { from, into } = wholeScenes(r);
    const one = (scene: Range): string => `a paragraph that ${markedBy(scene.start)} marks as one, ${rangeText(scene)}, so the`;
    if (from) add(rest(from.start, r.start - 1, `${chapterName(r.start)} starts inside ${one(from)} beginning of it is here too.`));
    add([...chapters].filter(([id]) => id * 1000 >= r.start && id * 1000 <= r.end).map(([, c]) => c));
    if (into) add(rest(r.end + 1, into.end, `${chapterName(r.end)} ends inside ${one(into)} rest of it is here too.`));
  }
  return [...out.values()];
}

export function registerReadingCommands(program: Command): void {
  program
    .command('read')
    .description(
      "Read the text sequentially, paged into context-sized chunks — study by reading, not just querying. Examples: bible read Isaiah · bible read Isaiah --chunk 3 · bible read random",
    )
    .argument('<scope>', "a book ('Isaiah'), chapter/range ('Isaiah 40-55'), several ('1 Samuel 15; Jonah 3'), or 'random' for a random chapter")
    .option('-t, --translation <id>', `translation (default ${DEFAULT_TRANSLATION})`)
    .option('--chunk <n>', 'which chunk to read (1-based; default 1)', intOpt, 1)
    .option('--chunk-size <chars>', 'target characters per chunk (default 36000, which reads Genesis in 6)', intOpt, READ_CHARS)
    .option('--json', 'output JSON')
    .action((scope: string, opts: { translation?: string; chunk: number; chunkSize: number; json?: boolean }) => {
      const tr = resolveTranslations(opts, opts.translation)[0]!;

      let ranges: Array<{ start: number; end: number }>;
      let label: string;
      if (scope.trim().toLowerCase() === 'random') {
        const book = BOOKS[Math.floor(Math.random() * BOOKS.length)]!;
        const chapter = 1 + Math.floor(Math.random() * book.chapters);
        ranges = [{ start: makeVerseId(book.bookNum, chapter, 0), end: makeVerseId(book.bookNum, chapter, 999) }];
        label = `${book.name} ${chapter}`;
      } else {
        try {
          // reading is whole chapters: "Jonah 3:4-9" gives Jonah 3
          ranges = severalRefs(opts, scope).map((part) => {
            const ref = refOrFail(opts, part);
            return { start: Math.floor(ref.start / 1000) * 1000, end: Math.floor(ref.end / 1000) * 1000 + 999 };
          });
        } catch (e) {
          if (e instanceof RefError) fail(opts, e.message);
          throw e;
        }
        label = scope;
      }

      const chapters = inScenes(tr, ranges);
      if (chapters.length === 0) fail(opts, `No text found for '${scope}' in ${tr}.`);
      const chunks = chunkChapters(chapters, opts.chunkSize);
      if (opts.chunk < 1 || opts.chunk > chunks.length) {
        fail(opts, `'${label}' has ${chunks.length} chunk${chunks.length === 1 ? '' : 's'} at this size; --chunk ${opts.chunk} is out of range.`);
      }
      const chunk = chunks[opts.chunk - 1]!;
      // what was asked for, without the bits of a neighbour that came along
      const mine = chunk.filter((c) => !c.because);
      const here = mine.length > 0 ? mine : chunk;
      const first = here[0]!;
      const last = here[here.length - 1]!;
      const refOf = (c: Piece): string => (c.because ? rangeText({ start: c.first, end: c.last }) : `${byBookNum.get(c.bookNum)!.name} ${c.chapter}`);
      const because = [...new Set(chunk.flatMap((c) => (c.because ? [c.because] : [])))];
      const marked = chunk.some((c) => c.text.includes('¶ ['));
      const inOneGo = ranges.length === 1;
      const rangeLabel = !inOneGo
        ? chapterList(here.map((c) => c.bookNum * 1000 + c.chapter), 25)
        : first.bookNum === last.bookNum
          ? `${byBookNum.get(first.bookNum)!.name} ${first.chapter}${last.chapter !== first.chapter ? `–${last.chapter}` : ''}`
          : `${byBookNum.get(first.bookNum)!.name} ${first.chapter} – ${byBookNum.get(last.bookNum)!.name} ${last.chapter}`;
      // the next chunk is only the next one at the same size, and in the same translation
      const size = (opts.chunkSize === READ_CHARS ? '' : ` --chunk-size ${opts.chunkSize}`) + (opts.translation ? ` -t ${opts.translation}` : '');
      const nav = {
        chunk: opts.chunk,
        of: chunks.length,
        covers: rangeLabel,
        ...(opts.chunk < chunks.length ? { next: `bible read "${label}" --chunk ${opts.chunk + 1}${size}` } : {}),
        ...(opts.chunk > 1 ? { prev: `bible read "${label}" --chunk ${opts.chunk - 1}${size}` } : {}),
      };

      emit(
        opts,
        {
          scope: label,
          translation: tr,
          nav,
          ...(because.length ? { scenes: because } : {}),
          note: `Superscriptions appear in ⟨angle brackets⟩; [n] marks verse numbers for citation.${marked ? ` ¶ starts a new paragraph, ${asMarked(chunk.map((c) => c.first), 'it')}. It's a better guide to a scene than the chapter number.` : ''}`,
          chapters: chunk.map((c) => ({ ref: refOf(c), text: c.text })),
        },
        () =>
          [
            `── ${rangeLabel} [${tr}] · chunk ${opts.chunk}/${chunks.length} ──`,
            ...because,
            '',
            chunk.map((c) => `${refOf(c)}\n${c.text}`).join('\n\n'),
            '',
            opts.chunk < chunks.length
              ? `→ continue: bible read "${label}" --chunk ${opts.chunk + 1}`
              : `✓ end of ${label}`,
          ].join('\n'),
      );
    });

  program
    .command('outline')
    .description(
      'The shape of a whole book in one call: every chapter with its opening words, size, and most distinctive vocabulary. Examples: bible outline Isaiah · bible outline "Isaiah 40-55" --paragraphs',
    )
    .argument('<book>', "a book name, or a range like 'Isaiah 40-55'")
    .option('--paragraphs', "by the text's own paragraphs, which often run across the chapters")
    .option('-t, --translation <id>', `translation for incipits (default ${DEFAULT_TRANSLATION})`)
    .option('--json', 'output JSON')
    .action((bookArg: string, opts: { paragraphs?: boolean; translation?: string; json?: boolean }) => {
      const tr = resolveTranslations(opts, opts.translation)[0]!;
      const asked = refOrFail(opts, bookArg);
      const inRange = `FROM ${verseTextsSource()} WHERE translation_id = ? AND verse_id BETWEEN ? AND ? AND verse_id % 1000 != 0`;
      const verses = (start: number, end: number): number[] =>
        (openCore().prepare(`SELECT verse_id v ${inRange} ORDER BY verse_id`).all(tr, start, end) as Array<{ v: number }>).map((r) => r.v);

      let ids = verses(asked.start, asked.end);
      if (ids.length === 0) fail(opts, `No chapters found for '${bookArg}'.`);
      const edges = opts.paragraphs ? { first: paragraphOf(ids[0]!), last: paragraphOf(ids[ids.length - 1]!) } : undefined;
      const byParagraph = edges?.first !== undefined && edges.last !== undefined;
      if (byParagraph) ids = verses(edges.first!.start, edges.last!.end);
      const starts = paragraphStarts(ids[0]!, ids[ids.length - 1]!);

      // each verse goes by the first verse of the part it's in
      const partOf = new Map<number, number>();
      const parts = new Map<number, number[]>();
      let at = 0;
      ids.forEach((v, i) => {
        if (i === 0 || (byParagraph ? starts.has(v) : Math.floor(v / 1000) !== Math.floor(ids[i - 1]! / 1000))) parts.set((at = v), []);
        parts.get(at)!.push(v);
        partOf.set(v, at);
      });

      // the words each part leans on (graceful without the study db)
      let vocab: Map<number, StandingWord[]> | null = null;
      try {
        // a psalm's title is said with its first verse
        vocab = standingWords(openStudy(), ids[0]! - (ids[0]! % 1000 === 1 ? 1 : 0), ids[ids.length - 1]!, { names: true, groupOf: (id) => partOf.get(id) ?? partOf.get(id + 1) ?? 0 });
      } catch (e) {
        // study db absent: outline still works from core alone
        if (!(e instanceof DataError)) throw e;
      }
      const wordsOf = (part: number): string =>
        (vocab?.get(part) ?? [])
          .slice(0, 5)
          .map((w) => `${w.lemma ?? ''}${w.gloss ? ` “${w.gloss}”` : ''}${w.here > 1 ? ` ×${w.here}` : ''}`)
          .join(', ');

      const incipitQ = openCore().prepare(`SELECT text ${inRange} ORDER BY verse_id LIMIT 1`);
      const rows = [...parts].map(([first, all]) => {
        const last = all[all.length - 1]!;
        const { bookNum, chapter } = splitVerseId(first);
        const incipit = (incipitQ.get(tr, first, last) as { text: string }).text.split(/\s+/).slice(0, 9).join(' ');
        const begun = byParagraph ? [] : all.filter((v) => starts.has(v)).map((v) => v % 1000);
        return {
          ref: byParagraph ? rangeText({ start: first, end: last }) : `${byBookNum.get(bookNum)!.name} ${chapter}`,
          verses: all.length,
          incipit: incipit + '…',
          ...(begun.length ? { paragraphs_at: begun.join(', ') } : {}),
          distinctive: vocab ? wordsOf(first) : undefined,
        };
      });

      const part = byParagraph ? 'paragraph' : 'chapter';
      const notes = [
        ...(vocab ? [`distinctive: the nouns, verbs, adjectives and names a ${part} uses far more than the rest of the Bible does, strongest first, with how often.`] : []),
        ...(byParagraph ? [`These are the paragraphs ${markedBy(ids[0]!)} marks.`] : []),
        ...(!byParagraph && starts.size > 0 ? [`paragraphs_at: the verses where ${markedBy(ids[0]!)} starts a paragraph. A chapter without its verse 1 there starts inside one.`] : []),
        ...(opts.paragraphs && !byParagraph ? [hasParagraphs() ? 'No paragraphs are marked here, so this is by chapter. In the Psalms each psalm stands by itself.' : 'This data has no paragraph marks yet, so this is by chapter. bible db download brings the newer data.'] : []),
      ];
      emit(
        opts,
        {
          scope: bookArg,
          translation: tr,
          ...(notes.length ? { note: notes.join(' ') } : {}),
          [byParagraph ? 'paragraphs' : 'chapters']: rows,
          hint: `Read sequentially with: bible read "${bookArg}"`,
        },
        () => table(rows.map((r) => [r.ref, `${r.verses}v`, `“${r.incipit}”`, r.distinctive ?? ''])) + `\n\n→ read it: bible read "${bookArg}"`,
      );
    });
}
