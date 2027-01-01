/** Text with some of it bold, dim or gold, set to a width. Printing and full-screen views both draw from this. */
import { lines, width } from './width.ts';

export type As = 'bold' | 'dim' | 'ref' | 'mark' | 'italic';
export interface Run {
  text: string;
  as?: As;
}
export type RichLine = Run[];
export const lineWidth = (l: RichLine): number => l.reduce((n, r) => n + width(r.text), 0);

/** Sets runs to a width. Lines after the first hang from `hang`. */
export function set(runs: Run[], room: number, first = '', hang = ' '.repeat(width(first)), firstAs?: As): RichLine[] {
  const text = runs.map((r) => r.text).join('');
  const inner = Math.max(8, room - width(hang));
  return lines(text, inner).map((l, i) => {
    const out: RichLine = [];
    const lead = i ? hang : first;
    if (lead) out.push(i ? { text: lead } : { text: lead, as: firstAs });
    let at = 0;
    for (const r of runs) {
      const from = Math.max(l.start, at);
      const to = Math.min(l.end, at + r.text.length);
      if (to > from) out.push({ text: text.slice(from, to), as: r.as });
      at += r.text.length;
    }
    return out;
  });
}

const INLINE = /(\*\*|__)(?=\S)([\s\S]+?)(?<=\S)\1|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)[^)]*\)|(?<![\p{L}\p{N}*])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![\p{L}\p{N}*])|(?<![\p{L}\p{N}_])_(?=\S)([^_\n]+?)(?<=\S)_(?![\p{L}\p{N}_])/gu;
/** Bold, italic, code and links inside a line of Markdown. */
export function inline(md: string, as?: As): Run[] {
  const out: Run[] = [];
  let at = 0;
  for (const m of md.matchAll(INLINE)) {
    if (m.index > at) out.push({ text: md.slice(at, m.index), as });
    if (m[2]) out.push({ text: m[2], as: 'bold' });
    else if (m[3]) out.push({ text: m[3], as: 'ref' });
    else if (m[4]) out.push({ text: m[4], as }, ...(m[4] === m[5] || m[5]!.startsWith('#') ? [] : [{ text: ` (${m[5]})`, as: 'dim' as const }]));
    else out.push({ text: (m[6] ?? m[7])!, as: 'italic' });
    at = m.index + m[0].length;
  }
  if (at < md.length) out.push({ text: md.slice(at), as });
  return out;
}

/** What agents write, which is Markdown, set for a terminal. */
export function markdown(md: string, room: number): RichLine[] {
  const out: RichLine[] = [];
  const gap = () => out.length && out.at(-1)!.length && out.push([]);
  const rows = md.replace(/\r/g, '').split('\n');
  let para: string[] = [];
  const end = () => {
    if (para.length) out.push(...set(inline(para.join(' ')), room));
    para = [];
  };
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (/^\s*```/.test(row)) {
      end();
      gap();
      while (++i < rows.length && !/^\s*```/.test(rows[i]!)) out.push([{ text: `  ${rows[i]}`, as: 'dim' }]);
      out.push([]);
      continue;
    }
    if (!row.trim()) {
      end();
      gap();
      continue;
    }
    const head = row.match(/^\s*#{1,6}\s+(.*?)\s*#*$/);
    if (head) {
      end();
      gap();
      out.push(...set([{ text: head[1]!.replace(/\*\*|__/g, ''), as: 'bold' }], room));
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(row)) {
      end();
      gap();
      out.push([{ text: '─'.repeat(Math.min(room, 24)), as: 'dim' }], []);
      continue;
    }
    const item = row.match(/^(\s*)([-*+•]|\d{1,3}[.)])\s+(.*)$/);
    if (item) {
      end();
      const deep = Math.min(3, Math.floor(item[1]!.length / 2));
      const sign = /\d/.test(item[2]!) ? `${item[2]} ` : '• ';
      let text = item[3]!;
      while (i + 1 < rows.length && /^\s{2,}\S/.test(rows[i + 1]!) && !/^\s*([-*+•]|\d{1,3}[.)])\s/.test(rows[i + 1]!)) text += ` ${rows[++i]!.trim()}`;
      out.push(...set(inline(text), room, `${'  '.repeat(deep)}${sign}`, undefined, 'mark'));
      continue;
    }
    const said = row.match(/^\s*>\s?(.*)$/);
    if (said) {
      end();
      let text = said[1]!;
      while (i + 1 < rows.length && /^\s*>/.test(rows[i + 1]!)) text += ` ${rows[++i]!.replace(/^\s*>\s?/, '')}`;
      for (const l of set(inline(text), room - 2)) out.push([{ text: '▎ ', as: 'mark' }, ...l]);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(row) && /^\s*\|[\s:|-]+\|\s*$/.test(rows[i + 1] ?? '')) {
      end();
      gap();
      const cells = (r: string) => r.trim().slice(1, -1).split('|').map((x) => x.trim());
      const body: string[][] = [];
      const columns = cells(row);
      i++;
      while (i + 1 < rows.length && /^\s*\|/.test(rows[i + 1]!)) body.push(cells(rows[++i]!));
      out.push(...table(columns, body, room), []);
      continue;
    }
    para.push(row.trim());
    // two spaces at the end of a line are a line break
    if (/ {2}$/.test(row)) end();
  }
  end();
  while (out.length && !out.at(-1)!.length) out.pop();
  return out;
}

/** Columns side by side, or one under another when the window is too narrow for them. */
export function table(columns: string[], rows: string[][], room: number): RichLine[] {
  const n = columns.length;
  const natural = columns.map((c, i) => Math.max(width(c), ...rows.map((r) => width(r[i] ?? ''))));
  const spare = room - 2 * (n - 1);
  if (spare < n * 9) {
    return rows.flatMap((r, k): RichLine[] => [...(k ? [[]] : []), ...r.flatMap((cell, i) => set([{ text: `${columns[i] ?? ''}: `, as: 'dim' }, ...inline(cell)], room))]);
  }
  let wide = natural;
  if (natural.reduce((a, b) => a + b, 0) > spare) {
    // short columns keep their width, long ones share what's left
    const fair = Math.floor(spare / n);
    const short = natural.map((w) => w <= fair);
    const left = spare - natural.reduce((a, w, i) => a + (short[i] ? w : 0), 0);
    const long = Math.max(1, short.filter((s) => !s).length);
    wide = natural.map((w, i) => (short[i] ? w : Math.floor(left / long)));
  }
  const line = (cells: string[], as?: As): RichLine[] => {
    const set_ = cells.map((c, i) => set(as ? [{ text: c, as }] : inline(c), wide[i]!));
    return Array.from({ length: Math.max(...set_.map((s) => s.length)) }, (_, k) =>
      set_.flatMap((s, i): Run[] => {
        const l = s[k] ?? [];
        return i === n - 1 ? l : [...l, { text: ' '.repeat(wide[i]! - lineWidth(l) + 2) }];
      }),
    );
  };
  const full = (r: string[]) => columns.map((_, i) => r[i] ?? '');
  return [...line(columns, 'bold'), [{ text: '─'.repeat(Math.min(room, wide.reduce((a, b) => a + b, 0) + 2 * (n - 1))), as: 'dim' }], ...rows.flatMap((r) => line(full(r)))];
}

const EIGHTHS = ' ▁▂▃▄▅▆▇█';
/** The 66 books as bars, Genesis on the left, with the cursor between the Testaments. Two cells to a book when there's room. */
export function books(counts: number[], room: number, tall = 6): { lines: RichLine[]; width: number } {
  const top = Math.max(1, ...counts);
  const each = room >= 66 * 2 + 3 ? 2 : 1;
  const bar = (n: number, row: number) => {
    // a book with any at all shows something
    const eighths = n ? Math.max(1, Math.round((n / top) * tall * 8)) : 0;
    return EIGHTHS[Math.max(0, Math.min(8, eighths - row * 8))]!;
  };
  const out: RichLine[] = [];
  for (let row = tall - 1; row >= 0; row--) {
    const half = (from: number, to: number) =>
      counts
        .slice(from, to)
        .map((n) => (each === 2 ? `${bar(n, row)} ` : bar(n, row)))
        .join('');
    out.push([{ text: half(0, 39), as: 'mark' }, { text: ' █ ', as: 'bold' }, { text: half(39, 66).trimEnd(), as: 'mark' }]);
  }
  return { lines: out, width: 66 * each + 3 };
}
