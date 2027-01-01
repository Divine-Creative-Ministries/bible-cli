/**
 * Links to share. They open the app where it's installed and the website where
 * it isn't, so the phone, the website and the desktop all read them with this.
 *
 *   https://biblecli.org/read/bsb/john/15/4-5,7     a passage. All of it is in the address. With
 *                                                   ?look=interlinear the app also opens that over it,
 *                                                   and with ?listen=1 it starts reading it aloud
 *   https://biblecli.org/shared/note/<id>#<key>     a copy of something of yours. The key opens it, and
 *                                                   browsers never send what comes after the "#"
 */
import { LOOKS, READING_TRANSLATIONS, readShared, SHARED_ID, SHARED_KINDS, type Anchor, type Ask, type CardLook, type NoteType, type Shared, type SharedKind } from '@bible-cli/api-schema';
import { byBookNum, formatRange, lookupBook, makeVerseId } from '@divine-creative-ministries/bible-core';
import { isWholeChapter } from './plans.ts';
import { lock, unlock } from './vault.ts';

export const SITE = 'https://biblecli.org';

// ------------------------------------------------------------------- passages

/** Sorted verses as unbroken runs. */
export function runs(verses: readonly number[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const v of [...new Set(verses)].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && v === last[1] + 1) last[1] = v;
    else out.push([v, v]);
  }
  return out;
}

/** "john", "1-corinthians", "song-of-solomon" */
export const bookSlug = (book: number): string => (byBookNum.get(book)?.name ?? '').toLowerCase().replace(/ /g, '-');

/** More separate stretches than this and a link is to the whole chapter. */
const MOST_RUNS = 31;
/** Where a chapter is on the website. `verses` are ids; ones in another chapter are left out. */
export function passagePath(translation: string, book: number, chapter: number, verses: readonly number[] = []): string {
  const here = runs(verses.filter((v) => Math.floor(v / 1000) === book * 1000 + chapter && v % 1000)).map(([a, z]) => (a === z ? `${a % 1000}` : `${a % 1000}-${z % 1000}`));
  return `/read/${translation.toLowerCase()}/${bookSlug(book)}/${chapter}${here.length && here.length <= MOST_RUNS ? `/${here.join(',')}` : ''}`;
}
/** The link that goes with verses someone picked. They're all from one chapter: the first one's. */
export function passageLink(translation: string, verses: readonly number[]): string {
  const first = Math.min(...verses);
  return SITE + passagePath(translation, Math.floor(first / 1e6), Math.floor(first / 1000) % 1000, verses);
}

export interface PassageLink {
  to: 'passage';
  translation: string;
  book: number;
  chapter: number;
  /** ids, in order. None for the whole chapter */
  verses: number[];
  /** what to have open over them, and for the interlinear, at which word */
  look?: CardLook;
  word?: string;
  /** start reading it aloud, from the first of them */
  listen?: true;
}
/** The same link, with the audio started there. The website, and an app from before this, go to the passage and leave it at that. */
export const listenLink = (link: string): string => `${link}?listen=1`;

const VERSES = /^\d{1,3}(-\d{1,3})?(,\d{1,3}(-\d{1,3})?){0,30}$/;
/** The parts of a passage's address. Null when there's no such chapter. */
export function readPassage(translation: string, book: string, chapter: string, verses?: string): PassageLink | null {
  const t = READING_TRANSLATIONS.find((x) => x === translation.toUpperCase());
  const b = lookupBook(book.replace(/-/g, ' '));
  const c = /^\d{1,3}$/.test(chapter) ? Number(chapter) : 0;
  if (!t || !b || c < 1 || c > b.chapters || (verses !== undefined && !VERSES.test(verses))) return null;
  const ids = (verses?.split(',') ?? []).flatMap((run) => {
    const [a, z = a] = run.split('-').map(Number) as [number, number?];
    return Array.from({ length: Math.max(0, z! - a + 1) }, (_, i) => a + i);
  });
  return { to: 'passage', translation: t, book: b.bookNum, chapter: c, verses: [...new Set(ids)].filter((v) => v >= 1).sort((x, y) => x - y).map((v) => makeVerseId(b.bookNum, c, v)) };
}

// ---------------------------------------------------- something of your own

export interface SharedLink {
  to: 'shared';
  kind: SharedKind;
  id: string;
  /** null when the link lost its end on the way */
  key: string | null;
}
const KEY = /^[A-Za-z0-9_-]{43}$/;

export const sharedLink = (kind: SharedKind, id: string, key: string): string => `${SITE}/shared/${kind}/${id}#${key}`;

/** What a device writes down about a link it made, for the list on your devices: enough to say what it is, and to send a new copy to the same link. */
export interface LinkLabel {
  kind: SharedKind;
  /** the id of what was shared, in your study */
  of: string;
  key: string;
  title: string;
}
const LABELLED_AS = 'shared link label';
/** Locked with the study key, like the rest of the study. */
export const lockLabel = (studyKey: string, { kind, of, key, title }: LinkLabel): string => lock(studyKey, LABELLED_AS, 0, { kind, of, key, title });
/** Null when it was locked with another key, or it isn't one. */
export function openLabel(studyKey: string, label: string): LinkLabel | null {
  try {
    const l = unlock(studyKey, LABELLED_AS, 0, label) as Partial<LinkLabel> | null;
    return l && SHARED_KINDS.includes(l.kind!) && typeof l.of === 'string' && typeof l.title === 'string' && KEY.test(String(l.key)) ? { kind: l.kind!, of: l.of, key: l.key!, title: l.title } : null;
  } catch {
    return null;
  }
}

const WORD = /^[GH]\d{1,5}$/;
/** What a link asks to have open over its passage. Anything else in there, such as what a social app adds, means nothing to us. */
function lookIn(query: string): Pick<PassageLink, 'look' | 'word'> {
  const said = (key: string) => new RegExp(`(?:^|&)${key}=([A-Za-z0-9_]+)(?:&|$)`).exec(query)?.[1] ?? '';
  const look = LOOKS.find((l) => l === said('look'));
  const word = said('word').toUpperCase();
  return look ? { look, ...(look === 'interlinear' && WORD.test(word) ? { word } : {}) } : {};
}

/** What a link of ours leads to. Null for any other page, on this site or elsewhere. */
export function readLink(url: string): PassageLink | SharedLink | null {
  const m = /^https:\/\/(?:www\.)?biblecli\.org\/([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/i.exec(url.trim());
  if (!m) return null;
  const [page, a, b, c, d, more] = m[1]!.replace(/\/+$/, '').split('/').map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return '';
    }
  });
  if (page === 'read' && a && b && c && more === undefined) {
    const at = readPassage(a, b, c, d);
    if (at && /(?:^|&)listen=1(?:&|$)/.test(m[2] ?? '')) return { ...at, listen: true };
    // it's a verse that's looked at closer, not a chapter
    return at?.verses.length ? { ...at, ...lookIn(m[2] ?? '') } : at;
  }
  if (page === 'shared' && a && b && c === undefined && SHARED_KINDS.includes(a as SharedKind) && SHARED_ID.test(b)) return { to: 'shared', kind: a as SharedKind, id: b, key: KEY.test(m[3] ?? '') ? m[3]! : null };
  return null;
}

/** Why there's nothing to show, and what to do about it. The app and the website say the same. */
export const NOT_OPEN = {
  cut: ['Part of this link is missing.', 'The end of it, after the “#”, is what opens the page, and it was cut off on the way. Ask for the link again, and copy all of it.'],
  gone: ['This isn’t shared any more.', 'Whoever shared it may have stopped, or the link has a mistake in it.'],
  busy: ['That’s a lot of tries.', 'Wait a minute, then try again.'],
  away: ['We can’t reach it right now.', 'Check your connection, then try again.'],
  shut: ['This link doesn’t open it.', 'The end of the link has a mistake in it, or it was made with a newer version of Bible CLI. Ask for the link again.'],
} as const;
/** A mail to us about a shared page. It has the address without its key: enough for us to take the page down, and not enough to read it. */
export const problemLink = ({ kind, id }: Pick<SharedLink, 'kind' | 'id'>): string =>
  `mailto:hello@divinecreative.org?subject=${encodeURIComponent('A problem with a shared page')}&body=${encodeURIComponent(`What’s wrong with it:\n\n\nThe page: ${SITE}/shared/${kind}/${id}\n\n(This address doesn’t show us what’s on the page. If we need to see it, send us the whole link.)`)}`;

/** The kinds of note that go by a name of their own. */
const NOTE_IS: Partial<Record<NoteType, string>> = { sermon: 'A sermon note', prayer: 'A prayer', observation: 'An observation', conclusion: 'A conclusion' };
/** "A sermon note", over what somebody shared. */
export const sharedIs = (s: Shared): string => (s.kind === 'note' ? (NOTE_IS[s.type] ?? 'A note') : { report: 'A report', plan: 'A reading plan', question: 'A question' }[s.kind]);

/** What the box is sealed as, so one of the study's own can't be passed off as something shared. */
const SEALED_AS = 'shared link';
export const lockShared = (key: string, shared: Shared): string => lock(key, SEALED_AS, 0, shared);

/** "Psalm 23", and only the whole book is "Psalms". */
export const placeName = (at: Anchor): string => formatRange(at.start, at.end).replace(/\bPsalms (?=\d+(:|$))/g, 'Psalm ');
function named<T extends object>(x: T): T {
  const { at } = x as { at?: Anchor };
  return at ? { ...x, at: { ...at, ref: placeName(at) } } : x;
}
/** Every passage goes by its own name, whatever the copy calls it, so nobody can be sent one verse under the name of another. */
function honest(s: Shared): Shared {
  if (s.kind === 'report') return { ...s, blocks: s.blocks && s.blocks.map((b) => ('items' in b ? { ...b, items: b.items.map(named) } : named(b))) };
  if (s.kind !== 'plan') return s;
  const asks = (all: Ask[]) => all.map((a) => (a.type === 'verse' ? named(a) : a.type === 'quiz' ? { ...a, questions: a.questions.map(named) } : a));
  const g = s.guide;
  return {
    ...s,
    units: s.units.map((u) => ({ ...u, label: isWholeChapter(u) ? `${byBookNum.get(Math.floor(u.start / 1e6))!.name} ${Math.floor(u.start / 1000) % 1000}` : formatRange(u.start, u.end) })),
    guide: g && { ...g, ...(g.after ? { after: asks(g.after) } : {}), ...(g.days ? { days: g.days.map((d) => (d.after ? { ...d, after: asks(d.after) } : d)) } : {}) },
  };
}

/** Null when this key doesn't open it, or what's inside isn't something this version knows. */
export function openShared(key: string, box: string): Shared | null {
  try {
    const s = readShared(unlock(key, SEALED_AS, 0, box));
    return s && honest(s);
  } catch {
    return null;
  }
}
