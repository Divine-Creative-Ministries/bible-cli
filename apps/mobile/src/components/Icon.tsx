/** Icons are decoration for a labeled control, so screen readers skip them. */
import React from 'react';
import Svg, { Path } from 'react-native-svg';
import { icons, LOGO_BOX, type IconName } from '@bible-cli/open-light/icons';
import { useTheme } from '@/theme/ThemeProvider';

export type { IconName };

/** `solid` fills it in, for a play button. */
export function Icon({ name, size = 24, color, weight = 2, solid }: { name: IconName; size?: number; color?: string; weight?: number; solid?: boolean }) {
  const { c } = useTheme();
  if (name === 'bible') {
    return (
      <Svg width={size} height={size} viewBox={LOGO_BOX} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Path d={icons.bible} fill={color ?? c.text} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={icons[name]} fill={solid ? (color ?? c.text) : 'none'} stroke={color ?? c.text} strokeWidth={name === 'more' ? weight * 1.5 : weight} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
