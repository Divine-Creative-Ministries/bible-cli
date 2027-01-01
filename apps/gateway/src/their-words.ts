/**
 * A card with something the user kept: a line from one of their notes, or a
 * passage they highlighted. An agent says which note and which words, and the
 * words on the card come from the note itself. So nothing stands there as
 * theirs that they didn't write.
 */
import { CARD_LIMITS, KEPT_LIMITS, type Anchor, type AppPage, type KeptThing, type NoteType, type Place } from '@bible-cli/api-schema';
import { passageName } from '@bible-cli/scripture/names';
import { unmarked } from '@bible-cli/study/noteWords';
import { by, markOf, onCard, readingNow, refsIn, theirs, versesIn, type PageSources } from './pages.ts';
import { bad, idOf, isObject, list, place, words } from './report.ts';

type Raw = Record<string, unknown>;
export type KeptAsk = Array<{ id: string; quote: string | null } | { at: Place }>;

/** What show_kept was asked for, checked. */
export function keptAsk(args: Raw): KeptAsk {
  // one thing is often given by itself, and there's no mistaking what's meant
  const items = args.items === undefined && (args.id || args.ref) ? [args] : list(args.items, KEPT_LIMITS.things, "'items'");
  if (!items.length) return bad(`'items' needs a note or a highlight, e.g. [{"id": "nte_…", "quote": "…"}] or [{"ref": "John 15:4"}].`);
  return items.map((x, i) => {
    const one = isObject(x) ? x : { id: x };
    const id = idOf(one.id, `items[${i}].id`);
    if (id) return { id, quote: words(one.quote, KEPT_LIMITS.quote, `items[${i}].quote`) ?? null };
    return one.ref ? { at: place(one.ref, `items[${i}].ref`) } : bad(`items[${i}] needs the 'id' of a note, or the 'ref' of something they highlighted.`);
  });
}

export async function buildKept(ask: KeptAsk, from: PageSources): Promise<AppPage> {
  const translation = ask.some((x) => 'at' in x) ? ((await readingNow(from))?.translation ?? 'BSB') : '';
  const things = (await Promise.all(ask.map((x, i) => ('at' in x ? highlighted(x.at, translation, from) : fromNote(x, `items[${i}]`, from))))).flat();
  if (things.length > KEPT_LIMITS.things) return bad(`That's ${things.length} things, and a card holds ${KEPT_LIMITS.things}. Give the verses of the highlights your answer is about, or show all of them with open_page.`);
  const verses = things.reduce((n, t) => n + (t.of === 'highlight' ? t.passage.chapters.reduce((m, c) => m + versesIn(c.parts).filter(Boolean).length, 0) : 0), 0);
  if (verses > CARD_LIMITS.verses) return bad(`That's ${verses} verses, and a card holds ${CARD_LIMITS.verses}. Give the ones your answer is about, or show all their highlights with open_page.`);
  return { kind: 'kept', things };
}

async function fromNote({ id, quote }: { id: string; quote: string | null }, at: string, from: PageSources): Promise<KeptThing[]> {
  const [n] = await theirs(from).notes({ id }, 1);
  if (!n) return bad(`${at}.id: there's no note "${id}". It may be deleted, or hidden from agents. search_my_study and search_notes have the ids. A question of theirs opens with open_page, and a report with open_report.`);
  const body = String(n.body_md ?? '');
  const all = unmarked(body);
  // a list in the middle of a quote is still a list
  const text = quote ? (saidIn(all, quote)?.replace(/^• /gm, '- ') ?? null) : opening(body);
  if (text === null) return bad(`${at}.quote isn't in that note word for word. Copy it exactly as get_note has it, or leave it out to show how the note starts.`);
  return [{
    of: 'note', id: String(n.id), title: typeof n.title === 'string' && n.title ? n.title : null, type: (n.type as NoteType | undefined) ?? 'journal',
    text, more: letters(unmarked(text)) !== letters(all), refs: refsIn(n.refs), by: by(n.source), created_at: typeof n.created_at === 'string' ? n.created_at : null,
  }];
}
const letters = (s: string) => s.replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

/** What they highlighted there, each with all of its verses, even when only one of them was asked about. Of one that's more than a card holds, it's the verses that were. */
async function highlighted({ ref, start, end }: Place, translation: string, from: PageSources): Promise<KeptThing[]> {
  // one never goes past the end of its chapter
  const chapters = { start: start - (start % 1000), end: end - (end % 1000) + 999 };
  const { highlights } = (await from.store.highlights({ range: chapters, limit: 1000 })) as unknown as { highlights: Raw[] };
  const all: Array<Anchor & { mark: Raw; at: string }> = [];
  for (const mark of [...highlights].sort((a, b) => Number(a.start) - Number(b.start))) {
    const [s, z, at, last] = [Number(mark.start), Number(mark.end), String(mark.updated_at), all.at(-1)];
    // one that was colored a verse at a time is still one
    if (last && last.mark.color === mark.color && s <= last.end + 1) Object.assign(last, { end: Math.max(last.end, z), at: at > last.at ? at : last.at });
    else all.push({ start: s, end: z, mark, at });
  }
  const runs = all
    .filter((r) => r.start <= end && r.end >= start)
    .map((r) => (r.end - r.start < CARD_LIMITS.verses ? r : { ...r, start: Math.max(r.start, start), end: Math.min(r.end, end) }));
  if (!runs.length) return bad(`They haven't highlighted anything in ${ref}. list_highlights has what they did.`);
  if (runs.length > KEPT_LIMITS.things) return bad(`They have ${runs.length} highlights in ${ref}, and a card holds ${KEPT_LIMITS.things}. Give the verses of the ones your answer is about, or show all of them with open_page.`);
  return Promise.all(runs.map(async (r): Promise<KeptThing> => {
    const { color, meaning, hue } = markOf(r.mark);
    const passage = await onCard({ ref: passageName(r.start, r.end), start: r.start, end: r.end }, translation, from);
    return { of: 'highlight', passage, color, meaning, ...(hue ? { hue } : {}), updated_at: r.at };
  }));
}

/** How a note starts, laid out as it is: all of a short one, and of a longer one the lines there's room for. When the first is too long by itself, it's up to the end of a sentence or a word. */
export function opening(md: string): string {
  if (md.length <= KEPT_LIMITS.opens) return md.trim();
  let lines = '';
  for (const l of md.split('\n')) {
    if (lines.length + l.length >= KEPT_LIMITS.opens) break;
    lines += `${l}\n`;
  }
  // a heading with nothing under it says nothing
  lines = lines.trimEnd().replace(/(?:^|\n)#{1,6} [^\n]*$/, '').trim();
  if (lines.length > KEPT_LIMITS.opens / 3) return lines;
  const room = unmarked(md).slice(0, KEPT_LIMITS.opens);
  const sentence = /^[\s\S]*[.!?]["'’”)]*(?=\s)/.exec(room)?.[0];
  return sentence && sentence.length > KEPT_LIMITS.opens / 3 ? sentence : `${room.replace(/\s+\S*$/, '').replace(/[\s,;:–—-]+$/, '')}…`;
}

const SAME: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '•': ' ', ' ': ' ' };
/** The words with one kind of quote mark, dash and space, and where each letter of that stands in the note. */
function evenly(s: string): { text: string; at: number[] } {
  let text = '';
  const at: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = (SAME[s[i]!] ?? s[i]!).replace(/\s/, ' ');
    if (c === ' ' && (!text || text.endsWith(' '))) continue;
    // a few letters get longer in lower case, and those stay as they are
    const low = c.toLowerCase();
    text += low.length === 1 ? low : c;
    at.push(i);
  }
  return { text, at };
}
const LETTER = /[\p{L}\p{M}\p{N}]/u;
/**
 * The stretch of a note an agent means, the way the note has it, or null when
 * it isn't there. Quote marks, spacing, capitals and Markdown may differ. An
 * agent can leave a part out with "…", and that's shown.
 */
export function saidIn(all: string, quote: string): string | null {
  const note = evenly(all);
  let from = 0;
  const parts: string[] = [];
  for (const piece of unmarked(quote).split(/…|\.{3}/)) {
    const want = evenly(piece).text.replace(/^[\s"'.,;:!?-]+|[\s"'.,;:!?-]+$/g, '');
    if (!want) continue;
    let i = note.text.indexOf(want, from);
    // "he" isn't in "the"
    while (i >= 0 && (LETTER.test(note.text[i - 1] ?? ' ') || LETTER.test(note.text[i + want.length] ?? ' '))) i = note.text.indexOf(want, i + 1);
    if (i < 0) return null;
    from = i + want.length;
    const last = note.at[from - 1]! + 1;
    // with the full stop it ends on, and the quote marks around it
    parts.push(all.slice(note.at[i]!, last) + (/^[.!?]?["'’”)]*[.!?]?/.exec(all.slice(last))?.[0] ?? ''));
  }
  return parts.length ? parts.join(' … ') : null;
}
