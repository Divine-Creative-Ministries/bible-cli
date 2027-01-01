/**
 * Live reading context ("what the user is reading right now"). Pure: the
 * validator and the agent-facing view are unit-tested in Node.
 *
 * Minimal exposure: book, chapter, translation, selected verse ranges, app
 * state, times and the device's label. Never verse text, notes, highlights or
 * device ids.
 */
import { byBookNum, formatRange, makeVerseId } from '@divine-creative-ministries/bible-core';
import {
  MAX_SELECTED_VERSES,
  READING_STALE_AFTER_S,
  READING_TRANSLATIONS,
  type Anchor,
  type CurrentReading,
  type ReadingTranslation,
} from '@bible-cli/api-schema';
import { DeviceInputError, validateDeviceId, validateDeviceLabel } from './device.ts';

/** Client timestamps may run at most this far ahead of the server clock. */
/** A fast device clock is clamped (effectiveSeenAt); only absurd values are rejected. */
export const MAX_FUTURE_SKEW_MS = 24 * 60 * 60_000;
/** Anything before this is a seconds-vs-milliseconds bug, not a real time. */
const MIN_PLAUSIBLE_MS = Date.UTC(2020, 0, 1);
/** No chapter has more verses than Psalm 119 (176); verse 0 is a Psalm title. */
const MAX_VERSE = 176;
const APP_STATES = ['foreground', 'background'] as const;

export interface ValidatedReadingContext {
  deviceId: string;
  deviceLabel: string;
  book: number;
  chapter: number;
  translation: ReadingTranslation;
  selected: Anchor[];
  appState: (typeof APP_STATES)[number];
  openedAt: number;
  seenAt: number;
  seq: number;
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

function timestamp(body: Record<string, unknown>, key: string, now: number): number {
  const v = body[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new DeviceInputError(`'${key}' must be a number (milliseconds since the Unix epoch).`);
  }
  if (v < MIN_PLAUSIBLE_MS) throw new DeviceInputError(`'${key}' is too far in the past; send milliseconds, not seconds.`);
  if (v > now + MAX_FUTURE_SKEW_MS) {
    throw new DeviceInputError(`'${key}' is more than a day ahead of the server clock; check the device's date and time.`);
  }
  // clamp a fast clock to server time so it can't look fresher than it is
  return Math.min(Math.round(v), now);
}

/**
 * Validate a PUT /app/v1/reading-context body (ReadingContextUpdate). Unknown
 * fields are ignored (a newer app can talk to an older gateway); known fields
 * are checked strictly. Throws DeviceInputError with an actionable message.
 */
export function validateReadingContext(raw: unknown, now: number): ValidatedReadingContext {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new DeviceInputError('Body must be a JSON object.');
  const body = raw as Record<string, unknown>;
  const deviceId = validateDeviceId(body.device_id);
  const deviceLabel = validateDeviceLabel(body.device_label);

  if (!isInt(body.book) || body.book < 1 || body.book > 66) {
    throw new DeviceInputError(`'book' must be an integer 1-66 (Genesis = 1, Revelation = 66).`);
  }
  const book = byBookNum.get(body.book)!;
  if (!isInt(body.chapter) || body.chapter < 1 || body.chapter > book.chapters) {
    throw new DeviceInputError(`'chapter' must be an integer 1-${book.chapters} for ${book.name}.`);
  }
  const chapter = body.chapter;

  if (typeof body.translation !== 'string' || !(READING_TRANSLATIONS as readonly string[]).includes(body.translation)) {
    throw new DeviceInputError(`'translation' must be one of ${READING_TRANSLATIONS.join(', ')}.`);
  }
  const translation = body.translation as ReadingTranslation;

  if (!Array.isArray(body.selected)) throw new DeviceInputError(`'selected' must be an array of {start, end} verse ids ([] = nothing selected).`);
  if (body.selected.length > MAX_SELECTED_VERSES) {
    throw new DeviceInputError(`'selected' has ${body.selected.length} ranges; at most ${MAX_SELECTED_VERSES} verses can be selected.`);
  }
  const lo = makeVerseId(book.bookNum, chapter, 0);
  const hi = makeVerseId(book.bookNum, chapter, MAX_VERSE);
  let verses = 0;
  const selected: Anchor[] = body.selected.map((a: unknown, i: number) => {
    const r = a as Record<string, unknown> | null;
    if (typeof r !== 'object' || r === null || !isInt(r.start) || !isInt(r.end)) {
      throw new DeviceInputError(`selected[${i}] must be {start, end} with integer verse ids (book*1e6 + chapter*1e3 + verse).`);
    }
    if (r.start > r.end) throw new DeviceInputError(`selected[${i}]: start must be <= end.`);
    if (r.start < lo || r.end > hi) {
      throw new DeviceInputError(`selected[${i}] is outside ${book.name} ${chapter}; selections must be within the chapter being read.`);
    }
    verses += r.end - r.start + 1;
    return { start: r.start, end: r.end };
  });
  if (verses > MAX_SELECTED_VERSES) {
    throw new DeviceInputError(`'selected' covers ${verses} verses; the limit is ${MAX_SELECTED_VERSES}.`);
  }
  selected.sort((a, b) => a.start - b.start || a.end - b.end);

  if (typeof body.app_state !== 'string' || !(APP_STATES as readonly string[]).includes(body.app_state)) {
    throw new DeviceInputError(`'app_state' must be foreground or background.`);
  }
  const appState = body.app_state as ValidatedReadingContext['appState'];

  const openedAt = timestamp(body, 'opened_at', now);
  const seenAt = timestamp(body, 'seen_at', now);
  if (seenAt < openedAt) throw new DeviceInputError(`'seen_at' must not be earlier than 'opened_at'.`);

  if (!isInt(body.seq) || body.seq < 1) throw new DeviceInputError(`'seq' must be a positive integer that increases with every update.`);

  return { deviceId, deviceLabel, book: book.bookNum, chapter, translation, selected, appState, openedAt, seenAt, seq: body.seq };
}

// ------------------------------------------------------------- agent view

/** One device's stored context, as the UserStore hands it to the view. */
export interface StoredReading {
  deviceLabel: string;
  book: number;
  chapter: number;
  translation: ReadingTranslation;
  selected: Anchor[];
  appState: 'foreground' | 'background';
  openedAt: number;
  seenAt: number;
  receivedAt: number;
}

/** A client clock running ahead can't make a context look fresher than when we received it. */
export const effectiveSeenAt = (r: Pick<StoredReading, 'seenAt' | 'receivedAt'>): number => Math.min(r.seenAt, r.receivedAt);

export function humanizeAge(seconds: number): string {
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (seconds < 60) return unit(Math.max(0, Math.floor(seconds)), 'second');
  if (seconds < 3600) return unit(Math.floor(seconds / 60), 'minute');
  if (seconds < 86_400) return unit(Math.floor(seconds / 3600), 'hour');
  return unit(Math.floor(seconds / 86_400), 'day');
}

const joinList = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * What agents see. `latest` is the most recently seen context among the
 * user's active devices (null when none is sharing); `anyOff` says whether a
 * linked device has explicitly turned sharing off.
 */
export function buildCurrentReading(latest: StoredReading | null, anyOff: boolean, now: number): CurrentReading {
  if (!latest) {
    return anyOff
      ? { status: 'off', note: "The user has turned off sharing what they read. Ask which passage they mean." }
      : { status: 'none', note: "No Bible CLI app is sharing what the user reads. Ask which passage they mean." };
  }
  const seen = effectiveSeenAt(latest);
  const opened = Math.min(latest.openedAt, seen);
  const ageSeconds = Math.max(0, Math.round((now - seen) / 1000));
  const stale = ageSeconds > READING_STALE_AFTER_S;
  const ref = formatRange(makeVerseId(latest.book, latest.chapter, 0), makeVerseId(latest.book, latest.chapter, 999));
  const selected = latest.selected.map((a) => formatRange(a.start, a.end));
  const where = `${ref} (${latest.translation})`;
  const sel = selected.length ? ` and selected ${joinList(selected)}` : '';
  const note = stale
    ? `User was reading ${where}${sel}. Last seen ${humanizeAge(ageSeconds)} ago — confirm with the user before assuming they're still here.`
    : `User is reading ${where} right now${sel}.` +
      (latest.appState === 'background' ? ' The app is in the background, so they may have stepped away.' : '');
  return {
    status: stale ? 'stale' : 'live',
    ref,
    book: latest.book,
    book_name: byBookNum.get(latest.book)?.name ?? `Book ${latest.book}`,
    chapter: latest.chapter,
    translation: latest.translation,
    selected,
    app_state: latest.appState,
    opened_at: new Date(opened).toISOString(),
    last_seen_at: new Date(seen).toISOString(),
    age_seconds: ageSeconds,
    stale,
    device_label: latest.deviceLabel,
    note,
  };
}
