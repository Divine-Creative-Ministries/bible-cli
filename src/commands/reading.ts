import type { Command } from 'commander';
import { BOOKS, byBookNum, makeVerseId, splitVerseId } from '../canon.js';
import { DataError, openCore, openStudy, verseTextsSource } from '../db/index.js';
import { standingWords, type StandingWord } from '../evidence.js';
import { emit, fail, table } from '../output.js';
import { RefError } from '../refparse/index.js';
import { chapterList } from '../study/check.js';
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
}

import { chunkChapters } from '@divine-creative-ministries/bible-core/units';
export { chunkChapters };

/** About 9,000 tokens: most letters in one call, and no more than an assistant takes back in one. */
const READ_CHARS = 36_000;

/**
 * Load verse text grouped into flowed chapters. With `bare` the text carries
 * no verse numbers or superscription brackets — flowing text only (used by
 * `study --bare` blind reading).
 */
export function loadChapters(translation: string, start: number, end: number, opts: { bare?: boolean } = {}): ChapterText[] {
  const db = openCore();
  const rows = db
    .prepare(
      `SELECT verse_id, text FROM ${verseTextsSource()}
       WHERE translation_id = ? AND verse_id BETWEEN ? AND ? ORDER BY verse_id`,
    )
    .all(translation, start, end) as Array<{ verse_id: number; text: string }>;
  const byChapter = new Map<string, { bookNum: number; chapter: number; parts: string[] }>();
  for (const r of rows) {
    const { bookNum, chapter, verse } = splitVerseId(r.verse_id);
    const key = `${bookNum}:${chapter}`;
    if (!byChapter.has(key)) byChapter.set(key, { bookNum, chapter, parts: [] });
    byChapter.get(key)!.parts.push(opts.bare ? r.text : verse === 0 ? `⟨${r.text}⟩` : `[${verse}] ${r.text}`);
  }
  return [...byChapter.values()].map((c) => {
    const text = c.parts.join(' ');
    return { bookNum: c.bookNum, chapter: c.chapter, text, chars: text.length };
  });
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

      // a chapter that's in two of them comes once
      const chapters = [...new Map(ranges.flatMap(({ start, end }) => loadChapters(tr, start, end)).map((c) => [c.bookNum * 1000 + c.chapter, c])).values()];
      if (chapters.length === 0) fail(opts, `No text found for '${scope}' in ${tr}.`);
      const chunks = chunkChapters(chapters, opts.chunkSize);
      if (opts.chunk < 1 || opts.chunk > chunks.length) {
        fail(opts, `'${label}' has ${chunks.length} chunk${chunks.length === 1 ? '' : 's'} at this size; --chunk ${opts.chunk} is out of range.`);
      }
      const chunk = chunks[opts.chunk - 1]!;
      const first = chunk[0]!;
      const last = chunk[chunk.length - 1]!;
      const inOneGo = ranges.length === 1;
      const rangeLabel = !inOneGo
        ? chapterList(chunk.map((c) => c.bookNum * 1000 + c.chapter), 25)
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
          note: 'Superscriptions appear in ⟨angle brackets⟩; [n] marks verse numbers for citation.',
          chapters: chunk.map((c) => ({
            ref: `${byBookNum.get(c.bookNum)!.name} ${c.chapter}`,
            text: c.text,
          })),
        },
        () =>
          [
            `── ${rangeLabel} [${tr}] · chunk ${opts.chunk}/${chunks.length} ──`,
            '',
            ...chunk.map((c) => `¶ ${byBookNum.get(c.bookNum)!.name} ${c.chapter}\n${c.text}`),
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
      'The shape of a whole book in one call: every chapter with its opening words, size, and most distinctive vocabulary. Example: bible outline Isaiah',
    )
    .argument('<book>', "a book name, or a range like 'Isaiah 40-55'")
    .option('-t, --translation <id>', `translation for incipits (default ${DEFAULT_TRANSLATION})`)
    .option('--json', 'output JSON')
    .action((bookArg: string, opts: { translation?: string; json?: boolean }) => {
      const tr = resolveTranslations(opts, opts.translation)[0]!;
      const ref = refOrFail(opts, bookArg);
      const core = openCore();

      // the words each chapter leans on (graceful without the study db)
      let vocab: Map<number, StandingWord[]> | null = null;
      try {
        vocab = standingWords(openStudy(), ref.start, ref.end, { names: true, groupOf: (id) => Math.floor(id / 1000) });
      } catch (e) {
        // study db absent: outline still works from core alone
        if (!(e instanceof DataError)) throw e;
      }
      const wordsOf = (chapter: number): string =>
        (vocab?.get(chapter) ?? [])
          .slice(0, 5)
          .map((w) => `${w.lemma ?? ''}${w.gloss ? ` “${w.gloss}”` : ''}${w.here > 1 ? ` ×${w.here}` : ''}`)
          .join(', ');

      const chapters = core
        .prepare(
          `SELECT CAST(verse_id/1000000 AS INT) b, CAST((verse_id % 1000000)/1000 AS INT) c,
                  COUNT(*) verses
           FROM ${verseTextsSource()} WHERE translation_id = ? AND verse_id BETWEEN ? AND ? AND verse_id % 1000 != 0
           GROUP BY b, c ORDER BY MIN(verse_id)`,
        )
        .all(tr, ref.start, ref.end) as Array<{ b: number; c: number; verses: number }>;
      if (chapters.length === 0) fail(opts, `No chapters found for '${bookArg}'.`);

      const incipitQ = core.prepare(
        `SELECT text FROM ${verseTextsSource()} WHERE translation_id = ? AND verse_id BETWEEN ? AND ? AND verse_id % 1000 != 0 ORDER BY verse_id LIMIT 1`,
      );
      const rows = chapters.map((ch) => {
        const a = makeVerseId(ch.b, ch.c, 0);
        const z = makeVerseId(ch.b, ch.c, 999);
        const incipit = ((incipitQ.get(tr, a, z) as { text: string } | undefined)?.text ?? '')
          .split(/\s+/)
          .slice(0, 9)
          .join(' ');
        return {
          ref: `${byBookNum.get(ch.b)!.name} ${ch.c}`,
          verses: ch.verses,
          incipit: incipit + '…',
          distinctive: vocab ? wordsOf(Math.floor(a / 1000)) : undefined,
        };
      });

      emit(
        opts,
        {
          scope: bookArg,
          translation: tr,
          ...(vocab ? { note: "distinctive: the nouns, verbs, adjectives and names a chapter uses far more than the rest of the Bible does, strongest first, with how often" } : {}),
          chapters: rows,
          hint: `Read sequentially with: bible read "${bookArg}"`,
        },
        () =>
          table(
            rows.map((r) => [r.ref, `${r.verses}v`, `“${r.incipit}”`, r.distinctive ?? '']),
          ) + `\n\n→ read it: bible read "${bookArg}"`,
      );
    });
}
