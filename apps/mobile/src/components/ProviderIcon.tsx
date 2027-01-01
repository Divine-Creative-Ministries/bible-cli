/** An AI app's own icon on a rounded tile, the way it looks on a home screen. */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { agentInitials } from '@bible-cli/api-schema';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { providerNamed, type Provider } from '@bible-cli/study/providers';
import { useTheme } from '@/theme/ThemeProvider';
import { artOf, tileOf, type ArtName } from '@bible-cli/study/providerArt';
import { Txt } from './Txt';

export function ProviderIcon({ art, size = 32, style }: { art: ArtName; size?: number; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const { paths, gradients } = artOf(art);
  const { paper, ink, fill } = tileOf(art);
  const inner = size * fill;
  return (
    <View
      style={[styles.tile, { width: size, height: size, borderRadius: size * 0.26, backgroundColor: paper, borderColor: c.line }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={inner} height={inner} viewBox="0 0 24 24">
        {gradients ? (
          <Defs>
            {gradients.map((g) => (
              <LinearGradient key={g.id} id={g.id} gradientUnits="userSpaceOnUse" x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>
                {g.stops.map((s) => (
                  <Stop key={s.at} offset={s.at} stopColor={s.color} stopOpacity={s.opacity ?? 1} />
                ))}
              </LinearGradient>
            ))}
          </Defs>
        ) : null}
        {paths.map((p, i) => (
          <Path key={i} d={p.d} fill={p.fill ?? ink} fillRule={p.evenOdd ? 'evenodd' : 'nonzero'} />
        ))}
      </Svg>
    </View>
  );
}

/** The icon for whatever an agent calls itself: its app's own when we know it, its initials on night when we don't. */
export function AgentIcon({ name, provider = providerNamed(name), size = 32, style }: { name: string; provider?: Provider | null; size?: number; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  if (provider) return <ProviderIcon art={provider.art} size={size} style={style} />;
  const text = size * 0.38;
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: size * 0.26, backgroundColor: c.agent.bg, borderColor: c.agent.line }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Txt v="refSmall" color={c.agent.ink} allowFontScaling={false} style={{ fontSize: text, lineHeight: text * 1.25 }}>
        {agentInitials(name)}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 1 },
});
