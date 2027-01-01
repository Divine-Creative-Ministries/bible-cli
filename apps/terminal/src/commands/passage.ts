/** Prints a passage. `bible passage` belongs to the public command when it's here; this is what `bible John 3:16` and `--plain` use. */
import { isInstalled, loadChapter, PACKS, passageName, TRANSLATIONS, verseTexts, type TranslationId } from '@bible-cli/scripture';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { translation } from '../home.ts';
import { json, paint, para, room, say } from '../look/print.ts';
import { forScreen, lines } from '../look/width.ts';
import { passage as parse, Problem, read } from './args.ts';

export function version(name: string | undefined): TranslationId {
  const t = translation(name ?? 'BSB');
  if (!t) throw new Problem(`There’s no “${name}” here. It has ${TRANSLATIONS.join(', ')}.`);
  if (!isInstalled(t)) throw new Problem(`${PACKS[t].title} isn’t on this computer yet. Get it with bible packs get ${t}`);
  return t;
}

export async function printPassage(t: TranslationId, start: number, end: number): Promise<void> {
  const verses = await verseTexts(t, start, end);
  if (!verses.length) throw new Problem(`${passageName(start, end)} isn’t in the ${t}.`);
  say();
  say(`${paint(passageName(start, end), 'bold')}  ${paint(t, 'dim')}`);
  if (verses.length === 1) {
    para(verses[0]!.text);
    return say();
  }
  let chapter = 0;
  for (const v of verses) {
    const c = Math.floor(v.verse_id / 1000);
    if (c !== chapter) {
      const { headings, paragraphs } = await loadChapter(t, Math.floor(c / 1000), c % 1000);
      if (chapter) say(), say(paint(`${byBookNum.get(Math.floor(c / 1000))!.name} ${c % 1000}`, 'bold'));
      chapter = c;
      starts = new Set(paragraphs.filter((p) => p.eng_offset === 0).map((p) => p.verse_id));
      heads = headings;
    }
    if (starts.has(v.verse_id) || heads.has(v.verse_id)) say();
    for (const h of heads.get(v.verse_id) ?? []) say(paint(h, 'dim'));
    lines(v.text, room() - 5).forEach((l, i) => say(`${i ? '     ' : `${paint(String(v.verse_id % 1000).padStart(3), 'dim')}  `}${forScreen(v.text.slice(l.start, l.end).trimEnd())}`));
  }
  say();
}
/** The same, for a program. */
export async function passageData(t: TranslationId, start: number, end: number) {
  const verses = await verseTexts(t, start, end);
  if (!verses.length) throw new Problem(`${passageName(start, end)} isn’t in the ${t}.`);
  return { ref: passageName(start, end), passages: [{ translation: t, verses: verses.map((v) => ({ ref: passageName(v.verse_id), verse_id: v.verse_id, text: v.text })) }] };
}
let starts = new Set<number>();
let heads = new Map<number, string[]>();

export async function passage(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { translation: { type: 'string', short: 't' } });
  const said = positionals.join(' ');
  if (!said) throw new Problem('Which passage? bible passage "John 3:16"');
  const { start, end } = parse(said);
  const t = version(values.translation);
  if (values.json) return json(await passageData(t, start, end));
  await printPassage(t, start, end);
}
