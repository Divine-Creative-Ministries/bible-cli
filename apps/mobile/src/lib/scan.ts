/**
 * Reading a page with the camera, or one that's already in your photos. The
 * words are read here on the phone, and the picture goes as soon as they are.
 */
import { Alert, Platform } from 'react-native';
import { CameraView } from 'expo-camera';
import { File, Paths } from 'expo-file-system';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { BOOKS } from '@divine-creative-ministries/bible-core';
import { showMenu } from '@/components/ActionMenu';
import readPage, { type Page } from '../../modules/read-page';
import { haptic } from './haptics';
import { asNote } from './pageText';

/** Names it might not expect in somebody's handwriting. */
const NAMES = BOOKS.map((b) => b.name.replace(/^\d /, ''));

export const canRead = !!readPage;

/** Deletes a picture the app was only lent. Never one that's yours: only the copies in our own cache. */
export function letGo(uri: string): void {
  if (!uri.startsWith(Paths.cache.uri)) return;
  try {
    new File(uri).delete();
  } catch {
    // gone already
  }
}

/** What's on a picture, which is let go of whether it could be read or not. */
export async function read(uri: string): Promise<Page> {
  try {
    if (!readPage) throw new Error('This phone can’t read pages.');
    return await readPage.read(uri, NAMES);
  } finally {
    letGo(uri);
  }
}

/** Pictures you choose. The system shows them, and we're only given the ones you tap. */
export async function choosePhotos(most = 1): Promise<string[]> {
  const { assets } = await launchImageLibraryAsync({ mediaTypes: 'images', allowsMultipleSelection: most > 1, selectionLimit: most, orderedSelection: most > 1 });
  return assets?.map((a) => a.uri) ?? [];
}

interface Asked {
  onReading: (reading: boolean) => void;
  /** Markdown, laid out the way the page was */
  onWords: (md: string) => void;
}

/** Asks where the pages are, reads them, and hands over the words. */
export function askForPages({ onReading, onWords }: Asked): void {
  const take = async (pages: () => Promise<string[]>) => {
    let uris: string[] = [];
    try {
      uris = await pages();
      if (!uris.length) return;
      onReading(true);
      const notes: string[] = [];
      for (const uri of uris) notes.push(asNote(await read(uri)));
      const words = notes.filter(Boolean).join('\n\n');
      if (!words) return Alert.alert('No words found', 'Try again with more light, and with the page flat and filling the picture.');
      onWords(words);
      haptic.done();
    } catch {
      Alert.alert('That page couldn’t be read', 'Nothing in your note has changed. Try taking it again.');
    } finally {
      // the ones after a page that couldn't be read
      uris.forEach(letGo);
      onReading(false);
    }
  };
  const photos = () => void take(() => choosePhotos(10));
  // a phone without the system's scanner still has its photos
  if (!CameraView.isDocumentScannerAvailable) return photos();
  showMenu({
    title: 'Scan a page',
    message: 'Your phone reads the words and adds them to this note. Handwriting works too. The picture isn’t kept.',
    items: [
      // iOS can't open the camera from a menu that's still closing
      { label: 'Use the camera', onPress: () => setTimeout(() => void take(async () => (await CameraView.scanDocumentAsync())?.pages ?? []), Platform.OS === 'ios' ? 350 : 0) },
      { label: 'Choose from your photos', onPress: () => setTimeout(photos, Platform.OS === 'ios' ? 350 : 0) },
    ],
  });
}
