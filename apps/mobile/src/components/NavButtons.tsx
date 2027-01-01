/**
 * Android's navigation bar. The app draws behind it, so the field runs to the
 * bottom edge of the screen. `NavButtons` keeps back, home and recents readable
 * on that field, and `NavScrim` fades the page out behind them so words never
 * run through the buttons. With gesture navigation there's nothing to clear.
 */
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { NavigationBar } from 'expo-navigation-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createStore, useStore } from '@/lib/store';
import { useTheme } from '@/theme/ThemeProvider';
import { BottomFade } from './ui';

/** The fields on screen, last one on top. */
const fields = createStore<Array<{ id: number; color: string }>>([]);
let count = 0;

/** Put one in the root, and one in any screen or sheet that sits on its own field. A `picture` runs on behind the buttons instead of fading out, and its ground is always dark. */
export function NavButtons({ sheet, picture }: { sheet?: boolean; picture?: boolean }) {
  const { c } = useTheme();
  const color = picture ? '' : sheet ? c.raised : c.bg;
  const [id] = useState(() => ++count);
  useEffect(() => {
    fields.set((all) => (all.some((f) => f.id === id) ? all.map((f) => (f.id === id ? { id, color } : f)) : [...all, { id, color }]));
  }, [id, color]);
  useEffect(() => () => fields.set((all) => all.filter((f) => f.id !== id)), [id]);
  return <NavigationBar style={picture ? 'light' : c.statusBar} />;
}

/** Drawn once, above every screen and sheet. */
export function NavScrim() {
  const { bottom } = useSafeAreaInsets();
  const color = useStore(fields, (all) => all[all.length - 1]?.color);
  if (Platform.OS !== 'android' || bottom < 40 || !color) return null;
  return (
    <View pointerEvents="none" style={[styles.scrim, { height: bottom + 6 }]}>
      <BottomFade height={bottom + 6} color={color} solid={0.84} />
    </View>
  );
}

const styles = StyleSheet.create({ scrim: { position: 'absolute', left: 0, right: 0, bottom: 0 } });
