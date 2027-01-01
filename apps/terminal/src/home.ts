/** Where this program finds the Bible, your study and your account. */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Account, inHome } from '@bible-cli/account';
import { setPacks, TRANSLATIONS, type TranslationId } from '@bible-cli/scripture';
import { nodePacks } from '@bible-cli/scripture/node';
import type { VoiceId } from '@bible-cli/scripture/voices';
import * as Study from '@bible-cli/study';
import { setHost, type Topic } from '@bible-cli/study';
import { nodeHost } from '@bible-cli/study/node';

/** The BSB comes with the program; the rest are fetched into the home folder. */
const here = dirname(fileURLToPath(import.meta.url));
export const PACKS_FOLDER = inHome('packs');
const folders = [PACKS_FOLDER, join(here, '..', 'packs'), join(here, '..', '..', 'mobile', 'assets', 'packs')];
export const PACKS_URL = process.env.BIBLE_CLI_PACKS_URL ?? 'https://packs.biblecli.org/1';
/** When each word is said in the recordings. They come with the program too. */
const TIMES = [join(here, '..', 'times'), join(here, '..', '..', 'mobile', 'watch', 'App', 'Times')];
export const wordTimes = (voice: VoiceId): Uint8Array => readFileSync(join(TIMES.find((f) => existsSync(f))!, `${voice}.words`));
setPacks(nodePacks(folders.filter((f) => f === PACKS_FOLDER || existsSync(f))));

const listeners = new Set<(t: Topic) => void>();
/** Hears about changes to the study, whoever made them. */
export function onChange(f: (t: Topic) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
setHost(nodeHost(inHome('study.db'), { changed: (t) => listeners.forEach((f) => f(t)) }));

export const account = new Account('terminal');

/** Where you stopped, in a translation this program has. */
export type Place = Omit<Study.Place, 'translation'> & { translation: TranslationId };
/** True when that's news to your other devices. While keeping your history is paused it stays on this computer, and only says where to open next. */
export const keepPlace = async (p: Place): Promise<boolean> => ((await Study.historyPaused()) ? Study.keepPlaceHere(p).then(() => false) : Study.keepPlace(p));
/** Where you've read to since on another of them. */
export async function placeElsewhere(): Promise<Place | null> {
  const p = await Study.placeElsewhere();
  return p && { ...p, translation: translation(p.translation) ?? 'BSB' };
}
export async function lastPlace(book?: number): Promise<Place | null> {
  const p = await Study.lastPlace(book);
  return p && { ...p, translation: translation(p.translation) ?? 'BSB' };
}

export function translation(name: string | undefined): TranslationId | null {
  const t = name?.toUpperCase();
  return TRANSLATIONS.find((x) => x === t) ?? null;
}
