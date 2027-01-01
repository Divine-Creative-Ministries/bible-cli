/**
 * What was done on the watch, put in your study. The watch goes on sending each
 * thing until it's told it's here, so any of these can come twice, and out of
 * the order they happened in.
 */
import { isHighlightKey, type Anchor } from '@bible-cli/api-schema';
import { VOICES } from '@bible-cli/scripture/voices';
import { tellHeard } from '@/data/heardPlace';
import { settings, updateSettings } from '@/data/settings';
import { addTime, dayOf, getPlan, hasNote, highlightedAt, highlightsInRange, isRealDay, recordRead, saveNote, saveVoice, setHighlight, setPlanCursor, setPrayed, shapeOf, unitsOn, voicesOf, waitToHear } from '@/data/user';

/** An Item in watch/Shared/Study.swift. */
export interface WatchItem {
  id: string;
  kind: 'voice' | 'text' | 'mark' | 'heard' | 'prayed' | 'read';
  at: number;
  prayer?: boolean;
  start?: number;
  end?: number;
  seconds?: number;
  levels?: number[];
  text?: string;
  color?: string;
  time?: number;
  voice?: string;
  note?: string;
  day?: string;
  on?: boolean;
  plan?: string;
  planDay?: number;
  before?: number;
  after?: number;
}
/** A recording's file, read a piece at a time. */
export interface Sound {
  bytes: number;
  read: (from: number, length: number) => Promise<Uint8Array>;
}

export interface FromTray {
  item: WatchItem;
  sound: Sound | null;
}

const KINDS: ReadonlyArray<WatchItem['kind']> = ['voice', 'text', 'mark', 'heard', 'prayed', 'read'];
/** More than anyone says to Siri at once. */
const MOST_TEXT = 20_000;

const isId = (x: unknown): x is string => typeof x === 'string' && /^[0-9A-Z]{26}$/.test(x);
const whole = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;

export function readItem(json: string): WatchItem | null {
  try {
    const x = JSON.parse(json) as WatchItem;
    return typeof x.id === 'string' && typeof x.at === 'number' && KINDS.includes(x.kind) ? { ...x, at: Math.round(x.at) } : null;
  } catch {
    return null;
  }
}

/** A recording, as a note of its own dated when you spoke. Says the recording's id, or null when it was here already. */
async function spoke(x: WatchItem, sound: Sound, visible: (prayer: boolean) => boolean): Promise<string | null> {
  if (!isId(x.id) || !sound.bytes) return null;
  const type = x.prayer ? 'prayer' : 'journal';
  const had = await hasNote(x.id);
  // it was here, and you deleted it since
  if (had === 'deleted') return null;
  if (!had) {
    // made on a day of a plan, it's on what that day asks for, like one made from the plan's page here
    const plan = x.plan && x.planDay ? await getPlan(x.plan) : null;
    const anchors: Anchor[] = plan ? unitsOn(plan, x.planDay!).map(({ start, end }) => ({ start, end })) : whole(x.start) && whole(x.end) ? [{ start: x.start, end: x.end }] : [];
    await saveNote({ made: { id: x.id, at: x.at }, title: null, body_md: '', type, anchors, agent_visible: visible(!!x.prayer), plan: plan && { id: plan.id, day: x.planDay!, ask: null }, spoken: true });
  } else if ((await voicesOf(x.id)).length) return null;
  const levels = (x.levels ?? []).filter((l) => typeof l === 'number');
  const id = await saveVoice({ note_id: x.id, seconds: Math.max(0, x.seconds ?? 0), shape: shapeOf(levels), bytes: sound.bytes, at: x.at }, sound.read);
  await waitToHear(id).catch(() => undefined);
  return id;
}

/** The verses something is about, all in one chapter. */
function versesOf(x: WatchItem): Anchor | null {
  if (!whole(x.start) || !whole(x.end) || x.end < x.start || Math.floor(x.start / 1000) !== Math.floor(x.end / 1000)) return null;
  const [book, chapter] = [Math.floor(x.start / 1_000_000), Math.floor(x.start / 1000) % 1000];
  return book >= 1 && book <= 66 && chapter >= 1 && chapter <= 150 ? { start: x.start, end: x.end } : null;
}

/** A note Siri wrote down. */
async function wrote(x: WatchItem, visible: (prayer: boolean) => boolean): Promise<void> {
  const words = typeof x.text === 'string' ? x.text.trim().slice(0, MOST_TEXT) : '';
  if (!isId(x.id) || !words || (await hasNote(x.id))) return;
  const on = versesOf(x);
  await saveNote({ made: { id: x.id, at: x.at }, title: null, body_md: words, type: x.prayer ? 'prayer' : 'journal', anchors: on ? [on] : [], agent_visible: visible(!!x.prayer) });
}

/** A highlight made there, or taken off. What was done to those verses here since then stays. */
async function marked(x: WatchItem): Promise<void> {
  const on = versesOf(x);
  const color = x.color ?? null;
  if (!on || (color !== null && !isHighlightKey(color)) || (await highlightedAt(on.start, on.end)) >= x.at) return;
  if (color === null && !(await highlightsInRange(on.start, on.end)).length) return;
  await setHighlight(Array.from({ length: on.end - on.start + 1 }, (_, i) => on.start + i), color, x.at);
}

/** Part of a chapter you listened to. It counts like listening here does, and this is where to go on from when you stopped later there than here. */
async function listened(x: WatchItem): Promise<void> {
  const on = versesOf(x);
  const voice = VOICES.find((v) => v.id === x.voice);
  if (!on || !voice) return;
  const [book, chapter] = [Math.floor(on.start / 1_000_000), Math.floor(on.start / 1000) % 1000];
  const { pauseHistory, heard } = settings.get();
  if (typeof x.time === 'number' && x.at > (heard?.at ?? 0)) {
    const time = Math.max(0, x.time);
    updateSettings({ heard: { book, chapter, time, voice: voice.id, at: x.at } });
    // on.end is the last verse it got to
    await tellHeard({ voice: voice.id, book, chapter, verse: on.end % 1000, time }, x.at);
  }
  // no more than a day of it, whatever a watch that lost its clock says
  const seconds = Math.round(Math.min(86_400, Math.max(0, x.seconds ?? 0)));
  if (pauseHistory || !seconds) return;
  if (seconds > 8) await recordRead(book, chapter, voice.translation, x.at);
  await addTime([{ day: dayOf(x.at), book, read_s: 0, heard_s: seconds }]);
}

async function read(x: WatchItem): Promise<void> {
  if (!x.plan || !whole(x.before) || !whole(x.after)) return;
  const plan = await getPlan(x.plan);
  if (!plan) return;
  // reading marked here meanwhile is never taken back
  if (plan.cursor !== x.before && !(x.after > x.before && x.after > plan.cursor)) return;
  if (plan.cursor === x.after) return;
  await setPlanCursor(plan.id, x.after, x.after > x.before ? { plan: plan.id, at: x.at, from: x.before, to: Math.min(x.after, plan.units.length) } : null);
}

/** Says the ids of what the watch can let go of, and of the recordings that still have to be written down. */
export async function takeFromWatch(items: readonly FromTray[], visible: (prayer: boolean) => boolean): Promise<{ done: string[]; voices: string[] }> {
  const done: string[] = [];
  const voices: string[] = [];
  for (const { item: x, sound } of [...items].sort((a, b) => a.item.at - b.item.at)) {
    try {
      if (x.kind === 'voice') {
        if (!sound) continue; // it isn't all here, and the watch still has it
        const id = await spoke(x, sound, visible);
        if (id) voices.push(id);
      } else if (x.kind === 'text') await wrote(x, visible);
      else if (x.kind === 'mark') await marked(x);
      else if (x.kind === 'heard') await listened(x);
      else if (x.kind === 'prayed') {
        if (x.note && isRealDay(x.day) && (await hasNote(x.note)) === 'here') await setPrayed(x.note, x.day, !!x.on);
      } else await read(x);
      done.push(x.id);
    } catch {
      // a full phone, say. It stays in the tray, and the watch keeps its copy
    }
  }
  return { done, voices };
}
