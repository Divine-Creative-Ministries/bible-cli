/** The ways in to "Around this passage": from the verses you picked, and from the end of a chapter. */
import React, { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { aroundIt } from '@/data/around';
import { chapterName } from '@/lib/names';
import { useSettings } from '@/data/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, radius } from '@/theme/tokens';
import { Icon } from '../Icon';
import { Txt } from '../Txt';
import { Press } from '../ui';
import { inShort } from './opens';

export const aroundVerses = (verses: readonly number[]) => router.push({ pathname: '/around', params: { v: verses.join(',') } });
export const aroundChapter = (book: number, chapter: number) => router.push({ pathname: '/around', params: { v: String((book * 1000 + chapter) * 1000) } });

const WHAT = 'Maps, times, people and notes';

/** In the panel for the verses you picked, with what there is on them. */
export function AroundVerses({ verses }: { verses: readonly number[] }) {
  const { c } = useTheme();
  const translation = useSettings((s) => s.translation);
  const [found, setFound] = useState<{ verses: readonly number[]; says: string } | null>(null);
  useEffect(() => {
    let live = true;
    // most taps on a verse are for a color, and more verses may be on the way
    const wait = setTimeout(() => {
      void aroundIt(verses, translation).then((a) => live && setFound({ verses, says: inShort(a) }), () => undefined);
    }, 300);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [verses, translation]);
  const says = (found?.verses === verses && found.says) || WHAT;
  // on a short phone the verses need the room more
  const short = useWindowDimensions().height < 700;
  return (
    <Press dip={0.985} accessibilityLabel={`Around this passage. ${says}`} onPress={() => aroundVerses(verses)} style={[styles.row, styles.panel, short && styles.short, { backgroundColor: c.fill }]}>
      <Icon name="around" size={23} color={c.gold} />
      <View style={{ flex: 1 }}>
        <Txt v="label" numberOfLines={1} maxFontSizeMultiplier={cap.chrome}>
          Around this passage
        </Txt>
        {short ? null : (
          <Txt v="note" soft numberOfLines={1} maxFontSizeMultiplier={cap.chrome}>
            {says}
          </Txt>
        )}
      </View>
      <Icon name="right" size={18} color={c.text2} />
    </Press>
  );
}

/** Under the last verse of a chapter. */
export function AroundChapter({ book, chapter }: { book: number; chapter: number }) {
  const { c } = useTheme();
  const name = chapterName(book, chapter);
  return (
    <Press dip={0.985} accessibilityLabel={`Around ${name}. ${WHAT}`} onPress={() => aroundChapter(book, chapter)} style={[styles.row, styles.foot, { backgroundColor: c.card }]}>
      <Icon name="around" size={24} />
      <View style={{ flex: 1 }}>
        <Txt v="name">{`Around ${name}`}</Txt>
        <Txt v="note" soft>
          {WHAT}
        </Txt>
      </View>
      <Icon name="right" size={18} color={c.text2} />
    </Press>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  // as tall as the buttons over it
  panel: { minHeight: 54, borderRadius: 27, paddingLeft: 18, paddingRight: 16, paddingVertical: 7 },
  short: { minHeight: 44, borderRadius: 22 },
  foot: { borderRadius: radius.l, paddingHorizontal: 18, paddingVertical: 15, marginTop: 30 },
});
