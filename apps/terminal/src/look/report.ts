/** A study report, drawn for a terminal from the same parts the phone and the chat draw (@bible-cli/api-schema report.ts). */
import { markParts, passageKey, type Certainty, type PassageText, type ReportBlock } from '@bible-cli/api-schema';
import { plainRef } from '@bible-cli/scripture';
import { BOOKS } from '@divine-creative-ministries/bible-core';
import { books, inline, markdown, set, table, type RichLine, type Run } from './rich.ts';
import { count } from '../words.ts';

const SURE: Record<Certainty, string> = { observed: 'In the text', pattern: 'Counted', inference: 'A reading of it' };

function verses(p: PassageText | undefined, mark: string[] | undefined, room: number, translation: string): RichLine[] {
  if (!p) return [[{ text: `The ${translation} isn’t on this computer. Get it with bible packs get ${translation}.`, as: 'dim' }]];
  const many = p.verses.length > 1;
  return p.verses.flatMap((v) => {
    const runs: Run[] = markParts(v.text, mark).map((t, i) => (i % 2 ? { text: t, as: 'ref' } : { text: t }));
    return set(runs, room, many ? `${String(v.id % 1000).padStart(3)} ` : '', undefined, 'dim');
  });
}

export function reportLines(blocks: ReportBlock[], passages: Record<string, PassageText>, room: number): RichLine[] {
  const out: RichLine[] = [];
  const add = (...l: RichLine[]) => void out.push(...l);
  const note = (text?: string) => text && add(...markdown(text, room));
  blocks.forEach((b, i) => {
    if (i) add([]);
    if ('heading' in b && b.heading) add(...set([{ text: b.heading, as: 'bold' }], room));
    switch (b.type) {
      case 'text':
        if (b.label) add([{ text: SURE[b.label], as: 'dim' }]);
        add(...markdown(b.text, room));
        break;
      case 'idea':
        for (const l of set([{ text: b.text, as: 'bold' }], room - 2)) add([{ text: '█ ', as: 'mark' }, ...l]);
        if (b.at) add([{ text: '█ ', as: 'mark' }, { text: plainRef(b.at.ref), as: 'ref' }]);
        break;
      case 'scripture':
        add([{ text: plainRef(b.at.ref), as: 'ref' }, { text: `  ${b.translation}`, as: 'dim' }], ...verses(passages[passageKey(b.at, b.translation)], b.mark, room, b.translation));
        note(b.note);
        break;
      case 'compare':
        add([{ text: plainRef(b.at.ref), as: 'ref' }]);
        for (const t of b.translations) {
          const p = passages[passageKey(b.at, t)];
          add(...(p ? set([{ text: p.verses.map((v) => v.text).join(' ') }], room, `${t}  `, undefined, 'ref') : verses(p, undefined, room, t)));
        }
        note(b.note);
        break;
      case 'word': {
        const w = b.word;
        add([{ text: w.lemma, as: 'ref' }, { text: `  ${[w.translit, w.strongs].filter(Boolean).join(', ')}`, as: 'dim' }]);
        if (w.gloss) add(...set([{ text: w.gloss }], room));
        const { lines, width } = books(w.books, Math.min(room, 72), 3);
        if (width <= room) add([], ...lines, [{ text: BOOKS[0]!.name + ' '.repeat(Math.max(1, width - 17)) + BOOKS[65]!.name, as: 'dim' }]);
        add([{ text: `${count(w.total, 'time')}, in ${count(w.books.filter(Boolean).length, 'book')}` }]);
        note(b.note);
        break;
      }
      case 'outline':
      case 'thread':
        b.items.forEach((it, n) => {
          const last = n === b.items.length - 1;
          const lead = b.type === 'thread' ? (last ? '└ ' : n ? '├ ' : '┌ ') : '• ';
          const hang = b.type === 'thread' && !last ? '│ ' : '  ';
          add(...set([...(it.at ? [{ text: `${plainRef(it.at.ref)}  `, as: 'ref' as const }] : []), ...inline(it.text)], room, lead, hang, 'mark'));
        });
        break;
      case 'table':
        add(...table(b.columns, b.rows, room));
        break;
      case 'questions':
        b.items.forEach((it, n) => add(...set([...inline(it.text), ...(it.at ? [{ text: `  ${plainRef(it.at.ref)}`, as: 'ref' as const }] : [])], room, `${n + 1}. `, undefined, 'mark')));
        break;
    }
  });
  return out;
}
