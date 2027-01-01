/**
 * Pack the moment every word is said into the one file per voice that the watch
 * reads (Times in watch/App/Bible.swift), for the words to come up as you hear them.
 *
 *   node scripts/narration/build-words.mjs <align output dir> <voice>
 *
 * watch/App/Times/<voice>.words, all little-endian: how many chapters there are, then for each where its
 * words begin in this file and how long it runs (tenths of a second), then a byte for each word:
 * twentieths of a second since the word before it, with 255 meaning there's more to add.
 *
 * A verse's first word is where timings/<voice>.json has it, which the phone goes by.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const [from, voice] = process.argv.slice(2);
const bibles = { hays: 'assets/packs/bible-mobile-BSB.db', david: 'packs/bible-mobile-KJV.db' };
if (!from || !bibles[voice]) throw new Error('usage: build-words.mjs <align output dir> <hays or david>');
const app = join(dirname(fileURLToPath(import.meta.url)), '../..');
const db = new DatabaseSync(join(app, bibles[voice]), { readOnly: true });
const timings = JSON.parse(readFileSync(join(app, '../../packages/scripture/timings', `${voice}.json`), 'utf8'));

/** The same as verse() and tokens() in align.py. */
const tokens = (text) => text.replace(/^¶\s*/, '').match(/[^\s—]*—+|[^\s—]+/g) ?? [];

const chapters = db.prepare('SELECT book_num, n_chapters FROM books ORDER BY book_num').all().flatMap((b) => Array.from({ length: b.n_chapters }, (_, i) => [b.book_num, i + 1]));
const head = Buffer.alloc(4 + chapters.length * 8);
head.writeUInt32LE(chapters.length, 0);
const blobs = [];
let at = head.length;
let words = 0;
let moved = 0;
for (const [i, [book, chapter]] of chapters.entries()) {
  const name = `${String(book).padStart(2, '0')}_${String(chapter).padStart(3, '0')}`;
  const said = JSON.parse(readFileSync(join(from, `${name}.json`), 'utf8'));
  const times = new Map(said.words);
  const [length, ...steps] = timings[book][chapter - 1].split(' ');
  let t = 0;
  const known = steps.map((s) => (s === '-' ? null : (t += Number(s)) / 10));
  const bytes = [];
  let last = 0;
  const verses = db.prepare('SELECT verse_id, text FROM verses WHERE verse_id BETWEEN ? AND ? ORDER BY verse_id').all((book * 1000 + chapter) * 1000, (book * 1000 + chapter) * 1000 + 999);
  for (const [n, v] of verses.entries()) {
    const starts = times.get(v.verse_id % 1000);
    const count = tokens(v.text).length;
    if (starts?.length !== count) throw new Error(`${name}: verse ${v.verse_id % 1000} has ${count} words and ${starts?.length} times`);
    const begin = known[(v.verse_id % 1000) - 1] ?? starts[0];
    const next = known[(verses[n + 1]?.verse_id % 1000) - 1] ?? Infinity;
    if (Math.abs(begin - starts[0]) > 0.3) moved++;
    for (const [w, s] of starts.entries()) {
      const twentieths = Math.max(last, Math.round(Math.min(w ? Math.max(s, begin) : begin, next) * 20));
      let step = twentieths - last;
      for (; step >= 255; step -= 255) bytes.push(255);
      bytes.push(step);
      last = twentieths;
      words++;
    }
  }
  head.writeUInt32LE(at, 4 + i * 8);
  head.writeUInt32LE(Number(length), 8 + i * 8);
  blobs.push(Buffer.from(bytes));
  at += bytes.length;
}
const out = join(app, 'watch/App/Times');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, `${voice}.words`), Buffer.concat([head, ...blobs]));
console.log(`${chapters.length} chapters, ${words} words, ${(at / 1000).toFixed(0)} KB; ${moved} verses start where the phone has them, not where this found them`);
