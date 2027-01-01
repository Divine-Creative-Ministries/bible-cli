/** The AI apps' own icons, tossed onto the table. Pick up the ones you use. */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { haptic } from '@/lib/haptics';
import { PROVIDERS, type Provider, type ProviderId } from '@bible-cli/study/providers';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, measure } from '@/theme/tokens';
import { Icon } from '../Icon';
import { ProviderIcon } from '../ProviderIcon';
import { Txt } from '../Txt';

const TILT = [-9, 6, -5, 10, 7, -8, 9, -6, -7, 8, -5, 6];
const DROP = [6, -4, 9, -2, -5, 7, -3, 5, 4, -5, 6, -3];

export function PickAIs({ picked, onPick, all }: { picked: readonly ProviderId[]; onPick: (id: ProviderId) => void; all: boolean }) {
  const { width, height } = useWindowDimensions();
  const room = Math.min(width, measure.page) - 36;
  const cell = Math.floor(room / 4);
  const size = Math.min(76, cell - 14, height < 700 ? 60 : 76);
  return (
    <View style={styles.table}>
      {PROVIDERS.slice(0, all ? undefined : 8).map((p, i) => (
        <Tile key={p.id} p={p} i={i} cell={cell} size={size} on={picked.includes(p.id)} onPress={() => onPick(p.id)} />
      ))}
    </View>
  );
}

function Tile({ p, i, cell, size, on, onPress }: { p: Provider; i: number; cell: number; size: number; on: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const land = useSharedValue(still ? 1 : 0);
  const up = useSharedValue(on ? 1 : 0);
  const bob = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    land.value = withDelay(260 + i * 55, withSpring(1, { damping: 13, stiffness: 130 }));
    const slow = 1900 + (i % 4) * 260;
    bob.value = withDelay(900 + i * 140, withRepeat(withSequence(withTiming(1, { duration: slow, easing: Easing.inOut(Easing.sin) }), withTiming(-1, { duration: slow, easing: Easing.inOut(Easing.sin) })), -1, true));
  }, [i, still, land, bob]);
  useEffect(() => {
    up.value = still ? (on ? 1 : 0) : withSpring(on ? 1 : 0, { damping: 12, stiffness: 220 });
  }, [on, still, up]);
  const tilt = TILT[i % TILT.length]!;
  const drop = DROP[i % DROP.length]!;
  const anim = useAnimatedStyle(() => ({
    opacity: Math.min(1, land.value * 1.6),
    transform: [
      // a slow phone can overshoot a long way, and the words are just above
      { translateY: (1 - Math.min(1.08, land.value)) * 220 + drop * (1 - up.value) + bob.value * 3 * (1 - up.value) },
      { rotate: `${(tilt + (1 - land.value) * tilt * 4) * (1 - up.value)}deg` },
      { scale: 1 + up.value * 0.09 },
    ],
  }));
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={p.name}
      accessibilityState={{ checked: on }}
      onPress={() => {
        haptic.pick();
        onPress();
      }}
      style={[styles.cell, { width: cell }]}
    >
      <Animated.View style={[{ width: size, height: size, borderRadius: size * 0.26, boxShadow: '0px 8px 18px rgba(18,19,28,0.22)' }, anim]}>
        <ProviderIcon art={p.art} size={size} style={{ borderWidth: on ? 3 : 0, borderColor: c.text }} />
        {on ? (
          <Animated.View entering={FadeIn.duration(120)} style={[styles.check, { backgroundColor: c.text }]}>
            <Icon name="check" size={14} color={c.bg} weight={3.2} />
          </Animated.View>
        ) : null}
      </Animated.View>
      <Animated.View entering={FadeIn.delay(500 + i * 40)}>
        <Txt v="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={cap.chrome} style={styles.name}>
          {p.name.replace('Google ', '').replace(' Agent', '')}
        </Txt>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  table: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: 20 },
  cell: { alignItems: 'center', gap: 13, paddingTop: 8 },
  check: { position: 'absolute', right: -8, top: -8, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 13.5, textAlign: 'center', paddingHorizontal: 2 },
});
