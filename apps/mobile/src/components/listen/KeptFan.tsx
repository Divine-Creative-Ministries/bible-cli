/** How much of the Bible is on this phone: the fan, with a page for each book that grows as its chapters come. */
import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { cursorBox, cuts, fanPath, pages, R, wedge } from '@/lib/fan';
import { useTheme } from '@/theme/ThemeProvider';

const { hole } = cuts.full;

/** `books` is how many of each book's chapters are here, and `coming` how much of the ones on their way. */
export function KeptFan({ books, coming, moving, width }: { books: readonly number[]; coming?: ReadonlyMap<number, number>; moving?: boolean; width: number }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const glow = useSharedValue(0);
  useEffect(() => {
    if (moving && !still) glow.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }), -1, true);
    else {
      cancelAnimation(glow);
      glow.value = withTiming(0, { duration: 260 });
    }
    return () => cancelAnimation(glow);
  }, [moving, still, glow]);
  const lit = useAnimatedStyle(() => ({ opacity: 0.25 + glow.value * 0.45 }));
  const d = pages.full
    .map((page) => {
      const share = Math.min(1, ((books[page.book - 1] ?? 0) + (coming?.get(page.book) ?? 0)) / (byBookNum.get(page.book)?.chapters ?? 1));
      return share > 0 ? wedge(page, hole, hole + (R - hole) * Math.max(0.04, share)) : '';
    })
    .join('');
  const box = { width, height: width / 2, viewBox: '0 0 300 150' };
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width, height: width / 2 }}>
      <Svg {...box}>
        <Path fill={c.fan.dim} d={fanPath.full} />
        <Path fill={c.fan.ink} d={d} />
        <Rect fill={c.fan.cursor} {...cursorBox('full')} />
      </Svg>
      {coming?.size ? (
        // the pages that are coming light up from end to end
        <Animated.View style={[{ position: 'absolute' }, lit]}>
          <Svg {...box}>
            <Path fill={c.fan.ink} d={pages.full.filter((p) => coming.has(p.book)).map((p) => wedge(p, hole)).join('')} />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
}
