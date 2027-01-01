/**
 * Something shared by a link: a copy of a note, a report, a reading plan or a
 * question, as it was when it was shared. It's locked on the device that shares
 * it, and the key goes in the link after the "#", which browsers never send. So
 * the gateway keeps a box and isn't sent its key, for whoever has the link.
 *
 * What's inside comes from somebody else's device, so readShared() checks all
 * of it before anything is drawn or saved. It names passages and never holds
 * their words: whoever shows it looks those up, so nobody can be sent a verse
 * that says something else.
 */
import { readGuide, type Guide } from './guide.ts';
import { NOTE_TYPES, type Anchor, type NoteType, type Plan } from './records.ts';
import { readBlocks, type ReportBlock } from './report.ts';
import { READING_TRANSLATIONS } from './sync.ts';

export const SHARED_KINDS = ['note', 'report', 'plan', 'question'] as const;
/** Part of the link: never rename these. */
export type SharedKind = (typeof SHARED_KINDS)[number];

interface Common {
  /** when this copy was made */
  at: number;
  /** the agent that wrote it, or null when the person who shared it did */
  by: string | null;
  /** the Bible it was being read in */
  translation: (typeof READING_TRANSLATIONS)[number];
}
export interface SharedNote extends Common {
  kind: 'note';
  title: string | null;
  body_md: string;
  type: NoteType;
  anchors: Anchor[];
  /** the sentence of a report it's about */
  quote: string | null;
}
export interface SharedReport extends Common {
  kind: 'report';
  title: string;
  summary: string | null;
  body_md: string;
  anchors: Anchor[];
  method: string | null;
  blocks: ReportBlock[] | null;
}
export interface SharedPlan extends Common {
  kind: 'plan';
  name: string;
  scope: string;
  unit: Plan['unit'];
  units: Plan['units'];
  pace: number;
  guide: Guide | null;
}
export interface SharedQuestion extends Common {
  kind: 'question';
  text: string;
  anchors: Anchor[];
  /** `by` as above */
  answer: { body_md: string; refs: Anchor[]; sources: string[]; by: string | null } | null;
}
export type Shared = SharedNote | SharedReport | SharedPlan | SharedQuestion;

export const sharedTitle = (s: Shared): string => (s.kind === 'plan' ? s.name : s.kind === 'question' ? s.text : (s.title ?? ''));

// ---------------------------------------------------------- the gateway's part

export const SHARED_LIMITS = {
  /** one locked copy, in characters: room for a two-hour sermon, word for word */
  box: 1_000_000,
  /** what a device writes down about a link, locked with the study key */
  label: 4_000,
  /** links in one account, and what they come to together */
  links: 500,
  size: 50_000_000,
} as const;
/** What a link is called in an address: 128 random bits. */
export const SHARED_ID = /^[A-Za-z0-9_-]{22}$/;

/** POST /app/v1/shared-links makes one, PUT /app/v1/shared-links/:id puts a new copy under the same link. */
export interface SharedPush {
  box: string;
  /** for the list on your devices: what it is, locked with the study key. None when there isn't one */
  label?: string | null;
}
export interface OwnSharedLink {
  id: string;
  label: string | null;
  created_at: number;
  updated_at: number;
}
/** GET /app/v1/shared-links */
export interface OwnSharedLinks {
  links: OwnSharedLink[];
}
/** GET /shared-links/:id, for anyone */
export interface SharedBox {
  box: string;
  at: number;
}

// ------------------------------------------------------------- reading one back

type Loose = Record<string, unknown>;
const isObject = (x: unknown): x is Loose => typeof x === 'object' && x !== null && !Array.isArray(x);
const entries = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const said = (x: unknown, most: number): string | null => (typeof x === 'string' && x.trim() ? x.slice(0, most) : null);
const inBible = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1_000_000 && (x as number) <= 66_999_999;
const isSpan = (x: unknown): x is Loose & Anchor => isObject(x) && inBible(x.start) && inBible(x.end) && x.end >= x.start;
const spans = (x: unknown): Anchor[] => entries(x).filter(isSpan).slice(0, 100).map(({ start, end }) => ({ start, end }));
/** never cut short by this: the box it came in is smaller */
const BODY = SHARED_LIMITS.box;

/** Null when it isn't one, or it's of a kind this version doesn't know. */
export function readShared(x: unknown): Shared | null {
  if (!isObject(x)) return null;
  const common: Common = { at: Number.isSafeInteger(x.at) && (x.at as number) > 0 ? (x.at as number) : 0, by: said(x.by, 60), translation: READING_TRANSLATIONS.find((t) => t === x.translation) ?? 'BSB' };
  const body = typeof x.body_md === 'string' ? x.body_md.slice(0, BODY) : '';
  const anchors = spans(x.anchors);
  switch (x.kind) {
    case 'note':
      return body.trim() || said(x.title, 300)
        ? { ...common, kind: 'note', title: said(x.title, 300), body_md: body, type: NOTE_TYPES.includes(x.type as NoteType) ? (x.type as NoteType) : 'journal', anchors, quote: said(x.quote, 4000) }
        : null;
    case 'report': {
      const title = said(x.title, 300);
      const blocks = readBlocks(x.blocks);
      return title && (blocks || body.trim()) ? { ...common, kind: 'report', title, summary: said(x.summary, 1000), body_md: body, anchors, method: said(x.method, 8000), blocks } : null;
    }
    case 'plan': {
      const name = said(x.name, 200);
      const scope = said(x.scope, 400);
      const units = entries(x.units).slice(0, 2000).flatMap((u) => (isSpan(u) && said(u.label, 80) ? [{ label: said(u.label, 80)!, start: u.start, end: u.end }] : []));
      const pace = Number.isInteger(x.pace) && (x.pace as number) >= 1 && (x.pace as number) <= 1189 ? (x.pace as number) : 1;
      return name && scope && units.length ? { ...common, kind: 'plan', name, scope, unit: x.unit === 'chunk' ? 'chunk' : 'chapter', units, pace, guide: readGuide(x.guide) } : null;
    }
    case 'question': {
      const text = said(x.text, 4000);
      const a = isObject(x.answer) ? x.answer : null;
      const words = a && said(a.body_md, BODY);
      return text
        ? { ...common, kind: 'question', text, anchors, answer: a && words ? { body_md: words, refs: spans(a.refs), sources: entries(a.sources).flatMap((s) => said(s, 600) ?? []).slice(0, 40), by: said(a.by, 60) } : null }
        : null;
    }
    default:
      return null;
  }
}
