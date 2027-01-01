/** What agents changed in your study in the last 30 days, each with its way back. */
import React from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STANDS, whereOf } from '@bible-cli/study';
import { CHANGE_ICON, takeBack, useChanges } from '@/components/changes';
import { Txt } from '@/components/Txt';
import { Button, Empty, pageWidth, PushedHeader, Row } from '@/components/ui';
import type { EditHere } from '@/data/user';
import { since } from '@/lib/agentWords';
import { openPlace } from '@/lib/openArrival';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export default function Changes() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { agent } = useLocalSearchParams<{ agent?: string }>();
  const all = useChanges(agent);
  const undo = (e: EditHere) => void takeBack(e.id).then((did) => did || Alert.alert('Nothing to undo', STANDS));
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader title="What agents changed" />
      {all ? (
        <FlatList
          data={all}
          keyExtractor={(e) => e.id}
          contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}
          ListHeaderComponent={
            all.length ? (
              <Txt soft style={styles.lead}>
                You can undo any of these for 30 days.
              </Txt>
            ) : undefined
          }
          ListEmptyComponent={<Empty title="Nothing has been changed" body="Ask an agent to highlight something, add to a note or mark a day read. What it does is listed here, and you can undo it." />}
          renderItem={({ item: e, index }) => (
            <View style={[styles.row, { backgroundColor: c.card }, index === 0 && styles.top, index === all.length - 1 && styles.bottom]}>
              <Row
                title={e.title}
                subtitle={[e.source.kind === 'agent' ? e.source.display_name : 'You', since(e.created_at)].join(' · ')}
                icon={CHANGE_ICON[e.op.do] ?? 'pen'}
                last={index === all.length - 1}
                onPress={() => openPlace(whereOf(e.op))}
                right={
                  e.undone ? (
                    <Txt v="small" soft>
                      Undone
                    </Txt>
                  ) : (
                    <Button small variant="secondary" title="Undo" label={`Undo: ${e.title}`} onPress={() => undo(e)} />
                  )
                }
              />
            </View>
          )}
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
});
