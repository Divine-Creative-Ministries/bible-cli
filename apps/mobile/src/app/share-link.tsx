/** Sharing something of yours by link: what goes, what stays, and who can open it, said before it's sent. */
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import type { SharedKind } from '@bible-cli/api-schema';
import { Icon, type IconName } from '@/components/Icon';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Button, ModalHeader, useBottomPad } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { sendLink } from '@/lib/share';
import { useStore } from '@/lib/store';
import { isLinked, linkState, trouble } from '@/sync/gateway';
import { loadLinks, shareByLink, stopSharing, useLinkTo } from '@/sync/links';
import { useTheme } from '@/theme/ThemeProvider';

const IT = { note: 'note', report: 'report', plan: 'plan', question: 'question' } satisfies Record<SharedKind, string>;
/** What the copy leaves out, which copyToShare() sees to. */
const STAYS: Record<SharedKind, string> = {
  note: 'Recordings stay with you, and so does anything you change later.',
  report: 'Your highlights and notes on it stay with you.',
  plan: 'Your place in it, and anything you’ve written, stay with you.',
  question: 'If it has an answer, that goes too. Your notes on it stay with you.',
};

function Point({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  return (
    <View accessible style={styles.point}>
      <Icon name={icon} size={22} />
      <View style={{ flex: 1 }}>
        <Txt v="name">{title}</Txt>
        <Txt v="small" soft style={{ marginTop: 1 }}>
          {body}
        </Txt>
      </View>
    </View>
  );
}

export default function ShareLink() {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(26);
  const { kind, id } = useLocalSearchParams<{ kind: SharedKind; id: string }>();
  const link = useLinkTo(kind, id);
  const account = useStore(linkState, (s) => s.status !== 'unlinked');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // another of your devices may have shared it, or stopped
  useEffect(() => {
    if (isLinked()) void loadLinks().catch(() => undefined);
  }, []);

  const during = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(trouble(e));
    } finally {
      setBusy(false);
    }
  };
  const share = () =>
    during(async () => {
      if (await sendLink(await shareByLink(kind, id))) router.back();
    });
  const copy = () =>
    during(async () => {
      await Clipboard.setStringAsync(await shareByLink(kind, id));
      haptic.done();
      AccessibilityInfo.announceForAccessibility('Link copied');
      router.back();
    });
  const stop = () =>
    Alert.alert('Stop sharing it?', 'The link stops working for everyone who has it. A copy somebody saved stays theirs.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Stop sharing', style: 'destructive', onPress: () => void during(() => stopSharing(link!.id)) },
    ]);

  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ backgroundColor: c.raised }} contentContainerStyle={{ paddingBottom }}>
      <NavButtons sheet />
      <ModalHeader sheet title={link ? `You’re sharing this ${IT[kind]}` : `Share this ${IT[kind]}`} />
      <View style={styles.page}>
        <Point icon="people" title="Anyone with the link can read it" body="It opens in Bible CLI, or on the web for somebody without the app." />
        <Point icon="copy" title={link ? 'Share it again to send your changes' : 'They get a copy of it as it is now'} body={link ? 'The link stays the same, and whoever has it sees the new copy.' : STAYS[kind]} />
        <Point icon="lock" title="The key goes in the link" body={`It’s locked before it leaves this phone, and whoever opens the link brings the key with them.${account ? '' : ' Sharing makes a private account to hold it, which says nothing about who you are.'}`} />
        {problem ? (
          <Txt v="small" color={c.danger} accessibilityLiveRegion="polite">
            {problem}
          </Txt>
        ) : null}
        <View style={{ gap: 10, marginTop: 4 }}>
          <Button title="Share the link" icon="share" disabled={busy} onPress={() => void share()} />
          {link ? (
            <View style={styles.pair}>
              <Button variant="secondary" title="Copy link" disabled={busy} onPress={() => void copy()} style={styles.half} />
              <Button variant="secondary" title="Stop sharing" disabled={busy} onPress={stop} style={styles.half} />
            </View>
          ) : (
            <Txt v="note" soft style={{ textAlign: 'center' }}>
              You can stop sharing it any time, here or in Settings.
            </Txt>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 18, paddingTop: 6, gap: 18, width: '100%', maxWidth: 640, alignSelf: 'center' },
  point: { flexDirection: 'row', gap: 14 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  half: { flexGrow: 1, flexBasis: 140 },
});
