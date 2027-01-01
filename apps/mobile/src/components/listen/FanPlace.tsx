/** Where you are in the whole Bible: the books behind you lit, this one filling as its chapters go by. */
import React, { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { cursorBox, cuts, pages, R, wedge } from '@/lib/fan';
import { useTheme } from '@/theme/ThemeProvider';

export function FanPlace({ book, chapter, width }: { book: number; chapter: number; width: number }) {
  const { c } = useTheme();
  const { hole } = cuts.full;
  const [behind, ahead] = useMemo(() => [pages.full.filter((p) => p.book < book), pages.full.filter((p) => p.book >= book)].map((some) => some.map((p) => wedge(p, hole)).join('')), [book, hole]);
  const page = pages.full[book - 1]!;
  const share = chapter / (byBookNum.get(book)?.chapters ?? 1);
  return (
    <Svg width={width} height={width / 2} viewBox="0 0 300 150" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path fill={c.fan.dim} d={ahead} />
      <Path fill={c.fan.ink} d={behind} />
      <Path fill={c.fan.ink} d={wedge(page, hole, hole + (R - hole) * share)} />
      <Rect fill={c.fan.cursor} {...cursorBox('full')} />
    </Svg>
  );
}
