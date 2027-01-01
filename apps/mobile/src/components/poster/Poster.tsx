/** A verse as a picture, drawn at any size. Where everything goes is worked out in packages/open-light, for the window's posters too. */
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { partsOf, type LookId, type PosterFace, type Setting, type Shape } from '@bible-cli/open-light/poster';
import { fonts } from '@/theme/tokens';
import { Mark } from '../brand';
import { LIGHTS } from '../Valley';

export const families: Record<PosterFace, string> = { compass: fonts.display, literata: fonts.scripture };

const at = (b: { x: number; y: number; width: number; height: number }) => ({ position: 'absolute', left: b.x, top: b.y, width: b.width, height: b.height }) as const;

export function Poster({ look, face, shape, width, setting, reference }: { look: LookId; face: PosterFace; shape: Shape; width: number; setting: Setting | null; reference: string }) {
  const { height, ground, light, sky, fan, hills, dusk, words, ref } = partsOf(look, face, shape, width, setting);
  return (
    <View style={{ width, height, backgroundColor: ground, overflow: 'hidden' }}>
      {light && sky ? <Image source={LIGHTS[light].sky} resizeMode="stretch" fadeDuration={0} style={at(sky)} /> : null}
      <Mark width={fan.width} cut="full" ink={fan.ink} cursor={fan.cursor} style={{ position: 'absolute', left: fan.x, top: fan.y }} />
      {light && hills ? <Image source={LIGHTS[light].hills} resizeMode="stretch" fadeDuration={0} style={at(hills)} /> : null}
      {dusk ? <View style={[StyleSheet.absoluteFill, { top: dusk.y, backgroundImage: `linear-gradient(to bottom, ${dusk.stops.map(([share, color]) => `${color} ${share.toFixed(1)}%`).join(', ')})` }]} /> : null}
      {setting ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: words.y, height: words.height, justifyContent: 'center' }}>
          <Text allowFontScaling={false} style={{ textAlign: 'center', fontFamily: families[face], fontSize: setting.size, lineHeight: setting.size * words.leading, letterSpacing: setting.size * words.spacing, color: words.ink }}>
            {setting.lines.join('\n')}
          </Text>
        </View>
      ) : null}
      <Text allowFontScaling={false} numberOfLines={1} style={{ position: 'absolute', left: 0, right: 0, top: ref.y, textAlign: 'center', fontFamily: fonts.plot, fontSize: ref.size, lineHeight: ref.leading, letterSpacing: ref.spacing, color: ref.ink }}>
        {reference}
      </Text>
    </View>
  );
}
