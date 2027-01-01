/** "Save my study to my account", wherever it's shown: the switch, and how it's going. */
import React, { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { staysHere } from '@bible-cli/study/tooLong';
import { useSettings } from '@/data/settings';
import { notesTooLong } from '@/data/user';
import { since } from '@/lib/agentWords';
import { useRevision, useStore } from '@/lib/store';
import { isLocked, setKeepCopy, studySync, useLocked, type SyncState } from '@/sync/devices';
import { GatewayError, trouble } from '@/sync/gateway';
import { Row, Toggle } from './ui';

const NO_KEY = 'Your other devices already share a study, and this phone wasn’t given the key to it. Leave the account here, then add this phone again from one of them.';

function standing(wanted: boolean, s: SyncState, locked: boolean, long: readonly string[]): string {
  if (wanted && locked) return 'Locked. Tap to open it on this phone.';
  if (!wanted) return 'Highlights, notes, recordings, questions, plans, reports and history';
  if (!s.on) return 'Starts when Bible CLI can be reached';
  if (s.trouble === 'other_key') return 'Stopped: this phone doesn’t have the key your other devices use now';
  if (s.trouble === 'full') return 'Stopped: there’s no more room for it';
  if (s.trouble === 'offline') return s.at ? `Can’t reach Bible CLI. Last saved ${since(s.at)}.` : 'Can’t reach Bible CLI. It catches up when you’re back online.';
  if (long.length) return staysHere(long);
  return s.at ? `Saved ${since(s.at)}` : 'Saving';
}

export function KeepSwitch({ last }: { last?: boolean }) {
  const sync = useStore(studySync);
  const locked = useLocked();
  const wanted = useSettings((s) => !!s.keepCopy) || sync.on;
  const [busy, setBusy] = useState(false);
  const notes = useRevision('notes');
  const [long, setLong] = useState<string[]>([]);
  useEffect(() => void notesTooLong().then(setLong, () => undefined), [notes]);
  const change = async (on: boolean) => {
    setBusy(true);
    try {
      await setKeepCopy(on);
    } catch (e) {
      if (isLocked()) return router.push('/open-study');
      Alert.alert('Nothing was changed', e instanceof GatewayError && e.code === 'other_key' ? NO_KEY : trouble(e));
    } finally {
      setBusy(false);
    }
  };
  const toggle = (on: boolean) =>
    on || !sync.on
      ? void change(on)
      : Alert.alert('Stop saving your study?', 'This stops on all of your devices, and the locked copy in your account is erased. Each device keeps what it has.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Stop', style: 'destructive', onPress: () => void change(false) },
        ]);
  return <Row title="Save my study to my account" subtitle={standing(wanted, sync, locked, long)} icon="inStep" onPress={wanted && locked ? () => router.push('/open-study') : undefined} right={<Toggle value={wanted} onValueChange={toggle} disabled={busy} label="Save my study to my account" />} last={last} />;
}
