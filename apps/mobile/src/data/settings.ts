import type { ProviderId } from '@bible-cli/study/providers';
import { createStore, useStore } from '@/lib/store';
import type { Reminders } from '@/lib/prayerTimes';
import type { Update } from '@/lib/update';
import { DEFAULT_FONT_SIZE_INDEX, type LineSpacing, type ScriptureFont, type ThemeName } from '@/theme/tokens';
import type { VoiceId } from './narration';
import type { TranslationId } from './packs';
import { kvAll, kvSet } from './user';

/** A verse word by word: as the Greek or Hebrew has it, or as you'd read it in English. */
export type WordOrder = 'original' | 'english';

export interface Settings {
  theme: ThemeName | 'system';
  fontSizeIndex: number;
  font: ScriptureFont;
  lineSpacing: LineSpacing;
  verseNumbers: boolean;
  headings: boolean;
  /** each verse on its own line instead of paragraphs */
  versePerLine: boolean;
  /** your notes on the page: a mark to tap, how each one starts, or nothing at all */
  notesInText: 'marks' | 'lines' | 'hidden';
  translation: TranslationId;
  /** split view: the version under the one you're reading; off when null */
  parallel: TranslationId | null;
  /** the one it had last, so it opens with that again */
  lastParallel: TranslationId | null;
  interlinear: boolean;
  wordOrder: WordOrder;
  position: { book: number; chapter: number };
  /** the verse at the top of that chapter's page; null at its start */
  place: number | null;
  pauseHistory: boolean;
  onboarded: boolean;
  /** GDPR Art. 9 consent for agents to read personal data (recorded, versioned). */
  consent: { granted: boolean; at: number; textVersion: string } | null;
  /** Save my study to my account, locked on this phone first. Null is someone from before it was the default, who hasn't been told yet. */
  keepCopy: boolean | null;
  /** you turned that off yourself, so logging in doesn't turn it on again. Leaving an account turns keepCopy off too, and says nothing about the next one */
  savingOff: boolean;
  /** Keep the key to it in iCloud Keychain or Google's backup, once there's a login to come back with that doesn't open it */
  backUpKey: boolean;
  /** logging in was offered once, after the first note */
  loginOffered: boolean;
  /** asked once whether logging in may open the study, for someone who had a login before it could */
  keyAsked: boolean;
  /** the wording you were last asked to agree to because it had changed, so you're asked once */
  wordingAsked: string | null;
  coachWordTip: boolean;
  /** who reads aloud (null goes by the translation on the page), and how fast */
  voice: VoiceId | null;
  speed: number;
  /** where you stopped listening, here or on your watch, and when */
  heard: { book: number; chapter: number; time: number; voice?: VoiceId; at?: number } | null;
  /** the time of day Light for today arrives, as "08:00"; off when null */
  daylight: string | null;
  /** when to be reminded to pray, for one prayer or at all */
  reminders: Reminders;
  /** the AI apps you said you use, so they come first */
  myAIs: ProviderId[];
  /** what an agent can do has been shown once, so connecting goes straight to the steps */
  tourSeen: boolean;
  /** "Agents can see new notes" (plan §2.3, on by default) */
  notesVisibleDefault: boolean;
  /** Share what I'm reading (book/chapter/translation/selection) with my agents — on by default */
  shareReading: boolean;
  /** a card on the lock screen while an agent works (iPhone) */
  liveCard: boolean;
  /** the widget of yours Android's home screen shows; the newest when null */
  homeWidget: string | null;
  /** the newest version our site told us about, when it was asked, and the one you said Later to */
  update: Update | null;
  updateChecked: number;
  updateLater: number;
  /** stable per-install id + label for device linking (set on first launch) */
  deviceId: string | null;
  /** display name of the account this device is linked to (cached for offline) */
  linkedAs: string | null;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  fontSizeIndex: DEFAULT_FONT_SIZE_INDEX,
  font: 'literata',
  lineSpacing: 'normal',
  verseNumbers: true,
  headings: true,
  versePerLine: false,
  notesInText: 'marks',
  translation: 'BSB',
  parallel: null,
  lastParallel: null,
  interlinear: false,
  wordOrder: 'original',
  position: { book: 43, chapter: 1 },
  place: null,
  pauseHistory: false,
  onboarded: false,
  consent: null,
  keepCopy: null,
  savingOff: false,
  backUpKey: true,
  loginOffered: false,
  keyAsked: false,
  wordingAsked: null,
  coachWordTip: true,
  voice: null,
  speed: 1,
  heard: null,
  daylight: null,
  reminders: {},
  myAIs: [],
  tourSeen: false,
  notesVisibleDefault: true,
  shareReading: true,
  liveCard: true,
  homeWidget: null,
  update: null,
  updateChecked: 0,
  updateLater: 0,
  deviceId: null,
  linkedAs: null,
};

export const settings = createStore<Settings>(DEFAULT_SETTINGS);
export const settingsLoaded = createStore(false);

export async function loadSettings(): Promise<void> {
  const stored = (await kvAll()) as Partial<Record<keyof Settings, unknown>>;
  const merged = { ...DEFAULT_SETTINGS };
  for (const k of Object.keys(DEFAULT_SETTINGS) as Array<keyof Settings>) {
    if (stored[k] !== undefined) (merged as Record<string, unknown>)[k] = stored[k];
  }
  // from before a no was kept by itself: on an account that isn't saving, somebody turned it off
  if (stored.savingOff === undefined && merged.keepCopy === false && merged.linkedAs) void kvSet('savingOff', (merged.savingOff = true));
  settings.set(merged);
  settingsLoaded.set(true);
}

export function updateSettings(patch: Partial<Settings>): void {
  settings.set((s) => ({ ...s, ...patch }));
  for (const [k, v] of Object.entries(patch)) void kvSet(k, v);
}

/** Somebody's own yes or no to saving their study to their account. */
export const saySaving = (on: boolean): void => updateSettings({ keepCopy: on, savingOff: !on });

export function useSettings(): Settings;
export function useSettings<S>(select: (s: Settings) => S): S;
export function useSettings<S>(select?: (s: Settings) => S) {
  return useStore(settings, select ?? ((s: Settings) => s as unknown as S));
}

export { CONSENT_TEXT_VERSION } from '@bible-cli/study';
