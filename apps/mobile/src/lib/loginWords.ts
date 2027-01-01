/** What it takes to have your study back on another phone. The words every device shares are in packages/study. */
export { calledBy, CODE_STILL_GOOD, codeAsTyped, digitsOf, initialsOf, isAddress, KEY_OFF, KEY_SWITCH, keyIsKept, loginLine, nextCode, NOW_OPENS, opensByLogin, WAY, weAsk, weKeep, whoCanOpen, whyLocked } from '@bible-cli/study';

/** Where the key to the study is, for someone whose login doesn't open it. `backup` is what keyBackup says (sync/devices.ts). */
export function keyLine(ios: boolean, backup: 'away' | 'here' | 'failed' | null, code: boolean): string {
  const anywhere = code ? 'Your recovery code opens it anywhere else.' : 'A recovery code opens it anywhere else.';
  if (backup === 'away') {
    return ios
      ? `Your study is locked with a key, and it’s in your iCloud Keychain. With that on, a new iPhone or iPad opens your study by itself. ${anywhere}`
      : `Your study is locked with a key, and it goes with Google’s backup of this phone. Set up a new Android phone from that backup and it opens your study by itself. ${anywhere}`;
  }
  if (code) return 'Your study is locked with a key. Your recovery code opens it on any phone or computer, so keep it somewhere safe.';
  return backup === 'here'
    ? 'Your study is locked with a key that’s only on this phone: with no screen lock, there’s nowhere safe to back it up. Make a recovery code, so you can still open it if this phone is gone.'
    : 'Your study is locked with a key that’s only on your devices. Make a recovery code, so you can still open it if they’re gone.';
}
