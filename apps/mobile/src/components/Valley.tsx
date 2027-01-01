/**
 * The valley from the brand's poster, in five lights. The land is the same in
 * each, so going from one light to the next looks like the day moving on. The
 * fan stands behind the hills as its sun.
 */
import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View, useWindowDimensions, type ImageRequireSource } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { ART, HORIZON, LIGHTS as ground, type Light } from '@bible-cli/open-light/poster';
import { motion, type PaletteName } from '@/theme/tokens';
import { OpeningFan } from './brand';

export type { Light };

interface Look {
  sky: ImageRequireSource;
  hills: ImageRequireSource;
  /** the ground below the picture */
  ground: string;
  sun: { ink: string; cursor: string };
  /** the palette whose ink can be read on this sky */
  ink: PaletteName;
}

export const LIGHTS: Record<Light, Look> = {
  night: { ...ground.night, sky: require('@bible-cli/open-light/art/night-sky.webp'), hills: require('@bible-cli/open-light/art/night-hills.webp'), ink: 'dark' },
  ember: { ...ground.ember, sky: require('@bible-cli/open-light/art/ember-sky.webp'), hills: require('@bible-cli/open-light/art/ember-hills.webp'), ink: 'dark' },
  gold: { ...ground.gold, sky: require('@bible-cli/open-light/art/gold-sky.webp'), hills: require('@bible-cli/open-light/art/gold-hills.webp'), ink: 'gold' },
  morning: { ...ground.morning, sky: require('@bible-cli/open-light/art/morning-sky.webp'), hills: require('@bible-cli/open-light/art/morning-hills.webp'), ink: 'light' },
  lamp: { ...ground.lamp, sky: require('@bible-cli/open-light/art/lamp-sky.webp'), hills: require('@bible-cli/open-light/art/lamp-hills.webp'), ink: 'dark' },
};

const ease = Easing.bezier(...motion.curve);
const DAWN = 1100;

export function Valley({ light, horizon, sun, opens = 0 }: {
  light: Light;
  /** where the hills meet the sky, in points from the top */
  horizon: number;
  /** how wide the fan is */
  sun: number;
  /** when the fan starts to open */
  opens?: number;
}) {
  const { width, height } = useWindowDimensions();
  const still = useReducedMotion();
  // the light that's leaving stays underneath until the new one has fully come up
  const [stack, setStack] = useState<Light[]>([light]);
  if (stack[stack.length - 1] !== light) setStack([...stack.filter((l) => l !== light), light]);
  useEffect(() => {
    if (stack.length < 2) return;
    const t = setTimeout(() => setStack((s) => s.slice(-1)), DAWN + 200);
    return () => clearTimeout(t);
  }, [stack]);

  const full = Math.min(width - 52, 560);
  const at = useSharedValue(horizon);
  const size = useSharedValue(sun / full);
  useEffect(() => {
    const how = { duration: still ? 0 : DAWN, easing: ease };
    at.value = withTiming(horizon, how);
    size.value = withTiming(sun / full, how);
  }, [horizon, sun, full, still, at, size]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: at.value }] }));
  const scale = useAnimatedStyle(() => ({ transform: [{ translateY: at.value }, { scale: size.value }] }));

  const tall = width * ART;
  const [first] = useState(light);
  const enter = (l: Light) => (l === first && stack.length === 1 ? undefined : FadeIn.duration(DAWN));
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: LIGHTS[stack[0]!].ground }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {stack.map((l) => (
        <Animated.View key={l} entering={enter(l)} style={StyleSheet.absoluteFill}>
          <Animated.View style={move}>
            <Image source={LIGHTS[l].sky} resizeMode="stretch" fadeDuration={0} style={{ position: 'absolute', top: -height, width, height: height * 2 }} />
          </Animated.View>
        </Animated.View>
      ))}
      <Animated.View style={[{ position: 'absolute', left: (width - full) / 2, top: -full / 2, transformOrigin: '50% 100%' }, scale]}>
        <OpeningFan width={full} delay={opens} duration={1500} ink={LIGHTS[light].sun.ink} cursor={LIGHTS[light].sun.cursor} />
      </Animated.View>
      {stack.map((l) => (
        <Animated.View key={l} entering={enter(l)} style={StyleSheet.absoluteFill}>
          <Animated.View style={move}>
            <Image source={LIGHTS[l].hills} resizeMode="stretch" fadeDuration={0} style={{ position: 'absolute', top: -tall * HORIZON, width, height: tall }} />
            <View style={{ position: 'absolute', top: tall * (1 - HORIZON) - 160, width, height: height + 160, backgroundImage: `linear-gradient(to bottom, ${LIGHTS[l].ground}00 0px, ${LIGHTS[l].ground} 150px)` }} />
          </Animated.View>
        </Animated.View>
      ))}
    </View>
  );
}
