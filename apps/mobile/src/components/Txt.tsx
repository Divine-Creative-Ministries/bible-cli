/** Text in one of the app's type styles. Colors come from the theme, sizes follow the system text setting. */
import React from 'react';
import { Text, type TextProps } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, type, type TypeName } from '@/theme/tokens';

const HEADINGS: TypeName[] = ['hero', 'display', 'title', 'h1'];

export interface TxtProps extends TextProps {
  v?: TypeName;
  soft?: boolean;
  color?: string;
  /** marks a screen or section title for VoiceOver and TalkBack rotors */
  heading?: boolean;
}

export function Txt({ v = 'body', soft, color, heading, style, maxFontSizeMultiplier, ...rest }: TxtProps) {
  const { c } = useTheme();
  return (
    <Text
      accessibilityRole={heading ? 'header' : undefined}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? (HEADINGS.includes(v) ? cap.title : undefined)}
      {...rest}
      style={[type[v], { color: color ?? (soft ? c.text2 : c.text) }, style]}
    />
  );
}
