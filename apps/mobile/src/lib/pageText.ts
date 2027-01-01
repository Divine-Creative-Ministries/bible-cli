/** What was read off a picture, put the way it was meant: columns in order, lines joined into paragraphs, lists as lists. */
import type { Page, Piece } from '../../modules/read-page';

/** Part of a picture: 0 to 1 across, and 0 to 1 down from the top. */
export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

const median = (all: number[]) => [...all].sort((a, b) => a - b)[all.length >> 1] ?? 0;
const right = (p: Piece) => p.x + p.w;
const bottom = (p: Piece) => p.y + p.h;

/** Two columns are read one after the other. What runs across both of them divides the page. */
export function inOrder(lines: readonly Piece[]): Piece[] {
  const byHeight = [...lines].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  // where the fewest lines are cut through, near the middle of what's written
  const from = Math.min(...lines.map((l) => l.x));
  const to = Math.max(...lines.map(right));
  let gutter = 0;
  let cut = Infinity;
  for (let k = 0.35; k <= 0.65; k += 0.02) {
    const at = from + (to - from) * k;
    const n = lines.filter((l) => l.x < at - 0.005 && right(l) > at + 0.005).length;
    if (n < cut || (n === cut && Math.abs(k - 0.5) < Math.abs((gutter - from) / (to - from) - 0.5))) [gutter, cut] = [at, n];
  }
  const crosses = (l: Piece) => l.x < gutter - 0.005 && right(l) > gutter + 0.005;
  const left = lines.filter((l) => !crosses(l) && l.x < gutter).length;
  const other = lines.length - left - cut;
  if (cut > lines.length * 0.12 || Math.min(left, other) < Math.max(3, lines.length * 0.2)) return byHeight;
  const out: Piece[] = [];
  let columns: [Piece[], Piece[]] = [[], []];
  const turn = () => {
    out.push(...columns[0], ...columns[1]);
    columns = [[], []];
  };
  for (const l of byHeight) {
    if (crosses(l)) {
      turn();
      out.push(l);
    } else columns[l.x < gutter ? 0 : 1].push(l);
  }
  turn();
  return out;
}

const BULLET = /^\s*(?:[-–—•·●○◦▪▫■□*»›→]|°(?=\s))\s*(?=\S)/u;
const NUMBER = /^\s*(\d{1,2})\s?[.)]\s+(?=\S)/;
const listed = (text: string) => BULLET.test(text) || NUMBER.test(text);

type Block = Piece & { title: boolean };

/** Lines that run on into each other, made whole again. */
function joined(lines: Piece[]): Block[] {
  const tall = median(lines.map((l) => l.h));
  /** how far across lines in the same column go */
  const margin = (p: Piece) => {
    const edges = lines.filter((l) => Math.min(right(l), right(p)) - Math.max(l.x, p.x) > Math.min(l.w, p.w) * 0.6).map(right).sort((a, b) => a - b);
    return edges[Math.floor(edges.length * 0.85)] ?? 1;
  };
  const out: Block[] = [];
  let last: Piece | null = null;
  lines.forEach((l, i) => {
    const block = out.at(-1);
    const first = l.text.split(/\s/, 1)[0]!.length / Math.max(1, l.text.length);
    const runsOn =
      block &&
      last &&
      !block.title &&
      !listed(l.text) &&
      // back at the top is the next column, and a sentence can run over
      (l.y < last.y - tall ? !/[.!?:"”]$/.test(last.text) : l.y - bottom(last) < tall * 0.9) &&
      // there wasn't room for the next word
      right(last) + l.w * first + 0.06 >= margin(last);
    if (runsOn) {
      const split = /\p{L}[-‐¬]$/u.test(block.text) && /^\p{Ll}/u.test(l.text);
      block.text = split ? block.text.slice(0, -1) + l.text : `${block.text} ${l.text}`;
      block.h = Math.max(bottom(l), bottom(block)) - block.y;
    } else out.push({ ...l, title: i === 0 && l.h >= tall * 1.3 && lines.length > 2 && l.text.split(' ').length <= 10 && !/[.,;]$/.test(l.text) });
    last = l;
  });
  return out;
}

/** The page as a note: its title as a heading, its lists as lists, and a space between paragraphs. */
export function asNote(page: Page): string {
  const blocks: Block[] = page.paragraphs?.length ? page.paragraphs : joined(inOrder(page.lines));
  const out: string[] = [];
  /** how far in each level of the list so far begins */
  let levels: number[] = [];
  let numbered = false;
  for (const b of blocks) {
    // on its own, a tall thin stroke is the word I
    const text = b.text.replace(/\s+/g, ' ').trim().replace(/(?<![^\s“"'(])[tl|](?= [\p{L}’'])/gu, 'I');
    if (!text) continue;
    const number = NUMBER.exec(text);
    const bullet = number ? null : BULLET.exec(text);
    // a dash and nothing else is a line somebody drew
    if (!number && /^[-–—_=~.·•*\s]+$/.test(text)) continue;
    if (!number && !bullet) {
      levels = [];
      out.push(`${out.length ? '\n' : ''}${b.title && text.split(' ').length <= 12 ? '## ' : ''}${text}`);
      continue;
    }
    while (levels.length > 1 && b.x < levels.at(-1)! - 0.02) levels.pop();
    // from dots to numbers is another list
    if (levels.length === 1 && numbered !== !!number && b.x < levels[0]! + 0.035) levels = [];
    if (!levels.length) {
      numbered = !!number;
      if (out.length) out.push('');
    }
    if (!levels.length || b.x > levels.at(-1)! + 0.035) levels.push(b.x);
    out.push(`${'    '.repeat(levels.length - 1)}${number ? `${number[1]}. ` : '- '}${text.slice((number ?? bullet)![0].length)}`);
  }
  return out.join('\n').trim();
}

/** The lines inside a frame, in order. One counts when the middle of it is in there. */
export function linesIn(page: Page, frame?: Frame): string[] {
  const inside = frame ? page.lines.filter((l) => l.y + l.h / 2 >= frame.y && l.y + l.h / 2 <= frame.y + frame.h && l.x + l.w / 2 >= frame.x && l.x + l.w / 2 <= frame.x + frame.w) : page.lines;
  return (page.paragraphs ? inside : inOrder(inside)).map((l) => l.text);
}
