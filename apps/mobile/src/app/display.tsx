import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Icon, type IconName } from '@/components/Icon';
import { NavButtons } from '@/components/NavButtons';
import { usePageViews } from '@/components/pageViews';
import { SizePicker, ThemePicker } from '@/components/ThemePicker';
import { Txt } from '@/components/Txt';
import { Button, CloseButton, Group, Press, Row, Segmented, Toggle, useBottomPad } from '@/components/ui';
import { updateSettings, useSettings, type Settings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, radius, scriptureFonts, type LineSpacing, type ScriptureFont } from '@/theme/tokens';

const SPACING: Array<{ value: LineSpacing; label: string }> = [
  { value: 'compact', label: 'Compact' },
  { value: 'normal', label: 'Normal' },
  { value: 'airy', label: 'Airy' },
];

const NOTES: Array<{ value: Settings['notesInText']; label: string }> = [
  { value: 'marks', label: 'Marks' },
  { value: 'lines', label: 'First lines' },
  { value: 'hidden', label: 'Hidden' },
];

export default function Display() {
  const paddingBottom = useBottomPad(26);
  const { c } = useTheme();
  const s = useSettings();
  const { originals, interlinear, toggleInterlinear, toggleSplit } = usePageViews();

  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ backgroundColor: c.raised }} contentContainerStyle={[styles.wrap, { paddingBottom }]}>
      <NavButtons sheet />
      <View style={styles.head}>
        <Txt v="h1" heading style={{ flex: 1 }}>
          Text & display
        </Txt>
        <CloseButton />
      </View>

      {/* what the page is made of, one tap on and one tap off */}
      <View style={styles.views}>
        <PageView icon="original" title="Interlinear" says={interlinear ? 'Under every verse' : originals ? 'Off' : 'Get Greek & Hebrew'} on={interlinear} onPress={toggleInterlinear} />
        <PageView icon="split" title="Split view" says={s.parallel ? `With the ${s.parallel}` : 'Off'} on={!!s.parallel} onPress={toggleSplit} />
      </View>

      <ThemePicker />
      <SizePicker />

      {/* typeface: Scripture only, so each name is set in its own face */}
      <View style={styles.row} accessibilityRole="radiogroup">
        {(Object.keys(scriptureFonts) as ScriptureFont[]).map((f) => {
          const on = s.font === f;
          return (
            <Pressable
              key={f}
              accessibilityRole="radio"
              accessibilityLabel={scriptureFonts[f].label}
              accessibilityState={{ checked: on }}
              onPress={() => {
                haptic.pick();
                updateSettings({ font: f });
              }}
              style={[styles.fontBtn, { backgroundColor: on ? c.primary : c.fill }]}
            >
              <Text maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: scriptureFonts[f].regular, fontSize: 17, color: on ? c.onPrimary : c.text }}>
                {scriptureFonts[f].label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Segmented options={SPACING} value={s.lineSpacing} onChange={(lineSpacing) => updateSettings({ lineSpacing })} style={{ marginHorizontal: 18, marginTop: 12 }} />

      <Group style={{ marginTop: 18 }}>
        {interlinear ? (
          <Row
            title="Interlinear in English order"
            right={<Toggle value={s.wordOrder === 'english'} onValueChange={(v) => updateSettings({ wordOrder: v ? 'english' : 'original' })} label="Interlinear in English order" />}
          />
        ) : null}
        {s.parallel ? (
          <Row
            title="Split view’s second version"
            label={`Split view’s second version, ${s.parallel}. Change it`}
            onPress={() => router.push({ pathname: '/versions', params: { mode: 'parallel' } })}
            right={<Txt v="ref">{s.parallel}</Txt>}
            chevron
          />
        ) : null}
        <Row title="Verse numbers" right={<Toggle value={s.verseNumbers} onValueChange={(v) => updateSettings({ verseNumbers: v })} label="Verse numbers" />} />
        <Row title="Section headings" right={<Toggle value={s.headings} onValueChange={(v) => updateSettings({ headings: v })} label="Section headings" />} />
        <Row title="One verse per line" right={<Toggle value={s.versePerLine} onValueChange={(v) => updateSettings({ versePerLine: v })} label="One verse per line" />} />
        <Row title="Pause reading history" right={<Toggle value={s.pauseHistory} onValueChange={(v) => updateSettings({ pauseHistory: v })} label="Pause reading history" />} last />
      </Group>
      <Txt v="label" heading style={{ paddingHorizontal: 24, marginTop: 20, marginBottom: 10 }}>
        Your notes in the text
      </Txt>
      <Segmented options={NOTES} value={s.notesInText} onChange={(notesInText) => updateSettings({ notesInText })} style={{ marginHorizontal: 18 }} />

      <Button variant="plain" title="All settings" onPress={() => router.dismissTo('/settings')} style={{ marginTop: 8, alignSelf: 'center' }} />
    </ScrollView>
  );
}

function PageView({ icon, title, says, on, onPress }: { icon: IconName; title: string; says: string; on: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const ink = on ? c.onGold : c.text;
  return (
    <Press
      accessibilityRole="switch"
      accessibilityLabel={`${title}. ${says}`}
      accessibilityState={{ checked: on }}
      onPress={() => {
        haptic.pick();
        onPress();
      }}
      style={[styles.view, { backgroundColor: on ? c.gold : c.fill }]}
    >
      <Icon name={icon} size={24} color={ink} />
      <View style={{ flex: 1 }}>
        <Txt v="name" color={ink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={cap.chrome}>
          {title}
        </Txt>
        <Txt v="note" color={ink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={cap.chrome}>
          {says}
        </Txt>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 22, width: '100%', maxWidth: 640, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 24, paddingRight: 14, marginBottom: 14 },
  views: { flexDirection: 'row', gap: 8, paddingHorizontal: 18, marginBottom: 18 },
  view: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 68, borderRadius: radius.l, paddingHorizontal: 15 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, marginTop: 14 },
  fontBtn: { flex: 1, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
});
