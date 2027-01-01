/**
 * For whoever had a login when that opened only the account: they were told we
 * couldn't open their study, so our keeping its key is theirs to say yes to.
 * Nothing of theirs has changed until they answer. It's shown once on a phone,
 * and the switch is in Logins after that.
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Button, useBottomPad } from '@/components/ui';
import { NOW_OPENS } from '@/lib/loginWords';
import { openByLogin } from '@/sync/devices';
import { trouble } from '@/sync/gateway';
import { useTheme } from '@/theme/ThemeProvider';

export default function OneStep() {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(26);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const answer = async (yes: boolean) => {
    setBusy(true);
    setProblem(null);
    try {
      await openByLogin(yes);
      router.back();
    } catch (e) {
      setProblem(trouble(e));
      setBusy(false);
    }
  };
  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ backgroundColor: c.raised }} contentContainerStyle={[styles.wrap, { paddingBottom }]}>
      <NavButtons sheet />
      <Txt v="h1" heading>
        {NOW_OPENS.title}
      </Txt>
      {NOW_OPENS.says.map((p) => (
        <Txt key={p}>{p}</Txt>
      ))}
      {problem ? (
        <Txt v="small" color={c.danger} accessibilityLiveRegion="assertive">
          {problem}
        </Txt>
      ) : null}
      {/* alike, because neither is the answer we'd rather have */}
      <View style={{ gap: 10, marginTop: 4 }}>
        <Button variant="outline" title={NOW_OPENS.yes} disabled={busy} onPress={() => void answer(true)} />
        <Button variant="outline" title={NOW_OPENS.no} disabled={busy} onPress={() => void answer(false)} />
      </View>
      <Txt v="note" soft>
        {NOW_OPENS.foot}
      </Txt>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 24, paddingTop: 30, gap: 14, width: '100%', maxWidth: 640, alignSelf: 'center' },
});
