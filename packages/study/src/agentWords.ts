/** Plain words for what agents may do, the same on the phone and on a computer. */
import type { AccessKey, AgentMode, DeviceKind, PendingItem } from '@bible-cli/api-schema';

export const MODES: ReadonlyArray<{ value: AgentMode; label: string; says: string }> = [
  { value: 'full', label: 'Save', says: 'Saves notes, research, plans and widgets straight to your study, and changes what’s there when you ask it to. You can undo any of it.' },
  { value: 'approval', label: 'Ask first', says: 'Each save and each change waits in this app until you say yes. It asks before it opens anything, too.' },
  { value: 'read_only', label: 'Read only', says: 'Reads what you allow, and can’t save, change or open anything.' },
];
export const modeOf = (m: AgentMode) => MODES.find((x) => x.value === m)!;

/** `study` ones also need your consent, because they can show what you believe. The page you're on is one: the gateway keeps it from every agent until you've agreed. */
export const ACCESS: ReadonlyArray<{ key: AccessKey; label: string; says: string; study: boolean; /** something it does, where the others are what it reads */ does?: true }> = [
  { key: 'current_reading', label: 'What I’m reading now', says: 'Book, chapter and any verses you select', study: true },
  { key: 'shares', label: 'What I send it', says: 'Passages you send from this app', study: false },
  { key: 'questions', label: 'My questions', says: 'Your Questions board', study: true },
  { key: 'notes', label: 'Notes', says: 'Except the ones you hide', study: true },
  { key: 'highlights', label: 'Highlights', says: 'With what your colors mean', study: true },
  { key: 'research', label: 'Research', says: 'What agents have saved', study: true },
  { key: 'plans', label: 'Reading plans', says: 'And how far along you are', study: true },
  { key: 'history', label: 'Reading history', says: 'Chapters from the last year', study: true },
  { key: 'edits', label: 'Changing what’s there', says: 'Highlights, edits and deletes when you ask. You can undo them', study: true, does: true },
  { key: 'open', label: 'Opening things in the app', says: 'Takes you to a passage or starts the audio when you ask', study: false, does: true },
];
/** What it may read, in two parts: what needs only its own switch, and what also needs your consent. */
export const readsOf = (study: boolean) => ACCESS.filter((a) => !a.does && a.study === study);
/** What it may do besides saving, for as long as its mode and your consent let it do anything. */
export const doesOf = (mode: AgentMode, consent: boolean) => (mode === 'read_only' ? [] : ACCESS.filter((a) => a.does && (consent || !a.study)));

export const KIND: Record<PendingItem['kind'], string> = {
  research: 'Research',
  note: 'Note',
  plan: 'Reading plan',
  widget: 'Widget',
  question: 'New question',
  question_move: 'Move a question',
  question_answer: 'Answer to a question',
  edit: 'Change to your study',
};

/** "just now", "5 min ago", "3 hr ago", "Mon", "Dec 3" */
export function since(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86_400) return `${Math.round(s / 3600)} hr ago`;
  const d = new Date(ts);
  return s < 6 * 86_400 ? d.toLocaleDateString(undefined, { weekday: 'short' }) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** The rest of the devices on this account. */
export const otherDevices = (n: number | null) => (n === 1 ? 'another device' : `${n ?? 'your'} other devices`);

const DEVICE_WORDS = {
  phone: { is: 'Phone or tablet', on: 'Bible CLI on a phone or tablet' },
  terminal: { is: 'Terminal', on: 'Bible CLI in a computer’s terminal' },
  desktop: { is: 'Desktop app', on: 'The Bible CLI desktop app' },
} as const satisfies Record<DeviceKind, object>;

/** What a browser calls itself on the list of devices: "Safari on iPhone". */
const A_BROWSER = /^(?:Edge|Opera|Firefox|Samsung Internet|Chrome|Safari|Browser)(?: on (.+))?$/;
/**
 * What a device is, in words. A browser joins the way a computer does, because a
 * kind of its own would stop an older app that lists it, so its name tells them
 * apart. `looks` is the kind whose picture suits it.
 */
export function deviceWords(kind: DeviceKind, label: string): { is: string; on: string; looks: DeviceKind } {
  const browser = kind === 'desktop' ? A_BROWSER.exec(label) : null;
  if (!browser) return { ...DEVICE_WORDS[kind], looks: kind };
  return { is: 'Browser', on: 'Bible CLI in a browser', looks: /^(iPhone|iPad|Android)$/.test(browser[1] ?? '') ? 'phone' : 'desktop' };
}

/** "k7qf2m9x" → "K7QF-2M9X" */
export function tidyCode(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return s.length > 4 ? `${s.slice(0, 4)}-${s.slice(4)}` : s;
}

/** The code with two that aren't it. Someone who was only sent a link has no screen to read the right one from. */
export function among(code: string): string[] {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const other = () => tidyCode(Array.from({ length: 8 }, () => letters[Math.floor(Math.random() * letters.length)]).join(''));
  const all = [other(), other()];
  all.splice(Math.floor(Math.random() * 3), 0, code);
  return all;
}
