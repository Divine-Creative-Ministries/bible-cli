/**
 * What an agent asks to have open in the app (open_in_app): a passage, or
 * something of the user's. The app hears of it over the feed and says what came
 * of it. Only the newest one is kept. Once a device has gone there, or ten
 * minutes have passed, nothing is left of it: the log says that something was
 * opened, and never what.
 */
import { listenLink, passagePath, readLink, SITE } from '@bible-cli/study/links';
import { LOOKS, lookLink, type CardLook, type DeviceKind, type OpenAsk } from '@bible-cli/api-schema';
import { splitVerseId } from '@divine-creative-ministries/bible-core';
import { isWholeChapter } from '@bible-cli/study/plans';
import { chapterName, passageName } from '@bible-cli/scripture/names';
import { bad, idOf, isObject, oneOf, place } from './report.ts';

export const OPEN_KEEP_MS = 10 * 60_000;
/** After this the app doesn't go by itself: whoever picks the phone up by now may be there for something else. */
export const OPEN_FRESH_MS = 2 * 60_000;
/** How long the agent waits to hear what came of it, from the device it was for, and then from any. */
export const ANSWER_MS = 3_000;
/** The same when no device seems to be there: one that just heard some news takes a moment to ask for more. */
export const GAP_MS = 1_500;

/** Devices that have a page to go to. A terminal shows one thing at a time. */
export type Goes = Extract<DeviceKind, 'phone' | 'desktop'>;

export interface OpenWhat {
  /** the link, for a passage. One of their own things has yet to be looked up */
  to: { url: string; name: string; aloud: boolean } | { id: string };
  on: Goes | null;
}

/** What open_in_app was asked for, checked. */
export function openWhat(args: Record<string, unknown>): OpenWhat {
  if (!isObject(args)) return bad('Arguments must be an object.');
  if (args.on && args.on !== 'phone' && args.on !== 'computer') return bad(`'on' must be phone or computer.`);
  const on = args.on === 'phone' ? 'phone' : args.on === 'computer' ? 'desktop' : null;
  const id = idOf(args.id, "'id'");
  if (id) return args.ref ? bad(`Give 'ref' or 'id', not both.`) : { to: { id }, on };
  const at = place(args.ref, "'ref'");
  const { bookNum: book, chapter } = splitVerseId(at.start);
  const last = splitVerseId(at.end);
  if (last.bookNum !== book || last.chapter !== chapter) return bad(`${at.ref} is more than one chapter. Open the one they want to start in.`);
  if (args.look && !oneOf(LOOKS, args.look)) return bad(`'look' must be one of: ${LOOKS.join(', ')}.`);
  if (args.listen !== undefined && typeof args.listen !== 'boolean') return bad(`'listen' must be true or false.`);
  const aloud = args.listen === true;
  if (aloud && on === 'desktop') return bad('Only the phone app can read aloud.');
  const whole = isWholeChapter(at);
  if (args.look && whole) return bad(`'look' is for a verse or a few of them, e.g. "John 15:4".`);
  if (args.look && aloud) return bad(`Give 'look' or 'listen', not both.`);
  const verses = whole ? [] : Array.from({ length: at.end - at.start + 1 }, (_, i) => at.start + i);
  const plain = SITE + passagePath('BSB', book, chapter, verses);
  const url = aloud ? listenLink(plain) : args.look ? lookLink(plain, args.look as CardLook) : plain;
  return { to: { url, name: whole ? chapterName(book, chapter) : passageName(at.start, at.end), aloud }, on };
}

interface Kept {
  id: string;
  /** whose asking it is, and what they're called */
  by: string;
  agent: string;
  name: string;
  url: string;
  /** it doesn't have to ask first */
  free: boolean;
  /** which kind of device it's for. Null for whichever is there */
  on: Goes | null;
  at: number;
}

export class Opening {
  constructor(private sql: SqlStorage) {}

  private kept(): Kept | null {
    const row = this.sql.exec<{ value: string }>("SELECT value FROM settings WHERE key = 'opening'").toArray()[0];
    return row ? (JSON.parse(row.value) as Kept) : null;
  }
  /** It takes the place of whatever was asked for before. */
  keep(k: Kept): void {
    this.sql.exec("INSERT INTO settings (key, value) VALUES ('opening', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(k));
  }

  /** The kind of device it was for isn't answering, so another may have it. */
  forAny(id: string): void {
    const k = this.kept();
    if (k?.id === id) this.keep({ ...k, on: null });
  }

  /** What there is for a device of this kind to open, if anything. */
  now(kind: DeviceKind, now = Date.now()): OpenAsk | null {
    const k = this.kept();
    if (!k || now - k.at >= OPEN_KEEP_MS || (kind !== 'phone' && kind !== 'desktop') || (k.on && k.on !== kind)) return null;
    if (kind === 'desktop' && phoneOnly(k.url)) return null;
    return { id: k.id, agent: k.agent, name: k.name, url: k.url, go: k.free && now - k.at < OPEN_FRESH_MS };
  }

  /** That agent isn't connected any more. */
  drop(by: string): void {
    if (this.kept()?.by === by) this.done();
  }
  /** A device is going there, so it's done. */
  done(): void {
    this.sql.exec("DELETE FROM settings WHERE key = 'opening'");
  }
  /** When what's kept has been kept long enough. */
  next(): number | null {
    const k = this.kept();
    return k && k.at + OPEN_KEEP_MS;
  }
  tidy(now = Date.now()): void {
    if ((this.next() ?? Infinity) <= now) this.done();
  }
}

/** The computer has nothing to read aloud with, and widgets are kept on the phone. */
const phoneOnly = (url: string): boolean => {
  const link = readLink(url);
  return /\/app\/widget\//.test(url) || (link?.to === 'passage' && !!link.listen);
};
