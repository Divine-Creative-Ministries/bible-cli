import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Icon } from '@/components/Icon';
import { NavButtons } from '@/components/NavButtons';
import { PackStatus } from '@/components/PackStatus';
import { Txt } from '@/components/Txt';
import { Button, Group, ModalHeader, pageWidth, Row, SectionLabel, useBottomPad } from '@/components/ui';
import { downloadPack, PACKS, packStates, TRANSLATIONS, type TranslationId } from '@/data/packs';
import { updateSettings, useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { useTheme } from '@/theme/ThemeProvider';

export default function Versions() {
  const paddingBottom = useBottomPad(40);
  const { c } = useTheme();
  const { mode } = useLocalSearchParams<{ mode?: 'parallel' }>();
  const current = useSettings((s) => (mode === 'parallel' ? s.parallel : s.translation));
  const states = useStore(packStates);

  const pick = (t: TranslationId) => {
    if (states[t].status !== 'installed') return downloadPack(t);
    haptic.pick();
    updateSettings(mode === 'parallel' ? { parallel: t, lastParallel: t } : { translation: t });
    router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader title={mode === 'parallel' ? 'Second version' : 'Versions'} />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom }]}>
        <SectionLabel>English</SectionLabel>
        <Group>
          {TRANSLATIONS.map((t, i) => {
            const on = current === t;
            const ready = states[t].status === 'installed';
            return (
              <Row
                key={t}
                title={PACKS[t].title}
                subtitle={PACKS[t].license}
                label={`${PACKS[t].title}, ${t}. ${on ? 'Selected' : ready ? (mode === 'parallel' ? 'Tap to show alongside' : 'Tap to read this version') : 'Tap to download'}`}
                onPress={() => pick(t)}
                last={i === TRANSLATIONS.length - 1}
                left={
                  <View style={[styles.code, { backgroundColor: on ? c.gold : c.fill }]}>
                    <Txt v="ref" color={on ? c.onGold : c.text} maxFontSizeMultiplier={1.2}>
                      {t}
                    </Txt>
                  </View>
                }
                right={on ? <Icon name="check" size={22} /> : <PackStatus id={t} />}
              />
            );
          })}
        </Group>
        {mode !== 'parallel' ? (
          <>
            <SectionLabel>Study</SectionLabel>
            <Group>
              <Row title="Greek & Hebrew" subtitle="Interlinear, word study and lexicons. Press and hold any word." icon="original" right={<PackStatus id="originals" />} />
              <Row title="Cross-references" subtitle="Passages linked to the one you’re reading. Tap a verse, then Cross-refs." icon="refs" right={<PackStatus id="xref" />} last />
            </Group>
          </>
        ) : null}
        <Txt soft style={{ textAlign: 'center', marginTop: 26 }}>
          Don’t see yours?
        </Txt>
        <Button variant="plain" title="Request a translation" onPress={() => router.push('/request')} style={{ alignSelf: 'center' }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({ code: { minWidth: 52, minHeight: 34, borderRadius: 10, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' } });
