/**
 * The numbers in the pictures, asked of the public CLI itself, so a picture never says something the tool doesn't.
 *
 *   npm run readme:numbers     needs apps/bible-cli built, with its databases (Greek Old Testament and clauses too)
 *
 * They're kept in numbers.json. Run this again after a data release, then readme:pictures.
 */
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { spokenLines, wordStarts } from '../../packages/scripture/src/spoken.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = root + 'apps/bible-cli/';
const run = async (...args) => (await promisify(execFile)('node', ['dist/cli.js', ...args], { cwd: cli, maxBuffer: 1 << 28 })).stdout;
const ask = async (...args) => JSON.parse(await run(...args, '--json'));
const open = (path) => new DatabaseSync(path, { readOnly: true });
const count = (db, sql) => Object.values(db.prepare(sql).get())[0];

const books = (await ask('books')).books ?? (await ask('books'));
const names = books.map((b) => b.name);
const numberOf = (ref) => names.findIndex((n) => ref.startsWith(n + ' ')) + 1;

// "covenant" in each book: the Hebrew word in the Old Testament, and the Greek one in the New
const [hebrew, greek] = await Promise.all(['H1285', 'G1242'].map((word) => ask('freq', '--strongs', word, '--by-book')));
const covenant = { hebrew: hebrew.total, greek: greek.total, books: names.map((n) => [...hebrew.distribution, ...greek.distribution].find((d) => d.group === n)?.count ?? 0) };
if (covenant.books.reduce((a, b) => a + b) !== hebrew.total + greek.total) throw Error('Some of them are missing');

// every place a New Testament verse has five or more words in a row from the Greek Old Testament. The tool marks the
// runs that are only common words ("weak"), and those are left out
const quotes = (await Promise.all(names.slice(39).map((n) => ask('quotes', n, '--tier', 'quotation', '--limit', '20000')))).flatMap((r) => {
  if (r.truncated) throw Error('Not all of ' + r.ref);
  return r.parallels.filter((p) => !p.weak && p.ot_spine);
});
const pairs = new Map();
for (const { nt, ot_spine: ot, shared_words: words } of quotes) {
  const at = (ref) => numberOf(ref) * 1e6 + +/(\d+):/.exec(ref)[1] * 1e3 + +/:(\d+)/.exec(ref)[1];
  const key = at(nt) + ' ' + at(ot);
  if ((pairs.get(key) ?? 0) < words) pairs.set(key, words);
}
const threads = [...pairs].map(([k, words]) => [...k.split(' ').map(Number), words]);

const [core, study, syntax] = ['core', 'study', 'syntax'].map((n) => open(`${cli}data/dist/bible-${n}.db`));
const words = Object.fromEntries(study.prepare('select lang, count(*) n from (select distinct verse_id, word_num, lang from words where is_default = 1) group by lang').all().map((r) => [r.lang, r.n]));
const inside = {
  words,
  cross_references: count(core, 'select count(*) from cross_refs'),
  clauses: count(syntax, 'select count(*) from clauses'),
  referents: count(syntax, 'select count(*) from referents'),
  names: count(study, 'select count(*) from names'),
  entries: count(study, 'select count(*) from lexicon_entries'),
  parallels: count(study, 'select count(*) from text_parallels'),
};

// John 1:4 and 5, and when each word is said in the recording that comes with the apps
const bsb = open(root + 'apps/mobile/assets/packs/bible-mobile-BSB.db');
const john = spokenLines(bsb.prepare('select verse_id, text from verses where verse_id between 43001001 and 43001999 order by verse_id').all(), 28);
const before = books.slice(0, 42).reduce((n, b) => n + (b.chapters ?? b.n_chapters), 0);
const starts = wordStarts(readFileSync(root + 'apps/mobile/watch/App/Times/hays.words'), before);
if (starts.length !== john.at(-1).lines.at(-1).from + john.at(-1).lines.at(-1).ends.length) throw Error('Those times belong to another chapter');
const said = john.slice(3, 5).map((v) => ({
  verse: v.verse,
  lines: v.lines.map((l) => l.ends.map((end, i) => ({ word: l.text.slice(i ? l.ends[i - 1] : 0, end).trim(), at: starts[l.from + i] }))),
}));
const next = starts[john[5].lines[0].from];

const remembers = await ask('syntax', '--subject', 'H430', '--verb', 'H2142', '--limit', '100');
writeFileSync(new URL('numbers.json', import.meta.url), JSON.stringify({ names, covenant, threads, inside, said, next, remembers: { total: remembers.total, written: remembers.written, books: remembers.by_book } }) + '\n');
console.log(covenant.hebrew, covenant.greek, threads.length, new Set(threads.map((t) => t[0])).size, inside, remembers.total);
