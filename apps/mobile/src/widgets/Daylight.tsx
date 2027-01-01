/**
 * Light for today, on the home screen: the day's verse in the valley. Everything
 * it needs is inside the function or comes in as props, because a widget runs
 * apart from the app.
 */
import { HStack, Image, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { accessibilityElement, accessibilityLabel, aspectRatio, clipped, containerBackground, font, foregroundStyle, frame, lineLimit, lineSpacing, minimumScaleFactor, padding, resizable, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { DaylightProps } from './types';

const Daylight = (props: DaylightProps, env: WidgetEnvironment) => {
  'widget';
  const family = env.widgetFamily;
  const url = widgetURL(props.url);
  const spoken = [accessibilityElement('ignore'), accessibilityLabel(`Light for today. ${props.text} ${props.ref}`), url];
  const long = props.text.length;
  if (family === 'accessoryRectangular') {
    // a verse that can't be shown whole isn't shown in part
    const whole = long <= 95;
    return (
      <VStack alignment="leading" spacing={1} modifiers={[containerBackground('#00000000', 'widget'), frame({ maxWidth: Infinity, alignment: 'leading' }), ...spoken]}>
        <Text modifiers={[font({ family: 'Figtree-Regular', size: 13 }), lineLimit(4), minimumScaleFactor(0.75)]}>{whole ? props.text : 'Light for today'}</Text>
        <Text modifiers={[font({ family: 'CompassSansMedium', size: whole ? 12 : 19 }), lineLimit(1), minimumScaleFactor(0.6)]}>{props.ref}</Text>
      </VStack>
    );
  }
  const name = env.colorScheme === 'dark' ? props.night : props.day;
  const grounds: Record<string, string> = { night: '#0d0e18', ember: '#12131c', lamp: '#2a1414', morning: '#42371f', gold: '#3b1a14' };
  const accents: Record<string, string> = { night: '#f4b13e', ember: '#f4b13e', lamp: '#ffc684', morning: '#f7c163', gold: '#ffc963' };
  const ground = grounds[name] ?? '#12131c';
  const ink = '#fdf6e4';
  // a tinted home screen turns pictures into flat shapes, so there the fan stands in for the valley
  const picture = !!props.art && env.widgetRenderingMode !== 'accented' && env.widgetRenderingMode !== 'vibrant';
  const scene = (width?: number) => (
    <Image uiImage={`${props.art}${name}.jpg`} modifiers={[resizable(), aspectRatio({ contentMode: 'fill' }), width ? frame({ width }) : frame({ minWidth: 0, maxWidth: Infinity, minHeight: 0, maxHeight: Infinity, alignment: 'top' }), clipped()]} />
  );
  const fan = (file: string, width: number) =>
    props.art && !picture ? <Image uiImage={`${props.art}${file}.png`} modifiers={[resizable(), aspectRatio({ ratio: 2, contentMode: 'fit' }), frame({ width, height: width / 2 })]} /> : null;
  const ref = <Text modifiers={[font({ family: 'PlotMonoRegular', size: 12 }), foregroundStyle(accents[name] ?? '#f4b13e'), lineLimit(1), minimumScaleFactor(0.7)]}>{props.ref.toUpperCase()}</Text>;
  const verse = (size: number, lines: number, least: number) => (
    <Text modifiers={[font({ family: 'CompassSansMedium', size }), foregroundStyle(ink), lineSpacing(1), lineLimit(lines), minimumScaleFactor(least)]}>{props.text}</Text>
  );
  const root = [containerBackground(ground, 'widget'), frame({ maxWidth: Infinity, maxHeight: Infinity }), ...spoken];

  if (family === 'systemMedium') {
    return (
      <HStack spacing={0} modifiers={root}>
        {picture ? scene(138) : null}
        <VStack alignment="leading" spacing={7} modifiers={[padding({ horizontal: 16, vertical: 14 }), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'leading' })]}>
          {verse(long < 90 ? 20 : long < 170 ? 16 : 14, 10, 0.68)}
          {ref}
        </VStack>
      </HStack>
    );
  }
  if (family === 'systemLarge') {
    return (
      <ZStack alignment="bottomLeading" modifiers={root}>
        {picture ? scene() : null}
        <VStack alignment="leading" spacing={10} modifiers={[padding({ horizontal: 24, bottom: 24, top: picture ? 170 : 24 }), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'bottomLeading' })]}>
          {fan('mark-night', 150)}
          {picture ? null : <Spacer />}
          {verse(long < 90 ? 29 : long < 170 ? 24 : 20, 12, 0.6)}
          {ref}
        </VStack>
      </ZStack>
    );
  }
  // small: a short verse stands in the valley, a middling one has the square to itself, and a long one gives its place
  const inValley = picture && (long <= 62 || long > 150);
  return (
    <ZStack alignment="bottomLeading" modifiers={root}>
      {inValley ? scene() : null}
      <VStack alignment="leading" spacing={5} modifiers={[padding(long > 150 ? { all: 18 } : { horizontal: 15, vertical: 14 }), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'bottomLeading' })]}>
        {long > 150 ? (
          <>
            {fan('mark-small-night', 52)}
            {picture ? null : <Spacer />}
            <Text modifiers={[font({ family: 'Figtree-Regular', size: 12 }), foregroundStyle('#fdf6e4d0')]}>Light for today</Text>
            <Text modifiers={[font({ family: 'CompassSansMedium', size: 21 }), foregroundStyle(ink), lineLimit(2), minimumScaleFactor(0.6)]}>{props.ref}</Text>
          </>
        ) : (
          <>
            {inValley ? null : <Spacer />}
            {verse(long <= 62 ? 15 : 16, 9, 0.62)}
            {ref}
          </>
        )}
      </VStack>
    </ZStack>
  );
};

export default createWidget<DaylightProps>('Daylight', Daylight, { text: 'In the beginning God created the heavens and the earth.', ref: 'Genesis 1:1', url: 'biblecli://read/1001001?to=1001001', art: '', day: 'morning', night: 'night' });
