import { requireOptionalNativeModule, type NativeModule } from 'expo';

/** Something that was done on the watch. */
export interface FromWatch {
  id: string;
  /** what the watch wrote about it: an Item in watch/Shared/Study.swift */
  item: string;
  /** where its sound is, for a recording */
  sound?: string;
}

/**
 * The Bible CLI app on your Apple Watch. What's done there waits in a tray on
 * this phone, even while the app is closed, until JavaScript has put it in your
 * study and says so.
 */
declare class WatchLink extends NativeModule<{ onChange: () => void }> {
  /** There's a watch, with the app on it. */
  here(): boolean;
  /** What's in the tray, in no order. */
  waiting(): Promise<FromWatch[]>;
  /** These are in your study now, so the watch can let go of them. */
  done(ids: string[]): Promise<void>;
  /** Your study for the watch, whole (src/watch/pack.ts). Fails with the code `ERR_TOO_MUCH` when there's too much of it. */
  give(study: string): Promise<void>;
  /** Takes everything off the watch. */
  erase(): Promise<void>;
}

/** Null on Android, and before there was a watch app. */
export default requireOptionalNativeModule<WatchLink>('WatchLink');
