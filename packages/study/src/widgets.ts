/**
 * Widgets you've made, or asked an agent to make. A design says what to show;
 * the phone puts it on the home screen. They're on all your devices, and agents
 * never see them, because a prayer list is one.
 */
import {
  drawWidget, isPlain, kindOf, markOn, placeOn, WIDGET_LIMITS, widgetName,
  type Found, type HighlightKey, type Place, type Source, type Widget, type WidgetBlock, type WidgetDesign, type WidgetFace, type WidgetLookups, type WidgetNote, type WidgetStop,
} from '@bible-cli/api-schema';
import { colorOn } from '@bible-cli/open-light/hues';
import { bump } from './host.ts';
import { placeName } from './links.ts';
import { noteOpens } from './noteWords.ts';
import { planStands } from './plans.ts';
import { getQuestion, listQuestions } from './questions.ts';
import type { WidgetRow } from './rows.ts';
import { allHighlights, colorLegend, getNote, listPlans, notesWhere, userDb } from './shelf.ts';
import { ulid } from './ulid.ts';

type Row = WidgetRow & { deleted_at: number | null };
const toWidget = (r: Row): Widget => ({ ...r, blocks: JSON.parse(r.blocks) as WidgetBlock[], source: JSON.parse(r.source) as Source });

/**
 * The design that took an earlier one's place, by the earlier one's id. An agent
 * can only make a new version, never change yours: once you've edited the earlier
 * one, it stays beside the new one instead.
 */
function stoodIn(all: readonly Widget[]): Map<string, string> {
  const by = new Map<string, string>();
  const here = new Map(all.map((w) => [w.id, w]));
  for (const w of [...all].sort((a, b) => a.created_at - b.created_at)) {
    const was = w.replaces ? here.get(w.replaces) : undefined;
    if (was && was.id !== w.id && was.created_at <= w.created_at && was.updated_at === was.created_at) by.set(was.id, w.id);
  }
  return by;
}

const live = async () => (await (await userDb()).getAllAsync<Row>('SELECT * FROM widgets WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC')).map(toWidget);

/** Newest first. `standIns` says which one to show where an earlier version was put on a home screen. */
export async function widgetShelf(): Promise<{ widgets: Widget[]; standIns: Record<string, string> }> {
  const all = await live();
  const by = stoodIn(all);
  const latest = (id: string): string => (by.has(id) ? latest(by.get(id)!) : id);
  return { widgets: all.filter((w) => !by.has(w.id)), standIns: Object.fromEntries([...by.keys()].map((id) => [id, latest(id)])) };
}
export const listWidgets = async (): Promise<Widget[]> => (await widgetShelf()).widgets;

export async function getWidget(id: string): Promise<Widget | null> {
  const r = await (await userDb()).getFirstAsync<Row>('SELECT * FROM widgets WHERE id = ? AND deleted_at IS NULL', id);
  return r ? toWidget(r) : null;
}

export async function saveWidget({ id, ...design }: WidgetDesign & { id?: string }): Promise<string> {
  const db = await userDb();
  const now = Date.now();
  const name = design.name.trim().slice(0, WIDGET_LIMITS.name) || widgetName(design.blocks);
  const blocks = JSON.stringify(design.blocks);
  const made = id ?? ulid(now);
  if (id) await db.runAsync('UPDATE widgets SET name = ?, look = ?, blocks = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', name, design.look, blocks, now, id);
  else await db.runAsync('INSERT INTO widgets (id, name, look, blocks, created_at, updated_at) VALUES (?,?,?,?,?,?)', made, name, design.look, blocks, now, now);
  bump('widgets');
  return made;
}

/** An earlier version it stood in for comes back in its place, as with reports. */
export async function deleteWidget(id: string): Promise<void> {
  const now = Date.now();
  await (await userDb()).runAsync('UPDATE widgets SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', now, now, id);
  bump('widgets');
}

/** What designs show on a day, with the words looked up through `words`. Words that can't be had come out empty. */
export const widgetFaces = async (designs: readonly WidgetDesign[], day: number, words: (at: Place) => Promise<string>, stopped: Found<WidgetStop> = 'closed'): Promise<WidgetFace[]> =>
  (await widgetDays(designs, [day], words, stopped))[0]!;

/** The same for several days, each design's on each of them. `stopped` is where you stopped reading, which only the app you read in knows. */
export async function widgetDays(designs: readonly WidgetDesign[], days: readonly number[], words: (at: Place) => Promise<string>, stopped: Found<WidgetStop> = 'closed'): Promise<WidgetFace[][]> {
  const blocks = designs.flatMap((d) => d.blocks);
  const has = (type: WidgetBlock['type']) => blocks.some((b) => b.type === type);
  const marks = has('highlight') ? await yourMarks() : [];
  const plans = has('plan') || blocks.some((b) => b.type === 'buttons' && b.buttons.some((x) => x.does === 'plans')) ? await listPlans() : [];
  const notes = new Map<string | null, WidgetNote | null>();
  const asked = new Map<string | null, { id: string; text: string; answered: boolean } | null>();
  for (const b of blocks) {
    if (b.type === 'note' && !notes.has(b.note_id)) notes.set(b.note_id, await noteStart(b.note_id));
    if (b.type === 'question' && !asked.has(b.question_id)) {
      const q = b.question_id ? await getQuestion(b.question_id) : await newestOpen();
      asked.set(b.question_id, q && { id: q.id, text: q.text, answered: q.status === 'answered' });
    }
  }
  const markFor = (color: HighlightKey | null, day: number) => markOn(color ? marks.filter((m) => m.color === color) : marks, day, (start, end) => placeName({ start, end }));
  const texts = new Map<string, string>();
  const key = (at: Place) => `${at.start}-${at.end}`;
  const out: WidgetFace[][] = [];
  for (const day of days) {
    for (const b of blocks) {
      const at = b.type === 'highlight' ? markFor(b.color ?? null, day)?.at : placeOn(b, day);
      if (at && !texts.has(key(at))) texts.set(key(at), await words(at).catch(() => ''));
    }
    const look: WidgetLookups = {
      day,
      words: (at) => texts.get(key(at)) ?? '',
      question: (id) => asked.get(id) ?? null,
      highlight: (color) => markFor(color, day),
      note: (id) => notes.get(id) ?? null,
      plan: (id) => {
        const p = plans.find((x) => (id ? x.id === id : x.cursor < x.units.length));
        return p ? planStands(p) : null;
      },
      stopped: () => stopped,
    };
    out.push(designs.map((d) => drawWidget(d, look)));
  }
  return out;
}

async function yourMarks() {
  const [all, legend] = await Promise.all([allHighlights(), colorLegend()]);
  return all.map((h) => {
    const kind = kindOf(legend, h.color_key);
    return { start: h.verse_start, end: h.verse_end, color: h.color_key, label: kind.label, ...(isPlain(kind) ? {} : { ink: colorOn('light', kind) }) };
  });
}
/** How a note begins, or for null, your newest one with something written in it. A recording by itself has nothing to show. */
async function noteStart(id: string | null): Promise<WidgetNote | null> {
  const n = id ? await getNote(id) : (await notesWhere("(TRIM(body_md) <> '' OR TRIM(COALESCE(title, '')) <> '') ORDER BY created_at DESC, id DESC LIMIT 1"))[0];
  return n ? { id: n.id, title: n.title ?? '', text: noteOpens(n.body_md) } : null;
}

async function newestOpen() {
  const { inbox, researching } = await listQuestions();
  return [...inbox, ...researching].sort((a, b) => b.created_at - a.created_at)[0] ?? null;
}
