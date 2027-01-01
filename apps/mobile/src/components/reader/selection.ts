import { settings, updateSettings } from '@/data/settings';
import { createStore } from '@/lib/store';

/** Verses currently selected in the reader (tap to toggle, like a familiar Bible app). */
export const selection = createStore<{ verses: number[]; /** the one just added, which has to stay in sight */ latest?: number }>({ verses: [] });

/** How much of the screen the panel for those verses covers, from the bottom. It says so itself once it's laid out. */
export const panelHeight = createStore(240);

export function toggleVerse(verseId: number) {
  // first interaction with the text retires the first-run tip
  if (settings.get().coachWordTip) updateSettings({ coachWordTip: false });
  selection.set((s) => {
    const has = s.verses.includes(verseId);
    const verses = has ? s.verses.filter((v) => v !== verseId) : [...s.verses, verseId].sort((a, b) => a - b);
    return { verses, latest: has ? undefined : verseId };
  });
}

export function clearSelection() {
  if (selection.get().verses.length) selection.set({ verses: [] });
}

/**
 * The word whose Greek or Hebrew is open right now. The reader draws it as a
 * night block with gold letters, and moves it clear of the sheet.
 */
export interface HeldWord {
  verseId: number;
  /** the letters pressed, counted in the verse's text */
  start: number;
  end: number;
  /** all of that word's English, once the sheet knows it: "did … know" is in two places */
  spans?: Array<{ start: number; end: number }>;
  /** "verse:number" of the word, for the blocks the reader can show under each verse */
  block?: string;
  /** where on the screen it was pressed */
  y?: number;
  /** pressed in the lower parallel pane, so the main page stays where it is */
  aside?: boolean;
}
export const heldWord = createStore<HeldWord | null>(null);
