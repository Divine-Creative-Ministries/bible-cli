/** The ways to log in: their buttons, as Apple and Google ask for them to look, and their marks in a list. */
import React from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import Svg, { Path } from 'react-native-svg';
import type { LoginWay } from '@bible-cli/api-schema';
import { APPLE, GOOGLE } from '@bible-cli/study/loginArt';
import { useTheme } from '@/theme/ThemeProvider';
import { Mark, OpeningFan } from './brand';
import { Icon } from './Icon';
import { Press } from './ui';

export function WayMark({ way, size = 22, color }: { way: LoginWay; size?: number; color?: string }) {
  const { c } = useTheme();
  const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const };
  if (way === 'apple') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" {...hidden}>
        <Path fill={color ?? c.text} d={APPLE} />
      </Svg>
    );
  }
  if (way === 'google') {
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48" {...hidden}>
        {GOOGLE.map(([fill, d]) => (
          <Path key={fill} fill={fill} d={d} />
        ))}
      </Svg>
    );
  }
  return <Icon name={way === 'email' ? 'mail' : 'key'} size={size} color={color} />;
}

/** The fan over a page about logging in. With very large text there's only room for the words and what to press. */
export function LoginFan({ opening }: { opening?: boolean }) {
  if (useWindowDimensions().fontScale >= 1.6) return null;
  return opening ? <OpeningFan width={188} style={styles.fan} /> : <Mark width={132} style={styles.fan} />;
}

const HEIGHT = 52;
/** They're all the same size: none of them is the one we'd rather you used. */
export function WayButton({ way, label, onPress, disabled }: { way: LoginWay; label?: string; onPress: () => void; disabled?: boolean }) {
  const { c } = useTheme();
  const night = c.name === 'dark' || c.name === 'lifted';
  if (way === 'apple' && Platform.OS === 'ios') {
    return (
      <View style={{ opacity: disabled ? 0.4 : 1 }} pointerEvents={disabled ? 'none' : 'auto'}>
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={night ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={HEIGHT / 2}
          onPress={onPress}
          style={styles.apple}
        />
      </View>
    );
  }
  const look = {
    apple: night ? { bg: '#ffffff', ink: '#000000', line: '#ffffff' } : { bg: '#000000', ink: '#ffffff', line: '#000000' },
    google: night ? { bg: '#131314', ink: '#e3e3e3', line: '#8e918f' } : { bg: '#ffffff', ink: '#1f1f1f', line: '#747775' },
    email: { bg: 'transparent', ink: c.text, line: c.text2 },
    passkey: { bg: 'transparent', ink: c.text, line: c.text2 },
  }[way];
  const says = label ?? { apple: 'Continue with Apple', google: 'Continue with Google', email: 'Continue with email', passkey: 'Use a passkey' }[way];
  return (
    <Press accessibilityLabel={says} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} style={[styles.button, { backgroundColor: look.bg, borderColor: look.line, opacity: disabled ? 0.4 : 1 }]}>
      <WayMark way={way} size={20} color={look.ink} />
      <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.says, { color: look.ink }]}>
        {says}
      </Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  fan: { alignSelf: 'center', marginTop: 6 },
  // Apple draws its button a little inside the space it's given, and it may not be smaller than the others
  apple: { width: '100%', height: HEIGHT + 3, marginVertical: -1.5 },
  button: { height: HEIGHT, borderRadius: HEIGHT / 2, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 18 },
  // the phone's own typeface, like the button Apple draws
  says: { fontSize: 20, fontWeight: '500' },
});
