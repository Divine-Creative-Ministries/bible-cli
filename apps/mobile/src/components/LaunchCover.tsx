/**
 * Takes over from the system splash without a seam: same field, same mark, same
 * spot. It's drawn from the first frame, waits while the app loads, then the
 * light opens outward and the page is underneath. With Reduce Motion it only
 * fades.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { palettes } from '@/theme/tokens';
import { Mark } from './brand';

/** Keep in step with `imageWidth` for expo-splash-screen in app.json. */
export const SPLASH_MARK = 164;

SplashScreen.preventAutoHideAsync().catch(() => undefined);
// this cover is the same picture, so the system splash can simply vanish
SplashScreen.setOptions({ fade: false, duration: 0 });

export function LaunchCover({ open }: { open: boolean }) {
  const scheme = useColorScheme();
  const still = useReducedMotion();
  const [done, setDone] = useState(false);
  const hidden = useRef(false);
  const t = useSharedValue(0);
  const p = scheme === 'dark' ? palettes.dark : palettes.gold;

  // Only let go of the system splash once this one is really on the screen:
  // laid out, then painted. Any sooner and a blank window shows between them.
  const drawn = () => {
    if (hidden.current) return;
    hidden.current = true;
    requestAnimationFrame(() => requestAnimationFrame(() => void SplashScreen.hideAsync().catch(() => undefined)));
  };

  useEffect(() => {
    if (!open) return;
    const end = (ok?: boolean) => {
      'worklet';
      if (ok) scheduleOnRN(setDone, true);
    };
    t.value = withDelay(140, withTiming(1, { duration: still ? 260 : 620, easing: still ? Easing.linear : Easing.in(Easing.cubic) }, end));
  }, [open, still, t]);
  const cover = useAnimatedStyle(() => ({ opacity: still ? 1 - t.value : 1 - Math.max(0, (t.value - 0.45) / 0.55) }));
  const mark = useAnimatedStyle(() => ({ transform: [{ scale: still ? 1 : 1 + t.value * 6 }] }));
  if (done) return null;
  return (
    <Animated.View
      onLayout={drawn}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: p.bg }, cover]}
    >
      <Animated.View style={[{ transformOrigin: '50% 100%' }, mark]}>
        <Mark width={SPLASH_MARK} ink={p.fan.ink} cursor={p.fan.cursor} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ center: { alignItems: 'center', justifyContent: 'center' } });
