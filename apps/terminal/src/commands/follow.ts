/** `bible follow light`: one word through the whole Bible. The fan, laid flat. */
import { passageName, search, searchByBook, searchWords } from '@bible-cli/scripture';
import { BOOKS } from '@divine-creative-ministries/bible-core';
import { head, json, paint, rich, room, row, say } from '../look/print.ts';
import { books } from '../look/rich.ts';
import { padStart, width } from '../look/width.ts';
import { count } from '../words.ts';
import { Problem, read } from './args.ts';
import { version } from './passage.ts';

export async function followWord(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { translation: { type: 'string', short: 't' }, all: { type: 'boolean' } });
  const said = positionals.join(' ');
  const words = searchWords(said);
  if (!words.length) throw new Problem('Which word? Try bible follow light');
  const t = version(values.translation);
  const text = words.join(' ');
  const [found, counts] = await Promise.all([search(t, said, { whole: true, limit: 40_000 }), searchByBook(t, said, true)]);
  const { hits, total } = found;
  // side by side first is right for searching; here it's the order of the Bible that matters
  hits.sort((a, b) => a.verse_id - b.verse_id);
  const inBooks = counts.filter(Boolean).length;
  if (values.json) {
    return json({ word: text, translation: t, verses: total, books: inBooks, by_book: BOOKS.flatMap((b, i) => (counts[i] ? [{ book: b.name, verses: counts[i] }] : [])), hits: hits.map((h) => ({ ref: passageName(h.verse_id), text: h.text })) });
  }
  if (!total) return say(`“${text}” isn’t in the ${t}.`);
  say();
  say(`${paint(text, 'bold')} ${paint(`${count(total, 'verse')}, ${count(inBooks, 'book')}, ${t}`, 'dim')}`);
  const drawn = books(counts, room());
  if (drawn.width <= room()) {
    say();
    rich(drawn.lines);
    say(paint('─'.repeat(drawn.width), 'dim'));
    say(paint(BOOKS[0]!.name + padStart(BOOKS[65]!.name, drawn.width - width(BOOKS[0]!.name)), 'dim'));
  }
  const top = counts.map((n, i) => ({ n, name: BOOKS[i]!.name })).filter((b) => b.n).sort((a, b) => b.n - a.n).slice(0, 5);
  if (inBooks > 5) say(), say(`Most of all in ${top.map((b) => `${b.name} ${paint(String(b.n), 'dim')}`).join(', ')}`);
  if (values.all) {
    say();
    for (const h of hits) row(passageName(h.verse_id), h.text, 22);
    return say();
  }
  const [first, last] = [hits[0]!, hits.at(-1)!];
  head(total === 1 ? 'The only one' : 'First');
  row(passageName(first.verse_id), first.text);
  if (total > 1) {
    head('Last');
    row(passageName(last.verse_id), last.text);
  }
  say();
}
