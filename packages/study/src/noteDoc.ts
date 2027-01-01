/**
 * A note as headings, paragraphs and lists, for an editor that shows them that
 * way (the desktop's). It takes in and gives back the same Markdown the phone's
 * editor does: anything past headings, bold, italic, crossing out and lists
 * stays as the characters it's written with, so nothing is ever lost.
 */
export type Mark = { type: 'bold' | 'italic' | 'strike' };
export interface Node {
  type: 'doc' | 'paragraph' | 'heading' | 'bulletList' | 'orderedList' | 'listItem' | 'text' | 'hardBreak';
  attrs?: { level?: number; start?: number };
  content?: Node[];
  text?: string;
  marks?: Mark[];
}

const ORDER = ['bold', 'strike', 'italic'] as const;

// ------------------------------------------------------------- Markdown to a page

interface Piece {
  text: string;
  /** a run of stars, underscores or tildes that could begin or end something, and how many are left of it */
  sign?: { of: '*' | '_' | '~'; left: number; opens: boolean; ends: boolean };
}
const SPACE = /^\s?$/;
const LETTER = /[\p{L}\p{M}\p{N}_]/u;
const DIGIT = /\d/;

/** A backslash makes a sign just a character. So does having a space, or for underscores a letter, on the wrong side: "2 * 3 * 4" and "snake_case" are left alone. */
function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let from = 0;
  let words = '';
  const flush = () => {
    if (words) out.push({ text: words });
    words = '';
  };
  for (const m of text.matchAll(/\\[*_~\\]|\*+|_+|~{2,}/g)) {
    words += text.slice(from, m.index);
    from = m.index + m[0].length;
    if (m[0][0] === '\\') {
      words += m[0][1];
      continue;
    }
    const of = m[0][0] as '*' | '_' | '~';
    const [before, after] = [text[m.index - 1] ?? '', text[from] ?? ''];
    const sum = of === '*' && DIGIT.test(before) && DIGIT.test(after);
    const opens = !SPACE.test(after) && !sum && !(of === '_' && LETTER.test(before));
    const ends = !SPACE.test(before) && !sum && !(of === '_' && LETTER.test(after));
    if (!opens && !ends) {
      words += m[0];
      continue;
    }
    flush();
    out.push({ text: '', sign: { of, left: m[0].length, opens, ends } });
  }
  words += text.slice(from);
  flush();
  return out;
}

/** The words of a line, and the marks on them. Signs pair up the way Markdown says, the nearest first. */
function inline(text: string): Node[] {
  const all = pieces(text);
  const on: Array<Set<Mark['type']>> = all.map(() => new Set());
  const open: number[] = [];
  for (let at = 0; at < all.length; at++) {
    const { sign } = all[at]!;
    if (!sign) continue;
    while (sign.ends && sign.left) {
      let k = open.length - 1;
      const fits = (i: number) => {
        const o = all[i]!.sign!;
        // a run that could do either only pairs with one it can't be mistaken for
        return o.of === sign.of && !((o.ends || sign.opens) && (o.left + sign.left) % 3 === 0 && (o.left % 3 || sign.left % 3));
      };
      while (k >= 0 && !fits(open[k]!)) k--;
      if (k < 0) break;
      const from = open[k]!;
      const opener = all[from]!.sign!;
      const many = Math.min(opener.left, sign.left) >= 2 ? 2 : 1;
      if (sign.of === '~' && many < 2) break;
      const type = sign.of === '~' ? 'strike' : many === 2 ? 'bold' : 'italic';
      for (let i = from + 1; i < at; i++) on[i]!.add(type);
      opener.left -= many;
      sign.left -= many;
      open.length = opener.left ? k + 1 : k;
    }
    if (sign.opens && sign.left) open.push(at);
  }
  const out: Node[] = [];
  all.forEach((p, i) => {
    const said = p.sign ? p.sign.of.repeat(p.sign.left) : p.text;
    if (!said) return;
    const marks = ORDER.filter((type) => on[i]!.has(type)).map((type) => ({ type }));
    const last = out.at(-1);
    if (last && (last.marks ?? []).map((m) => m.type).join() === marks.map((m) => m.type).join()) last.text += said;
    else out.push({ type: 'text', text: said, ...(marks.length ? { marks } : null) });
  });
  return out;
}

const HEADING = /^ {0,3}(#{1,6})\s+(.*\S)\s*$/;
const ITEM = /^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(.*)$/;
const width = (space: string) => space.replace(/\t/g, '    ').length;

/**
 * A page counts a list for itself, so only a list that's counted one by one is
 * shown as one. 1, 3 and 14 are somebody's own numbers, verses most likely, and
 * those lines stay the way they're written. All ones is how Markdown lets you
 * leave the counting to it.
 */
export function noteDoc(md: string): Node {
  const plain = new Set<number>();
  for (;;) {
    const { doc, own } = page(md, plain);
    if (!own.length) return doc;
    own.forEach((n) => plain.add(n));
  }
}
const counted = (said: readonly string[]): boolean => {
  const ones = said.every((n) => n === '1');
  return said.every((n, i) => n === (ones ? '1' : String(Number(said[0]) + i)));
};

/** `plain`: lines that aren't a list, whatever they begin with. `own`: the lines of lists with numbers of their own. */
function page(md: string, plain: ReadonlySet<number>): { doc: Node; own: number[] } {
  const doc: Node = { type: 'doc', content: [] };
  /** each list's numbers, and the lines they're on */
  const numbers = new Map<Node, Array<{ said: string; at: number }>>();
  /** the lists that are open, the innermost last */
  let lists: Array<{ list: Node; indent: number }> = [];
  /** the paragraph that the next line would go on with */
  let going: Node | null = null;
  const add = (n: Node) => (doc.content!.push(n), n);
  for (const [at, line] of md.replace(/\r\n?/g, '\n').split('\n').entries()) {
    if (!line.trim()) {
      going = null;
      continue;
    }
    const item = plain.has(at) ? null : ITEM.exec(line);
    // a line of stars is a rule, not a list: it stays as it's written
    if (item && !/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      const indent = width(item[1]!);
      const type = item[2] ? 'orderedList' : 'bulletList';
      while (lists.length && indent < lists.at(-1)!.indent) lists.pop();
      let top = lists.at(-1);
      const deeper = !!top && indent > top.indent + 1;
      if (!top || deeper || top.list.type !== type) {
        const list: Node = { type, ...(item[2] ? { attrs: { start: Number(item[2]) } } : null), content: [] };
        if (top && deeper) top.list.content!.at(-1)!.content!.push(list);
        else {
          if (top) lists.pop();
          const outer = lists.at(-1);
          if (outer) outer.list.content!.at(-1)!.content!.push(list);
          else add(list);
        }
        lists.push((top = { list, indent }));
      }
      if (item[2]) numbers.set(top.list, [...(numbers.get(top.list) ?? []), { said: item[2], at }]);
      going = { type: 'paragraph', content: inline(item[3]!.trimEnd()) };
      top.list.content!.push({ type: 'listItem', content: [going] });
      continue;
    }
    const inside = lists.length && width(/^\s*/.exec(line)![0]) > lists.at(-1)!.indent;
    if (!inside) {
      if (lists.length) going = null;
      lists = [];
    }
    const heading = inside ? null : HEADING.exec(line);
    if (heading) {
      add({ type: 'heading', attrs: { level: heading[1]!.length }, content: inline(heading[2]!) });
      going = null;
      continue;
    }
    const words = inline(line.trim());
    if (going) going.content!.push({ type: 'hardBreak' }, ...words);
    else {
      going = { type: 'paragraph', content: words };
      if (inside) lists.at(-1)!.list.content!.at(-1)!.content!.push(going);
      else add(going);
    }
  }
  if (!doc.content!.length) add({ type: 'paragraph' });
  return { doc, own: [...numbers.values()].filter((all) => !counted(all.map((n) => n.said))).flatMap((all) => all.map((n) => n.at)) };
}

// ------------------------------------------------------------- a page to Markdown

const SIGN = { bold: '**', strike: '~~' } as const;
const escaped = (text: string) => text.replace(/[*_~\\]/g, '\\$&');
/** Characters that would be read as marks next time get a backslash. Most stars and underscores wouldn't. */
const kept = (text: string): string => {
  const read = inline(text);
  return read.length === 1 && !read[0]!.marks && read[0]!.text === text ? text : escaped(text);
};
const has = (n: Node, type: Mark['type']) => !!n.marks?.some((m) => m.type === type);
const said = (run: Node[]) => run.map((n) => n.text ?? '').join('');

function words(run: Node[], left: ReadonlyArray<Mark['type']>, keep: (text: string) => string): string {
  const [type, ...rest] = left;
  if (!type) return keep(said(run));
  let out = '';
  for (let i = 0; i < run.length; ) {
    let j = i;
    while (j < run.length && has(run[j]!, type) === has(run[i]!, type)) j++;
    const within = words(run.slice(i, j), rest, keep);
    const [, before, middle, after] = /^(\s*)([^]*?)(\s*)$/.exec(within)!;
    if (!has(run[i]!, type) || !middle) out += within;
    else if (type === 'italic') {
      // beside a star of another kind, an underscore keeps the two apart
      const alone = !LETTER.test((out + before).slice(-1)) && !LETTER.test((after + (run[j]?.text ?? ''))[0] ?? '');
      const sign = alone && !middle!.includes('_') ? '_' : '*';
      out += `${before}${sign}${middle}${sign}${after}`;
    } else out += `${before}${SIGN[type]}${middle}${SIGN[type]}${after}`;
    i = j;
  }
  return out;
}
/** Each letter with its marks, to see whether two lines are the same one. */
const shape = (run: Node[]) => run.map((n) => (n.text ?? '').replace(/\s+/g, '').replace(/[^]/g, (c) => c + ORDER.map((type) => (has(n, type) ? 1 : 0)).join(''))).join('');
/** Marks end with the line they're on. Some that touch in the middle of a word can't be told apart again, and then a mark goes, never a word. */
function line(run: Node[]): string {
  const same = shape(run);
  const ways = [words(run, ORDER, kept), words(run, ORDER, escaped)].map((md) => md.trim());
  const right = ways.find((md) => shape(inline(md)) === same);
  if (right !== undefined) return right;
  ways.push(words(run, ['bold'], escaped).trim());
  return ways.find((md) => said(inline(md)) === said(run).trim()) ?? escaped(said(run).trim());
}
function lines(content: Node[] = []): string[] {
  const out: Node[][] = [[]];
  for (const n of content) n.type === 'hardBreak' ? out.push([]) : out.at(-1)!.push(n);
  return out.map(line);
}
function listed(list: Node, pad: string): string[] {
  const from = list.attrs?.start ?? 1;
  // a line with nothing on it was only somewhere to go on writing
  const items = (list.content ?? []).map((item) => (item.content ?? []).filter((n) => n.type !== 'paragraph' || lines(n.content).some(Boolean))).filter((item) => item.length);
  return items.flatMap((item, i) => {
    const sign = list.type === 'orderedList' ? `${from + i}. ` : '- ';
    const deeper = pad + ' '.repeat(sign.length);
    return item.flatMap((n, k) => {
      if (n.type === 'bulletList' || n.type === 'orderedList') return listed(n, deeper);
      const rows = lines(n.content).filter(Boolean);
      return k ? ['', ...rows.map((l) => deeper + l)] : rows.map((l, at) => (at ? deeper : pad + sign) + l);
    });
  });
}

export function noteMarkdown(doc: Node): string {
  const parts = (doc.content ?? []).map((n) => {
    if (n.type === 'bulletList' || n.type === 'orderedList') return listed(n, '').join('\n');
    if (n.type === 'heading') return `${'#'.repeat(n.attrs?.level ?? 2)} ${lines(n.content).join(' ')}`.trimEnd();
    return lines(n.content).join('\n');
  });
  // an empty line on the page is only space between two others
  return parts.filter((p) => p.replace(/^#+$/, '').trim()).join('\n\n');
}
