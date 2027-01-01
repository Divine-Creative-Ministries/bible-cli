/**
 * Restoring from a backup file. The file comes from outside the app, so every
 * row is checked before it's used, and restoring only ever adds: what's on this
 * phone stays, and nothing in the file can open up more to agents than you
 * already have.
 */
import { isPlain, MAX_KINDS, readKind, type ColorLegendEntry } from '@bible-cli/api-schema';
import { bump } from '@/lib/store';
import { fontSizes, lineHeights, scriptureFonts } from '@/theme/tokens';
import { isInstalled, TRANSLATIONS, type TranslationId } from './packs';
import { VOICES } from './narration';
import { DEFAULT_SETTINGS, settings, updateSettings, type Settings } from './settings';
import {
  dated, DEFAULT_LEGEND, EXPORT_FORMAT, EXPORT_VERSION, isChapter, isInt, isObject, joinFolders, json, lastRank, list, oneOf, prayedId, rankedKinds, readAnswer, readFolder, readHighlight, readMark, readNote, readPlace, readPlan, readPlanGuide, readPrayed, readProfile, readQuestion, readReading, readResearch, readTime, readVoice, readVoicePart, readWidget,
  transaction, ulid, writeKind, type AnswerRow, type Dated, type Db, type FolderRow, type GuideRow, type HighlightRow, type MarkRow, type NoteRow, type PlaceRow, type PlanRow, type PrayedRow, type ProfileRow, type QuestionRow, type Raw, type ReadingRow, type ResearchRow, type Spent, type VoiceRow, type WidgetRow,
} from './user';

/** Shown to the user as it is. */
export class BackupError extends Error {}

export interface Backup {
  /** when it was made, if the file says */
  at: number | null;
  /** your name and picture, if you gave them */
  profile: ProfileRow[];
  highlights: HighlightRow[];
  /** they count as part of the notes in them */
  folders: FolderRow[];
  notes: NoteRow[];
  /** the days each prayer was prayed: part of the prayer */
  prayed: PrayedRow[];
  reading: ReadingRow[];
  /** where you'd read and listened to: part of your history */
  places: PlaceRow[];
  plans: PlanRow[];
  /** what agents put with a plan: it goes by the plan's id, and counts as part of it */
  guides: GuideRow[];
  questions: QuestionRow[];
  research: ResearchRow[];
  widgets: WidgetRow[];
  /** what you've marked in reports, and picked in quizzes */
  marks: MarkRow[];
  answers: AnswerRow[];
  voices: VoiceRow[];
  /** the sound of the recordings, a piece at a time and not checked yet */
  sound: () => AsyncIterable<unknown> | Iterable<unknown>;
  time: Spent[];
  legend: ColorLegendEntry[];
  settings: Partial<Settings>;
}
export type Counts = Record<'highlights' | 'notes' | 'questions' | 'research' | 'plans' | 'widgets' | 'recordings' | 'marks' | 'answers' | 'reading', number>;

/** The settings a backup can bring back. Consent, the linked device and live sharing are never among them. */
const RESTORABLE: { [K in keyof Settings]?: (x: unknown) => boolean } = {
  theme: (x) => oneOf(['system', 'light', 'sepia', 'dark'], x),
  fontSizeIndex: (x) => isInt(x, 0, fontSizes.length - 1),
  font: (x) => typeof x === 'string' && Object.hasOwn(scriptureFonts, x),
  lineSpacing: (x) => typeof x === 'string' && Object.hasOwn(lineHeights, x),
  verseNumbers: (x) => typeof x === 'boolean',
  headings: (x) => typeof x === 'boolean',
  versePerLine: (x) => typeof x === 'boolean',
  translation: (x) => oneOf(TRANSLATIONS, x),
  voice: (x) => VOICES.some((v) => v.id === x),
  speed: (x) => typeof x === 'number' && x >= 0.5 && x <= 2,
  position: (x) => isObject(x) && isChapter(x.book, x.chapter),
  // these two only ever get more private
  pauseHistory: (x) => x === true,
  notesVisibleDefault: (x) => x === false,
};

/** `sound` is where its recordings are read from, when they aren't in `text`. */
export function readBackup(text: string, now = Date.now(), sound?: Backup['sound']): Backup {
  const file = json(text);
  if (!isObject(file) || file.format !== EXPORT_FORMAT) throw new BackupError('That file isn’t a Bible CLI backup.');
  if (!isInt(file.version, 1, EXPORT_VERSION)) throw new BackupError('This backup was made by a newer version of Bible CLI. Update the app, then try again.');
  const rows = <T extends object>(from: unknown, check: (r: Raw, base: Dated) => T | null): Array<T & Dated> =>
    list(from).flatMap((r) => {
      const base = dated(r, now);
      const rest = base && check(r, base);
      return base && rest ? [{ ...base, ...rest }] : [];
    });
  const saved = isObject(file.settings) ? file.settings : {};
  const at = typeof file.exported_at === 'string' ? Date.parse(file.exported_at) : NaN;
  return {
    at: Number.isNaN(at) ? null : at,
    profile: rows(file.profile, readProfile),
    highlights: rows(file.highlights, readHighlight),
    folders: rows(file.folders, readFolder),
    notes: rows(file.notes, readNote),
    prayed: rows(file.days_prayed, readPrayed),
    reading: rows(file.reading_history, (r, base) => readReading(r, base, now)),
    places: rows(file.places, readPlace),
    plans: rows(file.plans, readPlan),
    guides: rows(file.plan_guides, readPlanGuide),
    questions: rows(file.questions, readQuestion),
    // backups made before agents could save research, or before the timer, don't have any
    research: rows(file.research, readResearch),
    widgets: rows(file.widgets, readWidget),
    marks: rows(file.report_marks, readMark),
    answers: rows(file.quiz_answers, readAnswer),
    voices: rows(file.voices, readVoice),
    sound: sound ?? (() => list(file.voice_parts)),
    time: list(file.reading_time).flatMap((r) => readTime(r, now) ?? []),
    // in your order. Backups made before you could pick your own colors have only names
    legend: list(file.color_legend).slice(0, MAX_KINDS).flatMap((l) => readKind(l) ?? []),
    settings: Object.fromEntries(Object.entries(RESTORABLE).flatMap(([k, ok]) => (ok(saved[k]) ? [[k, saved[k]]] : []))),
  };
}

export const countsOf = (b: Backup): Counts => ({ highlights: b.highlights.length, notes: b.notes.length, questions: b.questions.length, research: b.research.length, plans: b.plans.length, widgets: b.widgets.length, recordings: b.voices.length, marks: b.marks.length, answers: b.answers.length, reading: b.reading.length });

/** "12 highlights, 4 notes and 1 plan", or nothing when it's all zeros. */
export function describeCounts(n: Counts): string {
  const nouns: Array<[keyof Counts, string, string]> = [
    ['highlights', 'highlight', 'highlights'],
    ['notes', 'note', 'notes'],
    ['recordings', 'recording', 'recordings'],
    ['questions', 'question', 'questions'],
    ['research', 'piece of research', 'pieces of research'],
    ['marks', 'mark in a report', 'marks in reports'],
    ['plans', 'plan', 'plans'],
    ['answers', 'quiz answer', 'quiz answers'],
    ['widgets', 'widget', 'widgets'],
    ['reading', 'history entry', 'history entries'],
  ];
  const parts = nouns.filter(([k]) => n[k]).map(([k, one, many]) => `${n[k].toLocaleString()} ${n[k] === 1 ? one : many}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] ?? '');
}

// ---------- restoring ----------
type Table = 'notes' | 'prayed' | 'folders' | 'plans' | 'guides' | 'questions' | 'research' | 'widgets' | 'report_marks' | 'quiz_answers' | 'voices' | 'voice_parts' | 'reading_events' | 'places' | 'profile';

/** Adds a record, or updates the one here when the file's is newer. A record deleted here comes back as an edit made now. */
async function bringBack(db: Db, table: Table, row: Dated, now: number): Promise<number> {
  const mine = await db.getFirstAsync<{ updated_at: number; deleted_at: number | null; agent_visible?: number }>(`SELECT * FROM ${table} WHERE id = ?`, row.id);
  const deleted = !!mine && mine.deleted_at !== null;
  if (mine && !deleted && mine.updated_at >= row.updated_at) return 0;
  const next: Record<string, string | number | null> = { ...row, updated_at: deleted ? now : row.updated_at, deleted_at: null };
  // something you've hidden here stays hidden
  if (mine?.agent_visible === 0) next.agent_visible = 0;
  const cols = Object.keys(next);
  await db.runAsync(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...Object.values(next));
  return 1;
}

/** Recordings whose note is here, with their sound. */
async function bringVoices(db: Db, b: Backup, now: number): Promise<number> {
  const ids = async (table: 'notes' | 'voices') => new Set((await db.getAllAsync<{ id: string }>(`SELECT id FROM ${table} WHERE deleted_at IS NULL`)).map((r) => r.id));
  const notes = await ids('notes');
  let n = 0;
  for (const v of b.voices) if (notes.has(v.note_id)) n += await bringBack(db, 'voices', v, now);
  const voices = b.voices.length ? await ids('voices') : new Set<string>();
  if (!voices.size) return n;
  for await (const r of b.sound()) {
    const base = isObject(r) ? dated(r, now) : null;
    const piece = base && readVoicePart(r as Raw);
    if (base && piece && voices.has(piece.voice_id)) await bringBack(db, 'voice_parts', { ...base, ...piece }, now);
  }
  // one you deleted by itself, from a note you kept
  await db.runAsync('UPDATE notes SET spoken = 1, updated_at = MAX(?, updated_at + 1) WHERE spoken = 0 AND deleted_at IS NULL AND id IN (SELECT note_id FROM voices WHERE deleted_at IS NULL)', now);
  return n;
}

/** Fills in a highlight's color on the verses that have none here. */
async function fillHighlight(db: Db, h: HighlightRow, now: number): Promise<number> {
  const over = await db.getAllAsync<{ verse_start: number; verse_end: number }>(
    'SELECT verse_start, verse_end FROM highlights WHERE deleted_at IS NULL AND verse_start <= ? AND verse_end >= ?',
    h.verse_end,
    h.verse_start,
  );
  const free: Array<[number, number]> = [];
  for (let v = h.verse_start; v <= h.verse_end; v++) {
    if (over.some((o) => o.verse_start <= v && o.verse_end >= v)) continue;
    const last = free[free.length - 1];
    if (last && last[1] === v - 1) last[1] = v;
    else free.push([v, v]);
  }
  const whole = free.length === 1 && free[0]![0] === h.verse_start && free[0]![1] === h.verse_end;
  const known = await db.getFirstAsync<{ deleted_at: number | null }>('SELECT deleted_at FROM highlights WHERE id = ?', h.id);
  // never on top of a highlight that's still here
  const reuse = whole && known?.deleted_at !== null;
  for (const [start, end] of free) {
    await db.runAsync(
      'INSERT OR REPLACE INTO highlights (id, verse_start, verse_end, color_key, tags, created_at, updated_at, deleted_at) VALUES (?,?,?,?,?,?,?,NULL)',
      reuse ? h.id : ulid(now), start, end, h.color_key, h.tags, h.created_at, whole && !known ? h.updated_at : now,
    );
  }
  return free.length ? 1 : 0;
}

/** Puts a backup back, all of it or none of it. Returns how many of each were added or updated. */
export async function restoreBackup(b: Backup, now = Date.now()): Promise<Counts> {
  const n: Counts = { highlights: 0, notes: 0, questions: 0, research: 0, plans: 0, widgets: 0, recordings: 0, marks: 0, answers: 0, reading: 0 };
  await transaction(async (db) => {
    // newest first, so where two in the file overlap the later color wins
    for (const h of [...b.highlights].sort((x, y) => y.updated_at - x.updated_at)) n.highlights += await fillHighlight(db, h, now);
    for (const r of b.folders) await bringBack(db, 'folders', r, now);
    await joinFolders(db);
    for (const r of b.notes) n.notes += await bringBack(db, 'notes', r, now);
    const here = new Set(b.prayed.length ? (await db.getAllAsync<{ id: string }>('SELECT id FROM notes WHERE deleted_at IS NULL')).map((r) => r.id) : []);
    for (const r of b.prayed) if (here.has(r.note_id)) await bringBack(db, 'prayed', { ...r, id: prayedId(r.note_id, r.day) }, now);
    for (const r of b.questions) n.questions += await bringBack(db, 'questions', r, now);
    for (const r of b.research) n.research += await bringBack(db, 'research', r, now);
    for (const r of b.plans) n.plans += await bringBack(db, 'plans', r, now);
    for (const r of b.guides) await bringBack(db, 'guides', r, now);
    for (const r of b.widgets) n.widgets += await bringBack(db, 'widgets', r, now);
    for (const r of b.marks) n.marks += await bringBack(db, 'report_marks', r, now);
    for (const r of b.answers) n.answers += await bringBack(db, 'quiz_answers', r, now);
    n.recordings = await bringVoices(db, b, now);
    for (const r of b.reading) n.reading += await bringBack(db, 'reading_events', r, now);
    for (const r of b.places) await bringBack(db, 'places', r, now);
    for (const r of b.profile) await bringBack(db, 'profile', r, now);
    // a day that's here already keeps the longer time, so restoring twice never counts it twice
    for (const t of b.time) {
      await db.runAsync(
        'INSERT INTO reading_time (day, book, read_s, heard_s) VALUES (?,?,?,?) ON CONFLICT (day, book) DO UPDATE SET read_s = MAX(read_s, excluded.read_s), heard_s = MAX(heard_s, excluded.heard_s)',
        t.day, t.book, t.read_s, t.heard_s,
      );
    }
    // a kind of highlight you've named or changed here stays the way you have it, and so does their order
    const mine = new Set((await db.getAllAsync<{ key: string }>('SELECT key FROM color_legend')).map((r) => r.key));
    for (const [i, l] of b.legend.entries()) {
      if (mine.has(l.key)) continue;
      const at = DEFAULT_LEGEND.findIndex((d) => d.key === l.key);
      const same = at === i && isPlain(l) && !l.hidden && l.label === DEFAULT_LEGEND[at]!.label;
      if (!same) await writeKind(db, { ...l, rank: !mine.size ? i : at >= 0 ? at : lastRank(await rankedKinds(db)) }, now);
    }
  });
  for (const t of ['highlights', 'legend', 'notes', 'questions', 'research', 'plans', 'widgets', 'history', 'places', 'time', 'profile']) bump(t);

  // only settings still at their default here, and only a translation that's on this phone
  const mine = settings.get();
  const patch = Object.fromEntries(
    Object.entries(b.settings).filter(([k, v]) => {
      const key = k as keyof Settings;
      return JSON.stringify(mine[key]) === JSON.stringify(DEFAULT_SETTINGS[key]) && (key !== 'translation' || isInstalled(v as TranslationId));
    }),
  );
  if (Object.keys(patch).length) updateSettings(patch);
  return n;
}
