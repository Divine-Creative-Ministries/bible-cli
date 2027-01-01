/**
 * Before an account is erased, everything in it has to be on this phone. It
 * nearly always is. Not on an app that was removed and put back: iOS keeps its
 * login, so it's on its account at once, and what's saved there comes after.
 */
import { settings, updateSettings } from '@/data/settings';
import { takeSaves } from './agents';
import { onlyWayIn, takeStudy } from './devices';
import { deleteAccount, isLinked, linkState, refreshStatus, startLink, unlink } from './gateway';

/** Your study and whatever agents have saved, all of it. Throws when some couldn't come, and then nothing may be erased. */
export async function bringHere(): Promise<void> {
  await takeSaves();
  await takeStudy();
}

/** Leaves the account this phone is on and shows a code to be let in to another. What's written here goes along when it was the only way in, and is put away when the account goes on without it. */
export async function joinOther(): Promise<void> {
  const { keepCopy } = settings.get();
  if (isLinked()) await refreshStatus();
  const now = linkState.get();
  if (onlyWayIn(now)) {
    await bringHere();
    await deleteAccount();
  } else if (now.status === 'linked') await unlink();
  updateSettings({ keepCopy });
  await startLink();
}
