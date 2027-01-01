/** Who reads, and having all of it on the phone. */
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { WholeBibleRow } from '@/components/listen/WholeBibleRow';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { CloseButton, Group, pageWidth, Row, useBottomPad } from '@/components/ui';
import { voiceById, voiceFor, VOICES } from '@/data/narration';
import { downloadPack, PACKS } from '@/data/packs';
import { useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { listening, setVoice } from '@/listen/player';
import { useTheme } from '@/theme/ThemeProvider';

export default function VoiceSheet() {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(28);
  const chosen = useSettings((s) => s.voice);
  const translation = useSettings((s) => s.translation);
  const voice = voiceById(useStore(listening, (l) => l?.voice) ?? voiceFor(chosen, translation).id);
  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ backgroundColor: c.raised }} contentContainerStyle={[pageWidth, { paddingTop: 22, paddingBottom, gap: 14 }]}>
      <NavButtons sheet />
      <View style={styles.head}>
        <Txt v="h1" heading style={{ flex: 1 }}>
          Read by
        </Txt>
        <CloseButton />
      </View>
      <Group>
        {VOICES.map((v, i) => (
          <Row
            key={v.id}
            title={v.name}
            subtitle={PACKS[v.translation].title}
            last={i === VOICES.length - 1}
            label={`${v.name}, ${PACKS[v.translation].title}${v.id === voice.id ? ', selected' : ''}`}
            onPress={() => {
              haptic.pick();
              setVoice(v.id);
              // the words to read along with come too
              void downloadPack(v.translation);
            }}
            right={
              v.id === voice.id ? (
                <View style={[styles.check, { backgroundColor: c.gold }]}>
                  <Icon name="check" size={15} color={c.onGold} weight={2.8} />
                </View>
              ) : null
            }
          />
        ))}
      </Group>
      {voice.note ? (
        <Txt v="note" soft style={{ marginHorizontal: 26 }}>
          {voice.note}
        </Txt>
      ) : null}
      <Group style={{ marginTop: 4 }}>
        <WholeBibleRow voice={voice.id} last />
      </Group>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 24, paddingRight: 14 },
  check: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
});
