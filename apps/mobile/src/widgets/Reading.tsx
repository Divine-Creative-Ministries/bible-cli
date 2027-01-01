/**
 * Your place, on the home screen, to read on from or listen to. Everything it needs is inside the function or
 * comes in as props, because a widget runs apart from the app.
 */
import { HStack, Image, Link, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { accessibilityElement, accessibilityLabel, aspectRatio, background, containerBackground, fixedSize, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, padding, resizable, shapes, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { ReadingProps } from './types';

const Reading = (props: ReadingProps, env: WidgetEnvironment) => {
  'widget';
  const family = env.widgetFamily;
  const url = widgetURL(props.url);
  if (family === 'accessoryInline') return <Text modifiers={[url]}>{props.short}</Text>;
  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={1} modifiers={[containerBackground('#00000000', 'widget'), frame({ maxWidth: Infinity, alignment: 'leading' }), url]}>
        <Text modifiers={[font({ family: 'CompassSansMedium', size: 19 }), lineLimit(1), minimumScaleFactor(0.6)]}>{props.chapter}</Text>
        <Text modifiers={[font({ family: 'Figtree-Regular', size: 14 }), lineLimit(2)]}>{props.line}</Text>
      </VStack>
    );
  }
  // a home screen set to dark gets the night side, never a bright gold square
  const night = env.colorScheme === 'dark';
  const ink = night ? '#f3ecdd' : '#12131c';
  const wide = family === 'systemMedium';
  const words = (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={[font({ family: 'CompassSansMedium', size: wide ? 30 : 25 }), foregroundStyle(ink), lineLimit(wide ? 2 : 1), minimumScaleFactor(0.55)]}>{props.chapter}</Text>
      <Text modifiers={[font({ family: 'Figtree-Regular', size: 14 }), foregroundStyle(night ? '#c9c3b8' : '#12131cd9'), lineLimit(2), minimumScaleFactor(0.8)]}>{props.line}</Text>
    </VStack>
  );
  const mark = (width: number) => (props.marks ? <Image uiImage={`${props.marks}${wide ? 'mark' : 'mark-small'}-${night ? 'night' : 'day'}.png`} modifiers={[resizable(), aspectRatio({ ratio: 2, contentMode: 'fit' }), frame({ width, height: width / 2 })]} /> : null);
  // a tinted home screen keeps shapes and drops colors, so there a filled button would hide its own words
  const tinted = env.widgetRenderingMode === 'accented' || env.widgetRenderingMode === 'vibrant';
  const press = tinted ? '#ffffff33' : night ? '#f4b13e' : '#12131c';
  const glyph = tinted ? ink : night ? '#12131c' : '#f4b13e';
  const pill = (picture: 'book.fill' | 'play.fill', name: string, main: boolean) => (
    <HStack spacing={6} modifiers={[padding({ horizontal: 13 }), frame({ height: 32 }), background(main ? press : tinted ? '#ffffff1f' : `${ink}1f`, shapes.capsule())]}>
      <Image systemName={picture} size={13} color={main ? glyph : ink} />
      <Text modifiers={[font({ family: 'CompassSansMedium', size: 15 }), foregroundStyle(main ? (tinted ? ink : night ? '#12131c' : '#f3ecdd') : ink), lineLimit(1), fixedSize({ horizontal: true, vertical: false })]}>{name}</Text>
    </HStack>
  );
  const root = [containerBackground(night ? '#12131c' : '#f4b13e', 'widget'), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'leading' }), url];
  if (wide) {
    return (
      <VStack alignment="leading" spacing={0} modifiers={root}>
        <HStack alignment="top" spacing={12}>
          {words}
          <Spacer minLength={0} />
          {mark(76)}
        </HStack>
        <Spacer minLength={0} />
        <HStack spacing={8}>
          {pill('book.fill', 'Read', true)}
          {props.listen ? <Link destination={props.listen} modifiers={[accessibilityLabel('Listen')]}>{pill('play.fill', 'Listen', false)}</Link> : null}
        </HStack>
      </VStack>
    );
  }
  return (
    <VStack alignment="leading" modifiers={[...root, accessibilityElement('ignore'), accessibilityLabel(`${props.chapter}. ${props.line}`)]}>
      <HStack alignment="top">
        {mark(52)}
        <Spacer />
        <Image systemName="book.fill" size={14} color={glyph} modifiers={[frame({ width: 32, height: 32 }), background(press, shapes.circle())]} />
      </HStack>
      <Spacer />
      {words}
    </VStack>
  );
};

export default createWidget<ReadingProps>('Reading', Reading, { chapter: 'John 1', line: 'Start with verse 1', short: 'John 1', url: 'biblecli://read/43001001', marks: '' });
