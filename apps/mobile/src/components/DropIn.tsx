/** A night card that drops in from the top for a few seconds, over whatever is open: an agent's icon, what it did, and what you can do about it. */
import React, { useEffect, useRef, useState } from 'react';
import { PanResponder, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInUp, SlideOutUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { brand, radius } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { AgentIcon } from './ProviderIcon';
import { Txt } from './Txt';
import { Press } from './ui';

/** how long it takes to go up again */
const UP_MS = 220;

export interface DropInProps {
  id: string;
  /** whose news it is. Without one it's the app's own, with an icon */
  agent?: string;
  icon?: IconName;
  /** what happened, and what it's called when that isn't in it */
  what: string;
  name: string | null;
  /** pressing the card itself, and what that's called at its end */
  onPress?: () => void;
  opens?: string | null;
  /** something else to press, set apart at the end */
  act?: { says: string; label: string; onPress: () => void } | null;
  /** pushed back up, to get at what's under it */
  onAway: () => void;
}

/**
 * A card that comes down over whatever is open. On iOS a page that slides up,
 * like a note, is over everything the app draws itself, so this puts the card
 * over that. It's put there anew each time, because it's only over what was
 * open by then.
 */
export function DropInOver({ card }: { card: DropInProps | null }) {
  const [up, setUp] = useState(false);
  const there = !!card;
  useEffect(() => {
    if (there) return setUp(true);
    // the card is still on its way out
    const t = setTimeout(() => setUp(false), UP_MS + 80);
    return () => clearTimeout(t);
  }, [there]);
  const drawn = card ? <DropIn key={card.id} {...card} /> : null;
  if (Platform.OS !== 'ios') return drawn;
  return there || up ? <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>{drawn}</FullWindowOverlay> : null;
}

export function DropIn({ agent, icon, what, name, onPress, opens, act, onAway }: DropInProps) {
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  // with large text there's no room for a button beside the words, so it's under them
  const big = useWindowDimensions().fontScale >= 1.6;
  const button = act ?? (big && opens && onPress ? { says: opens, label: `${opens} ${name ?? what}`, onPress } : null);
  const away = useRef(onAway);
  away.current = onAway;
  const [pushed] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => g.dy < -8 && Math.abs(g.dx) < -g.dy,
      onPanResponderGrant: () => away.current(),
    }),
  );
  const words = (
    <>
      {agent ? <AgentIcon name={agent} size={40} /> : icon ? <Icon name={icon} size={26} color={brand.gold} /> : null}
      <View style={{ flex: 1 }}>
        <Txt v="name" color={brand.linen} numberOfLines={big ? 4 : name ? 2 : 3}>
          {what}
        </Txt>
        {name ? (
          <Txt v="small" color="rgba(243,236,221,0.75)" numberOfLines={big ? 3 : 1}>
            {name}
          </Txt>
        ) : null}
      </View>
      {opens && !big ? (
        <Txt v="label" color={brand.gold}>
          {opens}
        </Txt>
      ) : null}
    </>
  );
  const said = [what, name].filter(Boolean).join(': ');
  return (
    <Animated.View entering={still ? FadeIn : SlideInUp.duration(320)} exiting={still ? FadeOut : SlideOutUp.duration(UP_MS)} pointerEvents="box-none" style={[styles.host, { top: insets.top + 6 }]}>
      <View {...pushed.panHandlers} onAccessibilityEscape={onAway} style={[styles.card, big && { flexDirection: 'column' }]}>
        {onPress ? (
          <Press dip={0.98} accessibilityLabel={`${said}. Open it`} onPress={onPress} style={[styles.open, !big && styles.beside]}>
            {words}
          </Press>
        ) : (
          <View accessible accessibilityLabel={said} style={[styles.open, !big && styles.beside]}>
            {words}
          </View>
        )}
        {button ? (
          <Press accessibilityLabel={button.label} onPress={button.onPress} style={[styles.act, big ? styles.under : styles.end]}>
            <Txt v="label" color={brand.gold}>
              {button.says}
            </Txt>
          </Press>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 12 },
  card: { flexDirection: 'row', alignItems: 'stretch', width: '100%', maxWidth: 480, borderRadius: radius.l, backgroundColor: '#1d1f2c', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(243,236,221,0.18)', boxShadow: '0px 10px 30px rgba(0,0,0,0.35)' },
  open: { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 64, paddingVertical: 12, paddingLeft: 13, paddingRight: 18 },
  beside: { flex: 1 },
  act: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 18, borderColor: 'rgba(243,236,221,0.14)' },
  end: { minWidth: 72, borderLeftWidth: 1 },
  under: { minHeight: 56, borderTopWidth: 1 },
});
