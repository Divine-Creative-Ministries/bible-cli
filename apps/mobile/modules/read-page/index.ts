import { requireOptionalNativeModule } from 'expo';

/** A piece of text and where it is on the picture: 0 to 1 across, and 0 to 1 down from the top. */
export interface Piece {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Page {
  /** as they're printed or written, in the order the system would read them */
  lines: Piece[];
  /** the same words with their lines joined up, where the system can tell what belongs together (iOS 26). `title` is the page's own. */
  paragraphs: Array<Piece & { title: boolean }> | null;
}

/**
 * Reads the words off a picture on the phone itself, print or handwriting. The
 * picture is never sent anywhere to be understood, on either system.
 */
interface ReadPage {
  /** A page with no words on it is a page with no lines. `names` are words it might not expect. */
  read(uri: string, names: string[]): Promise<Page>;
}

export default requireOptionalNativeModule<ReadPage>('ReadPage');
