/**
 * Saving your study to your account is on unless you turn it off, and someone
 * who had the app before that hears about it here first. It starts when this is
 * closed, however it's closed, unless the switch is off by then.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Button, Group, Row, Toggle, useBottomPad } from '@/components/ui';
import { saySaving } from '@/data/settings';
import { keepStudy } from '@/sync/devices';
import { useTheme } from '@/theme/ThemeProvider';

export default function Keeping() {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(26);
  const [on, setOn] = useState(true);
  const now = useRef(on);
  now.current = on;
  useEffect(
    () => () => {
      saySaving(now.current);
      void keepStudy();
    },
    [],
  );
  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ backgroundColor: c.raised }} contentContainerStyle={[styles.wrap, { paddingBottom }]}>
      <NavButtons sheet />
      <Txt v="h1" heading>
        Your study can go where you go
      </Txt>
      <Txt>From now on, the app saves your highlights, notes, recordings, questions, plans, reports and history to a private account. Add another phone or a computer, and it’s all there.</Txt>
      <Txt soft>Everything is locked on this phone first, and only your devices have the key. The account says nothing about who you are. If you add a login in Settings, we keep the key too, so that logging in is all it takes to open your study.</Txt>
      <Group style={{ marginHorizontal: 0, marginTop: 4 }}>
        <Row title="Save my study to my account" icon="inStep" right={<Toggle value={on} onValueChange={setOn} label="Save my study to my account" />} last />
      </Group>
      <View style={{ gap: 10, marginTop: 4 }}>
        <Button title="Done" onPress={() => router.back()} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 24, paddingTop: 30, gap: 14, width: '100%', maxWidth: 640, alignSelf: 'center' },
});
