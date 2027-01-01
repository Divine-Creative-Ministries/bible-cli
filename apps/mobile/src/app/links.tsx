/** Everything you're sharing by link, with a way to stop each one. */
import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SharedKind } from '@bible-cli/api-schema';
import { showMenu } from '@/components/ActionMenu';
import { Icon, type IconName } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { Button, Empty, Group, pageWidth, PushedHeader, Row } from '@/components/ui';
import { sendLink } from '@/lib/share';
import { useTheme } from '@/theme/ThemeProvider';
import { trouble } from '@/sync/gateway';
import { loadLinks, stopSharing, useLinks, type ListedLink } from '@/sync/links';

const KIND: Record<SharedKind, { name: string; icon: IconName }> = {
  note: { name: 'Note', icon: 'note' },
  report: { name: 'Report', icon: 'journal' },
  plan: { name: 'Plan', icon: 'plans' },
  question: { name: 'Question', icon: 'questions' },
};
const on = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export default function Links() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const links = useLinks();
  const [problem, setProblem] = useState<string | null>(null);
  const load = useCallback(() => {
    setProblem(null);
    void loadLinks().catch((e) => setProblem(trouble(e)));
  }, []);
  useFocusEffect(load);

  const title = (l: ListedLink) => l.own?.title || (l.own ? `A ${l.own.kind}` : 'Something you shared');
  const stop = (l: ListedLink) =>
    Alert.alert('Stop sharing it?', 'The link stops working for everyone who has it. A copy somebody saved stays theirs.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Stop sharing', style: 'destructive', onPress: () => void stopSharing(l.id).catch((e) => Alert.alert('It’s still shared', trouble(e))) },
    ]);
  const open = (l: ListedLink) =>
    showMenu({
      title: title(l),
      items: [...(l.url ? [{ label: 'Send the link again', onPress: () => void sendLink(l.url!) }] : []), { label: 'Stop sharing', destructive: true, onPress: () => stop(l) }],
    });

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader title="Links you’ve shared" />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
        {links?.length ? (
          <>
            <Txt style={styles.lead}>Anyone with one of these links can read what’s behind it. Bible CLI can’t.</Txt>
            <Group style={{ marginTop: 14 }}>
              {links.map((l, i) => (
                <Row
                  key={l.id}
                  title={title(l)}
                  subtitle={`${l.own ? `${KIND[l.own.kind].name} · ` : ''}${on(l.at)}`}
                  icon={l.own ? KIND[l.own.kind].icon : 'share'}
                  right={<Icon name="more" size={20} color={c.text2} />}
                  onPress={() => open(l)}
                  last={i === links.length - 1}
                />
              ))}
            </Group>
          </>
        ) : problem ? (
          <Empty title="Couldn’t get the list" body={problem} action={<Button variant="secondary" title="Try again" onPress={load} />} />
        ) : links ? (
          <Empty title="Nothing is shared" body="Open a note, a report, a plan or a question, and share it. Whoever gets the link can read it, in the app or on the web." />
        ) : null}
        {links?.length && problem ? (
          <Txt v="small" color={c.danger} accessibilityLiveRegion="polite" style={styles.lead}>
            {problem}
          </Txt>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({ lead: { paddingHorizontal: 24, marginTop: 6 } });
