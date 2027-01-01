/** Page color and text size: the two things that decide how reading feels. */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { updateSettings, useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, fontSizes, palettes, radius, scriptureFonts, type ThemeName } from '@/theme/tokens';
import { Icon } from './Icon';
import { Txt } from './Txt';
import { Press } from './ui';

const THEMES: Array<{ v: ThemeName | 'system'; label: string }> = [
  { v: 'light', label: 'Linen' },
  { v: 'sepia', label: 'Lamp' },
  { v: 'dark', label: 'Night' },
  { v: 'system', label: 'Auto' },
];

/** Each one is a small page you could be reading. */
export function ThemePicker() {
  const { c } = useTheme();
  const theme = useSettings((s) => s.theme);
  const face = scriptureFonts[useSettings((s) => s.font)].regular;
  return (
    <View style={styles.themes} accessibilityRole="radiogroup">
      {THEMES.map((t) => {
        const on = theme === t.v;
        const p = palettes[t.v === 'system' ? 'light' : t.v];
        return (
          <Pressable
            key={t.v}
            accessibilityRole="radio"
            accessibilityLabel={`${t.label} theme`}
            accessibilityState={{ checked: on }}
            onPress={() => {
              haptic.pick();
              updateSettings({ theme: t.v });
            }}
            style={styles.themeItem}
          >
            <View style={[styles.themePage, { backgroundColor: p.bg, borderColor: on ? c.text : c.line, borderWidth: on ? 2.5 : 1 }]}>
              {t.v === 'system' ? <View style={[styles.autoHalf, { backgroundColor: palettes.dark.bg }]} /> : null}
              <Text allowFontScaling={false} style={{ fontFamily: face, fontSize: 24, color: p.text }}>
                A<Text style={t.v === 'system' ? { color: palettes.dark.text } : null}>a</Text>
              </Text>
              <View style={[styles.themeMark, { backgroundColor: t.v === 'dark' ? p.gold : p.highlight.amber }]} />
            </View>
            <Txt v="label" soft={!on} maxFontSizeMultiplier={cap.chrome} style={{ marginTop: 7 }}>
              {t.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SizePicker() {
  const { c } = useTheme();
  const at = useSettings((s) => s.fontSizeIndex);
  const face = scriptureFonts[useSettings((s) => s.font)].regular;
  const button = (by: 1 | -1) => {
    const end = by < 0 ? at === 0 : at === fontSizes.length - 1;
    return (
      <Press
        accessibilityLabel={by < 0 ? 'Smaller text' : 'Larger text'}
        disabled={end}
        accessibilityState={{ disabled: end }}
        onPress={() => {
          haptic.pick();
          updateSettings({ fontSizeIndex: at + by });
        }}
        style={[styles.sizeBtn, { backgroundColor: c.fill, opacity: end ? 0.4 : 1 }]}
      >
        <Icon name={by < 0 ? 'minus' : 'plus'} size={18} />
        <Text allowFontScaling={false} style={{ color: c.text, fontSize: by < 0 ? 16 : 25, fontFamily: face }}>
          A
        </Text>
      </Press>
    );
  };
  return (
    <View style={styles.row}>
      {button(-1)}
      <Txt v="ref" accessibilityLabel={`Text size ${fontSizes[at]}`} accessibilityLiveRegion="polite" style={{ width: 40, textAlign: 'center' }}>
        {fontSizes[at]}
      </Txt>
      {button(1)}
    </View>
  );
}

const styles = StyleSheet.create({
  themes: { flexDirection: 'row', gap: 10, paddingHorizontal: 18 },
  themeItem: { flex: 1, alignItems: 'center' },
  themePage: { width: '100%', height: 76, borderRadius: radius.m + 4, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  themeMark: { width: 26, height: 4, marginTop: 5 },
  autoHalf: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '50%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, marginTop: 14 },
  sizeBtn: { flex: 1, height: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
