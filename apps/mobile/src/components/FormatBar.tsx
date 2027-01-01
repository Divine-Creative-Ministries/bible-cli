/** Above the keyboard while you write a note: say it, scan it, or change how it's laid out. */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, radius, TOUCH } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import type { Format, Formats } from './NoteEditor';
import { Press } from './ui';

export function FormatBar({ now, onFormat, onRecord, onScan }: { now: NonNullable<Formats>; onFormat: (what: Format) => void; onRecord: () => void; onScan: () => void }) {
  const { c } = useTheme();
  const listed = now.unorderedList.isActive || now.orderedList.isActive;
  const button = (what: Format, label: string, on: boolean | null, face: IconName | React.ReactElement) => (
    <Press
      key={what}
      accessibilityLabel={label}
      accessibilityState={on === null ? undefined : { selected: on }}
      dip={0.92}
      onPress={() => {
        haptic.pick();
        onFormat(what);
      }}
      style={[styles.button, on ? { backgroundColor: c.gold } : null]}
    >
      {typeof face === 'string' ? <Icon name={face} size={22} color={on ? c.onGold : c.text} /> : face}
    </Press>
  );
  const letter = (text: string, on: boolean, style: object) => (
    <Text allowFontScaling={false} style={[styles.letter, { color: on ? c.onGold : c.text }, style]}>
      {text}
    </Text>
  );
  const { bold, italic, strikethrough: strike, heading } = now;
  return (
    <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bar}>
      <Press accessibilityLabel="Record a note" onPress={onRecord} dip={0.92} style={[styles.button, { backgroundColor: c.fill }]}>
        <Icon name="mic" size={21} />
      </Press>
      <Press accessibilityLabel="Scan a page into this note" onPress={onScan} dip={0.92} style={[styles.button, { backgroundColor: c.fill }]}>
        <Icon name="scan" size={21} />
      </Press>
      <View style={[styles.line, { backgroundColor: c.line }]} />
      {button('heading', heading.isActive && heading.level === 2 ? 'Heading. Tap for a smaller one' : 'Heading', heading.isActive, letter('H', heading.isActive, { fontFamily: fonts.displayBold }))}
      {button('bold', 'Bold', bold.isActive, letter('B', bold.isActive, { fontFamily: fonts.bodyBold }))}
      {button('italic', 'Italic', italic.isActive, letter('I', italic.isActive, { fontFamily: fonts.scriptureItalic }))}
      {button('bullets', 'Bullets', now.unorderedList.isActive, 'list')}
      {button('numbers', 'Numbered list', now.orderedList.isActive, 'numbers')}
      {listed ? button('indent', 'Move in', null, 'indent') : null}
      {listed ? button('outdent', 'Move out', null, 'outdent') : null}
      {button('strike', 'Cross out', strike.isActive, letter('S', strike.isActive, { fontFamily: fonts.body, textDecorationLine: 'line-through' }))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: { alignItems: 'center', gap: 4 },
  button: { width: TOUCH, height: TOUCH, borderRadius: radius.m, alignItems: 'center', justifyContent: 'center' },
  letter: { fontSize: 20, lineHeight: 26 },
  line: { width: 1, height: 24, marginHorizontal: 6 },
});
