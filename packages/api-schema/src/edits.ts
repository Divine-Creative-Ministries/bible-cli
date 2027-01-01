/**
 * Changes an agent makes to things that are already in your study, when you ask
 * it to. The gateway makes each one on its own copy and sends it to your devices,
 * and every device makes the same change on what it has. What was there before is
 * kept, so any of them can be undone.
 */
import { isYours, keyRead, plainKey, type HighlightColorKey, type HighlightKey } from './kinds.ts';
import type { FolderChange } from './folders.ts';
import type { Anchor, NoteType, Source } from './records.ts';

/** What an agent can delete by its id. A highlight goes by its verses instead, with no color. */
export const DELETABLE = ['note', 'research', 'question', 'plan'] as const;
export type Deletable = (typeof DELETABLE)[number];

/** How long something deleted can be put back, and a change undone. */
export const PUT_BACK_MS = 30 * 86_400_000;

/** Verses and the color they get. Null takes the color off. */
export interface Painted extends Anchor {
  color: HighlightKey | null;
}
/** A highlight the gateway had where the change was made. */
export interface PaintedOver extends Anchor {
  id: string;
  color: HighlightKey;
  tags: string[];
}
export interface QuoteMark {
  quote: string;
  color: HighlightKey | null;
}
export type KindChange = { label?: string; page?: number; shade?: number; hidden?: boolean };
/** `prayed` is days to mark as prayed, or not any more. The rest of the days stay as they are. */
export type NoteChange = { title?: string | null; body_md?: string; type?: NoteType; anchors?: Anchor[]; answered_on?: string | null; answer?: string | null; prayed?: Record<string, boolean> };
export type PlanChange = { cursor?: number; pace?: number; name?: string; start_date?: string };
export type QuestionChange = { text?: string; anchors?: Anchor[] };
/** `of` is textMark() of the words it was made from, for what has words. */
export interface Deleted {
  kind: Deletable;
  id: string;
  of?: string;
}

/**
 * What to do. `of` and `from` say what the agent was looking at. When a device
 * has something else there, you wrote it since, and it's left as you have it.
 */
export type EditOp =
  /** `made` and `over` are the gateway's: the highlights it made, and the ones it made them from */
  | { do: 'highlight'; at: Painted[]; made: string[]; over: PaintedOver[] }
  | { do: 'mark'; research_id: string; at: QuoteMark[] }
  /** a new name for one of the five */
  | { do: 'name_color'; color: HighlightColorKey; label: string }
  /** a kind of highlight that's new, or another name or color for one. Versions from before there were any leave this out */
  | { do: 'kind'; key: HighlightKey; set: KindChange }
  | { do: 'plan'; id: string; from?: number; set: PlanChange }
  /** `add` goes under what's there, whatever that is by now */
  | { do: 'note'; id: string; of?: string; add?: string; set: NoteChange }
  | { do: 'question'; id: string; of?: string; set: QuestionChange }
  /**
   * A folder that's new, gets another name or goes, and notes that go in it or come out: each by its id, with the
   * folder it's in from now on, or null for none. `name` is what the folder is called, for a device that hasn't got
   * it. With `if_empty` it only goes when nothing is left in it. Versions from before there were any leave this out
   */
  | { do: 'folder'; id: string; name: string; set: FolderChange; notes: Record<string, string | null>; if_empty?: true }
  | { do: 'delete'; items: Deleted[] }
  | { do: 'restore'; items: Deleted[] };

/** What was there before, where the change touched it. */
export type EditWas =
  | { do: 'highlight'; at: Painted[] }
  | { do: 'mark'; at: QuoteMark[] }
  | { do: 'name_color'; label: string }
  /** `set` is null for one that wasn't there */
  | { do: 'kind'; set: KindChange | null }
  | { do: 'plan'; set: PlanChange }
  | { do: 'note'; set: NoteChange }
  | { do: 'question'; set: QuestionChange }
  /** `set` is null for one that wasn't there, and `notes` is where each note was */
  | { do: 'folder'; set: FolderChange | null; notes: Record<string, string | null> }
  /** the ones it deleted, or put back, with when they were deleted */
  | { do: 'items'; at: Record<string, number> };

export interface StudyEdit {
  id: string;
  source: Source;
  created_at: number;
  /**
   * The moment it counts from, by the gateway's clock. A device that was off for
   * a week makes the change late, and what you did on another one since still wins.
   */
  upto: number;
  /** "Highlighted John 15:4–5" */
  title: string;
  op: EditOp;
  /** as the gateway had it. A device keeps what it had itself, when that was something else */
  was: EditWas;
  /** the change this one takes back */
  undoes?: string;
}

type Colored = { color: HighlightKey | null; own?: HighlightKey };
const sent = <T extends Colored>(x: T): T => (x.color && isYours(x.color) ? { ...x, color: plainKey(x.color), own: x.color } : x);
const read = <T extends Colored>({ own, ...x }: T) => ({ ...x, color: own ? keyRead({ own, color_key: x.color }) : x.color }) as T;
function colorsIn<T extends EditOp | EditWas>(x: T, of: <C extends Colored>(c: C) => C): T {
  if (x.do !== 'highlight' && x.do !== 'mark') return x;
  return { ...x, at: (x.at as Colored[]).map(of), ...('over' in x ? { over: x.over.map(of) } : {}) } as T;
}
/**
 * A change as it's sent to the devices. One with an older version of the app only
 * knows the five colors, so it's told the nearest of them, and the rest get `own`.
 */
export const editSent = (e: StudyEdit): StudyEdit => ({ ...e, op: colorsIn(e.op, sent), was: colorsIn(e.was, sent) });
export const editRead = (e: StudyEdit): StudyEdit => ({ ...e, op: colorsIn(e.op, read), was: colorsIn(e.was, read) });
