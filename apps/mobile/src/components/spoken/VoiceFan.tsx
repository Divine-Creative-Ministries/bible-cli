/**
 * The fan while you speak. Its pages reach out with your voice: what was just
 * heard is in the middle, and goes out through the Testaments on both sides, so
 * you can see that you're heard. The watch draws the same one (watch/App/Speak.swift).
 */
import React, { useEffect, useMemo } from 'react';
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';
import { scheduleOnUI } from 'react-native-worklets';
import { atRest, cursorBox, cuts, fanPath, pagesIn, R, voiceReach } from '@/lib/fan';
import { TICK_MS } from '@/listen/recorder';
import { useTheme } from '@/theme/ThemeProvider';

const AnimatedPath = Animated.createAnimatedComponent(Path);

const part = (was: number[], now: number[], t: number): number[] => {
  'worklet';
  return now.map((v, i) => was[i]! + (v - was[i]!) * t);
};
const out = (reach: number[]): number[] => {
  'worklet';
  return reach.map((v) => (v > 0 ? cuts.full.hole + v * (R - cuts.full.hole) : 0));
};

export function VoiceFan({ levels, width, quiet }: { levels: readonly number[]; width: number; /** when it isn't listening just now */ quiet?: boolean }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const reach = useMemo(() => voiceReach(levels, still), [levels, still]);
  const was = useSharedValue(reach);
  const now = useSharedValue(reach);
  const t = useSharedValue(1);
  useEffect(() => {
    scheduleOnUI(() => {
      'worklet';
      was.value = part(was.value, now.value, t.value);
      now.value = reach;
      t.value = 0;
      // a little longer than the time to the next one, so it never stands still in between
      t.value = withTiming(1, { duration: TICK_MS * (still ? 4 : 1.3), easing: Easing.linear });
    });
  }, [now, reach, still, t, was]);
  const props = useAnimatedProps(() => ({ d: pagesIn(atRest, out(part(was.value, now.value, t.value))) }));
  return (
    <Svg width={width} height={width / 2} viewBox="0 0 300 150" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path fill={c.fan.dim} d={fanPath.full} />
      <AnimatedPath fill={c.fan.ink} opacity={quiet ? 0.45 : 1} animatedProps={props} />
      <Rect fill={c.fan.cursor} {...cursorBox('full')} />
    </Svg>
  );
}
