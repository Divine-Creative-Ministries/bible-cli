import { requireOptionalNativeModule } from 'expo';

/**
 * The key to your study, kept where your next phone can find it: iCloud
 * Keychain, or Google's backup of an Android phone. Both are locked end to end,
 * so neither Apple, Google nor we can read it.
 */
interface KeyBackup {
  /** False when it's only on this phone, because it has no screen lock and Google could read the backup. An iPhone can't say whether iCloud Keychain is on, so there it's always true. */
  keep(name: string, key: string): Promise<boolean>;
  find(name: string): Promise<string | null>;
  forget(name: string): Promise<void>;
}

export default requireOptionalNativeModule<KeyBackup>('KeyBackup');
