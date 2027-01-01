/** The verses a study report shows, from the packs on this device. */
import { passageKey, passagesIn, type PassageText, type ReportBlock } from '@bible-cli/api-schema';
import { verseTexts } from './bible.ts';
import { isInstalled, type TranslationId } from './packs.ts';

export async function passagesFor(blocks: ReportBlock[]): Promise<Record<string, PassageText>> {
  const out: Record<string, PassageText> = {};
  for (const { at, translation } of passagesIn(blocks)) {
    if (!isInstalled(translation as TranslationId)) continue;
    const verses = await verseTexts(translation as TranslationId, at.start, at.end);
    out[passageKey(at, translation)] = { ref: at.ref, translation, verses: verses.map((v) => ({ id: v.verse_id, text: v.text })) };
  }
  return out;
}
