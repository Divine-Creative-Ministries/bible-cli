/**
 * The floating tab bar: a night pill with five named tabs. The one you're on
 * sits in gold, and the gold slides to the next one you pick.
 */
import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useStore } from '@/lib/store';
import { haptic } from '@/lib/haptics';
import { listening } from '@/listen/player';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { miniPlayer, motion, tabBar } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { MiniPlayer } from './listen/MiniPlayer';
import { selection } from './reader/selection';
import { Txt } from './Txt';
import { BottomFade, useTabBarBottom } from './ui';

const icons: Record<string, IconName> = { index: 'bible', journal: 'journal', questions: 'questions', plans: 'plans', agents: 'agents' };

const PAD = (tabBar.height - tabBar.item) / 2;

export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const { c } = useTheme();
  const bottom = useTabBarBottom();
  const { width: screen } = useWindowDimensions();
  const selecting = useStore(selection, (s) => s.verses.length > 0);
  const heard = useStore(listening, (l) => !!l);
  const routes = state.routes.filter((r) => icons[r.name]);
  const index = Math.max(0, routes.findIndex((r) => r.key === state.routes[state.index]?.key));
  const width = Math.min(screen - tabBar.margin * 2, tabBar.maxWidth);
  const slot = (width - PAD * 2) / routes.length;
  const at = useSharedValue(index);
  useEffect(() => {
    at.value = withTiming(index, { duration: motion.base, easing: Easing.bezier(...motion.curve) });
  }, [index, at]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: at.value * slot }] }));
  // Android would stand it on top of the keyboard, over what you're typing
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subs = [Keyboard.addListener('keyboardDidShow', () => setTyping(true)), Keyboard.addListener('keyboardDidHide', () => setTyping(false))];
    return () => subs.forEach((s) => s.remove());
  }, []);
  if (typing) return null;
  // the verse tools take this spot while verses are selected
  if (selecting && state.routes[state.index]?.name === 'index') return null;
  return (
    <View style={styles.dock} pointerEvents="box-none">
      <BottomFade height={bottom + tabBar.height + 44 + (heard ? miniPlayer.height : 0)} color={c.bg} solid={heard ? 0.56 : undefined} />
      <Field field="night">
        <MiniPlayer width={width} />
      </Field>
      <View accessibilityRole="tablist" style={[styles.bar, { width, marginBottom: bottom, backgroundColor: c.tabBar.bg, boxShadow: `0px 10px 26px ${c.shadow.replace(/[\d.]+\)$/, '0.28)')}` }]}>
        <Animated.View style={[styles.pill, { width: slot, backgroundColor: c.gold }, pill]} />
        {routes.map((route, i) => {
          const on = i === index;
          const title = descriptors[route.key]?.options.title ?? route.name;
          const ink = on ? c.onGold : c.tabBar.ink;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={title}
              accessibilityState={{ selected: on }}
              onPress={() => {
                const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (on || e.defaultPrevented) return;
                haptic.pick();
                navigateToTab(route.key);
              }}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              style={styles.item}
            >
              <View style={styles.icon}>
                {/* the logo is half as tall as it's wide, so it's drawn wider to weigh the same as the others */}
                <Icon name={icons[route.name]!} size={route.name === 'index' ? 29 : 23} color={ink} />
              </View>
              <Txt v="label" color={ink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.15} style={styles.name}>
                {title}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  bar: { height: tabBar.height, borderRadius: tabBar.height / 2, flexDirection: 'row', paddingHorizontal: PAD },
  pill: { position: 'absolute', left: PAD, top: PAD, height: tabBar.item, borderRadius: tabBar.item / 2 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 5 },
  icon: { height: 23, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 11.5, lineHeight: 15 },
});
