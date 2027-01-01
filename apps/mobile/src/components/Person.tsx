/** The top of Settings: who you are, or logging in. Nobody has to. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useLocked } from '@/sync/devices';
import { useTheme } from '@/theme/ThemeProvider';
import { Face, NO_NAME, type Me } from './Face';
import { Icon } from './Icon';
import { Txt } from './Txt';
import { Button, Card, Group, Row } from './ui';

export const logIn = () => router.push({ pathname: '/sign-in', params: { why: 'in' } });

export function Person({ me }: { me: Me }) {
  const { c } = useTheme();
  const locked = useLocked();
  if (!me.known)
    return (
      <Card style={styles.card}>
        <Txt v="h2" heading>
          One study, every device
        </Txt>
        <Txt style={{ marginTop: 6, marginBottom: 16 }}>Log in, and what you write, and the place you stopped, are on your phone, your computers and in the browser. You can read without it.</Txt>
        <Button title="Log in" onPress={logIn} />
      </Card>
    );
  const says = me.address && me.address !== me.called ? me.address : 'Your name and picture';
  return (
    <>
      <Card onPress={() => router.push('/me')} label={`${me.called ?? NO_NAME}. ${says}`} hint="Changes your name and picture" style={[styles.card, styles.person]}>
        <Face {...me} size={58} />
        <View style={{ flex: 1 }}>
          <Txt v="h2" numberOfLines={1}>
            {me.called ?? NO_NAME}
          </Txt>
          <Txt v="note" soft numberOfLines={1} style={{ marginTop: 2 }}>
            {says}
          </Txt>
        </View>
        <Icon name="right" size={18} color={c.text2} />
      </Card>
      {locked ? (
        <Group style={{ marginTop: 10 }}>
          <Row title="Your study is locked" subtitle="This phone needs its key" icon="lock" onPress={() => router.push('/open-study')} chevron last />
        </Group>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 14, marginBottom: 14 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 15 },
});
