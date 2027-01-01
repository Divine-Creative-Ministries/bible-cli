/** How far along a plan is. The words beside it say the same, so it's not read out. */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Plan } from '@bible-cli/api-schema';
import { useTheme } from '@/theme/ThemeProvider';

export function Track({ plan, style }: { plan: Plan; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.track, { backgroundColor: c.fillStrong }, style]}>
      <View style={{ width: `${(100 * plan.cursor) / Math.max(1, plan.units.length)}%`, height: 6, backgroundColor: c.name === 'dark' ? c.gold : c.text }} />
    </View>
  );
}

const styles = StyleSheet.create({ track: { height: 6, borderRadius: 3, overflow: 'hidden' } });
