/** A code to write down that opens your study when every device is gone. It counts once you say you've kept it, so closing this changes nothing. */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Button, Card, ModalHeader, pageWidth, useBottomPad } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { makeRecoveryCode } from '@/sync/devices';
import { linkState, trouble } from '@/sync/gateway';
import { useTheme } from '@/theme/ThemeProvider';
import { cap } from '@/theme/tokens';

export default function RecoveryCode() {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(30);
  const before = useStore(linkState, (l) => (l.status === 'linked' ? l.recoveryAt : null));
  const [had] = useState(before);
  const [made, setMade] = useState<{ code: string; keep: () => Promise<void> } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    makeRecoveryCode().then(setMade, (e) => setProblem(trouble(e)));
  }, []);
  const keep = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await made!.keep();
      haptic.done();
      router.back();
    } catch (e) {
      setProblem(trouble(e));
      setBusy(false);
    }
  };
  const fives = made?.code.split('-') ?? [];
  return (
    <View style={{ flex: 1, backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader title="Your recovery code" />
      <ScrollView contentContainerStyle={[pageWidth, styles.page, { paddingBottom }]}>
        <Txt soft maxFontSizeMultiplier={cap.tile}>If you lose your devices, log in on a new one and type this. It opens your study. Write it down, or keep it in a password manager.</Txt>
        <Card style={styles.card}>
          {made ? (
            <View accessible accessibilityLabel={made.code.split('').join(' ')} style={styles.code}>
              {[fives.slice(0, 2), fives.slice(2)].map((line) => (
                <Txt key={line.join()} v="ref" selectable numberOfLines={1} adjustsFontSizeToFit style={styles.line}>
                  {line.join('-')}
                </Txt>
              ))}
            </View>
          ) : problem ? null : (
            <ActivityIndicator accessibilityLabel="Loading" style={{ height: 88 }} />
          )}
        </Card>
        <View style={styles.pair}>
          <Button
            small
            variant="secondary"
            icon={copied ? 'check' : 'copy'}
            title={copied ? 'Copied' : 'Copy'}
            disabled={!made}
            onPress={() => {
              void Clipboard.setStringAsync(made!.code);
              haptic.pick();
              setCopied(true);
            }}
          />
          <Button small variant="secondary" icon="share" title="Save it somewhere" disabled={!made} onPress={() => void Share.share({ message: `Bible CLI recovery code: ${made!.code}` })} />
        </View>
        {problem ? (
          <Txt v="small" maxFontSizeMultiplier={cap.tile} color={c.danger} accessibilityLiveRegion="assertive">
            {problem}
          </Txt>
        ) : null}
        <Button title={busy ? 'Turning it on' : 'I’ve kept it'} onPress={() => void keep()} disabled={!made || busy} />
        <Txt v="note" maxFontSizeMultiplier={cap.tile} soft>
          {had ? `This takes the place of the one you made on ${new Date(had).toLocaleDateString(undefined, { dateStyle: 'long' })}. ` : ''}We don’t have it, so we can’t show it again or look it up. It only works together with one of your logins.
        </Txt>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 24, paddingTop: 4, gap: 18 },
  card: { alignItems: 'center', paddingVertical: 24 },
  code: { gap: 4, alignSelf: 'stretch' },
  line: { fontSize: 32, lineHeight: 42, letterSpacing: 1.5, textAlign: 'center' },
  pair: { flexDirection: 'row', gap: 10, justifyContent: 'center', flexWrap: 'wrap' },
});
