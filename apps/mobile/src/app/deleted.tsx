/** Recently Deleted: what you, or an agent for you, deleted in the last 30 days. */
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { daysLeft } from '@bible-cli/study';
import { showMenu } from '@/components/ActionMenu';
import type { IconName } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { Button, Empty, LinkText, pageWidth, PushedHeader, Row } from '@/components/ui';
import { deleteForGood, putBackDeleted, recentlyDeleted, type DeletedThing } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { openArrival } from '@/lib/openArrival';
import { useRevision } from '@/lib/store';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const KIND: Record<DeletedThing['kind'], { name: string; icon: IconName }> = {
  note: { name: 'Note', icon: 'note' },
  research: { name: 'Research', icon: 'journal' },
  question: { name: 'Question', icon: 'questions' },
  plan: { name: 'Plan', icon: 'plans' },
};
const nameOf = (d: DeletedThing) => (d.report ? 'Report' : KIND[d.kind].name);

export default function Deleted() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [all, setAll] = useState<DeletedThing[] | null>(null);
  const revs = [useRevision('notes'), useRevision('research'), useRevision('questions'), useRevision('plans')].join();
  const load = useCallback(() => void recentlyDeleted().then(setAll), []);
  useEffect(load, [load, revs]);

  const putBack = async (d: DeletedThing) => {
    const did = await putBackDeleted(d.kind, d.id);
    if (did) haptic.done();
    load();
  };
  const forGood = (which: DeletedThing[]) =>
    Alert.alert(which.length === 1 ? 'Delete it for good?' : `Delete all ${which.length} for good?`, `${which.length === 1 ? 'It’s' : 'They’re'} erased from all your devices. This can’t be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete for good', style: 'destructive', onPress: () => void deleteForGood(which).then(load) },
    ]);
  const open = (d: DeletedThing) =>
    showMenu({
      title: d.title,
      items: [
        { label: 'Put it back', onPress: () => void putBack(d) },
        { label: 'Put it back and open it', onPress: () => void putBack(d).then(() => openArrival({ kind: d.kind, id: d.id })) },
        { label: 'Delete it for good', destructive: true, onPress: () => forGood([d]) },
      ],
    });

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader title="Recently Deleted" />
      {all ? (
        <FlatList
          data={all}
          keyExtractor={(d) => `${d.kind}/${d.id}`}
          contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}
          ListHeaderComponent={
            all.length ? (
              <Txt soft style={styles.lead}>
                Everything here is erased 30 days after it was deleted. Until then you can put it back. Agents can’t read it.
              </Txt>
            ) : undefined
          }
          ListEmptyComponent={<Empty title="Nothing here" body="Notes, reports, questions and plans you delete stay here for 30 days, in case you want them back." />}
          renderItem={({ item: d, index }) => (
            <View style={[styles.row, { backgroundColor: c.card }, index === 0 && styles.top, index === all.length - 1 && styles.bottom]}>
              <Row
                title={d.title.length > 90 ? `${d.title.slice(0, 89)}…` : d.title}
                subtitle={[nameOf(d), d.by ? `Deleted by ${d.by}` : null, daysLeft(d.left)].filter(Boolean).join(' · ')}
                icon={KIND[d.kind].icon}
                last={index === all.length - 1}
                onPress={() => open(d)}
                right={<Button small variant="secondary" title="Put back" label={`Put back ${d.title}`} onPress={() => void putBack(d)} />}
              />
            </View>
          )}
          ListFooterComponent={
            all.length > 1 ? (
              <LinkText onPress={() => forGood(all)} style={styles.all}>
                Delete all of it for good
              </LinkText>
            ) : undefined
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  lead: { paddingHorizontal: 24, marginTop: 6, marginBottom: 14 },
  row: { marginHorizontal: 14, overflow: 'hidden' },
  top: { borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l },
  bottom: { borderBottomLeftRadius: radius.l, borderBottomRightRadius: radius.l },
  all: { alignSelf: 'center', marginTop: 22, minHeight: 44 },
});
