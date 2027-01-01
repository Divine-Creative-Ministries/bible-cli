/** A recording to look at: how loud it was, from start to end. */
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const BAR = 3;
const GAP = 3;

/** `levels` are 0 to 9. `at` is how much of it is lit, 0 to 1. */
export function Shape({ levels, at = 1, height, lit, dim }: { levels: readonly number[]; at?: number; height: number; lit: string; dim: string }) {
  const [width, setWidth] = useState(0);
  const count = Math.max(1, Math.floor((width + GAP) / (BAR + GAP)));
  const bars = useMemo(() => {
    // stretched or squeezed to the room there is
    const some = Array.from({ length: count }, (_, i) => levels[Math.min(levels.length - 1, Math.floor((i * levels.length) / count))] ?? 0);
    return some.map((l, i) => {
      const tall = Math.max(0.1, (l / 9) * (height - BAR));
      return `M${i * (BAR + GAP) + BAR / 2} ${((height - tall) / 2).toFixed(1)}v${tall.toFixed(1)}`;
    });
  }, [levels, count, height]);
  const upTo = Math.round(at * count);
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height, alignSelf: 'stretch' }} pointerEvents="none">
      {width ? (
        <Svg width={width} height={height}>
          <Path d={bars.slice(upTo).join('')} stroke={dim} strokeWidth={BAR} strokeLinecap="round" />
          <Path d={bars.slice(0, upTo).join('')} stroke={lit} strokeWidth={BAR} strokeLinecap="round" />
        </Svg>
      ) : null}
    </View>
  );
}

/** A recording's shape as it's stored, one digit to a step. */
export const levelsOf = (shape: string): number[] => [...shape].map(Number).filter((n) => !Number.isNaN(n));
