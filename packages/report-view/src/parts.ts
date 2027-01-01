/**
 * The small parts pages are made of (pages.ts), and what there is to practice
 * (practice.ts): icons, buttons that say what they do, and how a passage is set.
 */
import type { AppPage, CanEdit, PageKind, PassageText, QuestionStatus } from '@bible-cli/api-schema';
import type { PlaceMap } from '@bible-cli/facts/map';
import { icons, LOGO_BOX, type IconName } from '@bible-cli/open-light/icons';
import type { Family } from './family.ts';
import { e, line } from './html.ts';
import type { MapView } from './map.ts';
import type { Practice } from './practice.ts';
import type { TimeView } from './time.ts';

/** What a page asks turn_page for. */
export interface Turn {
  page: PageKind;
  ref?: string;
  translation?: string;
  strongs?: string;
  words?: string;
  forms?: boolean;
  id?: string;
  /** someone or somewhere, by the id a card gave */
  which?: string;
  year?: string;
  journey?: string;
  /** where on it, by its number from 1 */
  stop?: string;
}

/** How a page is being shown. */
export interface Look {
  /** it has the whole screen, so the app's tabs and pills are on it */
  full: boolean;
  /** it can ask for other pages */
  turn: boolean;
  /** something written here can be kept */
  save: boolean;
  /** it can hand something to the agent to talk about */
  ask: boolean;
  /** there's an address in the app for it, and the chat can open one */
  open: boolean;
  /** there's a page to go back to */
  back: boolean;
  /** what the agent is called */
  who: string;
  /** the chapter it's in, not only the verses that were asked for */
  whole: boolean;
  /** every item of a list, not the first few */
  all: boolean;
  menu: 'places' | 'versions' | null;
  /** the book whose chapters are on offer in the picker */
  book: number;
  tab: QuestionStatus | null;
  /** what can be changed from here */
  edit: CanEdit | null;
  /** a change that's on its way, or what just came of one */
  just: Just | null;
  /** the marks whose notes are open in the text */
  opened: ReadonlySet<string>;
  /** what those notes say, by id */
  written: ReadonlyMap<string, NoteHere>;
  /** how far along they are with a quiz, or a verse they're learning */
  practice: Practice | null;
  /** the map of a place or a journey, and how it's being looked at */
  map: PlaceMap | null;
  view: MapView | null;
  /** the stop a journey is at, from 0, once it isn't the one it opened on */
  stop: number | null;
  /** a person's family, and whether all of it is drawn */
  family: Family | null;
  kin: boolean;
  /** where the line through time is, once it's been moved or the page is up */
  time: TimeView | null;
  /** which echo is lit, once it isn't the one it opened on */
  lit: number | null;
  /** what's written here has the user's own name on it, and not the agent's */
  signed: boolean;
  /** where a passage is read out: here, in the app when this chat won't, or nowhere */
  hear: 'here' | 'app' | null;
  now: number;
}
export interface Just {
  says: string;
  /** the change, when it can be taken back */
  id?: string;
  /** still on its way */
  wait?: true;
  /** the plan it's about, on a card that has several */
  plan?: string;
}
/** A note open in the text. While it's on its way it's "wait", and null when it couldn't be had. */
export type NoteHere = NotePage['note'] | 'wait' | null;
export type NotePage = Extract<AppPage, { kind: 'note' }>;

export const icon = (name: IconName, size = 22) => `<svg class="i${name === 'bible' ? ' logo' : ''}" width="${size}" height="${size}" viewBox="${name === 'bible' ? LOGO_BOX : '0 0 24 24'}" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
export const does = (what: string) => ` data-do="${e(what)}"`;
export const openPill = `<button type="button" class="pill"${does('open')} aria-label="Open in Bible CLI"><span class="op">Open<span class="wide"> in app</span></span>${icon('external', 16)}</button>`;
export const turnTo = (t: Turn) => ` data-turn="${e(JSON.stringify(t))}"`;
export const round = (name: IconName, says: string, what: string, off = false) => `<button type="button" class="round" aria-label="${e(says)}"${does(what)}${off ? ' disabled' : ''}>${icon(name, 20)}</button>`;

/** Plays a passage, with how far along it is around the button. What it says and shows while it's on is up to the reader. */
export function hearButton(which: number, name: string, by: string, o: Look): string {
  if (!o.hear) return '';
  if (o.hear === 'app') return round('listen', `Listen to ${name} in Bible CLI`, `hear:${which}`);
  const says = e(`Listen to ${name}, read by ${by}`);
  return `<button type="button" class="round hear" aria-label="${says}" data-says="${says}"${does(`hear:${which}`)}><svg class="ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20.5"/><circle cx="22" cy="22" r="20.5" pathLength="1"/></svg><span class="face"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="play" d="M6.5 2.5L22 12L6.5 21.5z"/><path class="bars" d="M4.5 3h5v18h-5zM14.5 3h5v18h-5z"/></svg><i class="cursor"></i></span></button>`;
}
/** A line of poetry, a space between two stanzas, or a paragraph. */
export const lineOf = (style: string): string => (/^(?:q[12]|b)$/.test(style) ? style : 'p');
/** The row a passage's name is in. A long one needs the room on a phone. */
export const nameRow = (ref: string) => `<div class="qh"${ref.length > 14 ? ' data-long' : ''}>`;
/** Who's reading, under the name of what they read. It's there while they do. */
export const readBy = (which: number, by: string) => `<p class="rb" data-by="${which}" hidden>Read by ${e(by)}</p>`;

export const STATE: Record<QuestionStatus, { name: string; mark: string }> = {
  inbox: { name: 'Inbox', mark: '<circle cx="12" cy="12" r="9.8" class="ring rest"/>' },
  researching: { name: 'Researching', mark: '<circle cx="12" cy="12" r="9.8" class="ring"/><path class="half" d="M12 2.2a9.8 9.8 0 0 0 0 19.6z"/>' },
  answered: { name: 'Answered', mark: '<circle cx="12" cy="12" r="11" class="full"/><path class="tick" d="M7.2 12.4l3.2 3.2l6.4-6.8"/>' },
};
export const state = (s: QuestionStatus, size = 22) => `<svg class="st" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${STATE[s].mark}</svg>`;

/** A passage, as a way to go and read it when there is one. */
export const refTo = (ref: string, o: Look) => (o.turn ? `<button type="button" class="rl"${turnTo({ page: 'bible', ref })}>${e(ref)}</button>` : `<span class="ref">${e(ref)}</span>`);
/** On the whole screen a passage opens in the reader. In an answer it's a card again, with a way back. */
export const passageAt = (ref: string, o: Look): Turn => ({ page: o.full ? 'bible' : 'card', ref });
export const versesText = (p: PassageText) => p.verses.map((v) => `${p.verses.length > 1 ? `<sup>${v.id % 1000}</sup>` : ''}${line(v.text)}`).join(' ');
export const more = (says: string, what = 'all') => `<button type="button" class="more"${does(what)}>${says}</button>`;
export const passageCard = (p: PassageText, o: Look) =>
  `<figure class="pc on"><figcaption>${refTo(p.ref, o)}<span class="ref">${e(p.translation)}</span></figcaption><blockquote>${versesText(p)}</blockquote></figure>`;
