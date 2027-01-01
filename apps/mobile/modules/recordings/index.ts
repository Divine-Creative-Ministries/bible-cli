import { type NativeModule, requireOptionalNativeModule } from 'expo';

export type Events = {
  came(e: { voice: string; name: string; bytes: number }): void;
  /** `full` is no room left. `lost` is one that didn't come this time, and is asked for again later. */
  missed(e: { voice: string; why: 'full' | 'lost' }): void;
};
/** What's on the line this moment. */
export interface Now {
  /** how much has come since the app started, in bytes */
  all: number;
  /** there's no Wi-Fi to fetch them over */
  waiting: boolean;
  /** the ones coming, the first asked for first */
  ones: Array<{ voice: string; name: string; got: number; of: number }>;
}
export interface Piece {
  /** "43-3" is John 3 */
  name: string;
  url: string;
}

/**
 * Fetches a voice's recordings, over Wi-Fi only. iOS does the fetching, so it
 * goes on while the app is shut, and the list of what's wanted is kept here too:
 * iOS can start the app again for a moment with no JavaScript running.
 */
declare class Recordings extends NativeModule<Events> {
  /** `folder` is inside the app's documents. A file from before `since` (milliseconds) counts as not here. */
  want(voice: string, folder: string, since: number, pieces: Piece[]): void;
  /** What has come stays. */
  stop(voice: string): void;
  /** the voices that were asked for and aren't all here */
  wanted(): string[];
  now(): Now;
  /** The files in a folder and how large each is, in bytes. There can be more than a thousand, and asking about them one by one takes most of a second. */
  kept(folder: string, since: number): Record<string, number>;
  /** Android's alone: whether the connection is one nobody pays by the megabyte for */
  free(): boolean;
}

export default requireOptionalNativeModule<Recordings>('Recordings');
