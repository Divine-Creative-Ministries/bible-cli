/**
 * Turns what an agent sent for a report into one we can keep: every reference
 * is parsed, every passage's words and every word's counts come from the
 * Scripture server, and anything else is refused with a message the agent can
 * act on. `Lookup` stands in for the server in tests.
 */
import { parseRef, formatRange, RefError, splitVerseId } from '@divine-creative-ministries/bible-core';
import {
  CERTAINTIES,
  passageKey,
  passagesIn,
  READING_TRANSLATIONS,
  REPORT_BLOCK_TYPES,
  REPORT_LIMITS as MAX,
  reportMarkdown,
  type Anchor,
  type PassageText,
  type Place,
  type Report,
  type ReportBlock,
  type ReportItem,
  type WordFacts,
} from '@bible-cli/api-schema';
import type { Env } from './env.ts';
import { upstreamRpc, UpstreamError } from './upstream.ts';
import { ValidationError } from './validate.ts';

/** Calls one Scripture tool and gives back its JSON. */
export type Lookup = (tool: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

type Raw = Record<string, unknown>;
// checks a widget needs too (widget.ts)
export const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
export const bad = (what: string): never => {
  throw new ValidationError(what);
};
export const oneOf = <T extends string>(all: readonly T[], x: unknown): x is T => all.includes(x as T);

export function words(v: unknown, max: number, name: string): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string') return bad(`${name} must be text.`);
  const s = v.trim();
  if (s.length > max) return bad(`${name} is ${s.length} characters; the limit is ${max}.`);
  return s || undefined;
}
export const needed = (v: unknown, max: number, name: string): string => words(v, max, name) ?? bad(`${name} is required.`);

export function list(v: unknown, max: number, name: string): unknown[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) return bad(`${name} must be a list.`);
  return v.length > max ? bad(`${name} has ${v.length} entries; the limit is ${max}.`) : v;
}
const texts = (v: unknown, max: number, each: number, name: string): string[] => list(v, max, name).map((x, i) => needed(x, each, `${name}[${i}]`));

/** One psalm is a psalm. */
const nameOf = (start: number, end: number) => formatRange(start, end).replace(/\bPsalms (?=\d+(:|$))/g, 'Psalm ');

export function place(v: unknown, name: string): Place {
  const raw = needed(v, 100, name);
  try {
    const { start, end } = parseRef(raw);
    return { ref: nameOf(start, end), start, end };
  } catch (err) {
    if (err instanceof RefError) return bad(`${name} "${raw}" is not a Bible reference: ${err.message} Use a book, chapter and verse, e.g. "John 15:1-11".`);
    throw err;
  }
}

/** A passage short enough to print. Its exact length is checked once the words are here. */
function printed(v: unknown, name: string): Place {
  const at = place(v, name);
  const [a, z] = [splitVerseId(at.start), splitVerseId(at.end)];
  if (a.bookNum !== z.bookNum || z.chapter - a.chapter > 1) return tooLong(at.ref, name);
  return at;
}
const tooLong = (ref: string, name: string): never => bad(`${name}: ${ref} is too long to print. Show at most ${MAX.verses} verses, and choose the ones that matter.`);

const STRONGS = /^([GH])0*(\d{1,4})([A-Za-z]?)$/;
export function strongsOf(v: unknown, name: string): string {
  const raw = needed(v, 12, name).toUpperCase();
  const m = raw.match(STRONGS);
  return m ? `${m[1]}${m[2]}${m[3]!.toLowerCase()}` : bad(`${name} "${raw}" is not a Strong's number. Use one like "G3306" or "H2617".`);
}

function translationsOf(v: unknown, name: string): string[] {
  const all = v === undefined || v === null ? [...READING_TRANSLATIONS] : texts(v, 4, 10, name).map((t) => t.toUpperCase());
  for (const t of all) if (!oneOf(READING_TRANSLATIONS, t)) bad(`${name}: "${t}" isn't here. Use ${READING_TRANSLATIONS.join(', ')}.`);
  return [...new Set(all)];
}

function items(v: unknown, name: string, refs: 'needed' | 'optional', least: number): ReportItem[] {
  const all = list(v, MAX.items, name).map((x, i): ReportItem => {
    const item = isObject(x) ? x : bad(`${name}[${i}] must be {ref, text}.`);
    const text = needed(item.text, MAX.itemText, `${name}[${i}].text`);
    return refs === 'needed' || item.ref ? { text, at: place(item.ref, `${name}[${i}].ref`) } : { text };
  });
  return all.length < least ? bad(`${name} needs at least ${least}.`) : all;
}

/** A word named by its number, before its facts are looked up. */
type Sketch = Exclude<ReportBlock, { type: 'word' }> | (Omit<Extract<ReportBlock, { type: 'word' }>, 'word'> & { strongs: string });

/** Leaves out what wasn't given, so a stored block holds only what it uses. */
export const tidy = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))) as T;

function block(raw: unknown, i: number): Sketch {
  const at = `blocks[${i}]`;
  const b = isObject(raw) ? raw : bad(`${at} must be an object with a type.`);
  if (!oneOf(REPORT_BLOCK_TYPES, b.type)) return bad(`${at}.type must be one of: ${REPORT_BLOCK_TYPES.join(', ')}.`);
  const heading = words(b.heading, MAX.heading, `${at}.heading`);
  const note = words(b.note, MAX.note, `${at}.note`);
  switch (b.type) {
    case 'text': {
      if (b.label !== undefined && b.label !== null && !oneOf(CERTAINTIES, b.label)) return bad(`${at}.label must be one of: ${CERTAINTIES.join(', ')}.`);
      return tidy({ type: b.type, heading, label: (b.label ?? undefined) as never, text: needed(b.text, MAX.text, `${at}.text`) });
    }
    case 'idea':
      return tidy({ type: b.type, text: needed(b.text, 400, `${at}.text`), at: b.ref ? place(b.ref, `${at}.ref`) : undefined });
    case 'scripture':
      return tidy({ type: b.type, heading, at: printed(b.ref, `${at}.ref`), translation: b.translation ? translationsOf([b.translation], `${at}.translation`)[0]! : 'BSB', mark: texts(b.mark, MAX.mark, 60, `${at}.mark`), note });
    case 'compare': {
      const translations = translationsOf(b.translations, `${at}.translations`);
      if (translations.length < 2) return bad(`${at}.translations needs at least two to compare.`);
      return tidy({ type: b.type, heading, at: printed(b.ref, `${at}.ref`), translations, note });
    }
    case 'word':
      return tidy({ type: b.type, heading, strongs: strongsOf(b.strongs, `${at}.strongs`), at: b.ref ? place(b.ref, `${at}.ref`) : undefined, note });
    case 'outline':
      return tidy({ type: b.type, heading, items: items(b.items, `${at}.items`, 'needed', 2) });
    case 'thread':
      return tidy({ type: b.type, heading, items: items(b.items, `${at}.items`, 'needed', 2) });
    case 'questions':
      return tidy({ type: b.type, heading, items: items(b.items, `${at}.items`, 'optional', 1) });
    case 'table': {
      // the corner above the row names is often left empty
      const columns = list(b.columns, MAX.columns, `${at}.columns`).map((x, n) => (n ? needed : (...a: Parameters<typeof words>) => words(...a) ?? '')(x, MAX.cell, `${at}.columns[${n}]`));
      if (columns.length < 2) return bad(`${at}.columns needs at least two.`);
      const rows = list(b.rows, MAX.rows, `${at}.rows`).map((r, n) => {
        const cells = list(r, MAX.columns, `${at}.rows[${n}]`).map((x, m) => words(x, MAX.cell, `${at}.rows[${n}][${m}]`) ?? '');
        return cells.length === columns.length ? cells : bad(`${at}.rows[${n}] has ${cells.length} cells, and there are ${columns.length} columns.`);
      });
      return rows.length ? tidy({ type: b.type, heading, columns, rows }) : bad(`${at}.rows needs at least one row.`);
    }
  }
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
export const idOf = (v: unknown, name: string): string | null => (v === undefined || v === null || v === '' ? null : typeof v === 'string' && ID.test(v) ? v : bad(`${name} is not an id.`));

export interface Sketched {
  report: Omit<Report, 'blocks'>;
  blocks: Sketch[];
  replaces: string | null;
  question_id: string | null;
}

/** Everything that can be checked without looking anything up. */
export function sketchReport(args: unknown): Sketched {
  const a = isObject(args) ? args : bad('Arguments must be an object.');
  const title = needed(a.title, MAX.title, "'title'");
  const blocks = list(a.blocks, MAX.blocks, "'blocks'").map(block);
  if (!blocks.length) return bad("'blocks' needs at least one part.");
  if (JSON.stringify(blocks).length > MAX.size) return bad(`This report is too long. Keep it under ${MAX.size.toLocaleString('en-US')} characters, or split it in two.`);
  const count = (type: string) => blocks.filter((b) => b.type === type).length;
  if (count('idea') > 1) return bad('Use idea once: it is the one thing to take away.');
  if (count('word') > MAX.words) return bad(`A report can look at ${MAX.words} words at most.`);
  if (passagesIn(blocks as ReportBlock[]).length > MAX.passages) return bad(`A report can print ${MAX.passages} passages at most. Name the others in an outline or a thread.`);

  const given = list(a.refs, 50, "'refs'").map((r, i) => place(r, `refs[${i}]`));
  const about = given.length ? given : blocks.flatMap((b): Place[] => ('at' in b && b.at ? [b.at] : 'items' in b ? b.items.flatMap((i) => (i.at ? [i.at] : [])) : []));
  const places = [...new Map(about.map((p) => [`${p.start}-${p.end}`, p])).values()].slice(0, 20);
  return {
    report: {
      title,
      summary: words(a.summary, MAX.summary, "'summary'") ?? null,
      anchors: places.map(({ start, end }) => ({ start, end })),
      refs: places.map((p) => p.ref),
      tags: texts(a.tags, 20, 60, "'tags'"),
      sources: texts(a.sources, MAX.sources, 500, "'sources'"),
    },
    blocks,
    replaces: idOf(a.replaces, "'replaces'"),
    question_id: idOf(a.question_id, "'question_id'"),
  };
}

// --------------------------------------------------------------- looking up

const bookNumbers = new Map<string, number>();
/** "1 Samuel" → 9 */
function bookNamed(name: string): number {
  let n = bookNumbers.get(name);
  if (n === undefined) bookNumbers.set(name, (n = splitVerseId(parseRef(`${name} 1:1`).start).bookNum));
  return n;
}

export async function lookUpWord(look: Lookup, strongs: string): Promise<WordFacts> {
  const [study, spread] = await Promise.all([look('word_study', { query: strongs }), look('frequency', { strongs })]);
  const total = typeof spread.total === 'number' ? spread.total : 0;
  // the interlinear tells senses of a word apart with a letter ("H1254A"), and nothing is counted by one
  if (!total && /[a-z]$/.test(strongs)) return lookUpWord(look, strongs.slice(0, -1));
  const entries = ((study.results as Array<{ lexicon_entries?: Raw[] }> | undefined) ?? []).flatMap((r) => r.lexicon_entries ?? []);
  const named = entries.find((e) => typeof e.lemma === 'string' && e.lemma);
  if (!total || !named) return bad(`Strong's number ${strongs} isn't used in the Greek or Hebrew text. Look the word up with the interlinear or word_study tool first.`);
  const books = new Array<number>(66).fill(0);
  for (const d of (spread.distribution as Array<{ group: string; count: number }> | undefined) ?? []) books[bookNamed(d.group) - 1] = d.count;
  const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  // the text's accents come in an older code; a Greek keyboard types the other one, and a search should match it
  const lemma = strongs.startsWith('G') ? String(named.lemma).normalize('NFC') : String(named.lemma);
  return { strongs, lemma, translit: text(named.translit, 60), gloss: text(named.short_gloss, 120) ?? text(entries.find((e) => e.short_gloss)?.short_gloss, 120), total, books };
}

export async function lookUpPassage(look: Lookup, at: Anchor, translations: string[]): Promise<PassageText[]> {
  const ref = nameOf(at.start, at.end);
  const found = await look('passage', { ref, translation: translations.join(',') });
  return ((found.passages as Array<{ translation: string; verses: Array<{ verse_id: number; text: string }> }> | undefined) ?? []).map((p) => ({
    ref, translation: p.translation, verses: p.verses.map((v) => ({ id: v.verse_id, text: v.text })),
  }));
}

/** The words of every passage a report prints. One the server can't give is left out, and shows as its reference. */
export async function lookUpPassages(look: Lookup, blocks: readonly ReportBlock[]): Promise<Record<string, PassageText>> {
  const wanted = new Map<string, { at: Place; translations: string[] }>();
  for (const { at, translation } of passagesIn(blocks)) {
    const k = `${at.start}-${at.end}`;
    const w = wanted.get(k) ?? { at, translations: [] };
    w.translations.push(translation);
    wanted.set(k, w);
  }
  const out: Record<string, PassageText> = {};
  await Promise.all([...wanted.values()].map(async ({ at, translations }) => {
    for (const p of await lookUpPassage(look, at, translations)) out[passageKey(at, p.translation)] = p;
  }));
  return out;
}

export interface FilledReport {
  report: Report;
  passages: Record<string, PassageText>;
  replaces: string | null;
  question_id: string | null;
}

export async function fillReport(look: Lookup, args: unknown): Promise<FilledReport> {
  const { report, blocks: sketch, replaces, question_id } = sketchReport(args);
  const strongs = [...new Set(sketch.flatMap((b) => (b.type === 'word' ? [b.strongs] : [])))];
  const facts = new Map(await Promise.all(strongs.map(async (s) => [s, await lookUpWord(look, s)] as const)));
  const blocks = sketch.map((b): ReportBlock => {
    if (b.type !== 'word') return b;
    const { strongs: s, ...rest } = b;
    return { ...rest, word: facts.get(s)! };
  });
  const passages = await lookUpPassages(look, blocks);
  blocks.forEach((b, i) => {
    if (b.type !== 'scripture' && b.type !== 'compare') return;
    const first = passages[passageKey(b.at, b.type === 'compare' ? b.translations[0]! : b.translation)];
    if (first && first.verses.length > MAX.verses) tooLong(b.at.ref, `blocks[${i}].ref`);
  });
  return { report: { ...report, blocks }, passages, replaces, question_id };
}

/** A report in the shape saved research has, so everything that handles research handles it. */
export const asResearch = ({ report, replaces, question_id }: Omit<FilledReport, 'passages'>): Raw => ({
  title: report.title,
  body_md: reportMarkdown(report.blocks),
  summary: report.summary,
  tags: report.tags,
  method: report.sources.join('\n').slice(0, 5000) || null,
  conversation_url: null,
  related: [],
  blocks: report.blocks,
  replaces,
  question_id,
});

/** Saved research, read back as a report. Research saved as plain text becomes a report with one part. */
export function fromResearch(item: Raw): Report {
  const sources = typeof item.method === 'string' ? item.method.split('\n').filter(Boolean) : [];
  return {
    title: String(item.title),
    summary: typeof item.summary === 'string' ? item.summary : null,
    anchors: (item.anchors as Anchor[] | undefined) ?? [],
    refs: (item.refs as string[] | undefined) ?? [],
    tags: Array.isArray(item.tags) ? (item.tags as string[]) : [],
    sources,
    blocks: Array.isArray(item.blocks) ? (item.blocks as ReportBlock[]) : [{ type: 'text', text: String(item.body_md ?? '') }],
  };
}

// ------------------------------------------------------- the Scripture server

const DAY_S = 86_400;
/** The Bible doesn't change, so what a tool said yesterday still stands. */
export function scriptureLookup(env: Env, ctx: ExecutionContext): Lookup {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  return async (tool, args) => {
    const key = `https://bible-cli-gateway.internal/scripture/v1/${tool}?${new URLSearchParams(Object.entries(args).map(([k, v]) => [k, String(v)]))}`;
    const hit = await cache?.match(key).catch(() => undefined);
    if (hit) return (await hit.json()) as Raw;
    const res = await upstreamRpc(env, 'tools/call', { name: tool, arguments: args }, 1);
    const said = (res.result?.content as Array<{ type: string; text?: string }> | undefined)?.find((c) => c.type === 'text')?.text;
    if (res.error || !said) throw new UpstreamError(`${tool}: ${res.error?.message ?? 'no answer'}`);
    let body: Raw;
    try {
      body = JSON.parse(said) as Raw;
    } catch {
      throw new UpstreamError(`${tool}: ${said.slice(0, 200)}`);
    }
    // {error} says there's nothing by that name, which is an answer too
    if (cache && !body.error) ctx.waitUntil(cache.put(key, new Response(said, { headers: { 'Cache-Control': `max-age=${DAY_S}` } })).catch(() => undefined));
    return body;
  };
}
