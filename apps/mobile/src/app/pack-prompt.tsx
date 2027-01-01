import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Txt } from '@/components/Txt';
import { NavButtons } from '@/components/NavButtons';
import { Button, NightGrip, useBottomPad } from '@/components/ui';
import { downloadPack, PACKS, packStates } from '@/data/packs';
import { useStore } from '@/lib/store';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

/** One-sheet prompt shown the first time someone presses a word without the pack. */
export default function PackPrompt() {
  return (
    <Field field="night">
      <NavButtons sheet />
      <Prompt />
      <NightGrip />
    </Field>
  );
}

function Prompt() {
  const paddingBottom = useBottomPad(36);
  const { c } = useTheme();
  const st = useStore(packStates, (s) => s.originals);
  return (
    <View style={{ padding: 24, paddingTop: 34, paddingBottom, backgroundColor: c.raised }}>
      <Text accessibilityElementsHidden importantForAccessibility="no" style={{ fontFamily: fonts.greek, fontSize: 40, lineHeight: 54, color: c.gold }}>
        λόγος <Text style={{ fontFamily: fonts.hebrew }}>דָּבָר</Text>
      </Text>
      <Txt v="h1" heading style={{ marginTop: 10 }}>
        See the Greek & Hebrew
      </Txt>
      <Txt soft style={{ marginTop: 8 }}>
        Download the original-language pack (about {PACKS.originals.sizeMB.toFixed(0)} MB) to press any word for its Hebrew or Greek, parsing, lexicon and every place it occurs. Works offline.
      </Txt>
      {st.status === 'downloading' ? (
        <View style={{ marginTop: 24, gap: 10 }} accessible accessibilityRole="progressbar" accessibilityLabel="Downloading Greek and Hebrew" accessibilityValue={{ min: 0, max: 100, now: Math.round(st.progress * 100) }}>
          <Txt v="ref">Downloading… {Math.round(st.progress * 100)}%</Txt>
          <View style={{ height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: c.fill }}>
            <View style={{ height: 8, width: `${st.progress * 100}%`, backgroundColor: c.gold }} />
          </View>
        </View>
      ) : st.status === 'installed' ? (
        <Button title="Done" onPress={() => router.back()} style={{ marginTop: 24 }} />
      ) : (
        <View style={{ gap: 8, marginTop: 24 }}>
          <Button icon="download" title={st.status === 'error' ? 'Retry download' : 'Download now'} onPress={() => downloadPack('originals')} />
          <Button variant="outline" title="Not now" onPress={() => router.back()} />
        </View>
      )}
    </View>
  );
}
