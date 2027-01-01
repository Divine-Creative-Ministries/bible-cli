/**
 * The reader's best trick, to try before anything is downloaded: every word of
 * one line opens the Greek behind it. The words and how they line up come from
 * the same data the reader uses.
 */
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, radius } from '@/theme/tokens';
import { Txt } from '../Txt';

interface Word {
  english: string;
  greek?: string;
  sounds?: string;
  means?: string;
  says: string;
}

/** John 15:4 */
const LINE: Word[] = [
  { english: 'Remain', greek: 'μείνατε', sounds: 'meinate', means: 'remain, abide', says: 'A command, given to more than one person.' },
  { english: 'in', greek: 'ἐν', sounds: 'en', means: 'in', says: 'The same small word joins both halves of the line.' },
  { english: 'Me,', greek: 'ἐμοὶ', sounds: 'emoi', means: 'Me', says: 'The full form of “me”, the one Greek uses after a word like “in”.' },
  { english: 'and I', greek: 'κἀγὼ', sounds: 'kagō', means: 'and I', says: 'Two words run together: kai, “and”, and egō, “I”.' },
  { english: 'will remain', says: 'Not in the Greek. The translators added it, because English needs a verb here.' },
  { english: 'in', greek: 'ἐν', sounds: 'en', means: 'in', says: 'The same small word joins both halves of the line.' },
  { english: 'you.', greek: 'ὑμῖν', sounds: 'humin', means: 'you', says: 'This “you” is plural: He’s talking to all of them.' },
];

export function PressAWord({ onPressed }: { onPressed: () => void }) {
  const { c } = useTheme();
  const [on, setOn] = useState<number | null>(null);
  const word = on === null ? null : LINE[on]!;
  const press = (i: number) => {
    haptic.open();
    setOn(i);
    onPressed();
    const w = LINE[i]!;
    AccessibilityInfo.announceForAccessibility([w.sounds, w.means, w.says].filter(Boolean).join('. '));
  };
  return (
    <View>
      <View style={styles.line}>
        {LINE.map((w, i) => (
          <Pressable key={i} accessibilityRole="button" accessibilityLabel={w.english} accessibilityHint="Shows the Greek" accessibilityState={{ selected: on === i }} onPressIn={() => press(i)} hitSlop={{ top: 4, bottom: 4 }} style={[styles.word, on === i && { backgroundColor: c.held.bg }]}>
            <Text maxFontSizeMultiplier={1.4} style={[styles.english, { color: on === i ? c.held.ink : c.text }]}>
              {w.english}
            </Text>
            {on === null ? <Hint first={i === 0} /> : null}
          </Pressable>
        ))}
      </View>
      <View style={styles.under}>
        {word ? (
          <Animated.View key={on} entering={FadeInDown.duration(260)} style={[styles.card, { backgroundColor: c.card }]}>
            {word.greek ? (
              <>
                <Text maxFontSizeMultiplier={1.3} style={[styles.greek, { color: c.gold }]}>
                  {word.greek}
                </Text>
                <Txt style={{ fontFamily: fonts.bodyItalic }}>
                  {word.sounds} · {word.means}
                </Txt>
              </>
            ) : null}
            <Txt v={word.greek ? 'small' : 'body'} soft={!!word.greek} style={word.greek ? { marginTop: 6 } : undefined}>
              {word.says}
            </Txt>
          </Animated.View>
        ) : (
          <Animated.View entering={FadeIn.delay(500)}>
            <Txt v="ref" soft>
              John 15:4
            </Txt>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

/** A line under each word until the first press, brightest under the first one. */
function Hint({ first }: { first: boolean }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const on = useSharedValue(first ? 1 : 0.35);
  useEffect(() => {
    if (first && !still) on.value = withRepeat(withSequence(withDelay(500, withTiming(0.25, { duration: 500 })), withTiming(1, { duration: 500 })), -1);
  }, [first, still, on]);
  const anim = useAnimatedStyle(() => ({ opacity: on.value }));
  return <Animated.View style={[styles.hint, { backgroundColor: c.gold }, anim]} />;
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, rowGap: 4 },
  word: { paddingHorizontal: 5, marginRight: -1, paddingVertical: 3, borderRadius: 7, minHeight: 44, justifyContent: 'center' },
  english: { fontFamily: fonts.scripture, fontSize: 32, lineHeight: 42 },
  hint: { position: 'absolute', left: 5, right: 5, bottom: 4, height: 2.5, borderRadius: 2 },
  under: { minHeight: 168, paddingTop: 18 },
  card: { borderRadius: radius.l, padding: 20 },
  greek: { fontFamily: fonts.greek, fontSize: 40, lineHeight: 52 },
});
