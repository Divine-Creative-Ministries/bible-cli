/** The phones and computers this study is on: who's in, whether it's saved to your account, and how to add one. */
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { OwnDevice } from '@bible-cli/api-schema';
import { joinAnother, LeaveRow } from '@/components/account';
import { Cursor } from '@/components/brand';
import { KeepSwitch } from '@/components/KeepSwitch';
import { logIn } from '@/components/Person';
import { Txt } from '@/components/Txt';
import { Button, Card, Group, pageWidth, PushedHeader, Row, SectionLabel } from '@/components/ui';
import { kvGet } from '@/data/user';
import { deviceIs, since } from '@/lib/agentWords';
import { opensByLogin, whoCanOpen } from '@/lib/loginWords';
import { useStore } from '@/lib/store';
import { listDevices, onlyWayIn, signOutDevice, studySync, syncStudy } from '@/sync/devices';
import { cancelLink, linkState, refreshStatus, trouble } from '@/sync/gateway';
import { useTheme } from '@/theme/ThemeProvider';

export default function Devices() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const link = useStore(linkState);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader title="Your devices" />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
        {link.status === 'linked' ? <Linked name={link.userDisplay} /> : link.status === 'linking' ? <ShowCode code={link.code} /> : <Alone error={link.status === 'unlinked' ? link.error : undefined} />}
      </ScrollView>
    </View>
  );
}

function Alone({ error }: { error?: string }) {
  const { c } = useTheme();
  return (
    <>
      <Txt style={styles.lead}>Read on one, pick it up on another. Your highlights, notes, questions, plans and reports can be on every phone and computer you use, with the same agents on all of them.</Txt>
      <Txt soft style={styles.lead}>
        A device you already use lets the new one in, with a code. If you have a login, that works too.
      </Txt>
      {error ? (
        <Txt v="small" color={c.danger} accessibilityLiveRegion="polite" style={styles.lead}>
          {error}
        </Txt>
      ) : null}
      <View style={styles.actions}>
        <Button title="Add a device" icon="plus" onPress={() => router.push('/add-device')} />
        <Button variant="outline" title="I already use it on another device" onPress={() => joinAnother(() => undefined)} />
        <Button variant="plain" title="Log in instead" onPress={logIn} />
      </View>
      <Group style={{ marginTop: 26 }}>
        <KeepSwitch last />
      </Group>
    </>
  );
}

function ShowCode({ code }: { code: string }) {
  // a code on a screen that's gone would only wait to be found
  useEffect(() => cancelLink, []);
  return (
    <Card style={styles.card}>
      <Txt style={{ textAlign: 'center' }}>On the device you already use, open Your devices, tap Add a device, and enter this. On a computer, type “bible devices add” and then the code.</Txt>
      <Txt v="ref" accessibilityLabel={code.split('').join(' ')} numberOfLines={1} adjustsFontSizeToFit style={styles.code}>
        {code}
      </Txt>
      <View style={styles.waiting}>
        <Txt soft>Waiting for it</Txt>
        <Cursor height={17} />
      </View>
      <Button variant="outline" title="Cancel" onPress={cancelLink} style={{ alignSelf: 'stretch', marginTop: 18 }} />
    </Card>
  );
}

function Linked({ name }: { name: string }) {
  const sync = useStore(studySync);
  const link = useStore(linkState);
  const [devices, setDevices] = useState<OwnDevice[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** there's a limit of its own for sound, and everything else goes on without it */
  const [noRoom, setNoRoom] = useState(false);
  useEffect(() => {
    void kvGet<boolean>('voicesFull').then((full) => setNoRoom(!!full), () => undefined);
  }, [sync]);
  const load = useCallback(
    () =>
      Promise.all([listDevices(), refreshStatus()])
        .then(([d]) => {
          setDevices(d);
          setProblem(null);
        })
        .catch((e) => setProblem(trouble(e))),
    [],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
      void syncStudy();
      // someone let in from the next screen, or another device, shows up while this is open
      const t = setInterval(() => void load(), 10_000);
      return () => clearInterval(t);
    }, [load]),
  );

  const signOut = (d: OwnDevice) =>
    Alert.alert(`Sign out “${d.label}”?`, 'It stops getting your study and what your agents save. What’s already on it stays there.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOutDevice(d.device_id).then(load, (e) => Alert.alert('It’s still signed in', trouble(e))) },
    ]);

  return (
    <>
      <SectionLabel>{name}</SectionLabel>
      <Group>
        {devices?.map((d, i) => (
          <Row
            key={d.device_id}
            title={d.label}
            subtitle={d.this_one ? 'This phone' : `${deviceIs(d.kind, d.label).is}${d.last_seen_at ? ` · ${since(d.last_seen_at)}` : ''}`}
            icon={deviceIs(d.kind, d.label).icon}
            onPress={d.this_one ? undefined : () => signOut(d)}
            right={d.this_one ? undefined : <Txt v="label">Sign out</Txt>}
            label={d.this_one ? undefined : `Sign out ${d.label}`}
            last={i === devices.length - 1}
          />
        )) ?? <Row title={problem ? 'Can’t show them right now' : 'Looking'} subtitle={problem ?? undefined} icon="phone" last />}
      </Group>
      <View style={styles.add}>
        <Button title="Add a device" icon="plus" onPress={() => router.push('/add-device')} />
        {onlyWayIn(link) ? <Button variant="outline" title="I already use it on another device" onPress={() => joinAnother(() => undefined)} /> : null}
      </View>

      <SectionLabel>Your study</SectionLabel>
      <Group>
        <KeepSwitch last />
      </Group>
      {sync.on && noRoom ? (
        <Txt v="note" style={styles.foot}>
          There’s no more room for recordings, so new ones stay on the device they were made on. Their words, and everything else, still go to all of them. Deleting recordings you don’t need makes room.
        </Txt>
      ) : null}
      <Txt v="note" soft style={styles.foot}>
        {whoCanOpen(link.status === 'linked' && link.logins ? link.keyCopy : null)} What agents can read is separate, and you choose it in Settings.
      </Txt>

      <SectionLabel>Account</SectionLabel>
      <Group>
        <Row title="Logins" subtitle={link.status === 'linked' && link.logins ? 'The ways back into your account' : 'None yet'} icon="key" onPress={() => router.push('/logins')} chevron />
        <LeaveRow last />
      </Group>
      <Txt v="note" soft style={styles.foot}>
        {link.status === 'linked' && link.logins ? opensByLogin(link.keyCopy) ? 'If you lose every device, log in on a new one, and your study is there.' : 'If you lose every device, you can log in on a new one. Logins says what opens your study there.' : 'Your devices are the only way in, so if you lose all of them this account can’t be opened again. A login fixes that.'}
      </Txt>
    </>
  );
}

const styles = StyleSheet.create({
  lead: { paddingHorizontal: 24, marginTop: 6, marginBottom: 6 },
  actions: { paddingHorizontal: 18, marginTop: 18, gap: 10 },
  card: { alignItems: 'center', marginHorizontal: 14, marginTop: 10 },
  code: { fontSize: 38, lineHeight: 48, letterSpacing: 1, marginVertical: 12 },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  add: { marginHorizontal: 14, marginTop: 12, gap: 10 },
  foot: { paddingHorizontal: 26, marginTop: 10 },
});
