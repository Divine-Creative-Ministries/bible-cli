/** The ways back into your account, and what opens your study once you're there. */
import React, { useCallback, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Login } from '@bible-cli/api-schema';
import { LeaveRow } from '@/components/account';
import { KeepSwitch } from '@/components/KeepSwitch';
import { WayMark } from '@/components/logins';
import { logIn } from '@/components/Person';
import { Txt } from '@/components/Txt';
import { Button, Group, pageWidth, PushedHeader, Row, SectionLabel, Toggle } from '@/components/ui';
import { useSettings } from '@/data/settings';
import { KEY_OFF, KEY_SWITCH, keyLine, loginLine, opensByLogin, WAY } from '@/lib/loginWords';
import { useStore } from '@/lib/store';
import { canBackUpKey, keyBackup, openByLogin, setKeyBackup, useLocked } from '@/sync/devices';
import { isLinked, linkState, refreshStatus, trouble } from '@/sync/gateway';
import { askWays, loadLogins, logins, removeLogin } from '@/sync/logins';
import { useTheme } from '@/theme/ThemeProvider';

const ios = Platform.OS === 'ios';

export default function Logins() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const link = useStore(linkState);
  const all = useStore(logins);
  const backup = useStore(keyBackup);
  const locked = useLocked();
  const saving = useSettings((s) => !!s.keepCopy);
  const backing = useSettings((s) => s.backUpKey);
  const [problem, setProblem] = useState<string | null>(null);
  const load = useCallback(() => {
    void askWays().catch(() => undefined);
    if (!isLinked()) return;
    Promise.all([loadLogins(), refreshStatus()]).then(() => setProblem(null), (e) => setProblem(trouble(e)));
  }, []);
  useFocusEffect(load);

  const linked = link.status === 'linked';
  const recoveryAt = linked ? link.recoveryAt : null;
  const some = !!all?.length;
  const byLogin = linked && opensByLogin(link.keyCopy);
  const [changing, setChanging] = useState(false);
  const change = async (on: boolean) => {
    setChanging(true);
    await openByLogin(on).catch((e) => Alert.alert('Nothing was changed', trouble(e)));
    setChanging(false);
  };
  const setByLogin = (on: boolean) =>
    on
      ? void change(true)
      : Alert.alert(KEY_OFF.title, KEY_OFF.says, [
          { text: 'Cancel', style: 'cancel' },
          { text: KEY_OFF.yes, style: 'destructive', onPress: () => void change(false) },
        ]);

  const remove = (l: Login) => {
    const last = all?.length === 1 && linked && !link.others;
    Alert.alert(
      `Remove ${l.way === 'email' ? 'this address' : l.way === 'passkey' ? 'this passkey' : WAY[l.way]}?`,
      `It stops opening your account.${l.way === 'passkey' ? ' You can delete the passkey itself in your phone’s password settings.' : ''}${last ? ' It’s your only login, so if you lose this phone, there’s no way back in.' : ''}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => void removeLogin(l.id).catch((e) => Alert.alert('It’s still there', trouble(e))) },
      ],
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader title="Logins" />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
        <Txt style={styles.lead}>{some ? `Any of these opens your ${byLogin ? 'study' : 'account'} on a new phone or computer.` : 'With a login, you can get your study back if you lose this phone. You don’t need one to use the app.'}</Txt>
        {locked ? (
          <Group style={{ marginTop: 14 }}>
            <Row title="Your study is locked" subtitle="This phone needs its key" icon="lock" onPress={() => router.push('/open-study')} chevron last />
          </Group>
        ) : null}
        {problem ? (
          <Txt v="small" color={c.danger} accessibilityLiveRegion="polite" style={styles.lead}>
            {problem}
          </Txt>
        ) : null}
        {some ? (
          <Group style={{ marginTop: 14 }}>
            {all.map((l, i) => (
              <Row
                key={l.id}
                title={WAY[l.way]}
                subtitle={loginLine(l)}
                left={<WayMark way={l.way} />}
                right={<Txt v="label">Remove</Txt>}
                label={`Remove ${WAY[l.way]}. ${loginLine(l)}`}
                onPress={() => remove(l)}
                last={i === all.length - 1}
              />
            ))}
          </Group>
        ) : null}
        <View style={styles.actions}>
          {linked && (link.others || some) ? <Button variant={some ? 'outline' : 'primary'} title={some ? 'Add another login' : 'Add a login'} icon="plus" onPress={() => router.push({ pathname: '/sign-in', params: { why: 'add' } })} /> : <Button title="Log in" onPress={logIn} />}
        </View>

        {some && linked && !locked ? (
          <>
            <SectionLabel>Opening your study</SectionLabel>
            <Group>
              {saving ? null : <KeepSwitch last />}
              {saving && link.keyCopy ? (
                <Row
                  title={KEY_SWITCH.title}
                  icon="signIn"
                  subtitle={byLogin ? KEY_SWITCH.on : KEY_SWITCH.off}
                  right={<Toggle value={byLogin} onValueChange={setByLogin} disabled={changing} label={KEY_SWITCH.title} />}
                  last={byLogin}
                />
              ) : null}
              {saving && !byLogin && canBackUpKey ? (
                <Row
                  title={ios ? 'Key in iCloud Keychain' : 'Key in Google’s backup'}
                  icon="key"
                  subtitle={!backing ? 'Off' : backup === 'here' ? 'Set a screen lock on this phone, and it goes there' : backup === 'failed' ? 'This phone couldn’t put it there. It tries again by itself.' : ios ? 'Locked, so Apple can’t read it' : 'Locked, so Google can’t read it'}
                  right={<Toggle value={backing} onValueChange={(v) => void setKeyBackup(v).catch((e) => Alert.alert('Nothing was changed', trouble(e)))} label={ios ? 'Keep the key in iCloud Keychain' : 'Keep the key in Google’s backup'} />}
                />
              ) : null}
              {saving && !byLogin ? (
                <Row
                  title={recoveryAt ? 'Make a new recovery code' : 'Make a recovery code'}
                  icon="lock"
                  subtitle={recoveryAt ? `Yours is from ${new Date(recoveryAt).toLocaleDateString(undefined, { dateStyle: 'long' })}` : 'To write down, for when every device is gone'}
                  onPress={() => router.push('/recovery-code')}
                  chevron
                  last
                />
              ) : null}
            </Group>
            <Txt v="note" soft style={styles.foot}>
              {!saving
                ? 'Nothing is saved to your account, so there’s nothing for a login to bring back.'
                : byLogin
                  ? 'Your study is locked before it leaves this phone. With the key we could open it, and we don’t.'
                  : `${keyLine(ios, backing ? backup : null, !!recoveryAt)} We don’t have the key, so we can’t read your study or open it for you.`}
            </Txt>
          </>
        ) : null}

        {linked ? (
          <>
            <SectionLabel>Account</SectionLabel>
            <Group>
              <LeaveRow last />
            </Group>
          </>
        ) : null}
        <Txt v="note" soft style={styles.foot}>
          The only thing we ask for is the email address a login comes with.
        </Txt>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  lead: { paddingHorizontal: 24, marginTop: 6 },
  actions: { paddingHorizontal: 14, marginTop: 14, gap: 10 },
  foot: { paddingHorizontal: 26, marginTop: 10 },
});
