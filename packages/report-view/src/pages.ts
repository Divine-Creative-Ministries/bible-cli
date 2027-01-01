/**
 * Pages of the app as HTML, for a chat: the card a verse is quoted on, what an
 * agent changed, the reader, the panel that comes up on a verse, the journal,
 * questions and plans. They look and read the way the phone's do. Pure: the same page always gives the same markup, and everything
 * a person or an agent wrote is escaped. reader.ts makes them answer a tap, and
 * pages.css gives them the look.
 */
import {
  agentApp,
  agentInitials,
  compared,
  IN_FRONT,
  markParts,
  type AppPage,
  type CanEdit,
  type CardLook,
  type CardPassage,
  type Certainty,
  type ChapterPart,
  type Cut,
  type EverywherePage,
  type HighlightColorKey,
  type HighlightKey,
  type NoteCard,
  type NoteType,
  type OwnHue,
  type PageChapter,
  type PageKind,
  type PageMark,
  type PageNote,
  type PageWord,
  type PassageText,
  type Piece,
  type PlanCard,
  type PlanDay,
  type QuestionCard,
  type QuestionStatus,
  type ReportBlock,
  type Scene,
  type WordFacts,
  type WordUses,
} from '@bible-cli/api-schema';
import { byBookNum, formatRange } from '@divine-creative-ministries/bible-core';
import { doubtedAt } from '@bible-cli/footnotes';
import { colorOn, leanOf, notchPath, PAGE_OF, rayPath, smallWheel } from '@bible-cli/open-light/hues';
import type { IconName } from '@bible-cli/open-light/icons';
import { chapterBook, chapterName, passageName, plainRef } from '@bible-cli/scripture/names';
import { dayOf } from '@bible-cli/study/days';
import { answeredLine, prayedSince } from '@bible-cli/study/prayerWords';
import { artOf, tileOf, type ArtName } from '@bible-cli/study/providerArt';
import { passageSound, stretch, type Hearable } from './aloud.ts';
import { echoesHtml } from './echoes.ts';
import { findHtml } from './find.ts';
import { journeyHtml } from './journey.ts';
import { countedHtml, countHtml, e, line, many, marked, noteWords, reportHtml, restFan, threadFan, wordHtml } from './html.ts';
import { does, hearButton, icon, lineOf, more, nameRow, openPill, passageAt, passageCard, readBy, refTo, round, STATE, state, turnTo, versesText, type Look, type NoteHere, type Turn } from './parts.ts';
import { namedHtml } from './named.ts';
import { begins, isQuiz, learnHtml, quizHtml, type Learning, type Quizzing } from './practice.ts';
import { timeHtml } from './time.ts';

export type BiblePage = Extract<AppPage, { kind: 'bible' }>;
export type VersePage = Extract<AppPage, { kind: 'verse' }>;
export type CardPage = Extract<AppPage, { kind: 'card' }>;
export type ChangePage = Extract<AppPage, { kind: 'change' }>;
export type KeptPage = Extract<AppPage, { kind: 'kept' }>;
export type BesidePage = Extract<AppPage, { kind: 'beside' }>;
export type TodayPage = Extract<AppPage, { kind: 'today' }>;

// ------------------------------------------------------------------ small parts

/** A kind of highlight: which one, and where its color is on the fan when it's one the user picked. */
interface Kind {
  color: string;
  hue?: OwnHue | undefined;
}
const plainOf = (key: string): HighlightColorKey => {
  const plain = key.split('.')[0]!;
  return Object.hasOwn(PAGE_OF, plain) ? (plain as HighlightColorKey) : 'amber';
};
/** Puts its color on something. One the user picked brings its own along: behind words, behind them after dark, and by itself. */
const wears = ({ color, hue }: Kind, on: 'hl' | 'bar' = 'hl') =>
  hue ? ` data-${on}="own" style="--l:${colorOn('light', hue)};--d:${colorOn('dark', hue)};--s:${colorOn('swatch', hue)}"` : ` data-${on}="${plainOf(color)}"`;
/** Its notch, because color alone isn't enough: a ray of the fan, where its color is on it. By a verse number, or cut into the edge of its swatch. */
const cut = (d: (lean: number) => string, { color, hue }: Kind) => `<svg class="mk" viewBox="0 0 20 20" aria-hidden="true"><path d="${d(leanOf(hue ?? { page: PAGE_OF[plainOf(color)] }))}"/></svg>`;
const ray = (k: Kind) => cut(rayPath, k);
const notch = (k: Kind) => cut(notchPath, k);

/** The fan in its colors: the way to all of yours. */
const WHEEL = `<svg viewBox="0 0 300 150" aria-hidden="true">${smallWheel.map((p) => `<path d="${p.d}" fill="${p.fill}"/>`).join('')}</svg>`;

/** The agent's own app icon, or its initials when we don't know it. */
export function agentIcon(name: string, size = 24): string {
  const app = agentApp(name);
  if (!app) return `<span class="ag none" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px" aria-hidden="true">${e(agentInitials(name))}</span>`;
  const art: ArtName = app === 'vscode' ? 'copilot' : app;
  const { paths, gradients } = artOf(art);
  const { paper, ink, fill } = tileOf(art);
  const inner = Math.round(size * fill);
  const colors = (gradients ?? []).map((g) => `<linearGradient id="${g.id}" gradientUnits="userSpaceOnUse" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}">${g.stops.map((s) => `<stop offset="${s.at}" stop-color="${s.color}" stop-opacity="${s.opacity ?? 1}"/>`).join('')}</linearGradient>`);
  return `<span class="ag" style="width:${size}px;height:${size}px;background:${paper}" aria-hidden="true"><svg width="${inner}" height="${inner}" viewBox="0 0 24 24">${colors.length ? `<defs>${colors.join('')}</defs>` : ''}${paths.map((p) => `<path d="${p.d}" fill="${p.fill ?? ink}"${p.evenOdd ? ' fill-rule="evenodd"' : ''}/>`).join('')}</svg></span>`;
}

const DAY = 86_400_000;
/** "Today", "Yesterday", "Tuesday", "Dec 3", and the year once it's another one. */
export function ago(iso: string | null, now: number): string {
  if (!iso) return 'Just now';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const days = Math.ceil((midnight - at.getTime()) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return at.toLocaleDateString('en-US', { weekday: 'long' });
  return at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(at.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) });
}

const refsTo = (refs: readonly string[], o: Look, most = 6) => (refs.length ? `<p class="rls">${refs.slice(0, most).map((r) => refTo(r, o)).join('')}${refs.length > most ? `<span class="ref">${refs.length - most} more</span>` : ''}</p>` : '');
const byline = (who: string | null, agents: string, yours: string, when: string) => `<p class="by">${who ? `${agentIcon(who)}<span><b>${e(who)}</b> ${agents}${when ? ` · ${when}` : ''}</span>` : `<span>${yours}${when ? ` · ${when}` : ''}</span>`}</p>`;

export const TYPE_NAME: Record<NoteType, string> = { journal: 'Journal', sermon: 'Sermon', observation: 'Observation', question: 'Question', prayer: 'Prayer', conclusion: 'Conclusion' };
const VERSION: Record<string, string> = { BSB: 'Berean Standard Bible', KJV: 'King James Version', WEB: 'World English Bible', ASV: 'American Standard Version' };
const versionName = (t: string) => (Object.hasOwn(VERSION, t) ? VERSION[t]! : t);

/** Research that was saved as plain words, with how sure it is of each part set beside it, as a report has it. */
function inParts(b: ReportBlock): ReportBlock[] {
  if (b.type !== 'text' || b.label) return [b];
  const out: Array<Extract<ReportBlock, { type: 'text' }>> = [];
  for (const part of b.text.split(/\n{2,}|\s+(?=(?:OBSERVED|PATTERN|INFERENCE):)/)) {
    const [, label, text] = /^\W*(OBSERVED|PATTERN|INFERENCE)\W*?:?\**\s+([\s\S]*)$/.exec(part) ?? [];
    const last = out.at(-1);
    if (label) out.push({ type: 'text', label: label.toLowerCase() as Certainty, text: text! });
    else if (last && !last.label) last.text += `\n\n${part}`;
    else out.push({ type: 'text', text: part });
  }
  return b.heading && out[0] ? [{ ...out[0], heading: b.heading }, ...out.slice(1)] : out;
}

const empty = (title: string, body: string, more = '') => `<div class="empty">${restFan}<h2>${title}</h2><p>${body}</p>${more}</div>`;

// ------------------------------------------------------------------- the reader

/** The highlight a verse wears: the latest one over it. */
const markOn = (id: number, marks: readonly PageMark[]) => marks.filter((h) => h.start <= id && h.end >= id).at(-1);

/** The highlights with these verses in another color, or with none. What's left of the ones that were there stays. */
export function recolor(marks: readonly PageMark[], verses: readonly number[], next: Pick<PageMark, 'color' | 'meaning' | 'hue'> | null): PageMark[] {
  const hit = new Set(verses);
  const left = marks.flatMap((m) => {
    const out: PageMark[] = [];
    for (let v = m.start; v <= m.end; v++) {
      if (hit.has(v)) continue;
      const last = out.at(-1);
      if (last?.end === v - 1) last.end = v;
      else out.push({ ...m, start: v, end: v });
    }
    return out;
  });
  return next ? [...left, ...verses.map((v) => ({ start: v, end: v, ...next }))] : left;
}

/** The number of each verse in a chapter, in order. */
export const versesIn = (parts: readonly ChapterPart[]): number[] => [...new Set(parts.flatMap((p) => (typeof p === 'string' ? [] : (p.slice(1) as Piece[]).map(([v]) => v))))];
/** What the verses say, for copying and for telling the agent. */
export const wordsOf = (parts: readonly ChapterPart[], only: ReadonlySet<number>): string =>
  parts.flatMap((p) => (typeof p === 'string' ? [] : (p.slice(1) as Piece[]).filter(([v]) => only.has(v)).map(([, , text]) => text.trim()))).join(' ');

/** "John 15:4", "John 15:2, 4–5" */
export function pickedName(book: number, chapter: number, verses: readonly number[]): string {
  const runs: Array<[number, number]> = [];
  for (const v of verses) {
    const last = runs.at(-1);
    if (last && v === last[1] + 1) last[1] = v;
    else runs.push([v, v]);
  }
  return `${chapterName(book, chapter)}:${runs.map(([a, z]) => (a === z ? a : `${a}–${z}`)).join(', ')}`;
}

/** The words an agent points at, underlined, in a verse that can be on more than one line. */
function underlined(pieces: readonly Piece[], mark: readonly string[]): Map<Piece, string> {
  const out = new Map<Piece, string>();
  if (!mark.length) return out;
  for (const v of new Set(pieces.map(([n]) => n))) {
    const mine = pieces.filter(([n]) => n === v);
    let at = 0;
    // what's cut out of the whole verse, by where it starts and ends
    const runs = markParts(mine.map(([, , text]) => text.trim()).join(' '), mark).map((part, i) => ({ from: at, to: (at += part.length), on: i % 2 === 1 }));
    let from = 0;
    for (const piece of mine) {
      const text = piece[2].trim();
      const cut = runs.map((r) => ({ on: r.on, part: text.slice(Math.max(0, r.from - from), Math.max(0, r.to - from)) })).filter((r) => r.part);
      out.set(piece, cut.map((r) => (r.on ? `<mark>${e(r.part)}</mark>` : e(r.part))).join(''));
      from += text.length + 1;
    }
  }
  return out;
}

/** A verse's number stays on the line its first word is on. */
function together(number: string, html: string): string {
  const [first] = /^(?:<[^>]*>|[^\s<])+/.exec(html) ?? [''];
  // words that are underlined, or in Hebrew, can start a tag that ends further on
  if (!number || (first.match(/<[a-z]/g)?.length ?? 0) !== (first.match(/<\//g)?.length ?? 0)) return number + html;
  return `<span class="nb">${number}${first}</span>${html.slice(first.length)}`;
}

/** Where a mark stands: which chapter of which passage, and the verse. */
export const markAt = (spot: string, verse: number) => `${spot}/${verse}`;
/** The notes of a chapter, by the verse each one's mark stands after: the last it's about, as far as it's here. Yours come first. */
export function noted(page: PageChapter): Map<number, PageNote[]> {
  const here = page.book * 1e6 + page.chapter * 1e3;
  const all = versesIn(page.parts);
  const out = new Map<number, PageNote[]>();
  for (const n of [...page.notes].sort((a, b) => Number(!!a.by) - Number(!!b.by))) {
    const v = Math.max(all[0] ?? 0, Math.min(n.end - here, all.at(-1) ?? 0));
    const there = out.get(v) ?? [];
    // one about two stretches of the chapter can end up at the same verse twice
    if (!there.some((m) => m.id === n.id)) out.set(v, [...there, n]);
  }
  return out;
}
const yours = (size: number) => `<span class="yn" style="width:${size}px;height:${size}px">${icon('note', Math.round(size * 0.68))}</span>`;
const noteMark = (notes: readonly PageNote[], at: string, open: boolean, o: Look) => {
  const by = notes[0]!.by;
  const what = notes.length > 1 ? `${notes.length} notes` : by ? `a note from ${by}` : 'a note';
  const inside = `${by ? agentIcon(by, 19) : yours(19)}${notes.length > 1 ? `<b>${notes.length}</b>` : ''}`;
  return o.turn ? `<button type="button" class="nt" aria-expanded="${open}" aria-label="${open ? 'Close' : 'Open'} ${e(what)}"${does(`note:${at}`)}>${inside}</button>` : `<span class="nt" role="img" aria-label="${e(what)}">${inside}</span>`;
};
/** The longest note that's all there under its verse. Another shows how it starts, so it doesn't push the chapter away. */
const WHOLE = 900;
function noteHere(n: PageNote, got: NoteHere, at: string, o: Look): string {
  const head = `<p class="by">${n.by ? agentIcon(n.by) : yours(24)}<b>${n.by ? `From ${e(n.by)}` : 'Your note'}</b>${got && got !== 'wait' ? `<span>${ago(got.created_at, o.now)}</span>` : ''}</p>`;
  if (got === 'wait') return `<article>${head}${WAIT}</article>`;
  if (!got) return `<article>${head}${failed(`again:${at}`)}</article>`;
  const long = got.cut || got.body_md.length > WHOLE;
  return `<article>${head}${got.title ? `<h3>${line(got.title)}</h3>` : ''}<div class="words${long ? ' cutoff' : ''}">${noteWords(got.body_md)}</div>${long ? `<button type="button" class="more"${turnTo({ page: 'note', id: got.id })}>Read it all</button>` : ''}</article>`;
}

/** `spot` is which passage and chapter of a card this is. */
function chapterHtml(page: PageChapter & { translation: string }, only: ReadonlySet<number> | null, o: Look, spot = '', marks: readonly string[] = []): string {
  const here = page.book * 1e6 + page.chapter * 1e3;
  const last = new Map<number, Piece>();
  for (const p of page.parts) if (typeof p !== 'string') for (const piece of p.slice(1) as Piece[]) last.set(piece[0], piece);
  const under = underlined(page.parts.flatMap((p) => (typeof p === 'string' ? [] : (p.slice(1) as Piece[]))), marks);
  const notes = noted(page);
  const out: string[] = [];
  let heading = '';
  let space = false;
  for (const p of page.parts) {
    if (typeof p === 'string') {
      heading = `<h2>${line(p)}</h2>`;
      if (!only) out.push(heading);
      continue;
    }
    const [style, ...rest] = p as [string, ...Piece[]];
    if (style === 'b') {
      space = true;
      continue;
    }
    const pieces = only ? rest.filter(([v]) => only.has(v)) : rest;
    // a new stanza stands apart from the one before it, when that's here as well
    const stanza = space && out.at(-1)?.startsWith('<p class="q') ? ' st' : '';
    space = false;
    if (!pieces.length) {
      heading = '';
      continue;
    }
    // the heading comes along when its first verse does
    if (only && heading && pieces[0] === rest[0]) out.push(heading);
    // printed Bibles say so on the page when some early manuscripts don't have what follows, over its heading
    const doubted = pieces[0]![1] ? doubtedAt(here + pieces[0]![0]) : undefined;
    if (doubted) out.splice(out.at(-1) === heading && heading ? -1 : out.length, 0, `<p class="doubted">${e(doubted.says)}</p>`);
    heading = '';
    const kind = /^q[12]$/.test(style) ? style : 'p';
    let words = '';
    let opens = stanza;
    const close = (then = '') => {
      if (words) out.push(`<p class="${kind}${opens}${then}">${words}</p>`);
      if (words) opens = '';
      words = '';
    };
    for (const [i, piece] of pieces.entries()) {
      const [v, starts, text] = piece;
      const mark = v ? markOn(here + v, page.highlights) : undefined;
      const theirs = last.get(v) === piece ? notes.get(v) : undefined;
      const says = [`Verse ${v}`, mark ? `highlighted ${mark.meaning}` : ''].filter(Boolean).join(', ');
      const number = starts && v ? `<button type="button" class="n" aria-pressed="false" aria-label="${e(says)}">${mark ? ray(mark) : ''}${v}</button>` : '';
      const at = markAt(spot, v);
      const open = !!theirs && o.opened.has(at);
      // the mark is outside the verse's own color, and never starts a line without its last word
      words += `<span class="v" data-v="${v}"${mark ? wears(mark) : ''}>${together(number, under.get(piece) ?? line(text.trim()))}${theirs ? '' : ' '}</span>${theirs ? `\u00a0${noteMark(theirs, at, open, o)} ` : ''}`;
      if (!theirs || !open) continue;
      // the page parts right there, and what's left of the paragraph goes on under it
      close(i < pieces.length - 1 ? ' parted' : '');
      out.push(`<section class="hn" aria-label="${theirs.length > 1 ? `${theirs.length} notes` : 'A note'}">${theirs.map((n) => noteHere(n, o.written.get(n.id) ?? null, at, o)).join('')}<button type="button" class="fold" aria-label="Close"${does(`note:${at}`)}>${icon('down', 18)}</button></section>`);
    }
    close();
  }
  return `<div class="chapter" data-version="${e(page.translation)}"${spot ? ` data-spot="${spot}"` : ''}>${out.join('')}</div>`;
}

function places(o: Look, page: BiblePage): string {
  const book = byBookNum.get(o.book) ?? byBookNum.get(page.book)!;
  const chapters = Array.from({ length: book.chapters }, (_, i) => i + 1);
  const shelf = (name: string, from: number, to: number) =>
    `<h3>${name}</h3><div class="books">${Array.from({ length: to - from + 1 }, (_, i) => from + i).map((n) => `<button type="button"${does(`book:${n}`)}${n === book.bookNum ? ' aria-current="true"' : ''}>${e(byBookNum.get(n)!.name)}</button>`).join('')}</div>`;
  return `<nav class="places" aria-label="Go to a chapter"><h3>${e(book.name)}</h3><div class="nums">${chapters
    .map((c) => `<button type="button"${turnTo({ page: 'bible', ref: chapterName(book.bookNum, c) })}${book.bookNum === page.book && c === page.chapter ? ' aria-current="true"' : ''} aria-label="${e(chapterName(book.bookNum, c))}">${c}</button>`)
    .join('')}</div>${shelf('Old Testament', 1, 39)}${shelf('New Testament', 40, 66)}</nav>`;
}
const versions = (page: BiblePage, o: Look) =>
  `<nav class="places vs" aria-label="Choose a translation">${Object.entries(VERSION)
    .map(([t, name]) => `<button type="button"${turnTo({ page: 'bible', ref: o.whole || !page.verses.length ? chapterName(page.book, page.chapter) : pickedSpan(page), translation: t })}${t === page.translation ? ' aria-current="true"' : ''}><span class="ref">${t}</span>${name}</button>`)
    .join('')}</nav>`;
/** The verses that were asked for, first to last. */
export const pickedSpan = (page: BiblePage): string => {
  const here = page.book * 1e6 + page.chapter * 1e3;
  return page.verses.length ? plainRef(formatRange(here + page.verses[0]!, here + page.verses.at(-1)!)) : chapterName(page.book, page.chapter);
};

function bible(page: BiblePage, o: Look): string {
  const { book, chapter, verses } = page;
  const only = !o.whole && verses.length ? new Set(verses) : null;
  const shown = only ? `:${pickedName(book, chapter, verses).split(':')[1]}` : '';
  const chapters = byBookNum.get(book)?.chapters ?? 1;
  const beside = (to: number, name: IconName, first: boolean) => `<button type="button"${turnTo({ page: 'bible', ref: chapterName(book, to), translation: page.translation })}>${first ? icon(name, 18) : ''}${e(chapterName(book, to))}${first ? '' : icon(name, 18)}</button>`;
  const next = o.turn && !only ? `<nav class="beside" aria-label="Chapters beside this one">${chapter > 1 ? beside(chapter - 1, 'left', true) : '<span></span>'}${chapter < chapters ? beside(chapter + 1, 'right', false) : ''}</nav>` : '';
  const [sound] = toHear(page, !only);
  return `<div class="hd"><div class="nm"><h1 tabindex="-1">${e(chapterBook(book))} <span>${chapter}${shown}</span></h1>${sound ? readBy(0, sound.by) : ''}</div>${sound ? hearButton(0, sound.name, sound.by, o) : ''}</div>${chapterHtml(page, only, o)}${footHtml(page, o)}${next}`;
}
/** What there is to listen to on a page: each passage of a card, or the chapter, or as much of it as is shown. */
export function toHear(page: AppPage, whole: boolean): Array<Hearable | null> {
  if (page.kind === 'card') return page.passages.map(passageSound);
  if (page.kind === 'learn') return [passageSound(page.passage)];
  if (page.kind === 'today') return page.plans.flatMap((p) => p.reads.map(({ ref, sounds }) => (sounds?.[0] ? { name: ref, by: sounds[0].by, parts: sounds.map((s) => stretch(s, s.at.length ? s.at.map(([v]) => v) : undefined)) } : null)));
  if (page.kind !== 'bible' || !page.sound) return [];
  const all = whole || !page.verses.length;
  return [{ name: all ? chapterName(page.book, page.chapter) : pickedSpan(page), by: page.sound.by, parts: [stretch(page.sound, all ? undefined : page.verses)] }];
}

/** Whether what's playing is still in the same place on a page that was asked for again. */
export function playsOn(was: AppPage, is: AppPage, whole: boolean, which: number): boolean {
  const [before, after] = [was, is].map((p) => toHear(p, whole)[which]?.parts.map((s) => s.src).join());
  return before !== undefined && before === after;
}

// ------------------------------------------------------------- a verse, up close

/** What a verse can be looked at with. */
export type Tool = 'words' | 'refs' | 'versions';
export const TOOLS: ReadonlyArray<{ id: Tool; name: string; says: string; icon: IconName }> = [
  { id: 'words', name: 'Interlinear', says: 'Interlinear, the Greek or Hebrew word by word', icon: 'original' },
  { id: 'refs', name: 'Cross-refs', says: 'Cross-references', icon: 'refs' },
  { id: 'versions', name: 'Compare', says: 'Compare translations', icon: 'compare' },
];

/** What agents, and links into the app, call each of them. */
export const LOOK_OF: Record<Tool, CardLook> = { words: 'interlinear', refs: 'cross_references', versions: 'compare' };

/** The word that's open among the others. `facts` come after it, or never. */
export interface OpenWord {
  at: number;
  facts: WordFacts | 'wait' | null;
}
/** What's open on the page of a verse, or on a card: under which of its passages, which tool, and which word in it. */
export interface Opened {
  at: number;
  tool: Tool | null;
  /** the passage up close, once it's here. False when it isn't, or couldn't be had */
  close: VersePage | 'wait' | false;
  word: OpenWord | null;
}
/** How a page starts out. A card of several passages keeps their tools away until one is chosen. */
export function opensWith(page: AppPage): Opened {
  if (page.kind === 'verse') return { at: 0, tool: 'words', close: page, word: null };
  if (page.kind !== 'card') return { at: -1, tool: null, close: false, word: null };
  return { at: page.passages.length > 1 && !page.open ? -1 : 0, tool: TOOLS.find((t) => LOOK_OF[t.id] === page.open)?.id ?? null, close: page.close ?? false, word: null };
}

function word(w: PageWord, open: OpenWord, ref: string, o: Look): string {
  const hebrew = w.strongs.startsWith('H');
  const f = open.facts;
  return `<div class="held" role="group" aria-label="${e(w.gloss || w.translit)}"><p class="hw" lang="${hebrew ? 'he' : 'grc'}"${hebrew ? ' dir="rtl"' : ''}>${e(w.surface)}</p><p class="hs"><i>${e(w.translit)}</i> <span class="ref">${e(w.strongs)}</span></p>${w.gloss ? `<p class="hg">${line(w.gloss)}</p>` : ''}${w.parsing ? `<p class="hp">${e(w.parsing)}</p>` : ''}${f === 'wait' ? '<p class="hp"><i class="cursor"></i></p>' : f ? `<div class="fx">${f.lemma === w.surface ? '' : `<p>From <b lang="${hebrew ? 'he' : 'grc'}">${e(f.lemma)}</b> <i>${e(f.translit ?? '')}</i>${f.gloss ? `, “${line(f.gloss)}”` : ''}</p>`}${countHtml(f)}</div>${o.turn ? `<button type="button" class="more"${turnTo({ page: 'word', strongs: w.strongs, ref })}>Every verse with it</button>` : ''}` : ''}</div>`;
}

/** `most` keeps it short in a chat, where nothing scrolls by itself. */
export function wordsHtml(page: VersePage, open: OpenWord | null, o: Look, most = Infinity): string {
  if (!page.words.length) return '<p class="none">The words behind this one aren’t here.</p>';
  const hebrew = page.words[0]!.strongs.startsWith('H') || page.start < 40_000_000;
  const chips = page.words.slice(0, most).map((w, i) => {
    const on = open?.at === i;
    return `<button type="button" class="chip" aria-pressed="${on}"${does(`word:${i}`)}><b lang="${hebrew ? 'he' : 'grc'}">${e(w.surface)}</b><i dir="ltr">${e(w.translit)}</i><span dir="ltr">${e(w.gloss) || '–'}</span></button>`;
  });
  const held = open && page.words[open.at];
  return `${held ? word(held, open, page.ref, o) : ''}<div class="chips"${hebrew ? ' dir="rtl"' : ''}>${chips.join('')}</div>${page.words.length > most ? more(`All ${page.words.length} words`) : ''}`;
}
/** Threads from the verse to everywhere it leads, and the words of each place under them. */
export function refsHtml(page: VersePage, o: Look, most = Infinity): string {
  if (!page.connections.length) return '<p class="none">No cross-references for this one.</p>';
  const row = (c: VersePage['connections'][number], i: number) => {
    const words = `<span class="ref">${e(c.ref)}</span><span class="qt">${line(c.text)}</span>${c.why ? `<span class="why">${line(c.why)}</span>` : ''}`;
    return `<li data-stop="${i + 1}">${o.turn ? `<button type="button"${turnTo(passageAt(c.ref, o))}>${words}</button>` : `<div>${words}</div>`}</li>`;
  };
  return `<div class="through">${threadFan([page, ...page.connections])}<ul class="conn">${page.connections.slice(0, most).map(row).join('')}</ul>${page.connections.length > most ? more(`All ${page.connections.length} of them`) : ''}<p class="credit">${page.chosen ? `Chosen by ${e(o.who)}` : 'Strongest first, by votes at OpenBible.info (CC BY)'}</p></div>`;
}
/** `quoted` is the one that's on the card already. */
export function versionsHtml(page: VersePage, quoted?: string): string {
  const reading = (t: string) => t === page.translation;
  return `<ul class="vers">${page.versions.filter((v) => v.translation !== quoted).sort((a, b) => Number(reading(b.translation)) - Number(reading(a.translation))).map((v) => `<li${reading(v.translation) ? ' class="on"' : ''}><p><span class="ref">${e(v.translation)}</span> ${e(versionName(v.translation))}${reading(v.translation) ? ' · reading now' : ''}</p><p class="qt">${versesText(v)}</p></li>`).join('')}</ul>`;
}
/** How much of each a card in a chat holds. */
export const FEW = { words: 12, refs: 4, chosen: 6, uses: 3 } as const;
export function closeHtml(page: VersePage, tool: Tool, open: OpenWord | null, o: Look, words: number = FEW.words, quoted?: string): string {
  const every = o.all || o.full;
  return tool === 'words' ? wordsHtml(page, open, o, every ? Infinity : words) : tool === 'refs' ? refsHtml(page, o, every ? Infinity : page.chosen ? FEW.chosen : FEW.refs) : versionsHtml(page, quoted);
}
const WAIT = '<p class="none"><i class="cursor"></i> One moment…</p>';
const failed = (again: string) => `<p class="none">That didn’t open. <button type="button" class="more"${does(again)}>Try again</button></p>`;
const lookBox = (tool: Tool, inner: string) => `<div class="close${tool === 'versions' ? '' : ' night'}">${inner}</div>`;

function verse(page: VersePage, o: Look, { tool, word: open }: Opened): string {
  const own = page.versions.find((v) => v.translation === page.translation) ?? page.versions[0];
  const text = own ? `<figure class="pc on"><figcaption><span class="ref">${e(own.translation)}</span></figcaption><blockquote>${versesText(own)}</blockquote></figure>` : '';
  return `<h1 tabindex="-1">${e(page.ref)}</h1>${tool === 'versions' ? '' : text}${tabs(TOOLS.map((t) => ({ says: t.name, on: t.id === tool, attr: does(`tool:${t.id}`) })))}${tool ? lookBox(tool, closeHtml(page, tool, open, o, FEW.words - 4)) : ''}`;
}

// ------------------------------------------------------- a verse, in an answer

/** The verses of one passage. `i` is which of the card's it is. */
function saidHtml(p: CardPassage, i: number, o: Look, mark: readonly string[] = []): string {
  const one = p.chapters.reduce((n, c) => n + versesIn(c.parts).filter(Boolean).length, 0) === 1;
  return `<div class="said"${one ? ' data-one' : ''}>${p.chapters.map((c, j) => chapterHtml({ ...c, translation: p.translation }, null, o, `${i}.${j}`, mark)).join('')}</div>`;
}
/** "1" stays with "Thessalonians" */
const passageHtml = (p: CardPassage) => `${e(p.ref.replace(/^(\d) /, '$1\u00a0'))} <span class="ref">${e(p.translation)}</span>`;

/** A quote, and what to look at it with: its chapter, its Greek or Hebrew, where it leads, and how others put it. */
function quotes(page: CardPage, o: Look, on: Opened): string {
  const alone = page.passages.length === 1;
  const sounds = toHear(page, true);
  return page.passages
    .map((p, i) => {
      const here = alone || on.at === i;
      const name = passageHtml(p);
      const sound = sounds[i];
      const by = sound ? readBy(i, sound.by) : '';
      const listen = sound ? hearButton(i, sound.name, sound.by, o) : '';
      const head = alone
        ? `${nameRow(p.ref)}${o.back && !o.full ? round('left', 'Back', 'back') : ''}<div class="nm"><h1 tabindex="-1">${name}</h1>${by}</div>${listen}${o.open && !o.full ? openPill : ''}</div>`
        : `<div class="qh"><div class="nm"><h2>${o.turn || o.open ? `<button type="button" aria-expanded="${here}"${does(`passage:${i}`)}>${name}${icon('down', 18)}</button>` : name}</h2>${by}</div>${listen}</div>`;
      const words = saidHtml(p, i, o, page.mark);
      if (!here) return `<article class="quote">${head}${words}</article>`;
      const looks = [
        ...(o.turn ? [{ name: 'Chapter', says: 'Read the chapter', icon: 'bible' as const, what: 'chapter', on: null }, ...TOOLS.map((t) => ({ ...t, what: `look:${t.id}`, on: t.id === on.tool }))] : []),
        ...(!alone && o.open ? [{ name: 'Open', says: 'Open in Bible CLI', icon: 'external' as const, what: 'open', on: null }] : []),
      ];
      const row = looks.length ? `<div class="looks" role="group" aria-label="${e(`Look closer at ${p.ref}`)}">${looks.map((t) => `<button type="button" aria-label="${t.says}"${t.on === null ? '' : ` aria-expanded="${t.on}"`}${does(t.what)}>${icon(t.icon, 21)}<span>${t.name}</span></button>`).join('')}</div>` : '';
      const { close, tool } = on;
      // no more than a few verses can be looked at up close at once
      const part = close && close !== 'wait' && close.ref !== p.ref ? `<p class="part-of"><span class="ref">${e(close.ref)}</span> Tap another verse to look at that one.</p>` : '';
      return `<article class="quote">${head}${words}${row}${tool ? lookBox(tool, close === 'wait' ? WAIT : close ? part + closeHtml(close, tool, on.word, o, FEW.words - 4, p.translation) : failed(`look:${tool}`)) : ''}</article>`;
    })
    .join('');
}

// ----------------------------------------------- one story, in several places

const IN_ALL = ['', '', 'In both', 'In all three', 'In all four'];
/** The verses of one passage, with what it shares underlined. The same stretch has the same number in each of them, and lights up in all of them at once. */
function besideHtml(p: CardPassage, cuts: Cut[][], all: number): string {
  let at = 0;
  const one = p.chapters.reduce((n, c) => n + versesIn(c.parts).filter(Boolean).length, 0) === 1;
  const words = (cut: Cut[]) => cut.map((c) => (c.run ? `<mark${c.of < all ? ' class="some"' : ''} data-run="${c.run}">${e(c.text)}</mark>` : e(c.text))).join('');
  const chapter = (c: PageChapter) =>
    c.parts
      .map((x) => {
        if (typeof x === 'string') return '';
        const [style, ...pieces] = x as [string, ...Piece[]];
        return `<p class="${lineOf(style)}">${pieces.map(([v, starts]) => together(starts && v && !one ? `<sup>${v}</sup>` : '', words(cuts[at++] ?? []))).join(' ')}</p>`;
      })
      .join('');
  return `<div class="said"${one ? ' data-one' : ''}>${p.chapters.map((c) => `<div class="chapter">${chapter(c)}</div>`).join('')}</div>`;
}
/** Each passage under or beside the others, scene by scene, so what they share can be seen at a glance. */
function besides(page: BesidePage, o: Look): string {
  const all = page.passages.length;
  const { scenes, shared } = compared(page.parts);
  const rows = page.parts.map((part, i) => ({ ...part, cells: scenes[i]! }));
  const found = new Set(shared.map((s) => s.in.length));
  const some = [...found].some((n) => n < all);
  const key = found.size
    ? `<p class="key">${found.has(all) ? `<span><mark>${IN_ALL[all]}</mark></span>` : ''}${some ? `<span><mark class="some">${all === 4 ? 'In two or three' : 'In two'}</mark></span>` : ''}</p>`
    : `<p class="key">None of the same words in the ${e(page.translation)}.</p>`;
  const shown = o.full || o.all ? rows : rows.slice(0, SCENES);
  const cell = (p: CardPassage | null, i: number, { lines, elsewhere }: Scene) => {
    // that a passage leaves something out is the agent's word, so it only stands when none of it is found there
    if (!p || !lines) return `<article class="gone"><p>${elsewhere.length ? `Some of this is in ${e(elsewhere.map((v) => passageName(v)).join(', '))}` : `Not in ${e(page.passages[i]!.ref)}`}</p></article>`;
    const name = e(p.ref.replace(/^(\d) /, '$1\u00a0'));
    return `<article><h3>${o.turn ? `<button type="button"${turnTo({ page: 'bible', ref: p.ref, translation: page.translation })} aria-label="${e(`Read ${p.ref} in its chapter`)}">${name}${icon('right', 15)}</button>` : name}</h3>${besideHtml(p, lines, all)}</article>`;
  };
  return `<div class="qh">${o.back && !o.full ? round('left', 'Back', 'back') : ''}<h1 tabindex="-1" class="nm">${line(page.title ?? 'Side by side')} <span class="ref">${e(page.translation)}</span></h1></div>${key}${shown
    .map((r) => `<section class="scene">${r.title ? `<h2>${line(r.title)}</h2>` : ''}<div class="cols" data-n="${all}">${r.at.map((p, i) => cell(p, i, r.cells[i]!)).join('')}</div></section>`)
    .join('')}${shown.length < rows.length ? `<div class="mores">${more(`All ${rows.length} parts`)}</div>` : ''}`;
}

// ---------------------------------------------------------- something changed

/** How it stands, beside who did it. */
const STANDS: Record<ChangePage['change']['state'], string> = { done: '', waiting: 'Waiting for your OK', undone: 'Undone', over: 'Changed since' };

/** What an agent changed, or would: said the way the app says it, with the thing itself under it, and a way to take it back. */
function change({ change: c }: ChangePage, o: Look): string {
  const alone = c.passages.length === 1;
  const verses = c.passages.map((p, i) => `<article class="quote">${alone ? '' : `<h2 class="qh">${passageHtml(p)}</h2>`}${saidHtml(p, i, o)}</article>`).join('');
  const marks = c.marks
    .map(({ text, color, meaning, hue }) => {
      const kind = color && { color, hue };
      return `<li${kind ? wears(kind, 'bar') : ''}><p>${line(text)}</p><p class="cm">${kind ? `<i class="dot"${wears(kind)}></i>${e(meaning ?? '')}` : 'No color'}</p></li>`;
    })
    .join('');
  const kind = c.color && { color: c.color.key, hue: c.color.hue };
  const color = kind ? `<p class="named"><i class="kind"${wears(kind)}>${notch(kind)}</i><b>${line(c.color!.name)}</b></p>` : '';
  const words = c.of === 'mark' || !c.lines.length ? '' : `<div class="would words">${c.of === 'note' ? c.lines.map(noteWords).join('') : c.lines.map((l) => `<p>${line(l)}</p>`).join('')}</div>`;
  const plan = c.plan && c.state !== 'waiting' ? `<div class="goes">${planTrack(c.plan)}<p class="facts"><span class="ref">${standing(c.plan)}</span></p></div>` : '';
  const kept = c.of === 'delete' && c.state === 'done' ? '<p class="after-it">In Recently Deleted for 30 days.</p>' : c.state === 'waiting' ? '<p class="after-it">Nothing changes until you say yes in the app.</p>' : '';
  const acts = [
    ...(c.undo && o.turn ? [`<button type="button"${does('undo')}${o.just ? ' disabled' : ''}>${icon('return', 19)}<span>${o.just?.wait ? 'Undoing…' : c.of === 'delete' ? 'Put back' : 'Undo'}</span></button>`] : []),
    ...(o.open ? [`<button type="button"${does('open')}>${icon('external', 19)}<span>${c.state === 'waiting' ? 'Answer in Bible CLI' : 'Open in Bible CLI'}</span></button>`] : []),
  ];
  const says = o.just && !o.just.wait ? o.just.says : STANDS[c.state];
  return `<div class="who">${o.back && !o.full ? round('left', 'Back', 'back') : agentIcon(c.by, 34)}<div><h1 tabindex="-1">${line(c.title)}</h1><p class="by"><span>${e(c.by)} · ${ago(c.at, o.now)}</span>${says ? `<span class="how"${c.state === 'waiting' ? ' data-waits' : ''} role="status">${e(says)}</span>` : ''}</p></div></div>${verses}${color}${marks ? `<ul class="marked">${marks}</ul>` : ''}${words}${plan}${kept}${acts.length ? `<div class="acts">${acts.join('')}</div>` : ''}`;
}

const YOUR_NOTE: Record<NoteType, string> = { journal: 'Your note', sermon: 'Your sermon note', observation: 'Your observation', question: 'Your question', prayer: 'Your prayer', conclusion: 'Your conclusion' };
/** What they've kept, where an answer brings it up: a line of a note in their own words, or a passage in the color they gave it. */
function kept({ things }: KeptPage, o: Look): string {
  const alone = things.length === 1;
  return things
    .map((t, i) => {
      const over = (mark: string, name: string, about: string) => {
        const h = i ? '<h2>' : '<h1 tabindex="-1">';
        return `<div class="who">${o.back && !o.full && !i ? round('left', 'Back', 'back') : mark}<div>${h}${name}</${h.slice(1, 3)}><p class="by"><span>${about}</span></p></div></div>`;
      };
      const on = (says: string, attr: string) => {
        const ways = `${attr && o.turn ? `<button type="button" class="more"${attr}>${says}</button>` : ''}${alone && o.open && !o.full ? more('Open in Bible CLI', 'open') : ''}`;
        return ways ? `<div class="mores">${ways}</div>` : '';
      };
      if (t.of === 'highlight') {
        const { passage: p } = t;
        return `<article class="quote">${over(`<i class="kind"${wears(t)}>${notch(t)}</i>`, passageHtml(p), `${e(t.meaning)} · ${ago(t.updated_at, o.now)}`)}${saidHtml(p, i, o)}${on('Read the chapter', does(`chapter:${i}`))}</article>`;
      }
      const what = t.by ? `From ${e(t.by)}` : YOUR_NOTE[t.type] ?? YOUR_NOTE.journal;
      const when = ago(t.created_at, o.now);
      return `<article class="quote">${over(t.by ? agentIcon(t.by, 34) : yours(34), t.title ? line(t.title) : what, t.title ? `${what} · ${when}` : when)}<blockquote class="mine words">${noteWords(t.text)}</blockquote>${refsTo(t.refs, o, 3)}${on('Read all of it', t.more ? turnTo({ page: 'note', id: t.id }) : '')}</article>`;
    })
    .join('');
}

/** The books that have something, the most first, and the verses of the one that's open. */
function byBook(books: readonly number[], uses: WordUses | null, to: Turn, verse: (u: WordUses['verses'][number]) => string, o: Look): string {
  const all = books.map((n, i) => ({ n, book: i + 1, name: byBookNum.get(i + 1)?.name ?? '' })).filter((b) => b.n).sort((a, b) => b.n - a.n);
  // the one that's open is always among them
  const offered = all.filter((b, i) => i < 12 || b.book === uses?.book);
  const pick = o.turn && all.length > 1 ? tabs(offered.map((b) => ({ says: e(b.name), on: b.book === uses?.book, attr: turnTo({ ...to, ref: b.name }), count: b.n }))) : '';
  const shown = uses ? (o.full || o.all ? uses.verses : uses.verses.slice(0, FEW.uses)) : [];
  const verses = shown.map((u) => card(verse(u), passageAt(u.ref, o), o, u.here ? ' data-here' : '')).join('');
  return `${pick}${verses ? `<ul class="cards">${verses}</ul>` : ''}${uses?.more && shown.length === uses.verses.length ? `<p class="foot">${e(byBookNum.get(uses.book)?.name ?? 'This book')} has it in more verses than these.</p>` : ''}`;
}
/** A word in the Greek or Hebrew, the books it's in, and its verses in one of them. */
function wordPage({ word: w, uses, means }: Extract<AppPage, { kind: 'word' }>, o: Look): string {
  const hebrew = w.strongs.startsWith('H');
  const form = (u: WordUses['verses'][number]) => `<span class="fm" lang="${hebrew ? 'he' : 'grc'}"${hebrew ? ' dir="rtl"' : ''}>${u.forms.map(e).join(', ')}</span>`;
  return `${wordHtml(w, means)}${byBook(w.books, uses, { page: 'word', strongs: w.strongs }, (u) => `<span class="ch"><span class="ref">${e(u.ref)}</span>${form(u)}</span><span class="qt">${line(u.text)}</span>`, o)}${means ? `<p class="credit">${e(means.credit)}</p>` : ''}`;
}
/** Everywhere a translation says something: the words large, the books that have them, and the verses with them underlined. */
function everywhere(page: EverywherePage, o: Look): string {
  const { words, translation, forms } = page;
  const same = forms ? { forms: true } : {};
  // one that's only the words themselves says nothing new
  const counts = (forms ?? []).filter((f, _, all) => all.length > 1 || f !== words.toLowerCase());
  const head = `<div class="lemma"><h1 tabindex="-1" class="big" data-long="${words.length > 28 ? 2 : words.length > 12 ? 1 : 0}">${e(words)}</h1><p class="said"><span class="ref">${e(translation)}</span> ${e(versionName(translation))}</p>${counts.length ? `<p class="gloss">Counts ${counts.map((f) => `<span class="nb">${e(f)}</span>`).join(', ')}</p>` : ''}</div>`;
  const top = `<div class="night word">${head}${countedHtml({ ...page, says: `“${words}” is`, one: 'verse' })}</div>`;
  if (!page.uses) {
    const others = (page.elsewhere ?? []).map((t) => (o.turn ? `<button type="button" class="more"${turnTo({ page: 'everywhere', words, translation: t.translation, ...same })}>${e(t.translation)}, ${many(t.total, 'verse')}</button>` : `<span class="ref">${e(t.translation)}, ${many(t.total, 'verse')}</span>`));
    return `${top}<p class="nowhere">${versionName(translation) === translation ? 'This translation' : `The ${e(versionName(translation))}`} never says this, word for word.${others.length ? ' Others do:' : ''}</p>${others.length ? `<div class="mores">${others.join('')}</div>` : ''}`;
  }
  return `${top}${byBook(page.books, page.uses, { page: 'everywhere', words, translation, ...same }, (u) => `<span class="ref">${e(u.ref)}</span><span class="qt">${marked(u.text, u.forms)}</span>`, o)}`;
}

const tabs = (all: ReadonlyArray<{ says: string; on: boolean; attr: string; count?: number }>) =>
  `<div class="tabs" role="tablist">${all.map((t) => `<button type="button" role="tab" aria-selected="${t.on}"${t.attr}>${t.says}${t.count ? ` <span class="ref">${t.count}</span>` : ''}</button>`).join('')}</div>`;

// ------------------------------------------------------------------ the panel

export interface Panel {
  /** "John 15:4" */
  name: string;
  /** what it's showing: the ways to go, all the colors, one of the tools, or a note being written */
  at: 'start' | 'colors' | 'write' | Tool;
  /** the verse up close, once it's here. False when it couldn't be had */
  close: VersePage | 'wait' | false;
  word: OpenWord | null;
  /** notes already on it */
  notes: ReadonlyArray<{ id: string; title: string }>;
  /** the agent may save a note */
  save: boolean;
  saving: boolean;
  /** the colors to highlight with. None when this agent may not */
  colors: CanEdit['colors'];
  /** the color each of the verses has, null for none */
  on: ReadonlyArray<HighlightKey | null>;
  /** how the one they have looks on the page, for one that's been put away and isn't among `colors` */
  worn?: CanEdit['colors'][number] | undefined;
  /** what just happened, in the title's place for a moment */
  said: string;
}

/** About how wide a word is, for each point of its size. */
const wide = (word: string) => [...word].reduce((w, x) => w + (/[mwMW]/.test(x) ? 0.88 : /[ijl]/.test(x) ? 0.25 : /[rtf]/.test(x) ? 0.37 : /[a-z]/.test(x) ? 0.57 : /[A-Z]/.test(x) ? 0.7 : 0.8), 0);
/** The name under a color. People write these themselves, so a long word gets smaller before it's broken in two. */
const called = (name: string) => `<span style="--w:${Math.max(1, ...name.split(/\s+/).map(wide)).toFixed(2)}">${e(name)}</span>`;

export function panelHtml(p: Panel, o: Look): string {
  const head = (back: boolean, title: string, more = '') =>
    `<div class="ph">${back ? round('left', 'Back', 'tool:start') : ''}${title}${more}${round('close', 'Clear selection', 'clear')}</div>`;
  // the one color all of them have
  const [on] = new Set(p.on).size === 1 ? p.on : [null];
  const slot = (l: Panel['colors'][number]) => `<button type="button" aria-label="${e(`Highlight ${l.label}`)}" aria-pressed="${on === l.key}"${does(`color:${l.key}`)}><i${wears({ color: l.key, hue: l.hue })}>${notch({ color: l.key, hue: l.hue })}</i>${called(l.label)}</button>`;
  if (p.at === 'colors') return `${head(true, '<h2>Your highlights</h2>')}<div class="hues all" role="group" aria-label="Highlight">${p.colors.map(slot).join('')}</div>`;
  if (p.at === 'start') {
    const ask = o.who.length > 14 ? 'Ask about this' : `Ask ${o.who}`;
    const words = [
      ...(o.ask ? [`<button type="button"${does('ask')}>${icon('questions', 21)}<span>${e(ask)}</span></button>`] : []),
      ...(p.save ? [`<button type="button"${does('tool:write')}>${icon('note', 21)}<span>Note</span></button>`] : []),
    ];
    const tools = [...(o.turn ? TOOLS.map((t) => ({ ...t, what: `tool:${t.id}` })) : []), { name: 'Copy', says: 'Copy', icon: 'copy' as const, what: 'copy' }];
    // only what has one can lose it
    const remove = p.colors.length && p.on.some(Boolean) ? `<button type="button" class="off"${does('color:none')} aria-label="Remove highlight">Remove</button>` : '';
    const front = p.colors.slice(0, IN_FRONT);
    // the color they have is always there to see, even when it isn't one of the first five
    const far = front.some((l) => l.key === on) ? undefined : (p.colors.find((l) => l.key === on) ?? (p.worn?.key === on ? p.worn : undefined));
    const more = `<button type="button" aria-label="${e(far ? `Highlighted ${far.label}. All your highlights` : 'All your highlights')}"${far ? ' aria-pressed="true"' : ''}${does('tool:colors')}>${far ? `<i${wears({ color: far.key, hue: far.hue })}>${notch({ color: far.key, hue: far.hue })}</i>` : `<i class="wheel">${WHEEL}</i>`}${called(far?.label ?? 'More')}</button>`;
    const colors = front.length ? `<div class="hues" role="group" aria-label="Highlight">${front.map(slot).join('')}${far || p.colors.length > front.length ? more : ''}</div>` : '';
    return `${head(false, `<h2>${e(p.said || p.name)}</h2>`, remove)}${colors}${o.turn ? p.notes.slice(0, 2).map((n) => `<button type="button" class="pr"${turnTo({ page: 'note', id: n.id })}>${icon('pen', 18)}<span>${e(n.title)}</span>${icon('right', 16)}</button>`).join('') : ''}${words.length ? `<div class="pw">${words.join('')}</div>` : ''}<div class="pt">${tools.map((t) => `<button type="button" aria-label="${t.says}"${does(t.what)}>${icon(t.icon, 23)}<span>${t.name}</span></button>`).join('')}</div>`;
  }
  if (p.at === 'write') {
    return `${head(true, `<h2>${e(p.said || `Note on ${p.name}`)}</h2>`)}<div class="pn"><textarea rows="4" maxlength="20000" aria-label="${e(`Your note on ${p.name}`)}" placeholder="What do you want to remember?"${p.saving ? ' disabled' : ''}></textarea><div><p>It goes in your journal, ${o.signed ? 'as your own' : `marked as saved by ${e(o.who)}`}.</p><button type="button" class="go"${does('save')}${p.saving ? ' disabled' : ''}>${p.saving ? 'Saving…' : 'Save'}</button></div></div>`;
  }
  const { close } = p;
  const name = close && close !== 'wait' ? close.ref : p.name;
  const body = close === 'wait' ? WAIT : !close ? failed(`tool:${p.at}`) : closeHtml(close, p.at, p.word, o);
  return `${head(true, `<h2 class="small">${e(TOOLS.find((t) => t.id === p.at)!.name)} <span class="ref">${e(name)}</span></h2>`)}<div class="pb">${body}</div>`;
}

// ----------------------------------------------------------------- the journal

const JOURNAL = [
  ['highlights', 'Highlights'],
  ['notes', 'Notes'],
  ['prayers', 'Prayers'],
  ['research', 'Research'],
] as const;
const journal = (at: PageKind, o: Look) => `<h1 tabindex="-1">Journal</h1>${o.turn ? tabs(JOURNAL.map(([page, says]) => ({ says, on: page === at, attr: turnTo({ page }) }))) : ''}`;
/** A list starts with a few in the chat, and all of them on the whole screen. */
const LIST = 4;
/** scenes of a story that a card starts with */
const SCENES = 3;
const few = <T>(all: readonly T[], o: Look) => (o.full || o.all ? all : all.slice(0, LIST));
/** How many a list holds back, so there can be a button for them. */
export function held(page: AppPage, o: Look): number {
  if (o.full || o.all) return 0;
  const n = page.kind === 'highlights' ? page.highlights.length : page.kind === 'notes' ? page.notes.length : page.kind === 'prayers' ? page.open.length + page.answered.length : page.kind === 'research' ? page.research.length : page.kind === 'plans' ? page.plans.length : page.kind === 'questions' ? inTab(page.questions, o).length : 0;
  if (page.kind === 'word' || page.kind === 'everywhere') return Math.max(0, (page.uses?.verses.length ?? 0) - FEW.uses);
  return page.kind === 'plan' ? page.plan.days - 1 : Math.max(0, n - LIST);
}
const rest = (yes: boolean) => (yes ? '<p class="foot">The rest are in the app.</p>' : '');
/** A card that opens something, or just says it where nothing can be opened. */
const card = (inner: string, to: Turn | null, o: Look, bar = '') => (to && o.turn ? `<li><button type="button" class="card"${turnTo(to)}${bar}>${inner}</button></li>` : `<li><div class="card"${bar}>${inner}</div></li>`);

function highlights(page: Extract<AppPage, { kind: 'highlights' }>, o: Look): string {
  if (!page.highlights.length) return empty('No highlights yet', 'In the app, tap a verse and pick a color. Name your colors, and the agents you connect will understand them.');
  return `<ul class="cards">${few(page.highlights, o)
    .map((h) => card(`<span class="ch"><span class="ref">${e(h.ref)}</span><span class="cm"><i class="dot"${wears(h)}></i>${e(h.meaning)}</span></span>${h.text ? `<span class="qt">${line(h.text)}</span>` : ''}`, { page: 'bible', ref: h.ref }, o, wears(h, 'bar')))
    .join('')}</ul>${rest((o.full || o.all) && page.count > page.highlights.length)}`;
}
const cardHead = (refs: readonly string[], says: string) => `<span class="ch">${refs[0] ? `<span class="ref">${e(refs[0])}${refs.length > 1 ? ` +${refs.length - 1}` : ''}</span>` : ''}<span class="cm">${says}</span></span>`;
const savedBy = (who: string | null) => (who ? `<span class="cb">${agentIcon(who)}Saved by ${e(who)}</span>` : '<span class="cb">You</span>');
function notes(page: Extract<AppPage, { kind: 'notes' }>, o: Look): string {
  if (!page.notes.length) return empty('No notes yet', `Tap a verse and choose Note, or ask ${e(o.who)} to save one.`);
  return `<ul class="cards">${few(page.notes, o)
    .map((n) => card(`${cardHead(n.refs, `${TYPE_NAME[n.type] ?? 'Note'}${n.folder ? ` in ${e(n.folder)}` : ''} · ${ago(n.created_at, o.now)}`)}${n.title ? `<b class="ct">${line(n.title)}</b>` : ''}${n.excerpt ? `<span class="ce">${line(n.excerpt)}</span>` : ''}${savedBy(n.by)}`, { page: 'note', id: n.id }, o))
    .join('')}</ul>${rest((o.full || o.all) && page.more)}`;
}
/** "Prayed 6 times since December 3", by the calendar of whoever is looking. */
const prayedHere = ({ prayer: p }: NoteCard, o: Look) => p && prayedSince(p.times, p.first, dayOf(o.now));
const answeredHere = ({ prayer: p }: NoteCard, o: Look) => p?.answered_on && answeredLine(p.answered_on, dayOf(o.now));
/** What they're praying for, and under it what was answered. */
function prayers(page: Extract<AppPage, { kind: 'prayers' }>, o: Look): string {
  const all = [...page.open, ...page.answered];
  if (!all.length) return empty('No prayers yet', `Tell ${e(o.who)} what you’re praying for, and ask for it to be kept.`);
  const shown = few(all, o);
  const list = (some: readonly NoteCard[]) =>
    `<ul class="cards">${some
      .map((n) => {
        const how = n.prayer?.answer;
        const foot = [n.by ? `${agentIcon(n.by)}Saved by ${e(n.by)}` : '', prayedHere(n, o)].filter(Boolean).join(' · ');
        return card(`${cardHead(n.refs, answeredHere(n, o) || ago(n.created_at, o.now))}${n.title ? `<b class="ct">${line(n.title)}</b>` : ''}${n.excerpt ? `<span class="ce">${line(n.excerpt)}</span>` : ''}${how ? `<span class="ce came">${line(how)}</span>` : ''}${foot ? `<span class="cb">${foot}</span>` : ''}`, { page: 'note', id: n.id }, o);
      })
      .join('')}</ul>`;
  const [open, answered] = [shown.filter((n) => !n.prayer?.answered_on), shown.filter((n) => n.prayer?.answered_on)];
  return `${open.length ? list(open) : ''}${answered.length ? `<h2 class="lh">Answered</h2>${list(answered)}` : ''}${rest((o.full || o.all) && page.more)}`;
}
function research(page: Extract<AppPage, { kind: 'research' }>, o: Look): string {
  if (!page.research.length) return empty('No research yet', `Study a passage with ${e(o.who)}, then ask for it to be saved. It’s kept here, beside the verses.`);
  return `<ul class="cards">${few(page.research, o)
    .map((r) => card(`<b class="ct">${line(r.title)}</b>${r.refs.length ? `<span class="ref">${r.refs.slice(0, 3).map((ref) => `<span class="nb">${e(ref)}</span>`).join(' · ')}</span>` : ''}${r.excerpt ? `<span class="ce">${line(r.excerpt)}</span>` : ''}<span class="cb">${r.by ? agentIcon(r.by) : ''}${r.by ? `Saved by ${e(r.by)} · ` : ''}${ago(r.created_at, o.now)}</span>`, { page: 'report', id: r.id }, o))
    .join('')}</ul>${rest((o.full || o.all) && page.more)}`;
}

function note(page: Extract<AppPage, { kind: 'note' }>, o: Look): string {
  const n = page.note;
  return `${refsTo(n.refs, o)}${n.title ? `<h1 tabindex="-1">${line(n.title)}</h1>` : ''}${byline(n.by, 'wrote this', 'You wrote this', [TYPE_NAME[n.type] ?? '', n.folder ? `in ${e(n.folder)}` : '', ago(n.created_at, o.now)].filter(Boolean).join(' · '))}<div class="words">${n.body_md ? noteWords(n.body_md) : ''}</div>${prayedHere(n, o) ? `<p class="after-it">${prayedHere(n, o)}</p>` : ''}${answeredHere(n, o) ? `<section class="answer"><h2>${answeredHere(n, o)}</h2>${n.prayer?.answer ? `<div class="words">${noteWords(n.prayer.answer)}</div>` : ''}</section>` : ''}${n.cut ? '<p class="foot">There’s more of this one in the app.</p>' : ''}`;
}

// --------------------------------------------------------------- the questions

const ORDER: readonly QuestionStatus[] = ['inbox', 'researching', 'answered'];
const tabOf = (all: readonly QuestionCard[], o: Look) => o.tab ?? ORDER.find((s) => all.some((q) => q.status === s)) ?? 'inbox';
const inTab = (all: readonly QuestionCard[], o: Look) => all.filter((q) => q.status === tabOf(all, o));
const NOTHING: Record<QuestionStatus, [string, string]> = {
  inbox: ['No questions waiting', 'Keep a question here while you read, and come back to it.'],
  researching: ['Nothing being looked into', 'A question moves here while an agent works on it.'],
  answered: ['No answers yet', 'Answers are kept with the question, and the passages behind them.'],
};
function questions(page: Extract<AppPage, { kind: 'questions' }>, o: Look): string {
  const at = tabOf(page.questions, o);
  const shown = inTab(page.questions, o);
  return `<h1 tabindex="-1">Questions</h1>${tabs(ORDER.map((s) => ({ says: STATE[s].name, on: s === at, attr: does(`tab:${s}`), count: page.questions.filter((q) => q.status === s).length })))}${
    shown.length
      ? `<ul class="cards">${few(shown, o).map((q) => card(`<span class="cq">${state(q.status, 24)}<b class="ct">${line(q.text)}</b></span>${q.refs[0] || q.by ? `<span class="ch cqm">${q.refs[0] ? `<span class="ref">${e(q.refs[0])}${q.refs.length > 1 ? ` +${q.refs.length - 1}` : ''}</span>` : ''}${q.by ? `<span class="cb">${agentIcon(q.by)}${e(q.by)}</span>` : ''}</span>` : ''}`, { page: 'question', id: q.id }, o)).join('')}</ul>`
      : empty(...NOTHING[at])
  }`;
}

function question(page: Extract<AppPage, { kind: 'question' }>, o: Look): string {
  const q = page.question;
  const at = ORDER.indexOf(q.status);
  // in the chat an answer comes first, and the passage is one of the links under it
  const passage = q.answer && !o.full && !o.all ? null : page.passage;
  const refs = [...new Set([...q.refs, ...(q.answer?.refs ?? [])])].filter((r) => r !== passage?.ref);
  return `<h1 tabindex="-1" class="ask-it">${line(q.text)}</h1>${byline(q.by, 'added this', 'You asked', ago(q.created_at, o.now))}<ol class="track" aria-label="Where it stands">${ORDER.map((s, i) => `<li${i === at ? ' class="on" aria-current="step"' : ''}>${state(s, 19)}${STATE[s].name}</li>`).join('')}</ol>${
    q.answer
      ? `<section class="answer">${q.answer.by ? `<p class="by">${agentIcon(q.answer.by, 28)}<span><b>${e(q.answer.by)}</b> answered</span></p>` : '<h2>Your answer</h2>'}<div class="words">${noteWords(q.answer.body_md)}</div>${refsTo(refs, o)}${q.answer.sources.length ? `<details class="src"><summary>${many(q.answer.sources.length, 'source')}</summary><ul>${q.answer.sources.map((s) => `<li>${line(s)}</li>`).join('')}</ul></details>` : ''}</section>`
      : ''
  }${passage ? passageCard(passage, o) : ''}${q.answer ? '' : refsTo(refs, o)}`;
}

// -------------------------------------------------------------------- the plans

const planTrack = (p: PlanCard) => `<div class="bar-track" aria-hidden="true"><i style="width:${p.length ? Math.min(100, (p.read / p.length) * 100).toFixed(1) : 0}%"></i></div>`;
const isOver = (p: PlanCard) => p.length > 0 && p.read >= p.length;
/** for a plan whose readings never came along */
const UNTOLD = 'What it reads is in the app.';
const standing = (p: PlanCard) => (p.day ? `Day ${p.day} / ${p.days}` : isOver(p) ? 'Finished' : '');
function plans(page: Extract<AppPage, { kind: 'plans' }>, o: Look): string {
  if (!page.plans.length) return `<h1 tabindex="-1">Plans</h1>${empty('Read with a plan', `Ask ${e(o.who)} to make one: a book at a steady pace, or a passage chosen for each day. A missed day just waits for you.`)}`;
  return `<h1 tabindex="-1">Plans</h1><ul class="cards">${few(page.plans, o)
    .map((p) => card(`<span class="ch"><b class="ct">${line(p.name)}</b><span class="ref">${standing(p)}</span></span>${planTrack(p)}${p.today.length ? `<span class="ce">Next: ${p.today.map(e).join(', ')}</span>` : ''}`, { page: 'plan', id: p.id }, o))
    .join('')}</ul>`;
}

/** What just came of marking a day read. `id` is the plan, on a card with several. */
const justRead = (o: Look, id?: string) => (o.just && !o.just.wait && (!id || o.just.plan === id) ? `<p class="just" role="status">${state('answered', 24)}<span>${e(o.just.says)}</span>${o.just.id ? more('Undo', 'undo') : ''}</p>` : '');
const markRead = (day: number, id: string, o: Look) => (o.edit?.plans && o.turn ? `<button type="button" class="go done"${does(`day:${day + 1}:${id}`)}${o.just?.wait ? ' disabled' : ''}>${icon('check', 19)}Mark day ${day} read</button>` : '');
const readings = (d: PlanDay, o: Look) => `<ul class="reads">${d.read.map((r) => `<li><span>${e(r)}</span>${o.turn ? `<button type="button" class="go small"${turnTo({ page: 'bible', ref: r })} aria-label="${e(`Read ${r}`)}">Read</button>` : ''}</li>`).join('')}</ul>`;
const afterIt = (d: Pick<PlanDay, 'after'>, always: readonly string[] = []) => {
  const all = [...always, ...(d.after ?? [])];
  return all.length ? `<div class="after"><h3>After you read</h3><ul class="asks">${all.map((a) => `<li>${line(a)}</li>`).join('')}</ul></div>` : '';
};
function plan(page: Extract<AppPage, { kind: 'plan' }>, o: Look): string {
  const p = page.plan;
  const today = p.schedule.find((d) => d.day === p.day);
  const row = (d: PlanDay) => {
    const done = p.day === null || d.day < p.day;
    const name = `<span class="disc">${done ? state('answered', 26) : `<i${d.day === p.day ? ' class="on"' : ''}>${d.day}</i>`}</span><span class="dn"><b>${d.read.map(e).join(', ')}</b>${d.title ? `<small>${line(d.title)}</small>` : ''}</span>`;
    const inside = `${d.note ? `<p>${line(d.note)}</p>` : ''}${o.turn ? readings(d, o) : ''}${afterIt(d, p.every_day)}`;
    const says = `Day ${d.day}, ${d.read.join(', ')}${done ? ', read' : d.day === p.day ? ', where you are' : ''}`;
    return `<li>${inside ? `<details><summary aria-label="${e(says)}">${name}${icon('down', 18)}</summary><div class="din">${inside}</div></details>` : `<div class="dr">${name}</div>`}</li>`;
  };
  const days = (some: readonly PlanDay[]) => `<ol class="days">${some.map(row).join('')}</ol>`;
  const whole = () =>
    p.parts.length > 1
      ? p.parts.map(({ name, from, to }) => `<details class="part"${from <= (p.day ?? 1) && to >= (p.day ?? 1) ? ' open' : ''}><summary><b>${e(name)}</b><span class="ref">${name.startsWith('Days ') ? '' : from === to ? `Day ${from}` : `Days ${from}–${to}`}</span>${icon('down', 18)}</summary>${days(p.schedule.slice(from - 1, to))}</details>`).join('')
      : days(p.schedule);
  const under = (says: string, inner: string) => `<div class="whole"><h2>${says}</h2><span class="ref">${many(p.days, 'day')}</span></div>${inner}`;
  // in the chat it's what to read now and the days right after it. All of them are a tap away
  const soon = p.day === null ? [] : p.schedule.filter((d) => d.day > p.day!).slice(0, LIST);
  const rest = o.full || o.all ? under('The whole plan', whole()) : soon.length ? under('Coming up', days(soon)) : '';
  return `<h1 tabindex="-1">${line(p.name)}</h1>${byline(p.by, 'made this', 'You started this', '')}${p.about ? `<p class="about">${line(p.about)}</p>` : ''}${planTrack(p)}<p class="facts"><span class="ref">${standing(p)}</span><span>${e(p.goes)}</span></p>${justRead(o)}${
    today
      ? `<section class="today">${today.title ? `<p class="ref">Day ${today.day}</p>` : ''}<h2>${today.title ? line(today.title) : `Day ${today.day}`}</h2>${today.note ? `<p>${line(today.note)}</p>` : ''}${readings(today, o)}${afterIt(today, p.every_day)}${markRead(today.day, p.id, o)}</section>`
      : p.day
        ? `<section class="today"><h2>Day ${p.day}</h2><p>${UNTOLD}</p>${markRead(p.day, p.id, o)}</section>`
      : isOver(p)
        ? '<section class="today"><h2>You’ve read all of it</h2><p>Every day is still here, with what you wrote in the app.</p></section>'
        : ''
  }${rest}`;
}

/** A name with something after it, which never goes to the next line without its last word. */
const ended = (name: string, then: string) => name.replace(/^(.*\s)?(\S+)\s*$/s, (_, first: string | undefined, last: string) => `${first ? line(first) : ''}<span class="nb">${line(last)}${then}</span>`);
/** What's next in each plan they're in the middle of: what to read, and a way to say it's read. */
function today(page: TodayPage, o: Look): string {
  if (!page.plans.length)
    return page.over ? empty('You’ve finished every plan', `Ask ${e(o.who)} for another one: a book at a steady pace, or a passage chosen for each day.`) : empty('Read with a plan', `Ask ${e(o.who)} to make one: a book at a steady pace, or a passage chosen for each day. A missed day just waits for you.`);
  const alone = page.plans.length === 1;
  const sounds = toHear(page, true);
  let n = 0;
  const all = page.plans.map((p) => {
    const h = alone ? 'h1' : 'h2';
    const name = o.turn ? `<button type="button"${turnTo({ page: 'plan', id: p.id })}>${ended(p.name, icon('right', 18))}</button>` : line(p.name);
    const reads = p.reads.map((r) => {
      const which = n++;
      const sound = sounds[which];
      return `<li><div class="nm"><span>${e(r.ref)}</span>${sound ? readBy(which, sound.by) : ''}</div>${sound ? hearButton(which, sound.name, sound.by, o) : ''}${o.turn ? `<button type="button" class="go small"${turnTo({ page: 'bible', ref: r.ref })} aria-label="${e(`Read ${r.ref}`)}">Read</button>` : ''}</li>`;
    });
    const day = p.day
      ? `${p.title ? `<h3>${line(p.title)}</h3>` : ''}${p.note ? `<p class="note">${line(p.note)}</p>` : ''}${reads.length ? `<ul class="reads">${reads.join('')}</ul>` : `<p class="note">${UNTOLD}</p>`}${afterIt(p)}${markRead(p.day, p.id, o)}`
      : isOver(p) ? '<p class="note">You’ve read all of it.</p>' : '';
    return `<article class="next"${alone ? ' data-alone' : ''}><div class="qh">${o.back && !o.full && alone ? round('left', 'Back', 'back') : ''}<${h}${alone ? ' tabindex="-1"' : ''} class="nm">${name}</${h}>${standing(p) ? `<span class="ref">${standing(p)}</span>` : ''}</div>${planTrack(p)}${justRead(o, p.id)}${day}</article>`;
  });
  const others = page.more && o.turn ? `<button type="button" class="more"${turnTo({ page: 'plans' })}>${page.more} more ${page.more === 1 ? 'plan' : 'plans'}</button>` : '';
  const opens = o.open && !o.full ? more('Open in Bible CLI', 'open') : '';
  return `${all.join('')}${others || opens ? `<div class="mores">${others}${opens}</div>` : ''}`;
}
/** The day of a plan that ends with this chapter: mark it read without leaving the page, and go on to what's next. */
function footHtml({ foot: f }: BiblePage, o: Look): string {
  if (!f || (!f.read && !(o.edit?.plans && o.turn))) return '';
  // once it's read there's no need to say what to read, and it all stays on one line
  const stands = [`Day ${f.day} / ${f.days}`, ...(f.read ? ['Read'] : f.ref ? [f.ref] : [])].map(e).join(' · ');
  const next = f.read && f.next && o.turn ? `<button type="button" class="more"${turnTo({ page: 'bible', ref: f.next })}>Next: ${e(f.next)}</button>` : '';
  const undo = f.read && o.just?.id ? more('Undo', 'undo') : '';
  const says = f.read || !o.just || o.just.wait ? '' : `<p class="note" role="status">${e(o.just.says)}</p>`;
  return `<section class="pf" aria-label="${e(f.name)}"><div class="who">${f.read ? state('answered', 26) : ''}<div><h2>${line(f.name)}</h2><p class="ref">${stands}</p></div></div>${says}${f.read ? `${afterIt(f)}${next || undo ? `<div class="mores">${next}${undo}</div>` : ''}` : markRead(f.day, f.id, o)}</section>`;
}

// ------------------------------------------------------------------- all of them

const THING: Record<PageKind, [one: string, many: string]> = {
  bible: ['chapter', 'the Bible'], verse: ['verse', 'verses'], card: ['verse', 'verses'], word: ['word', 'words'], everywhere: ['page', 'the Bible'], named: ['name', 'the Bible'], time: ['timeline', 'the Bible'], journey: ['journey', 'the Bible'], find: ['find', 'the Bible'], echoes: ['page', 'the Bible'], highlights: ['highlight', 'your highlights'], notes: ['note', 'your notes'], note: ['note', 'your notes'], prayers: ['prayer', 'your prayers'],
  research: ['report', 'your research'], report: ['report', 'your research'], questions: ['question', 'your questions'], question: ['question', 'your questions'], plans: ['plan', 'your reading plans'], plan: ['plan', 'your reading plans'], today: ['plan', 'your reading plans'],
  change: ['change', 'what it changed'],
};

function inside(page: AppPage, o: Look, on: Opened): string {
  switch (page.kind) {
    case 'bible':
      return bible(page, o);
    case 'verse':
      return verse(page, o, on);
    case 'card':
      return quotes(page, o, on);
    case 'word':
      return wordPage(page, o);
    case 'everywhere':
      return everywhere(page, o);
    case 'named':
      return namedHtml(page, o, (uses) => byBook(page.books, uses, { page: 'named', which: page.id, translation: page.translation }, (u) => `<span class="ref">${e(u.ref)}</span><span class="qt">${marked(u.text, u.forms)}</span>`, o));
    case 'time':
      return timeHtml(page, o);
    case 'journey':
      return journeyHtml(page, o);
    case 'find':
      return findHtml(page, o);
    case 'echoes':
      return echoesHtml(page, o);
    case 'change':
      return change(page, o);
    case 'kept':
      return kept(page, o);
    // without anything done yet, it's drawn the way it starts
    case 'quiz':
      return quizHtml(page, (o.practice && isQuiz(o.practice) ? o.practice : begins(page)) as Quizzing, o);
    case 'learn':
      return learnHtml(page, (o.practice && !isQuiz(o.practice) ? o.practice : begins(page)) as Learning, o);
    case 'highlights':
      return journal('highlights', o) + highlights(page, o);
    case 'notes':
      return journal('notes', o) + notes(page, o);
    case 'research':
      return journal('research', o) + research(page, o);
    case 'prayers':
      return journal('prayers', o) + prayers(page, o);
    case 'note':
      return note(page, o);
    case 'report':
      return reportHtml({ ...page.report, blocks: page.report.blocks.flatMap(inParts) }, page.passages, { canAsk: o.ask });
    case 'questions':
      return questions(page, o);
    case 'question':
      return question(page, o);
    case 'plans':
      return plans(page, o);
    case 'plan':
      return plan(page, o);
    case 'beside':
      return besides(page, o);
    case 'today':
      return today(page, o);
    case 'closed':
      return empty(`${e(o.who)} can’t see ${THING[page.of]?.[1] ?? 'this'}`, `To let it, open Agents in the Bible CLI app and choose ${e(o.who)}. You can turn it off again any time.`);
    case 'missing':
      return empty(`That ${THING[page.of]?.[0] ?? 'page'} isn’t here`, 'It may be deleted, or hidden from your agents.');
  }
}

/** What has its name and its ways on in the card itself, so nothing stands over or under it. */
export const OWN_WAYS: ReadonlySet<AppPage['kind']> = new Set(['card', 'change', 'kept', 'beside', 'named', 'time', 'journey', 'find', 'echoes', 'today', 'quiz', 'learn']);
/** The row over a page: the way back, and on a chapter which one it is and in what translation. */
function top(page: AppPage, o: Look): string {
  const pills =
    page.kind === 'bible' && o.turn
      ? `<button type="button" class="pill" aria-expanded="${o.menu === 'places'}"${does('places')}>${e(chapterName(page.book, page.chapter))}${icon('down', 16)}</button><button type="button" class="pill" aria-expanded="${o.menu === 'versions'}" aria-label="${e(`${versionName(page.translation)}. Change translation`)}"${does('versions')}>${e(page.translation)}</button>`
      : '';
  // a card in an answer has these beside its name
  if (OWN_WAYS.has(page.kind) && !o.full) return '';
  const left = o.back ? round('left', 'Back', 'back') : '';
  // while a chapter is read out, the button for that is in reach wherever they are in it: it's here once the one by the name is out of sight
  const [sound] = o.full && page.kind === 'bible' ? toHear(page, true) : [];
  const right = `${sound ? hearButton(0, sound.name, sound.by, o) : ''}${o.full && o.open ? openPill : ''}`;
  if (!left && !pills && !right) return '';
  const menu = page.kind !== 'bible' || !o.menu ? '' : o.menu === 'places' ? places(o, page) : versions(page, o);
  return `<div class="top">${left}${pills}<span class="gap"></span>${right}${menu}</div>`;
}

export function pageHtml(page: AppPage, o: Look, on: Partial<Opened> = {}): string {
  return `${top(page, o)}<div class="pg p-${page.kind}">${inside(page, o, { ...opensWith(page), ...on })}</div>`;
}

const TABS: ReadonlyArray<{ page: PageKind; name: string; icon: IconName; on: ReadonlyArray<AppPage['kind']> }> = [
  { page: 'bible', name: 'Bible', icon: 'bible', on: ['bible', 'verse', 'card', 'word', 'everywhere', 'named', 'time', 'journey', 'find', 'echoes', 'beside'] },
  { page: 'highlights', name: 'Journal', icon: 'journal', on: ['highlights', 'notes', 'note', 'prayers', 'research', 'report', 'change', 'kept'] },
  { page: 'questions', name: 'Questions', icon: 'questions', on: ['questions', 'question'] },
  { page: 'plans', name: 'Plans', icon: 'plans', on: ['plans', 'plan', 'today'] },
];
/** The app's own tabs, on the whole screen. Agents isn't one of them: who may see what is only ever changed in the app. */
export function tabBar(page: AppPage): string {
  const at = page.kind === 'closed' || page.kind === 'missing' ? page.of : page.kind;
  return `<nav class="tabbar" aria-label="Bible CLI">${TABS.map((t) => `<button type="button"${(t.on as readonly string[]).includes(at) ? ' aria-current="page"' : ''}${turnTo({ page: t.page })}>${icon(t.icon, 23)}<span>${t.name}</span></button>`).join('')}</nav>`;
}

// --------------------------------------------------------- while it's written

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : []);

/** Which kind of save this is, by its tool, or by what's in it when the chat doesn't say. */
export function saving(tool: string | undefined, args: Raw): 'note' | 'answer' | 'plan' | 'page' | 'card' | 'everywhere' | 'named' | 'time' | 'journey' | 'find' | 'echoes' | 'beside' | 'kept' | 'today' | 'practice' | 'change' | null {
  switch (tool) {
    case 'save_note':
    case 'format_note':
    case 'save_research':
      return 'note';
    case 'answer_question':
      return 'answer';
    case 'save_plan':
      return 'plan';
    case 'open_page':
    case 'turn_page':
      return 'page';
    case 'show_verse':
    case 'show_connections':
    case 'show_word':
      return 'card';
    case 'show_everywhere':
      return 'everywhere';
    case 'show_person_or_place':
      return 'named';
    case 'show_timeline':
      return 'time';
    case 'show_journey':
      return 'journey';
    case 'show_find':
      return 'find';
    case 'show_echoes':
      return 'echoes';
    case 'show_kept':
      return 'kept';
    case 'show_side_by_side':
      return 'beside';
    case 'show_today':
      return 'today';
    case 'practice':
      return 'practice';
    case 'highlight':
    case 'name_color':
    case 'mark_report':
    case 'update_plan':
    case 'edit_note':
    case 'edit_folder':
    case 'edit_question':
    case 'delete_items':
    case 'undo_change':
      return 'change';
    case undefined:
      break;
    default:
      return null;
  }
  if ('answer' in args) return 'answer';
  if ('questions' in args || 'learn' in args) return 'practice';
  if ('items' in args) return 'kept';
  if ('words' in args) return 'everywhere';
  if ('passages' in args) return 'beside';
  if ('year' in args) return 'time';
  if ('journey' in args || 'stop' in args) return 'journey';
  if ('which' in args || ('name' in args && 'ref' in args)) return 'named';
  if (['highlights', 'marks', 'ids', 'change_id', 'add', 'take_out', 'rename_to', 'day', 'color'].some((k) => k in args)) return 'change';
  if ('text' in args || 'body_md' in args) return 'note';
  if ('scope' in args || 'days' in args || 'pace' in args) return 'plan';
  // something with a title is a report or a note that isn't far enough along to tell
  if ('title' in args) return null;
  if ('refs' in args || 'strongs' in args || 'to' in args) return 'card';
  return 'page' in args || 'ref' in args ? 'page' : null;
}

const writing = (says: string) => `<div class="bar"><p role="status"><i class="cursor"></i> ${says}</p></div>`;
/** What an agent has written so far, on the page it'll be on. */
export function sketchHtml(kind: NonNullable<ReturnType<typeof saving>>, args: Raw): string {
  const refs = strs(args.refs).map((r) => `<span class="ref">${e(plainRef(r))}</span>`).join('');
  const head = `${refs ? `<p class="rls">${refs}</p>` : ''}${str(args.title) ? `<h1>${line(str(args.title))}</h1>` : ''}`;
  const words = (md: string) => (md ? `<div class="words">${noteWords(md)}</div>` : '');
  switch (kind) {
    case 'note':
      return `<div class="pg p-note">${head}${words(str(args.text) || str(args.body_md))}</div>${writing('Writing…')}`;
    case 'answer':
      return `<div class="pg p-question">${words(str(args.answer))}</div>${writing('Writing the answer…')}`;
    case 'plan': {
      const days = (Array.isArray(args.days) ? (args.days as Array<Raw | null>) : []).filter((d): d is Raw => !!d && !!(strs(d.read)[0] ?? str(d.read)));
      return `<div class="pg p-plan">${str(args.name) ? `<h1>${line(str(args.name))}</h1>` : ''}${str(args.about) ? `<p class="about">${line(str(args.about))}</p>` : ''}${days.length ? `<ol class="days">${days.slice(-7).map((d) => `<li><div class="dr"><span class="disc"><i>${days.indexOf(d) + 1}</i></span><span class="dn"><b>${e((strs(d.read).join(', ') || str(d.read)))}</b>${str(d.title) ? `<small>${line(str(d.title))}</small>` : ''}</span></div></li>`).join('')}</ol>` : ''}</div>${writing('Making the plan…')}`;
    }
    // it's one thing or another by its parts, and its words when it has any
    case 'change': {
      const said = str(args.add) || str(args.body_md);
      const now = 'highlights' in args || 'marks' in args ? 'Highlighting…' : 'ids' in args ? 'Deleting…' : 'change_id' in args ? 'Undoing it…' : said ? 'Writing…' : 'Changing it…';
      return `${said ? `<div class="pg p-change"><div class="would words">${noteWords(said)}</div></div>` : ''}${writing(now)}`;
    }
    // the answers are in what's being written, so none of it is shown until it can be asked
    case 'practice':
      return writing(str(args.learn) ? `Getting ${e(plainRef(str(args.learn)))}…` : 'Writing your quiz…');
    case 'everywhere':
      return writing(str(args.words) ? `Looking for “${e(str(args.words))}”…` : 'One moment…');
    case 'named':
      return writing(str(args.name) ? `Finding ${e(str(args.name))}…` : 'One moment…');
    case 'time':
      return writing(`Finding when ${str(args.name) ? `${e(str(args.name))} lived` : str(args.ref) ? `${e(plainRef(str(args.ref)))} was` : str(args.year) ? `it was ${e(str(args.year))}` : 'it was'}…`);
    case 'journey':
      return writing(str(args.ref) ? `Drawing the way in ${e(plainRef(str(args.ref)))}…` : 'Drawing the way…');
    case 'find':
      return writing(str(args.name) ? `Finding ${e(str(args.name))}…` : str(args.ref) ? `Looking for what was found about ${e(plainRef(str(args.ref)))}…` : 'One moment…');
    case 'echoes':
      return writing(str(args.ref) ? `Finding where else ${e(plainRef(str(args.ref)))} is heard…` : 'One moment…');
    case 'beside':
      return `${str(args.title) ? `<div class="pg p-beside"><div class="qh"><h1>${line(str(args.title))}</h1></div></div>` : ''}${writing('Setting them side by side…')}`;
    case 'kept':
      return writing('Finding it…');
    case 'today':
      return writing('Getting your plan…');
    case 'page':
      return writing(str(args.ref) ? `Opening ${e(str(args.ref))}…` : 'One moment…');
    case 'card': {
      const asked = strs(args.refs).concat(str(args.refs) || str(args.ref) || []);
      const first = !str(args.strongs) && asked[0];
      return first ? `<div class="pg p-card"><div class="qh"><h1>${e(plainRef(first))}</h1></div><p class="none"><i class="cursor"></i></p></div>` : writing(str(args.strongs) ? `Looking up ${e(str(args.strongs))}…` : 'One moment…');
    }
  }
}

/** A page for something just saved comes without its words, which the chat has from the agent already. */
export function withWords(page: AppPage, args: Raw): AppPage {
  const said = str(args.text) || str(args.body_md) || str(args.answer);
  if (page.kind === 'note' && !page.note.body_md) return { ...page, note: { ...page.note, body_md: said } };
  if (page.kind === 'report' && !page.report.blocks.length) return { ...page, report: { ...page.report, blocks: said ? [{ type: 'text', text: said }] : [] } };
  if (page.kind === 'question' && page.question.answer && !page.question.answer.body_md) return { ...page, question: { ...page.question, answer: { ...page.question.answer, body_md: said } } };
  return page;
}
