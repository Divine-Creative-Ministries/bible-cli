import { Platform, Share } from 'react-native';
import { passageLink, runs } from '@bible-cli/study';
import { verseTexts } from '@/data/bible';
import type { TranslationId } from '@/data/packs';
import { passageName } from '@/lib/names';

export { runs };

/** "John 15:4–5, 7" */
export function selectionLabel(verses: number[]): string {
  const r = runs(verses);
  if (r.length === 0) return '';
  const first = passageName(r[0]![0], r[0]![1]);
  const rest = r.slice(1).map(([a, z]) => (a === z ? `${a % 1000}` : `${a % 1000}–${z % 1000}`));
  return [first, ...rest].join(', ');
}

/** Copy-with-context text: numbered verses + reference + translation. */
export async function shareText(verses: number[], translation: TranslationId, opts: { numbers?: boolean } = {}): Promise<string> {
  const parts: string[] = [];
  for (const [a, z] of runs(verses)) {
    const rows = await verseTexts(translation, a, z);
    const multi = rows.length > 1 || opts.numbers;
    parts.push(rows.map((r) => (multi ? `${r.verse} ${r.text}` : r.text)).join(' '));
  }
  return `“${parts.join(' … ')}”\n— ${selectionLabel(verses)} (${translation})`;
}

/** The words, and a link to them: it opens the app for whoever has it, and the website for whoever doesn't. */
export const shareVerses = async (verses: number[], translation: TranslationId): Promise<string> => `${await shareText(verses, translation)}\n${passageLink(translation, verses)}`;

/** The phone's own ways to send a link. True when it went somewhere, as far as the phone says. */
export const sendLink = async (url: string): Promise<boolean> =>
  (await Share.share(Platform.OS === 'ios' ? { url } : { message: url }, { dialogTitle: 'Share the link' })).action === Share.sharedAction;
