import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { router } from 'expo-router';
import { IN_FRONT, kindsShown, type ColorLegendEntry, type HighlightKey } from '@bible-cli/api-schema';
import { useLegend } from '@/components/HighlightColors';
import { HueFan } from '@/components/HueDial';
import { HighlightDot } from '@/components/marks';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Button, CloseButton, pageWidth, Press, useBottomPad, useModalTop } from '@/components/ui';
import { changeKind, kindsUsed, moveKind, putAway } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { useRevision } from '@/lib/store';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, motion, radius, TOUCH } from '@/theme/tokens';

/** Your kinds of highlights: what each is called and in what order they come. Agents receive them with your highlights. */
export default function Legend() {
  const paddingBottom = useBottomPad(36);
  const paddingTop = useModalTop();
  const { c } = useTheme();
  const legend = useLegend();
  const used = useUsed();
  const saved = kindsShown(legend);
  /** the order while one is on its way to another place */
  const [moved, setMoved] = useState<HighlightKey[] | null>(null);
  const shown = moved ? moved.flatMap((k) => saved.find((l) => l.key === k) ?? []) : saved;
  const order = saved.map((l) => l.key).join();
  // once it's saved that way there's nothing to hold on to
  useEffect(() => setMoved(null), [order]);
  /** the one being dragged, and how far. Once it's let go it's in its new place, and has only the last little way to go */
  const [drag, setDrag] = useState<{ key: HighlightKey; by: number; dropped?: true } | null>(null);
  useEffect(() => {
    if (!drag?.dropped) return;
    const next = requestAnimationFrame(() => setDrag(null));
    return () => cancelAnimationFrame(next);
  }, [drag]);
  const put = (key: HighlightKey, to: number) => {
    const rest = shown.map((l) => l.key).filter((k) => k !== key);
    const at = Math.min(rest.length, Math.max(0, to));
    if (shown[at]?.key === key) return;
    setMoved([...rest.slice(0, at), key, ...rest.slice(at)]);
    void moveKind(key, at);
  };
  const drop = (key: HighlightKey, at: number) => {
    const by = drag?.by ?? 0;
    const rows = Math.round(by / ROW);
    setDrag({ key, by: by - rows * ROW, dropped: true });
    if (rows) put(key, at + rows);
  };
  // the others make room for it on the way
  const held = drag && !drag.dropped ? shown.findIndex((l) => l.key === drag.key) : -1;
  const over = held + Math.round((drag?.by ?? 0) / ROW);
  const stands = (l: ColorLegendEntry, i: number) => (l.key === drag?.key ? drag.by : held < 0 ? 0 : i > held && i <= over ? -ROW : i < held && i >= over ? ROW : 0);
  const away = putAway(legend, used);
  return (
    <ScrollView scrollEnabled={!drag} contentInsetAdjustmentBehavior="never" style={{ backgroundColor: c.raised }} contentContainerStyle={[pageWidth, { paddingTop, paddingBottom }]}>
      <NavButtons sheet />
      <View style={styles.head}>
        <Txt v="h1" heading style={{ flex: 1 }}>
          Your highlights
        </Txt>
        <CloseButton />
      </View>
      <Txt soft style={{ paddingHorizontal: 24, marginTop: 4, marginBottom: 14 }}>
        The first five are on the front when you mark something. Agents you connect know them all by name.
      </Txt>
      <View style={{ paddingHorizontal: 16 }}>
        {shown.map((l, i) => (
          <React.Fragment key={l.key}>
            {i === IN_FRONT ? <View style={[styles.fold, { backgroundColor: c.line }]} /> : null}
            <Kind
              kind={l}
              at={i}
              of={shown.length}
              by={stands(l, i)}
              quick={!!drag?.dropped || l.key === drag?.key}
              held={l.key === drag?.key}
              onMove={(to) => put(l.key, to)}
              onDrag={(by) => setDrag({ key: l.key, by })}
              onDrop={() => drop(l.key, i)}
            />
          </React.Fragment>
        ))}
        <Press accessibilityLabel="New highlight" onPress={() => router.push('/kind')} style={styles.row}>
          <View style={styles.open}>
            <View style={styles.fan}>
              <HueFan width={36} />
            </View>
            <Txt v="name" maxFontSizeMultiplier={cap.title}>
              New highlight
            </Txt>
          </View>
        </Press>
      </View>
      {away.length ? (
        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <Txt v="name" soft heading style={{ paddingHorizontal: 8, paddingBottom: 4 }}>
            Put away
          </Txt>
          {away.map((l) => (
            <View key={l.key} style={[styles.row, { paddingRight: 8 }]}>
              <View style={styles.open}>
                <View style={{ opacity: 0.6 }}>
                  <HighlightDot notch kind={l} size={36} />
                </View>
                <View style={{ flex: 1 }}>
                  <Txt v="name" numberOfLines={1} maxFontSizeMultiplier={cap.title}>
                    {l.label}
                  </Txt>
                  {used.get(l.key) ? (
                    <Txt v="note" soft numberOfLines={1} maxFontSizeMultiplier={cap.title}>
                      Still on {used.get(l.key)} {used.get(l.key) === 1 ? 'highlight' : 'highlights'}
                    </Txt>
                  ) : null}
                </View>
              </View>
              <Button small variant="secondary" title="Bring back" label={`Bring back ${l.label}`} onPress={() => (haptic.pick(), void changeKind(l.key, { hidden: false }))} />
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

/** How many things each is on. */
export function useUsed(): ReadonlyMap<HighlightKey, number> {
  const revs = [useRevision('highlights'), useRevision('research'), useRevision('legend')].join();
  const [used, setUsed] = useState<ReadonlyMap<HighlightKey, number>>(new Map());
  useEffect(() => {
    let live = true;
    void kindsUsed().then((m) => live && setUsed(m));
    return () => {
      live = false;
    };
  }, [revs]);
  return used;
}

/** One of them. Tap it to change it, or drag it by its handle to another place. */
function Kind({ kind, at, of, by, quick, held, onMove, onDrag, onDrop }: { kind: ColorLegendEntry; at: number; of: number; /** how far from its place it stands while something is dragged */ by: number; quick: boolean; held: boolean; onMove: (to: number) => void; onDrag: (by: number) => void; onDrop: () => void }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const rows = useRef(0);
  const drag = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onActivate: () => {
      rows.current = 0;
      haptic.open();
      onDrag(0);
    },
    onUpdate: (e) => {
      const to = Math.min((of - 1 - at) * ROW, Math.max(-at * ROW, e.translationY));
      if (Math.round(to / ROW) !== rows.current) haptic.tick();
      rows.current = Math.round(to / ROW);
      onDrag(to);
    },
    onFinalize: onDrop,
  });
  return (
    <Animated.View
      style={[
        styles.row,
        held && [styles.held, { backgroundColor: c.card, boxShadow: `0px 6px 20px ${c.shadow}` }],
        { transform: [{ translateY: by }], transitionProperty: 'transform', transitionDuration: quick || still ? 0 : motion.quick },
      ]}
    >
      <Press
        accessibilityLabel={`${kind.label}${at < IN_FRONT ? ', on the front' : ''}`}
        accessibilityHint="Changes its name or color"
        accessibilityActions={[...(at ? [{ name: 'up', label: 'Move up' }] : []), ...(at < of - 1 ? [{ name: 'down', label: 'Move down' }] : [])]}
        onAccessibilityAction={(e) => onMove(at + (e.nativeEvent.actionName === 'up' ? -1 : 1))}
        onPress={() => router.push({ pathname: '/kind', params: { key: kind.key } })}
        style={styles.open}
      >
        <HighlightDot notch kind={kind} size={36} />
        <Txt v="name" numberOfLines={1} maxFontSizeMultiplier={cap.title} style={{ flex: 1 }}>
          {kind.label}
        </Txt>
      </Press>
      <GestureDetector gesture={drag}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.grip}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={[styles.bar, { backgroundColor: c.text2 }]} />
          ))}
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

const ROW = 60;
const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 24, paddingRight: 14 },
  row: { flexDirection: 'row', alignItems: 'center', height: ROW, borderRadius: radius.m },
  held: { zIndex: 2 },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, height: ROW, paddingHorizontal: 8 },
  fan: { width: 36, alignItems: 'center' },
  grip: { width: TOUCH + 4, height: ROW, alignItems: 'center', justifyContent: 'center', gap: 3.5 },
  bar: { width: 17, height: 2, borderRadius: 1 },
  fold: { height: StyleSheet.hairlineWidth * 2, marginVertical: 8, marginHorizontal: 8 },
});
