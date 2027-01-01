/** The sentences of a report, the same wherever they're marked: in the app, on a computer, and on the gateway when an agent marks them. */

/** A sentence as it's read, without what makes a word bold or a line a list. */
export const plainWords = (text: string): string => text.replace(/[*_`]+/g, '').replace(/\s+/g, ' ').trim();

/** Research that isn't laid out in parts may say how sure it is at the start of a paragraph. That's set apart, and isn't in a mark. */
export const LABELLED = /^\W*(OBSERVED|PATTERN|INFERENCE)\W*?:?\**\s+([\s\S]*)$/;

/** Picked sentences in the order they're read. `text` is all of it. */
export function asRead(quotes: Iterable<string>, text: string): string[] {
  const plain = plainWords(text);
  const at = (q: string) => (plain.indexOf(q) + plain.length + 1) % (plain.length + 1); // one that isn't found goes last
  return [...new Set(quotes)].map((q) => [at(q), q] as const).sort((a, b) => a[0] - b[0]).map(([, q]) => q);
}

/** Ends with a full stop and yet goes on: "v. 5", "cf.", "1 Cor. 13", "C. S. Lewis". */
const SHORT = /(?:^|[\s(\[“"'])(?:vv?|ch|chs|chap|cf|e\.g|i\.e|viz|ca|c|lit|Heb|Gk|Gr|Aram|Lat|trans|ed|eds|vol|no|nos|p|pp|ff?|St|Mr|Mrs|Ms|Dr|Rev|Prof|Jr|Sr|vs|[A-Z]|Gen|Ex|Exod|Lev|Num|Deut|Josh|Judg|Sam|Kgs|Chr|Chron|Neh|Est|Esth|Ps|Pss|Prov|Eccl|Song|Isa|Jer|Lam|Ezek|Dan|Hos|Obad|Jon|Mic|Nah|Hab|Zeph|Hag|Zech|Mal|Matt|Mk|Lk|Jn|Rom|Cor|Gal|Eph|Phil|Col|Thess|Tim|Tit|Philem|Jas|Pet|Jude)\.$/;

/**
 * A paragraph cut into its sentences. Put together again they're the paragraph,
 * to the letter: each keeps the space after it.
 */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const m of text.matchAll(/([.!?…]+)(["'”’)\]*_]*)(\s+)/g)) {
    const stop = m.index + m[1]!.length;
    const end = m.index + m[0].length;
    if (end >= text.length) break;
    // the next one starts with a capital or a number, or with a word in Greek or Hebrew
    if (!/^[*_("“‘'\[]*[\p{Lu}\p{Lo}\p{N}\u0370-\u03ff\u1f00-\u1fff]/u.test(text.slice(end))) continue;
    if (m[1] === '.' && !m[2] && SHORT.test(text.slice(from, stop))) continue;
    out.push(text.slice(from, end));
    from = end;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

/** Bold or italics that a piece of Markdown begins and doesn't end. */
function unclosed(md: string): string {
  const bold = (md.match(/\*\*/g)?.length ?? 0) % 2 === 1;
  const rest = md.replace(/\*\*/g, '').replace(/\*[^*\n]+\*/g, '');
  return (bold ? '**' : '') + (/(?<![\w*])\*(?=[^\s*])/.test(rest) ? '*' : '');
}

/** A line of a report, a sentence at a time: what a mark on it holds, and the Markdown to show. Bold that runs over several sentences is bold in each. */
export function toMark(line: string): Array<{ quote: string; md: string }> {
  let open = '';
  const whole = !unclosed(line);
  return sentences(line).map((s) => {
    const begun = open + s;
    open = whole ? unclosed(begun) : '';
    const words = begun.trimEnd();
    return { quote: plainWords(s), md: words + [...(open.match(/\*\*|\*/g) ?? [])].reverse().join('') + begun.slice(words.length) };
  });
}

/** What makes a line a heading, a quote or part of a list. */
const LEAD = /^[ \t]*(?:(?:#{1,6}|>|[-*+•]|\d{1,3}[.)])[ \t]+)+/;
/** The words in a report's parts. Where a passage is isn't a sentence. */
const textsIn = (x: unknown): string[] => (typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(textsIn) : typeof x === 'object' && x !== null ? Object.entries(x).flatMap(([k, v]) => (k === 'ref' ? [] : textsIn(v))) : []);

/** Every sentence of a piece of research, as a mark on it would hold it. A report's are in its parts: its text has the Bible's words in it too. */
export function quotesIn(r: { summary?: string | null; body_md: string; blocks?: unknown }): string[] {
  const said = plainWords(`${r.summary ?? ''}\n${r.body_md}`);
  const lines = [r.summary ?? '', ...(Array.isArray(r.blocks) ? textsIn(r.blocks) : [r.body_md])].flatMap((t) => t.split('\n'));
  const all = lines.flatMap((line) => {
    const bare = line.replace(LEAD, '');
    return toMark(LABELLED.exec(bare)?.[2] ?? bare).map((s) => s.quote);
  });
  return [...new Set(all)].filter((q) => q.includes(' ') && said.includes(q));
}
/** The sentences someone means by some words of a report: that one, each of several, or the one those words are part of. */
export function quotesFor(all: readonly string[], given: string): string[] {
  const want = plainWords(given.replace(LEAD, ''));
  if (all.includes(want)) return [want];
  const several = all.filter((q) => want.includes(q));
  if (several.length) return several;
  return want.split(' ').length < 3 ? [] : all.filter((q) => q.includes(want)).slice(0, 1);
}
