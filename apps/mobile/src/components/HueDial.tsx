/**
 * The fan as a color wheel. It's the dial you choose a book on, with a color on
 * every page: slide a thumb across it, and rest on a page to open the ones
 * around it into their shades, lighter at the rim and deeper toward the middle.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedProps, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { colorOn, hueName, PLAIN, shadeAt, SHADES, smallWheel, type Hue } from '@bible-cli/open-light/hues';
import { between, chosenIn, cursorIn, DIAL_PAD, hueIn, openPages, pages, R, shadeIn, shadesShow, type Spread } from '@/lib/fan';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { useFanTouch, useOpening } from './brand';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const colorAt = (page: number, shade = PLAIN) => colorOn('swatch', { page, shade });
const shades = Array.from({ length: SHADES }, (_, i) => i);

export function HueDial({ hue, onHue, width }: { hue: Hue; onHue: (hue: Hue) => void; width: number }) {
  const { c } = useTheme();
  const opening = useOpening(hue.page);
  const { from, to, t, on, around } = opening;
  const now = useDerivedValue(() => between(from.value, to.value, t.value));
  /** the last one said, which can be ahead of what's drawn */
  const said = useRef(hue);
  useEffect(() => {
    said.current = hue;
  }, [hue]);
  /** the shade under the thumb, while the pages are open */
  const held = useRef<number | null>(null);
  const say = useCallback(
    (next: Hue) => {
      if (next.page === said.current.page && next.shade === said.current.shade) return;
      said.current = next;
      onHue(next);
    },
    [onHue],
  );
  const onBook = useCallback((page: number) => say({ page, shade: held.current ?? PLAIN }), [say]);
  const onOut = useCallback(
    (out: number) => {
      const shade = shadeAt(out);
      if (held.current !== null && held.current !== shade) haptic.tick();
      held.current = shade;
      say({ page: said.current.page, shade });
    },
    [say],
  );
  const onEnd = useCallback(() => {
    held.current = null;
  }, []);
  const { pan } = useFanTouch({ width, pad: DIAL_PAD, onBook, onOut, onEnd, grab: 'always', opening });

  // the shades stay on the pages that had them until those have closed
  const [last, setLast] = useState(around);
  if (around && around !== last) setLast(around);
  const open = useMemo(() => (last ? openPages(last) : []), [last]);
  const act = (name: string) => {
    if (name === 'increment' || name === 'decrement') say({ page: Math.min(66, Math.max(1, hue.page + (name === 'increment' ? 1 : -1))), shade: hue.shade });
    else say({ page: hue.page, shade: Math.min(SHADES - 1, Math.max(0, hue.shade + (name === 'deeper' ? 1 : -1))) });
  };
  return (
    <GestureDetector gesture={pan}>
      <View
        style={{ width, height: width / 2 }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Color"
        accessibilityHint="Swipe up or down to change the color"
        accessibilityValue={{ text: hueName(hue) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'lighter', label: 'Lighter' }, { name: 'deeper', label: 'Deeper' }]}
        onAccessibilityAction={(e) => act(e.nativeEvent.actionName)}
      >
        <Svg width={width} height={width / 2} viewBox={`${-DIAL_PAD} ${-DIAL_PAD} ${2 * (R + DIAL_PAD)} ${R + DIAL_PAD}`}>
          {pages.full.map(({ book }) => (
            <Page key={book} page={book} now={now} on={on} />
          ))}
          <Chosen now={now} on={on} fill={colorAt(hue.page, hue.shade)} />
          {open.flatMap((page) => shades.map((shade) => <Shade key={`${page} ${shade}`} page={page} shade={shade} now={now} on={on} />))}
          {open.length ? <Held shade={hue.shade} now={now} on={on} stroke={c.text} /> : null}
          <Between now={now} fill={c.text} />
        </Svg>
      </View>
    </GestureDetector>
  );
}

interface Drawn {
  now: SharedValue<Spread>;
  /** the page that's chosen */
  on: SharedValue<number>;
}
const Page = memo(function Page({ page, now, on }: Drawn & { page: number }) {
  const props = useAnimatedProps(() => ({ d: page === on.value ? '' : hueIn(now.value, page, on.value) }));
  return <AnimatedPath fill={colorAt(page)} animatedProps={props} />;
});
function Chosen({ now, on, fill }: Drawn & { fill: string }) {
  const props = useAnimatedProps(() => ({ d: chosenIn(now.value, on.value) }));
  return <AnimatedPath fill={fill} animatedProps={props} />;
}
const Shade = memo(function Shade({ page, shade, now, on }: Drawn & { page: number; shade: number }) {
  const props = useAnimatedProps(() => {
    const opacity = shadesShow(now.value, page);
    return { d: opacity ? shadeIn(now.value, page, on.value, shade, SHADES) : '', opacity };
  });
  return <AnimatedPath fill={colorAt(page, shade)} animatedProps={props} />;
});
/** A line around the shade you're on. */
function Held({ shade, now, on, stroke }: Drawn & { shade: number; stroke: string }) {
  const props = useAnimatedProps(() => ({ d: on.value ? shadeIn(now.value, on.value, on.value, shade, SHADES) : '', opacity: on.value ? shadesShow(now.value, on.value) : 0 }));
  return <AnimatedPath fill="none" stroke={stroke} strokeWidth={2.6} strokeLinejoin="round" animatedProps={props} />;
}
function Between({ now, fill }: { now: SharedValue<Spread>; fill: string }) {
  const props = useAnimatedProps(() => ({ d: cursorIn(now.value, 3.5) }));
  return <AnimatedPath fill={fill} animatedProps={props} />;
}

/** The wheel standing still and small: the way to a new color, or to all of yours. */
export function HueFan({ width }: { width: number }) {
  return (
    <Svg width={width} height={width / 2} viewBox="0 0 300 150" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {smallWheel.map((p) => (
        <Path key={p.d} d={p.d} fill={p.fill} />
      ))}
    </Svg>
  );
}
