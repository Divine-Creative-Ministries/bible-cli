/** What a passage says, over the page that led to it: a note points to many, and going to each would lose your place. */
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOutDown, SlideInDown } from 'react-native-reanimated';
import { verseTexts, type VerseRow } from '@/data/bible';
import { useSettings } from '@/data/settings';
import { passageName } from '@/lib/names';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { cap, fonts, measure, motion, radius, type } from '@/theme/tokens';
import { openAt } from '../reader/travel';
import { Txt } from '../Txt';
import { Button, RoundButton, useBottomPad } from '../ui';
import type { Range } from './stops';

/** A long passage only opens here. The reader has the rest. */
const MOST = 6;

export function Peek(props: { at: Range; from?: number; onAround: () => void; onClose: () => void }) {
  return (
    <Field field="night">
      <Panel {...props} />
    </Field>
  );
}

function Panel({ at: { start, end }, from, onAround, onClose }: { at: Range; from?: number; onAround: () => void; onClose: () => void }) {
  const { c } = useTheme();
  const bottom = useBottomPad(20);
  const translation = useSettings((s) => s.translation);
  const [rows, setRows] = useState<VerseRow[]>([]);
  const name = passageName(start, end);
  useEffect(() => {
    let live = true;
    void verseTexts(translation, start, end).then(
      (all) => {
        if (!live) return;
        setRows(all.slice(0, MOST));
        AccessibilityInfo.announceForAccessibility(`${name}. ${all.slice(0, MOST).map((r) => r.text).join(' ')}`);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [start, end, translation, name]);
  return (
    <Animated.View entering={SlideInDown.duration(motion.base)} exiting={FadeOutDown.duration(motion.quick)} style={[styles.dock, { paddingBottom: bottom }]} pointerEvents="box-none">
      <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[styles.panel, { backgroundColor: c.bg, borderColor: c.line }]}>
        <View style={styles.head}>
          <Txt v="h2" heading numberOfLines={2} maxFontSizeMultiplier={cap.chrome} style={{ flex: 1 }}>
            {name}
          </Txt>
          <RoundButton icon="close" label="Close" onPress={onClose} />
        </View>
        {/* tall enough for a verse from the start, so the buttons stay where they are */}
        <Text style={[type.quote, { color: c.text, minHeight: 81 }]} numberOfLines={7} maxFontSizeMultiplier={1.8}>
          {rows.map((r) => (
            <Text key={r.verse_id}>
              {rows.length > 1 ? <Text style={{ fontFamily: fonts.plot, color: c.verseNum, fontSize: 11.5 }}>{r.verse} </Text> : null}
              {r.text}{' '}
            </Text>
          ))}
        </Text>
        <View style={styles.actions}>
          <Button small variant="gold" icon="bible" title="Read it" label={`Read it, ${name}`} onPress={() => void openAt(start, { end, from })} />
          <Button small variant="secondary" icon="around" title="Around it" label={`Around it, ${name}`} onPress={onAround} />
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 8, right: 8, bottom: 0, alignItems: 'center' },
  panel: { width: '100%', maxWidth: measure.page, borderRadius: radius.sheet, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 20, borderWidth: StyleSheet.hairlineWidth * 2, boxShadow: '0px 10px 34px rgba(10,8,14,0.34)' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: -8, marginBottom: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
});
