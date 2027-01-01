/** A page of the reader in the colors and text size you're choosing. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemePalette } from '@/theme/ThemeProvider';
import { fonts, radius } from '@/theme/tokens';

export function SamplePage() {
  const { reader } = useTheme();
  const c = useThemePalette();
  const number = (n: number) => <Text style={{ fontFamily: fonts.plot, fontSize: reader.size * 0.6, color: c.verseNum }}>{`${n} `}</Text>;
  return (
    <View
      accessible
      accessibilityLabel="A page to try it on. The Light shines in the darkness, and the darkness has not overcome it."
      style={[styles.page, { backgroundColor: c.bg, borderColor: c.line, boxShadow: `0px 14px 34px ${c.shadow.replace(/[\d.]+\)$/, '0.3)')}` }]}
    >
      <Text maxFontSizeMultiplier={1.5} style={{ fontFamily: reader.family, fontSize: reader.size, lineHeight: reader.lineHeight, color: c.text }}>
        {number(4)}In Him was life, and that life was the light of men. {number(5)}
        <Text style={{ backgroundColor: c.highlight.amber }}>The Light shines in the darkness,</Text> and the darkness has not overcome it.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({ page: { borderRadius: radius.xl, borderWidth: 1, padding: 24 } });
