/**
 * The Open Light mark and everything the app does with it: the logo, the fan
 * that opens, the fan as a chart (one page per book) and the fan as a dial.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';
import { scheduleOnUI } from 'react-native-worklets';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { angleOf, atRest, between, bookIn, chosenIn, cursorBox, cursorIn, cuts, DIAL_PAD, dialReach, fanPath, litReach, openingPath, outAt, pages, pagesIn, R, spread, wedge, type Cut, type Spread } from '@/lib/fan';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, motion } from '@/theme/tokens';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const ease = Easing.bezier(...motion.curve);

/** The mark. Under 96 pt wide it uses the ten-ray cut, as the brand asks. */
export function Mark({ width, ink, cursor, cut = width < 96 ? 'small' : 'full', style }: { width: number; ink?: string; cursor?: string; cut?: Cut; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <Svg width={width} height={width / 2} viewBox="0 0 300 150" style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path fill={ink ?? c.fan.ink} d={fanPath[cut]} />
      <Rect fill={cursor ?? c.fan.cursor} {...cursorBox(cut)} />
    </Svg>
  );
}

/** The text cursor. It blinks only while something is waiting or working, and holds still with Reduce Motion on. */
export function Cursor({ height = 18, width = Math.max(3, height * 0.42), color, blink = true, style }: { height?: number; width?: number; color?: string; blink?: boolean; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const on = useSharedValue(1);
  useEffect(() => {
    if (!blink || still) {
      on.value = 1;
      return;
    }
    on.value = withRepeat(withSequence(withDelay(575, withTiming(0, { duration: 0 })), withDelay(575, withTiming(1, { duration: 0 }))), -1);
  }, [blink, still, on]);
  const anim = useAnimatedStyle(() => ({ opacity: on.value }));
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no" style={[{ width, height, backgroundColor: color ?? c.cursor }, anim, style]} />;
}

/** The mark that opens page by page from behind the cursor. */
export function OpeningFan({ width, ink, cursor, delay = 0, duration = motion.open, blink, onOpen, style }: { width: number; ink?: string; cursor?: string; delay?: number; duration?: number; blink?: boolean; onOpen?: () => void; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const cut: Cut = width < 96 ? 'small' : 'full';
  const t = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (!still) t.value = withDelay(delay, withTiming(1, { duration, easing: Easing.linear }));
    const done = setTimeout(() => onOpen?.(), still ? 0 : delay + duration);
    return () => clearTimeout(done);
    // plays once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const props = useAnimatedProps(() => ({ d: openingPath(t.value, cut) }));
  const box = cursorBox(cut);
  const k = width / (2 * R);
  return (
    <View style={[{ width, height: width / 2 }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={width / 2} viewBox="0 0 300 150">
        <AnimatedPath fill={ink ?? c.fan.ink} animatedProps={props} />
      </Svg>
      <Cursor blink={!!blink} color={cursor ?? c.fan.cursor} width={box.width * k} height={box.height * k} style={{ position: 'absolute', left: box.x * k, top: 0 }} />
    </View>
  );
}

/** How long a thumb rests on a page before the pages around it open, and how far it can waver meanwhile. */
const HOLD = 350;
const WAVER = 5;

/** The fan's pages opening around the one you hold, and closing again when you let go. */
export interface Opening {
  from: SharedValue<Spread>;
  to: SharedValue<Spread>;
  t: SharedValue<number>;
  /** the chosen book, or 0. Here so that every part of the fan changes on the same frame. */
  on: SharedValue<number>;
  /** the book it's open around, or null */
  around: number | null;
  open: (book: number | null) => void;
}
export function useOpening(book: number | null): Opening {
  const still = useReducedMotion();
  const on = useSharedValue(book ?? 0);
  useLayoutEffect(() => {
    on.value = book ?? 0;
  }, [book, on]);
  const from = useSharedValue(atRest);
  const to = useSharedValue(atRest);
  const t = useSharedValue(1);
  const [around, setAround] = useState<number | null>(null);
  const open = useCallback(
    (book: number | null) => {
      setAround(book);
      const next = book ? spread(book) : atRest;
      scheduleOnUI(() => {
        'worklet';
        // from wherever the pages are now, which can be part way
        from.value = between(from.value, to.value, t.value);
        to.value = next;
        t.value = still ? 1 : 0;
        if (!still) t.value = withTiming(1, { duration: motion.base, easing: ease });
      });
    },
    [from, still, t, to],
  );
  return { from, to, t, on, around, open };
}

/**
 * One finger across the fan: calls back with each new book, and the phone clicks
 * once per book, firmer when you cross from one Testament to the other. Rest on a
 * page and the ones around it open, so the next few books are easy to tell apart.
 */
export function useFanTouch({ width, pad = 0, onBook, onOut, onEnd, grab, opening }: { width: number; pad?: number; onBook: (book: number) => void; /** how far out along the open pages the thumb is: 0 at the hole and 1 at the rim */ onOut?: (out: number) => void; onEnd?: () => void; grab: 'always' | 'sideways' | 'choose'; opening?: Opening }) {
  const last = useRef(0);
  /** the pages as they stand, and how far round they've moved from under the thumb */
  const held = useRef<{ pages: Spread; book: number; turn: number }>(null);
  const rest = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> }>(null);
  /** which of the fan's gestures has the thumb. The ones that lost it finish too, and mustn't let go of the pages. */
  const by = useRef('');
  const scale = (2 * (R + pad)) / width;
  const always = grab === 'always';
  // choosing changes the page, so a thumb that lands here on its way to scrolling must not do it
  const choose = grab === 'choose';
  const spreads = opening?.open;
  const move = useCallback(
    (x: number, y: number, /** which book that place means, when it isn't simply the nearest */ meant?: (book: number) => number) => {
      const under = bookIn(held.current?.pages ?? atRest, angleOf(x * scale - pad, y * scale - pad) + (held.current?.turn ?? 0));
      if (held.current) onOut?.(outAt(x * scale - pad, y * scale - pad));
      const book = meant ? meant(under) : under;
      if (book === last.current) return;
      if (last.current) (book > 39 !== last.current > 39 ? haptic.testament : haptic.tick)();
      else if (choose) haptic.tick();
      last.current = book;
      onBook(book);
    },
    [choose, onBook, onOut, pad, scale],
  );
  const openHere = (x: number, y: number) => {
    const book = last.current;
    // the pages open around it already have room
    if (!book || !spreads || (held.current && Math.abs(held.current.book - book) < 3)) return;
    const next = spread(book);
    held.current = { pages: next, book, turn: next.angle[book - 1]! - angleOf(x * scale - pad, y * scale - pad) };
    haptic.open();
    spreads(book);
    onOut?.(outAt(x * scale - pad, y * scale - pad));
  };
  const wait = (x: number, y: number) => {
    if (!spreads || (rest.current && Math.hypot(x - rest.current.x, y - rest.current.y) < WAVER)) return;
    clearTimeout(rest.current?.timer);
    rest.current = { x, y, timer: setTimeout(() => openHere(x, y), HOLD) };
  };
  const slide = (x: number, y: number) => {
    move(x, y);
    wait(x, y);
  };
  const take = (gesture: string) => {
    by.current = gesture;
  };
  const letGo = (gesture: string) => {
    if (by.current !== gesture) return;
    by.current = '';
    clearTimeout(rest.current?.timer);
    rest.current = null;
    if (held.current) spreads?.(null);
    held.current = null;
  };
  useEffect(() => () => clearTimeout(rest.current?.timer), []);
  // the Worklets compiler reads this object as written, so no spreads in it
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: always ? 0 : undefined,
    activeOffsetX: always ? undefined : [-6, 6],
    failOffsetY: always ? undefined : [-12, 12],
    onBegin: (e) => {
      last.current = 0;
      if (choose) return;
      take('slide');
      move(e.x, e.y);
      if (always) haptic.tick();
      wait(e.x, e.y);
    },
    onActivate: () => take('slide'),
    onUpdate: (e) => slide(e.x, e.y),
    onFinalize: () => {
      letGo('slide');
      onEnd?.();
    },
  });
  return { pan, move, slide, openHere, take, letGo };
}

interface ChartLook {
  values: readonly number[];
  /** the number that fills a whole page; the largest value when left out */
  max?: number;
  width: number;
  /** the book under the finger, drawn in the cursor color */
  on?: number | null;
  ink?: string;
  dim?: string;
  cursor?: string;
}

const whole = pages.full.map(() => R);

function ChartPages({ values, max, width, on, ink, dim, cursor, opening }: ChartLook & { opening?: Opening }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const lit = useMemo(() => litReach(values, max), [values, max]);
  // light grows out from the middle whenever the numbers change
  const grow = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (still) return;
    grow.value = 0;
    grow.value = withTiming(1, { duration: motion.open * 0.7, easing: ease });
  }, [lit, still, grow]);
  const anim = useAnimatedStyle(() => ({ opacity: Math.min(1, grow.value * 2), transform: [{ scale: 0.3 + 0.7 * grow.value }] }));
  const height = width / 2;
  return (
    <>
      <Svg width={width} height={height} viewBox="0 0 300 150">
        <Moving fill={dim ?? c.fan.dim} opening={opening} d={(now) => { 'worklet'; return pagesIn(now, whole); }} />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: '50% 100%' }, anim]}>
        <Svg width={width} height={height} viewBox="0 0 300 150">
          <Moving fill={ink ?? c.fan.ink} opening={opening} d={(now) => { 'worklet'; return pagesIn(now, lit); }} />
        </Svg>
      </Animated.View>
      <Svg width={width} height={height} viewBox="0 0 300 150" style={StyleSheet.absoluteFill}>
        <Moving fill={cursor ?? c.fan.cursor} opening={opening} on={on} d={(now, book) => { 'worklet'; return chosenIn(now, book); }} />
        <Moving fill={cursor ?? c.fan.cursor} opacity={on ? 0.45 : 1} opening={opening} d={(now) => { 'worklet'; return cursorIn(now, cuts.full.cursor); }} />
      </Svg>
    </>
  );
}

/** Part of a fan, drawn from where its pages are: on every frame while they open or close, or once when they never do. */
export function Moving({ opening, on, d, ...look }: { opening?: Opening; on?: number | null; d: (now: Spread, on: number) => string; fill: string; opacity?: number }) {
  return opening ? <MovingPath opening={opening} d={d} {...look} /> : <Path d={d(atRest, on ?? 0)} {...look} />;
}
function MovingPath({ opening: { from, to, t, on }, d, ...look }: { opening: Opening; d: (now: Spread, on: number) => string; fill: string; opacity?: number }) {
  const props = useAnimatedProps(() => ({ d: d(between(from.value, to.value, t.value), on.value) }));
  return <AnimatedPath {...look} animatedProps={props} />;
}

/** A fan that carries a number for every book. The longer the lit page, the bigger the number. */
export function FanChart({ label, onBook, onEnd, ...look }: ChartLook & { label: string; onBook?: (book: number) => void; onEnd?: () => void }) {
  const { width } = look;
  const { pan } = useFanTouch({ width, onBook: onBook ?? (() => undefined), onEnd, grab: 'sideways' });
  const chart = (
    <View style={{ width, height: width / 2 }} accessible accessibilityRole="image" accessibilityLabel={label}>
      <ChartPages {...look} />
    </View>
  );
  return onBook ? <GestureDetector gesture={pan}>{chart}</GestureDetector> : chart;
}

/** How many books away a lit one can be and still be the one you tapped. A page is about 2 mm wide. */
const REACH = 2;

/**
 * The same chart, for choosing a book. Slide along it and it stays on the book you
 * leave it on, whether or not that one has anything. A tap can't be that exact, so
 * it takes a lit book when there's one close by.
 */
export function FanPicker({ book, onBook, label, said, ...look }: Omit<ChartLook, 'on'> & { book: number | null; onBook: (book: number) => void; label: string; /** what's chosen, for VoiceOver */ said: string }) {
  const { width, values } = look;
  const nearLit = useCallback(
    (at: number) => {
      for (let by = 0; by <= REACH; by++) for (const b of [at - by, at + by]) if (values[b - 1]) return b;
      return at;
    },
    [values],
  );
  const opening = useOpening(book);
  const { pan, move, slide, openHere, take, letGo } = useFanTouch({ width, onBook, grab: 'choose', opening });
  // the fan curves down to its ends, so sliding along it there goes up and down. Anywhere else, that's scrolling.
  const end = width * 0.08;
  const first = usePanGesture({ runOnJS: true, hitSlop: { left: 0, width: end }, activeOffsetY: [-6, 6], onActivate: () => take('first'), onUpdate: (e) => slide(e.x, e.y), onFinalize: () => letGo('first') });
  const last = usePanGesture({ runOnJS: true, hitSlop: { right: 0, width: end }, activeOffsetY: [-6, 6], onActivate: () => take('last'), onUpdate: (e) => slide(e.x, e.y), onFinalize: () => letGo('last') });
  // a thumb that stays put isn't scrolling, so the pages can open right where it is
  const hold = usePanGesture({
    runOnJS: true,
    activateAfterLongPress: HOLD,
    onActivate: (e) => {
      take('hold');
      move(e.x, e.y);
      openHere(e.x, e.y);
    },
    onUpdate: (e) => slide(e.x, e.y),
    onFinalize: () => letGo('hold'),
  });
  const tap = useTapGesture({ runOnJS: true, maxDistance: 8, onActivate: (e) => move(e.x, e.y, nearLit) });
  const touch = useCompetingGestures(pan, first, last, hold, tap);
  const step = (by: 1 | -1) => {
    for (let b = (book ?? (by === 1 ? 0 : 67)) + by; b >= 1 && b <= 66; b += by) if (values[b - 1]) return onBook(b);
  };
  return (
    <GestureDetector gesture={touch}>
      <View
        style={{ width, height: width / 2 }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityHint="Swipe up or down to see one book"
        accessibilityValue={{ text: said }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      >
        <ChartPages {...look} on={book} opening={opening} />
      </View>
    </GestureDetector>
  );
}

/** The fan standing still and small, with the books something is about lit: for a card in a list. The card says their names. */
export function FanStill({ books, width }: { books: readonly number[]; width: number }) {
  const { c } = useTheme();
  // a lone page would be a hair at this size, so lit ones are drawn wider
  const lit = useMemo(() => pages.full.filter((p) => books[p.book - 1]).map((p) => wedge({ angle: p.angle, wide: p.wide * 2 }, cuts.full.hole)).join(''), [books]);
  return (
    <Svg width={width} height={width / 2} viewBox="0 0 300 150" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path fill={c.fan.dim} d={fanPath.full} />
      <Path fill={c.fan.ink} d={lit} />
      <Rect fill={c.fan.cursor} {...cursorBox('full')} />
    </Svg>
  );
}

/** The way around the Bible: one page per book. Slide a thumb across it, hold a page to open the ones around it, or swipe up and down with VoiceOver. */
export function FanDial({ book, onBook, width }: { book: number; onBook: (book: number) => void; width: number }) {
  const { c } = useTheme();
  const opening = useOpening(book);
  const { pan } = useFanTouch({ width, pad: DIAL_PAD, onBook, grab: 'always', opening });
  const height = width / 2;
  const name = byBookNum.get(book)?.name ?? '';
  const step = (by: number) => onBook(Math.min(66, Math.max(1, book + by)));
  return (
    <GestureDetector gesture={pan}>
      <View
        style={{ width, height }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Book"
        accessibilityHint="Swipe up or down to change the book"
        accessibilityValue={{ text: `${name}, book ${book} of 66` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      >
        <Svg width={width} height={height} viewBox={`${-DIAL_PAD} ${-DIAL_PAD} ${2 * (R + DIAL_PAD)} ${R + DIAL_PAD}`}>
          <Moving fill={c.fan.ink} opening={opening} d={(now, on) => { 'worklet'; return pagesIn(now, dialReach(on)) + cursorIn(now, 3.5); }} />
          <Moving fill={c.fan.cursor} opening={opening} d={(now, on) => { 'worklet'; return chosenIn(now, on); }} />
        </Svg>
        <PageNames opening={opening} width={width} />
      </View>
    </GestureDetector>
  );
}

/** The books' names along the open pages, like the titles on a row of spines. */
function PageNames({ opening: { around, on, t }, width }: { opening: Opening; width: number }) {
  const still = useReducedMotion();
  // the names wait for the pages to stop, and stay on them while they close
  const [last, setLast] = useState(around);
  if (around && around !== last) setLast(around);
  const shown = useAnimatedStyle(() => ({ opacity: around ? Math.max(0, t.value * 8 - 7) : still ? 0 : Math.max(0, 1 - t.value * 3) }));
  const { angle } = useMemo(() => (last ? spread(last) : atRest), [last]);
  if (!last) return null;
  const k = width / (2 * (R + DIAL_PAD));
  const [near, far] = [(cuts.full.hole + 4) * k, (R - 5) * k];
  const tall = 18 * k;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, shown]}>
      {pages.full.slice(Math.max(0, last - 4), last + 3).map((p) => {
        const a = angle[p.book - 1]!;
        // every name reads from left to right, so it runs in on the left side and out on the right
        const inward = a > Math.PI / 2;
        return (
          <View
            key={p.book}
            style={{
              position: 'absolute',
              left: width / 2 + (inward ? -far : near),
              top: width / 2 - tall / 2,
              width: far - near,
              height: tall,
              justifyContent: 'center',
              transformOrigin: [inward ? far : -near, tall / 2, 0],
              transform: [{ rotate: `${inward ? Math.PI - a : -a}rad` }],
            }}
          >
            <PageName book={p.book} on={on} style={{ fontSize: 10 * k, lineHeight: tall, textAlign: inward ? 'left' : 'right' }} />
          </View>
        );
      })}
    </Animated.View>
  );
}

function PageName({ book, on, style }: { book: number; on: SharedValue<number>; style: TextStyle }) {
  const { c } = useTheme();
  const [ink, bg] = [c.fan.ink, c.bg];
  const color = useAnimatedStyle(() => ({ color: on.value === book ? ink : bg }));
  return (
    <Animated.Text numberOfLines={1} allowFontScaling={false} style={[{ fontFamily: fonts.bodyBold }, style, color]}>
      {byBookNum.get(book)?.name}
    </Animated.Text>
  );
}

/** The hole's radius as a share of the fan's width, for setting things inside the arch. */
export const ARCH = cuts.full.hole / (2 * R);
