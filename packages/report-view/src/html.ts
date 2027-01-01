/**
 * A study report as HTML. Pure: the same report always gives the same markup,
 * and everything an agent wrote is escaped. style.css gives it the look.
 */
import {
  booksIn,
  markParts,
  passageKey,
  type PassageText,
  type Place,
  type Report,
  type ReportBlock,
  type ReportItem,
  type WordFacts,
  type WordMeant,
} from '@bible-cli/api-schema';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { cursorBox, cuts, fanPath, pages, R, wedge } from '@bible-cli/open-light/fan';
import { frameFor, threadsPath, threadTo, type Thread } from '@bible-cli/open-light/threads';

export const e = (s: string): string => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const n1 = (v: number) => String(+v.toFixed(1));
const bookName = (n: number) => byBookNum.get(n)?.name ?? '';
export const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;

// written as codes: these letters can be stored in two ways, and one of them breaks a range
const HEBREW = /[֐-׿יִ-ﭏ][֐-׿יִ-ﭏ\s]*/g;
const GREEK = /[Ͱ-Ͽἀ-῿][Ͱ-Ͽἀ-῿̀-ͯ’'\s]*/g;
/** Greek and Hebrew inside a sentence, each in its own face, on text that's already escaped. */
const scripts = (html: string) => html.replace(HEBREW, (m) => `<span lang="he" dir="rtl">${m.trimEnd()}</span>${/\s$/.test(m) ? ' ' : ''}`).replace(GREEK, (m) => `<span lang="grc">${m.trimEnd()}</span>${/\s$/.test(m) ? ' ' : ''}`);
export const line = (s: string): string => scripts(e(s));

/** The little Markdown agents use: bold, italics, lists, headings. Everything else is shown as written; links lose their address. */
export function inline(s: string): string {
  return line(s.replace(/\[([^\]\n]+)\]\((?:[^()\s]|\([^()\s]*\))+\)/g, '$1'))
    .replace(/\*\*((?:[^*\n]|\*[^*\n]+\*)+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])[*_]([^*_\n]+)[*_](?![\w*])/g, '$1<em>$2</em>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>');
}
export function markdown(md: string): string {
  const out: string[] = [];
  for (const part of md.split(/\n{2,}/)) {
    let list: { tag: 'ul' | 'ol'; items: string[] } | null = null;
    let para: string[] = [];
    const flush = () => {
      if (para.length) out.push(`<p>${para.join('<br>')}</p>`);
      if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${i}</li>`).join('')}</${list.tag}>`);
      para = [];
      list = null;
    };
    for (const raw of part.split('\n')) {
      if (!raw.trim()) continue;
      const head = raw.match(/^#{1,6}\s+(.+)$/);
      const item = raw.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/);
      if (head) {
        flush();
        out.push(`<h3>${inline(head[1]!)}</h3>`);
      } else if (item) {
        const tag = item[1] ? 'ol' : 'ul';
        if (!list || list.tag !== tag) {
          flush();
          list = { tag, items: [] };
        }
        list.items.push(inline(item[2]!));
      } else {
        if (list) flush();
        para.push(inline(raw.replace(/^>\s?/, '')));
      }
    }
    flush();
  }
  return out.join('');
}

const BOXES = { '[ ] ': '', '[x] ': ' data-done', '[X] ': ' data-done' } as const;
/** A note's words: what reports have, and quotes and checkboxes besides. */
export function noteWords(md: string): string {
  const runs: Array<{ quote: boolean; lines: string[] }> = [];
  for (const raw of md.replace(/\s+(?=(?:OBSERVED|PATTERN|INFERENCE):)/g, '\n\n').split('\n')) {
    const quote = /^\s*>/.test(raw);
    const last = runs.at(-1);
    if (last?.quote === quote) last.lines.push(raw);
    else runs.push({ quote, lines: [raw] });
  }
  return runs
    .map(({ quote, lines }) => (quote ? `<blockquote class="q">${markdown(lines.map((l) => l.replace(/^\s*>\s?/, '')).join('\n'))}</blockquote>` : markdown(lines.join('\n'))))
    .join('')
    // how sure an agent is of what comes next stands over it
    .replace(/<p>(?:<strong>)?(OBSERVED|PATTERN|INFERENCE):?(?:<\/strong>)?:?(?:\s|<br>)+/g, '<p class="sure ref">$1</p><p>')
    .replace(/<li>(\[[ xX]\] )/g, (_, box: keyof typeof BOXES) => `<li class="box"${BOXES[box]}><span class="sr">${BOXES[box] ? 'Done: ' : 'To do: '}</span>`);
}

// ------------------------------------------------------------------- the fan

const { x: cx, y: cy, width: cw, height: ch } = cursorBox('full');
const cursor = `<rect class="cur" x="${n1(cx)}" y="${n1(cy)}" width="${n1(cw)}" height="${n1(ch)}"/>`;

/** Whole pages lit for the books a report is about. */
function coverFan(report: Report): string {
  const books = booksIn(report.anchors);
  const lit = pages.full.filter((p) => books[p.book - 1]).map((p) => wedge(p, cuts.full.hole)).join('');
  return `<svg class="fan" viewBox="0 0 300 150" aria-hidden="true"><path class="dim" d="${fanPath.full}"/><path class="lit" d="${lit}"/>${cursor}</svg>`;
}

/** How often each book has something, and what's counted: the times a word is used, or the verses that say something. */
interface Counted {
  total: number;
  books: readonly number[];
  /** "μένω is used" */
  says: string;
  one: 'time' | 'verse';
}
/** One page for each book, longer where there's more. Each page is its own shape, so a pointer can pick it. */
function countFan(w: Counted): string {
  const { hole } = cuts.full;
  const max = Math.max(1, ...w.books);
  const page = (p: (typeof pages.full)[number]) => {
    const v = w.books[p.book - 1] ?? 0;
    return v ? `<path class="lit" data-book="${p.book}" data-n="${v}" d="${wedge(p, hole, hole + 11 + ((R - hole - 11) * v) / max)}"/>` : '';
  };
  const top = w.books.map((v, i) => ({ v, name: bookName(i + 1) })).filter((b) => b.v).sort((a, b) => b.v - a.v).slice(0, 3);
  const says = !w.total ? `${w.says} in no ${w.one}.` : `${w.says} ${w.one === 'verse' ? 'in ' : ''}${many(w.total, w.one)} in ${many(top.length < 3 ? top.length : w.books.filter(Boolean).length, 'book')}. Most in ${top.map((b) => `${b.name}, ${b.v}`).join('; ')}.`;
  return `<svg class="fan" data-fan viewBox="0 0 300 150" role="img" aria-label="${e(says)}"><path class="dim" d="${fanPath.full}"/>${pages.full.map(page).join('')}${cursor}</svg>`;
}

/** Threads from the first passage to each of the others. */
export function threadFan(stops: ReadonlyArray<Pick<Place, 'start' | 'end'>>): string {
  const from = stops[0]!;
  const threads: Thread[] = stops.slice(1).map((s) => threadTo(from.start, { start: s.start, end: s.end, votes: 1 }));
  const box = frameFor(threads);
  const lit = new Set(threads.map((t) => t.book));
  const page = (b: number, extra: number) => {
    const p = pages.full[b - 1]!;
    return wedge({ angle: p.angle, wide: p.wide * 1.35 }, cuts.full.hole - 4, R + extra);
  };
  return `<svg class="threads" viewBox="${n1(box.x)} ${n1(box.y)} ${n1(box.width)} ${n1(box.height)}" aria-hidden="true"><path class="dim" d="${fanPath.full}"/>${[...lit].map((b) => `<path class="lit" d="${page(b, 0)}"/>`).join('')}${cursor}${threads
    .map((t, i) => `<path class="thread" pathLength="1" data-stop="${i + 1}" d="${threadsPath([t], 1)}"/>`)
    .join('')}<path class="here" d="${page(Math.floor(from.start / 1e6), 6)}"/></svg>`;
}

/** Every page at rest, for a place with nothing in it. */
export const restFan = `<svg class="restfan" viewBox="0 0 300 150" aria-hidden="true"><path class="dim" d="${fanPath.full}"/>${cursor}</svg>`;

/** "In John 3:8 it means wind, blowing, to blow; and Spirit": a line under the two of them. */
const meantHtml = (m: WordMeant) => `<p class="meant">In ${e(m.ref)} it means ${m.says.map((either) => either.map((s) => `<b>${e(s)}</b>`).join(', or ')).join('; and ')}</p>`;
/** A Greek or Hebrew word, large, beside the books it's in, with what it means in the verse it was looked up from. */
export function wordHtml(w: WordFacts, means?: WordMeant): string {
  const hebrew = w.strongs.startsWith('H');
  return `<div class="night word"><div class="lemma"><p class="big" lang="${hebrew ? 'he' : 'grc'}"${hebrew ? ' dir="rtl"' : ''}>${e(w.lemma)}</p><p class="said">${w.translit ? `<i>${e(w.translit)}</i> ` : ''}<span class="ref">${e(w.strongs)}</span></p>${w.gloss ? `<p class="gloss">${line(w.gloss)}</p>` : ''}</div>${countHtml(w)}${means ? meantHtml(means) : ''}</div>`;
}
/** The books something is in, and how much of it. */
export function countedHtml(w: Counted): string {
  const count = w.total ? `${many(w.total, w.one)} in ${many(w.books.filter(Boolean).length, 'book')}` : `In no ${w.one}`;
  return `<div class="count">${countFan(w)}<p data-count data-one="${w.one}" data-rest="${count}">${count}</p></div>`;
}
/** The books a word is in, and how many times. */
export const countHtml = (w: WordFacts): string => countedHtml({ ...w, says: `${w.lemma} is used`, one: 'time' });

// ----------------------------------------------------------------- the parts

const SURE = { observed: ['Observed', 'it’s in the text'], pattern: ['Pattern', 'it was counted'], inference: ['Inference', 'it’s a reading of the text'] } as const;

/** Underlines the words the agent pointed at, wherever they stand in the verse. */
export const marked = (text: string, mark: readonly string[]) => markParts(text, mark).map((part, i) => (i % 2 ? `<mark>${e(part)}</mark>` : e(part))).join('');

function verses(p: PassageText | undefined, mark: readonly string[] = []): string | null {
  if (!p?.verses.length) return null;
  const chapter = Math.floor(p.verses[0]!.id / 1000);
  return p.verses
    .map((v) => {
      const at = Math.floor(v.id / 1000) === chapter ? String(v.id % 1000) : `${Math.floor(v.id / 1000) % 1000}:${v.id % 1000}`;
      return `${p.verses.length > 1 && v.id % 1000 ? `<sup>${at}</sup>` : ''}${marked(v.text, mark)}`;
    })
    .join(' ');
}

const heading = (b: { heading?: string }) => (b.heading ? `<h2>${line(b.heading)}</h2>` : '');
const note = (b: { note?: string }) => (b.note ? `<div class="note">${markdown(b.note)}</div>` : '');

export interface DrawOptions {
  /** the chat can be handed a question to talk about */
  canAsk?: boolean;
  /** the words are still on their way */
  waiting?: boolean;
  /** where a passage can be read, when there's a page for it */
  href?: (at: Place) => string;
}

function block(b: ReportBlock, passages: Record<string, PassageText>, o: DrawOptions): string {
  const where = (at: Place | undefined) => (!at ? '' : o.href ? `<a class="ref" href="${e(o.href(at))}">${e(at.ref)}</a>` : `<span class="ref">${e(at.ref)}</span>`);
  const missing = `<p class="missing">${o.waiting ? '<i class="cursor"></i>' : 'Open this passage in Bible CLI to read it.'}</p>`;
  switch (b.type) {
    case 'text': {
      const [name, means] = b.label ? SURE[b.label] : ['', ''];
      return `<section class="text"${b.label ? ` data-sure="${b.label}"` : ''}>${heading(b)}${b.label ? `<p class="sure"><b>${name}</b> ${means}</p>` : ''}${markdown(b.text)}</section>`;
    }
    case 'idea':
      return `<section class="idea"><p>${line(b.text)}</p>${where(b.at)}</section>`;
    case 'scripture': {
      const words = verses(passages[passageKey(b.at, b.translation)], b.mark);
      return `<section>${heading(b)}<figure class="passage"><figcaption>${where(b.at)}<span class="version">${e(b.translation)}</span></figcaption>${words ? `<blockquote>${words}</blockquote>` : missing}</figure>${note(b)}</section>`;
    }
    case 'compare':
      return `<section>${heading(b)}<figure class="passage"><figcaption>${where(b.at)}</figcaption><dl class="versions">${b.translations
        .map((t) => `<dt class="version">${e(t)}</dt><dd>${verses(passages[passageKey(b.at, t)]) ?? missing}</dd>`)
        .join('')}</dl></figure>${note(b)}</section>`;
    case 'word':
      return `<section>${heading(b)}${wordHtml(b.word)}${note(b)}</section>`;
    case 'outline':
      return `<section>${heading(b)}<ol class="outline">${b.items.map((i) => `<li>${where(i.at)}<p>${inline(i.text)}</p></li>`).join('')}</ol></section>`;
    case 'thread': {
      const stops = b.items.filter((i): i is ReportItem & { at: Place } => !!i.at);
      return `<section>${heading(b)}<div class="night through">${stops.length > 1 ? threadFan(stops.map((s) => s.at)) : ''}<ol class="stops">${stops.map((i, k) => `<li data-stop="${k}">${where(i.at)}<p>${inline(i.text)}</p></li>`).join('')}</ol></div></section>`;
    }
    case 'table':
      return `<section>${heading(b)}<table><thead><tr>${b.columns.map((c) => `<th scope="col">${line(c)}</th>`).join('')}</tr></thead><tbody>${b.rows
        .map((r) => `<tr>${r.map((c, i) => (i ? `<td data-label="${e(b.columns[i] ?? '')}">${inline(c)}</td>` : `<th scope="row">${inline(c)}</th>`)).join('')}</tr>`)
        .join('')}</tbody></table></section>`;
    case 'questions':
      return `<section>${heading(b)}<ol class="questions">${b.items
        .map((i) => `<li><div><p>${inline(i.text)}</p>${where(i.at)}${o.canAsk ? `<button type="button" class="ask" data-ask="${e(i.at ? `${i.text} (${i.at.ref})` : i.text)}">Talk about this</button>` : ''}</div></li>`)
        .join('')}</ol></section>`;
    default:
      return '';
  }
}

export function reportHtml(report: Report, passages: Record<string, PassageText>, o: DrawOptions = {}): string {
  const refs = report.refs.slice(0, 4);
  const more = report.refs.length - refs.length;
  return `<header class="cover"><p class="refs">${refs.map((r) => e(r)).join(' · ')}${more > 0 ? ` · ${more} more` : ''}</p><h1>${line(report.title)}</h1>${report.summary ? `<p class="summary">${line(report.summary)}</p>` : ''}${coverFan(report)}</header><div class="parts">${report.blocks
    .map((b) => block(b, passages, o))
    .join('')}${report.sources.length ? `<section class="sources"><h2>What it was made from</h2><ul>${report.sources.map((s) => `<li>${line(s)}</li>`).join('')}</ul></section>` : ''}</div>`;
}
