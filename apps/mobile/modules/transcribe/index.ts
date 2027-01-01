import { requireOptionalNativeModule } from 'expo';

/**
 * Turns a recording into words on the phone itself. The sound is never sent
 * anywhere to be understood, on either system.
 *
 * `write` fails with the code `ERR_NEVER` when this phone can't do it at all, and
 * with `ERR_NOT_NOW` when it might later: its language is still being fetched, or
 * the app isn't in front.
 */
interface Transcribe {
  /** Whether it's worth trying. `ask` means the system will ask you first. */
  ready(): Promise<'ready' | 'ask' | 'never'>;
  /** What was said, or nothing if nobody spoke. `hints` are words it might not expect. */
  write(uri: string, hints: string[]): Promise<string>;
}

export default requireOptionalNativeModule<Transcribe>('Transcribe');
