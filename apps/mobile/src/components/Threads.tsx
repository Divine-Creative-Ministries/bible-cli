/**
 * Cross-references as threads of light over the fan, from the page a verse is on
 * to every page it leads to. Slide a finger across them, or tap one, to pick it
 * out. Everything here reads from the night field it sits in.
 */
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { cursorBox, cuts, fanPath, pages, R, wedge } from '@/lib/fan';
import { haptic } from '@/lib/haptics';
import { frameFor, threadAt, threadBox, threadFoot, threadsPath, type Thread } from '@/lib/threads';
import { useTheme } from '@/theme/ThemeProvider';
import { motion } from '@/theme/tokens';

const AnimatedPath = Animated.createAnimatedComponent(Path);
/** As tall as it ever gets at this width: a set that spans the whole Bible. */
const tallest = (width: number) => (width * threadBox.height) / threadBox.width;

/** The strongest few stand forward and the rest fall back, so a hundred threads still have a shape. */
const LAYERS = [
  { share: 1, width: 0.9, opacity: 0.34 },
  { share: 0.4, width: 1.3, opacity: 0.62 },
  { share: 0.12, width: 2.1, opacity: 1 },
];
/** A few someone chose by hand all count the same. */
const EVEN = [{ share: 1, width: 1.8, opacity: 1 }];

function Layer({ threads, t, width, opacity, wait }: { threads: Thread[]; t: SharedValue<number>; width: number; opacity: number; wait: number }) {
  // the drawing needs only the circles
  const circles = useMemo(() => threads.map(({ cx, cy, r, from, sweep }) => ({ cx, cy, r, from, sweep })), [threads]);
  const props = useAnimatedProps(() => ({ d: threadsPath(circles, Math.min(1, Math.max(0, (t.value - wait) / (1 - wait)))) }));
  return <AnimatedPath animatedProps={props} fill="none" stroke="url(#glow)" strokeWidth={width} strokeOpacity={opacity} strokeLinecap="round" />;
}

export function Threads({ threads, even, book, width, on, onPick, label, value }: {
  /** strongest first */
  threads: Thread[];
  /** none stronger than another */
  even?: boolean;
  /** where they all start */
  book: number;
  width: number;
  /** the one picked out */
  on: number | null;
  onPick: (index: number | null) => void;
  /** read aloud, with `value` for the one picked out */
  label: string;
  value?: string;
}) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const { x, y, k, height } = useMemo(() => {
    const frame = frameFor(threads);
    // view box units in one point
    const unit = Math.max(frame.width / width, frame.height / tallest(width));
    return { x: R - (unit * width) / 2, y: frame.y, k: unit, height: frame.height / unit };
  }, [threads, width]);
  const viewBox = `${x} ${y} ${k * width} ${k * height}`;

  const t = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (still) return;
    t.value = 0;
    t.value = withTiming(1, { duration: motion.open * 1.5, easing: Easing.bezier(...motion.curve) });
  }, [threads, still, t]);

  const last = useRef<number | null>(null);
  useEffect(() => {
    last.current = on;
  }, [on]);
  const find = useCallback((px: number, py: number) => threadAt(threads, px * k + x, py * k + y, 26 * k), [threads, k, x, y]);
  const move = useCallback(
    (px: number, py: number) => {
      const i = find(px, py);
      if (i === null || i === last.current) return;
      last.current = i;
      haptic.tick();
      onPick(i);
    },
    [find, onPick],
  );
  const slide = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-6, 6],
    failOffsetY: [-14, 14],
    onUpdate: (e) => move(e.x, e.y),
  });
  const tap = useTapGesture({
    runOnJS: true,
    maxDistance: 10,
    onActivate: (e) => {
      const i = find(e.x, e.y);
      haptic.pick();
      // tapping the one that's lit, or an empty spot, puts it back
      onPick(i === last.current ? null : i);
    },
  });
  const touch = useSimultaneousGestures(slide, tap);

  // a chapter's worth is drawn finer
  const fine = threads.length > 80 ? 0.7 : 1;
  const layers = useMemo(() => (even ? EVEN : LAYERS).map((l) => ({ ...l, threads: threads.slice(0, Math.ceil(threads.length * l.share)) })).map((l, i, all) => ({ ...l, threads: l.threads.slice(all[i + 1]?.threads.length ?? 0) })), [threads, even]);
  const { hole } = cuts.full;
  const reached = useMemo(() => {
    const books = new Set(threads.map((th) => th.book));
    return pages.full.filter((p) => books.has(p.book)).map((p) => wedge(p, hole)).join('');
  }, [threads, hole]);
  const page = (b: number, extra = 0) => {
    const p = pages.full[b - 1]!;
    return wedge({ angle: p.angle, wide: p.wide * 1.35 }, hole - 4, R + extra);
  };
  const picked = on === null ? undefined : threads[on];
  const foot = picked && threadFoot(picked);
  const step = (by: number) => {
    if (!threads.length) return;
    onPick(on === null ? (by > 0 ? 0 : threads.length - 1) : (on + by + threads.length) % threads.length);
  };
  return (
    <GestureDetector gesture={touch}>
      <View
        style={{ width, height }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityHint="Swipe up or down to go through them"
        accessibilityValue={value ? { text: value } : undefined}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      >
        <Svg width={width} height={height} viewBox={viewBox} style={{ opacity: picked ? 0.36 : 1 }}>
          <Defs>
            {/* bright where they leave the page, thinning out like smoke at the top */}
            <LinearGradient id="glow" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={R} y2={y}>
              <Stop offset="0" stopColor={c.fan.ink} />
              <Stop offset="0.45" stopColor={c.fan.ink} stopOpacity="0.85" />
              <Stop offset="1" stopColor={c.fan.cursor} stopOpacity="0.5" />
            </LinearGradient>
          </Defs>
          {layers.map((l, i) => (l.threads.length ? <Layer key={i} threads={l.threads} t={t} width={l.width * k * fine} opacity={l.opacity} wait={0.3 - i * 0.15} /> : null))}
        </Svg>
        <Svg width={width} height={height} viewBox={viewBox} style={StyleSheet.absoluteFill}>
          <Path fill={c.fan.dim} d={fanPath.full} />
          <Path fill={c.fan.ink} opacity={picked ? 0.4 : 1} d={reached} />
          <Rect fill={c.fan.cursor} opacity={0.45} {...cursorBox('full')} />
          {picked && foot ? (
            <>
              <Path fill="none" stroke={c.fan.ink} strokeWidth={2.4 * k} strokeLinecap="round" d={threadsPath([picked], 1)} />
              <Path fill={c.fan.ink} d={page(picked.book, 3)} />
              <Circle cx={foot.x} cy={foot.y} r={4.2 * k} fill={c.fan.ink} />
            </>
          ) : null}
          {/* where you are */}
          <Path fill={c.fan.cursor} d={page(book, 6)} />
        </Svg>
      </View>
    </GestureDetector>
  );
}
