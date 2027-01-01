/**
 * Your year in the Bible: 66 books in a fan, each as long as the time you've
 * spent there. Everything it needs is inside the function or comes in as props,
 * because a widget runs apart from the app.
 */
import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { accessibilityElement, accessibilityLabel, aspectRatio, containerBackground, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, resizable, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { YearProps } from './types';

const Year = (props: YearProps, env: WidgetEnvironment) => {
  'widget';
  const family = env.widgetFamily;
  const first = props.top[0];
  const spoken = [accessibilityElement('ignore'), accessibilityLabel(props.says), widgetURL('biblecli://plans?show=time')];
  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={1} modifiers={[containerBackground('#00000000', 'widget'), frame({ maxWidth: Infinity, alignment: 'leading' }), ...spoken]}>
        <Text modifiers={[font({ family: 'Figtree-Regular', size: 13 }), lineLimit(1)]}>{first ? `Most time in ${props.year}` : `Your ${props.year}`}</Text>
        <Text modifiers={[font({ family: 'CompassSansMedium', size: 20 }), lineLimit(1), minimumScaleFactor(0.6)]}>{first ? first.name : 'In the Bible'}</Text>
        <Text modifiers={[font({ family: 'PlotMonoRegular', size: 12 }), lineLimit(1), minimumScaleFactor(0.7)]}>{first ? first.time : 'Starts when you read'}</Text>
      </VStack>
    );
  }
  const night = env.colorScheme === 'dark';
  const ink = night ? '#f3ecdd' : '#12131c';
  const soft = `${ink}a6`;
  const file = night ? props.fanNight : props.fanDay;
  const fan = (width: number) => (file ? <Image uiImage={file} modifiers={[resizable(), aspectRatio({ ratio: 2, contentMode: 'fit' }), frame({ width, height: width / 2 })]} /> : null);
  const root = [containerBackground(night ? '#12131c' : '#f3ecdd', 'widget'), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'leading' }), ...spoken];
  const nothing = (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={[font({ family: 'CompassSansMedium', size: 19 }), foregroundStyle(ink), lineLimit(1), minimumScaleFactor(0.7)]}>{`Your ${props.year}`}</Text>
      <Text modifiers={[font({ family: 'Figtree-Regular', size: 13 }), foregroundStyle(soft), lineLimit(2), minimumScaleFactor(0.8)]}>Your reading fills this in</Text>
    </VStack>
  );
  if (family === 'systemMedium') {
    return (
      <HStack spacing={18} modifiers={root}>
        {fan(166)}
        <VStack alignment="leading" spacing={6} modifiers={[frame({ maxWidth: Infinity, alignment: 'leading' })]}>
          {first
            ? props.top.map((b) => (
                <HStack key={b.name} alignment="firstTextBaseline" spacing={6}>
                  <Text modifiers={[font({ family: 'CompassSansMedium', size: 17 }), foregroundStyle(ink), lineLimit(1), minimumScaleFactor(0.6)]}>{b.name}</Text>
                  <Spacer minLength={2} />
                  <Text modifiers={[font({ family: 'PlotMonoRegular', size: 12 }), foregroundStyle(night ? '#f4b13e' : soft), lineLimit(1)]}>{b.time}</Text>
                </HStack>
              ))
            : nothing}
          {first ? <Text modifiers={[font({ family: 'Figtree-Regular', size: 12 }), foregroundStyle(soft), lineLimit(1), minimumScaleFactor(0.7)]}>{props.total}</Text> : null}
        </VStack>
      </HStack>
    );
  }
  return (
    <VStack alignment="leading" spacing={0} modifiers={root}>
      {fan(126)}
      <Spacer minLength={6} />
      {first ? (
        <VStack alignment="leading" spacing={1}>
          <Text modifiers={[font({ family: 'CompassSansMedium', size: 21 }), foregroundStyle(ink), lineLimit(1), minimumScaleFactor(0.55)]}>{first.name}</Text>
          <Text modifiers={[font({ family: 'Figtree-Regular', size: 13 }), foregroundStyle(soft), lineLimit(1), minimumScaleFactor(0.7)]}>{`${first.time} this year`}</Text>
        </VStack>
      ) : (
        nothing
      )}
    </VStack>
  );
};

export default createWidget<YearProps>('Year', Year, { year: String(new Date().getFullYear()), top: [], total: '', says: 'Your year in the Bible. Your reading fills this in.', fanDay: '', fanNight: '' });
