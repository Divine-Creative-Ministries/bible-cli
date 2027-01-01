/** Shared pieces for the Agents tab and the screens behind it. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import type { ActivityEvent, ConnectedAgent } from '@bible-cli/api-schema';
import { didWhat, since } from '@/lib/agentWords';
import { providerNamed } from '@bible-cli/study/providers';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, radius } from '@/theme/tokens';
import { Cursor, Mark } from './brand';
import { Icon, type IconName } from './Icon';
import { AgentIcon } from './ProviderIcon';
import { Txt } from './Txt';

/** Bible CLI's own tile, drawn like its app icon so it can stand beside another app's. */
export function AppTile({ size }: { size: number }) {
  return (
    <View style={[styles.app, { width: size, height: size, borderRadius: size * 0.26 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Mark width={size * 0.72} cut="small" ink={brand.night} cursor={brand.linen} />
    </View>
  );
}

/** Two apps with a line between them, or this one and a device of yours (`icon`). The line lights up from us to them once they're joined. */
export function Pairing({ name, icon, size = 76, joined }: { name: string; icon?: IconName; size?: number; joined?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={styles.pair} accessible accessibilityLabel={joined ? `Bible CLI and ${name}, connected` : `Bible CLI and ${name}`}>
      <AppTile size={size} />
      <View style={styles.wire}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Bead key={i} i={i} joined={!!joined} />
        ))}
        {joined ? (
          <View style={[styles.joined, { backgroundColor: c.gold, borderColor: c.bg }]}>
            <Icon name="check" size={17} color={c.onGold} weight={3} />
          </View>
        ) : null}
      </View>
      {icon ? (
        <View style={[styles.device, { width: size, height: size, borderRadius: size * 0.26, backgroundColor: c.fillStrong }]}>
          <Icon name={icon} size={size * 0.46} />
        </View>
      ) : (
        <AgentIcon name={name} size={size} />
      )}
    </View>
  );
}

function Bead({ i, joined }: { i: number; joined: boolean }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const on = useSharedValue(joined || still ? 1 : 0.25);
  React.useEffect(() => {
    if (joined || still) {
      on.value = withTiming(1, { duration: 200 });
      return;
    }
    on.value = withDelay(i * 160, withRepeat(withSequence(withTiming(1, { duration: 240 }), withTiming(0.25, { duration: 420 }), withDelay(660, withTiming(0.25, { duration: 0 }))), -1));
  }, [i, joined, still, on]);
  const anim = useAnimatedStyle(() => ({ opacity: on.value }));
  return <Animated.View style={[styles.bead, { backgroundColor: joined ? c.gold : c.text }, anim]} />;
}

/** One command an agent ran: what it did in words, and the command itself. */
export function ActivityRow({ event, agent, last }: { event: ActivityEvent; agent?: ConnectedAgent | null; last?: boolean }) {
  const { c } = useTheme();
  const { says, icon, more, stopped } = didWhat(event);
  const when = since(event.ts);
  const who = agent === undefined ? null : (agent?.name ?? 'A disconnected agent');
  return (
    <View accessible accessibilityLabel={[who, says, more, `Command: ${event.tool}`, when].filter(Boolean).join('. ')} style={styles.row}>
      {who ? <AgentIcon name={who} size={30} /> : <Icon name={icon} size={21} color={stopped ? c.text2 : c.text} />}
      <View style={[styles.rowBody, !last && { borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth * 2 }]}>
        <View style={{ flex: 1 }}>
          <Txt v="name" soft={stopped}>
            {says}
          </Txt>
          {more ? (
            <Txt v="note" soft style={{ marginTop: 1 }}>
              {more}
            </Txt>
          ) : null}
        </View>
        <View style={{ flexShrink: 0, gap: 2 }}>
          <Txt v="code" soft numberOfLines={1} style={{ fontSize: 12, lineHeight: 16, textAlign: 'right' }}>
            {event.tool}
          </Txt>
          <Txt v="note" soft numberOfLines={1} style={{ textAlign: 'right' }}>
            {when}
          </Txt>
        </View>
      </View>
    </View>
  );
}

/** One stop on the way, joined to the next by a line. */
export function Stop({ label, when, done, live, small, last, children }: { label: string; when?: string | null; done?: boolean; live?: boolean; small?: boolean; last?: boolean; children?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={styles.stop}>
      <View style={styles.rail}>
        {done ? (
          <View style={[styles.dot, { backgroundColor: c.gold }]}>
            <Icon name="check" size={15} color={c.onGold} weight={3} />
          </View>
        ) : live ? (
          <View style={[styles.dot, { backgroundColor: c.agent.bg }]}>
            <Cursor height={13} width={6} color={c.agent.ink} />
          </View>
        ) : (
          <View style={[styles.stopBead, { backgroundColor: c.text2 }]} />
        )}
        {last ? null : <View style={[styles.stopLine, { backgroundColor: c.line }]} />}
      </View>
      <View style={{ flex: 1, paddingBottom: small ? 14 : 20, paddingTop: small ? 0 : 2 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Txt v={small ? 'body' : 'h3'} accessibilityLiveRegion={live ? 'polite' : undefined} style={{ flex: 1 }}>
            {label}
          </Txt>
          {when ? (
            <Txt v="note" soft style={{ paddingTop: 4, flexShrink: 0 }}>
              {when}
            </Txt>
          ) : null}
        </View>
        {children ? <View style={{ gap: 2, marginTop: 1 }}>{children}</View> : null}
      </View>
    </View>
  );
}

/** The real icons, scattered like cards on a table. */
export function IconScatter({ names, size = 54 }: { names: readonly string[]; size?: number }) {
  return (
    <View style={styles.scatter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {names.map((n, i) => (
        <AgentIcon key={n} name={n} provider={providerNamed(n)} size={size} style={{ transform: [{ rotate: `${[-7, 5, -4, 8, -6][i % 5]}deg` }, { translateY: i % 2 ? size * 0.16 : 0 }], marginLeft: i ? -size * 0.1 : 0 }} />
      ))}
    </View>
  );
}

/** A dashed line that joins the steps of a guide. */
export function StepLine({ height }: { height: number }) {
  const { c } = useTheme();
  return (
    <Svg width={2} height={height}>
      <Path d={`M1 0V${height}`} stroke={c.line} strokeWidth={2} strokeDasharray="3 5" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  app: { alignItems: 'center', justifyContent: 'center', backgroundColor: brand.gold },
  pair: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  wire: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, width: 84 },
  device: { alignItems: 'center', justifyContent: 'center' },
  bead: { width: 7, height: 7, borderRadius: 1 },
  joined: { position: 'absolute', width: 36, height: 36, borderRadius: 18, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingLeft: 18, minHeight: 58 },
  rowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingRight: 16, minHeight: 58 },
  stop: { flexDirection: 'row', gap: 14 },
  rail: { width: 28, alignItems: 'center' },
  dot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stopBead: { width: 9, height: 9, borderRadius: radius.s, marginVertical: 8 },
  stopLine: { flex: 1, width: 2, marginVertical: 3 },
  scatter: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderRadius: radius.l },
});
