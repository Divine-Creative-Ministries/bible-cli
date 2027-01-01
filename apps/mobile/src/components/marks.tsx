/**
 * Marks that carry meaning, each told by more than its color: the highlights,
 * the three question states, and anything an agent made.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '@/theme/ThemeProvider';
import { inkOf, notchOf, type Kind } from '@/theme/tokens';
import { Cursor } from './brand';
import { Icon } from './Icon';
import { AgentIcon } from './ProviderIcon';

/**
 * A highlight's swatch. `notch` cuts one into its edge, where its color is on the
 * fan, for a swatch that's large enough to see it on.
 * `edge` rings it, for ground that could be the same color.
 */
export function HighlightDot({ kind, size = 20, notch, edge }: { kind: Kind; size?: number; notch?: boolean; edge?: string }) {
  const { c } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx={10} cy={10} r={edge ? 7.75 : 10} fill={inkOf(c, kind)} stroke={edge} strokeWidth={edge ? 4.5 : 0} />
      {notch ? <Path d={notchOf(kind)} fill="#12131c" /> : null}
    </Svg>
  );
}

export type QuestionState = 'inbox' | 'researching' | 'answered';

/** Empty circle, half risen, then full with a check. */
export function StateMark({ state, size = 24 }: { state: QuestionState; size?: number }) {
  const { c } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {state === 'answered' ? (
        <>
          <Circle cx={12} cy={12} r={11} fill={c.gold} />
          <Path d="M7.2 12.4l3.2 3.2l6.4-6.8" stroke={c.onGold} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <Circle cx={12} cy={12} r={9.8} stroke={c.text} strokeWidth={2.2} strokeOpacity={state === 'inbox' ? 0.45 : 1} />
          {state === 'researching' ? <Path d="M12 2.2a9.8 9.8 0 0 0 0 19.6z" fill={c.text} /> : null}
        </>
      )}
    </Svg>
  );
}

/**
 * Who an agent is, at a glance: its app's own icon, with the brand's cursor
 * blinking beside it while it works. People never get one.
 */
export function AgentMark({ name, size = 28, working }: { name: string; size?: number; working?: boolean }) {
  const { c } = useTheme();
  if (!working) return <AgentIcon name={name} size={size} />;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.2 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <AgentIcon name={name} size={size} />
      <Cursor height={size * 0.62} width={Math.max(3, size * 0.16)} color={c.cursor} />
    </View>
  );
}

/** Whether agents can read this: a lit eye on the agents' night tile, or a struck-out eye with no tile at all. */
export function VisibleMark({ visible, size = 40 }: { visible: boolean; size?: number }) {
  const { c } = useTheme();
  return (
    <View
      style={{ width: size, height: size, borderRadius: size * 0.3, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, backgroundColor: visible ? c.agent.bg : 'transparent', borderColor: visible ? c.agent.line : c.line }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Icon name={visible ? 'eye' : 'eyeOff'} size={size * 0.55} color={visible ? c.agent.ink : c.text2} />
    </View>
  );
}
