/** The questions about the account this phone is on, asked the same way wherever they come up. */
import React from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { otherDevices } from '@/lib/agentWords';
import { keyIsKept } from '@/lib/loginWords';
import { useStore } from '@/lib/store';
import { agentsStore, loadAgents } from '@/sync/agents';
import { isLocked, keyBackup, logOut, onlyWayIn, studySync } from '@/sync/devices';
import { deleteAccount, linkState, refreshStatus, startLink, trouble } from '@/sync/gateway';
import { loadLinks, sharesAny } from '@/sync/links';
import { bringHere, joinOther } from '@/sync/parting';
import { Row } from './ui';

/** What happens to the agents connected here when this phone moves to another account. Empty when there are none. */
export function agentsLeft(): string {
  const n = agentsStore.get().agents?.length ?? 0;
  if (!n) return '';
  return `${n === 1 ? 'The agent' : 'The agents'} connected on this phone will need connecting again, unless ${n === 1 ? 'it’s' : 'they’re'} on that account too.`;
}
/** The same for links, which go with an account that nobody else could open. */
export const linksLeft = (): string => (onlyWayIn(linkState.get()) && sharesAny() ? 'Links you’ve shared stop working.' : '');
/** The account this phone made for itself has nothing anyone would miss, so there's nothing to ask before it moves to another. What's written here goes along. */
export async function losesNothing(): Promise<boolean> {
  await Promise.all([refreshStatus(), loadAgents(), loadLinks()]);
  return onlyWayIn(linkState.get()) && !agentsLeft() && !linksLeft();
}

/** Shows a code for another device to let this one in with. The account this phone made for itself, if it has, gives way to that one, and the study here goes along. One that goes on without this phone keeps its study, and here it's put away. */
export function joinAnother(then: () => void): void {
  if (linkState.get().status !== 'linked') {
    void startLink();
    return then();
  }
  Alert.alert('Use the account from another device?', `${onlyWayIn(linkState.get()) ? 'Your study here joins the one there.' : 'Your study from this account is put away on this phone until you log in to this one again.'} ${[agentsLeft(), linksLeft()].filter(Boolean).join(' ') || (onlyWayIn(linkState.get()) ? 'This phone’s own account is replaced.' : '')}`.trim(), [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Continue',
      onPress: () => {
        then();
        void joinOther().catch((e) => Alert.alert('Nothing was changed', trouble(e)));
      },
    },
  ]);
}

/** Everything stays here, so there's only one thing to be told: that this may be the only phone that can open what's saved, for someone whose login doesn't. */
export async function askToLogOut(): Promise<void> {
  // offline it can still log out, going by what it knew last
  await refreshStatus().catch(() => undefined);
  const now = linkState.get();
  if (now.status !== 'linked') return;
  const saving = studySync.get().on && !isLocked();
  const only = saving && !now.others && !(now.logins && keyIsKept(now.keyCopy)) && !now.recoveryAt && keyBackup.get() !== 'away';
  Alert.alert('Log out?', `What you’ve written stays on this phone${saving ? ', and when you log in again, it’s back in step' : ''}. If somebody else logs in here, it’s put away until you do.${only ? ' You don’t have a recovery code yet, so this phone is the only place that can open what’s saved in your account.' : ''}`, [
    { text: 'Cancel', style: 'cancel' },
    ...(only ? [{ text: 'Make a recovery code', onPress: () => router.push('/recovery-code') }] : []),
    { text: 'Log out', onPress: () => void logOut() },
  ]);
}

const eraseNow = () => void deleteAccount().catch((e) => Alert.alert('Nothing was deleted', trouble(e)));
/** It says what's here stays here, so what's still up there comes down first. */
async function erase(): Promise<void> {
  try {
    await bringHere();
  } catch (e) {
    return Alert.alert('Some of it isn’t on this phone yet', `${trouble(e)} If you delete the account now, whatever hasn’t come down is gone for good.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete anyway', style: 'destructive', onPress: eraseNow },
    ]);
  }
  eraseNow();
}

/** When this phone is the only way into the account, letting go erases it. Otherwise it can just leave. */
async function leave(): Promise<void> {
  try {
    await refreshStatus(); // another device may have joined since
  } catch (e) {
    return Alert.alert('Nothing was changed', trouble(e));
  }
  const now = linkState.get();
  if (now.status !== 'linked') return;
  const cancel = { text: 'Cancel', style: 'cancel' as const };
  const gone = { text: 'Delete account', style: 'destructive' as const, onPress: () => void erase() };
  const go = { text: now.logins ? 'Log out' : 'Leave', onPress: () => void logOut() };
  const everything = `Every agent is signed out, ${sharesAny() ? 'links you’ve shared stop working, ' : ''}and everything Bible CLI keeps for you is erased${now.logins ? ', logins included' : ''}.`;
  const links = sharesAny() ? ' Links you’ve shared keep working until you delete it.' : '';
  // locked, the study in the account isn't here, and only what was written on this phone stays
  const stays = isLocked() ? 'what you’ve written on this phone stays. The study saved in the account is still locked, so it isn’t here yet.' : 'your notes, highlights and the rest stay on this phone.';
  if (onlyWayIn(now)) Alert.alert('Delete your account?', `${everything} ${stays[0]!.toUpperCase()}${stays.slice(1)}`, [cancel, gone]);
  else if (now.owner && !now.others) Alert.alert('Log out, or delete it?', `Logging out takes this phone off the account, and you can log back in.${links} Deleting is for good. ${everything} Either way, ${stays}`, [cancel, go, gone]);
  else if (now.owner) Alert.alert(now.logins ? 'Log out, or delete it?' : 'Leave it, or delete it?', `This account is on ${otherDevices(now.others)} too. ${now.logins ? 'Logging out' : 'Leaving'} takes only this phone off it.${links} Deleting signs out every device. ${everything} Either way, what’s on each device stays there.`, [cancel, go, gone]);
  else Alert.alert('Leave this account?', 'This phone stops sharing and won’t get what your agents save. The account and its agents stay.', [cancel, go]);
}

export function LeaveRow({ last }: { last?: boolean }) {
  const link = useStore(linkState);
  const title = link.status === 'linked' && link.owner === false ? 'Leave this account' : link.status === 'linked' && link.logins ? 'Log out or delete this account' : link.status === 'linked' && link.others ? 'Leave or delete this account' : 'Delete this account';
  return <Row title={title} icon="unlink" danger onPress={() => void leave()} last={last} />;
}
