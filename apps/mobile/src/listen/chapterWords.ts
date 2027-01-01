/** What the player's page shows: a chapter in the lines it's said in, with the time of every word. */
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { chapterIndex, loadChapter } from '@/data/bible';
import type { VoiceId } from '@/data/narration';
import type { TranslationId } from '@/data/packs';
import { spokenLines, wordStarts, type Said } from './words';

/** The watch's own, so there's one of each. They come with the app. */
const FILES: Record<VoiceId, () => number> = {
  hays: () => require('../../watch/App/Times/hays.words') as number,
  david: () => require('../../watch/App/Times/david.words') as number,
};
const files = new Map<VoiceId, Promise<Uint8Array>>();
/** Read the first time someone opens the player, and kept from then on. */
function timesOf(voice: VoiceId): Promise<Uint8Array> {
  let file = files.get(voice);
  if (!file) {
    file = Asset.fromModule(FILES[voice]())
      .downloadAsync()
      .then((asset) => new File(asset.localUri ?? asset.uri).bytes());
    file.catch(() => files.delete(voice));
    files.set(voice, file);
  }
  return file;
}

export interface ChapterWords {
  verses: Said[];
  /** when each word starts. Empty when that isn't known, and then it's only a page to read */
  starts: number[];
}

/** `most` is about how many letters go on a line. */
export async function chapterWords(voice: VoiceId, translation: TranslationId, book: number, chapter: number, most: number): Promise<ChapterWords> {
  const [page, file] = await Promise.all([loadChapter(translation, book, chapter), timesOf(voice).catch(() => null)]);
  const verses = spokenLines(page.verses, most);
  const last = verses.at(-1)?.lines.at(-1);
  const starts = file ? wordStarts(file, chapterIndex(book, chapter)) : [];
  return { verses, starts: last && starts.length === last.from + last.ends.length ? starts : [] };
}
