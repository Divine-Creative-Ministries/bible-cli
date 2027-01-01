/**
 * Verses you've highlighted, coming back through the day on their own color.
 * Press and hold to choose one color or one book. Everything it needs is inside
 * the function or comes in as props, because a widget runs apart from the app.
 */
import { HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { accessibilityElement, accessibilityHidden, accessibilityLabel, containerBackground, font, foregroundStyle, frame, lineLimit, lineSpacing, minimumScaleFactor, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { MarksChoice, MarksProps } from './types';

const Marks = (props: MarksProps, env: WidgetEnvironment<MarksChoice>) => {
  'widget';
  const family = env.widgetFamily;
  const night = env.colorScheme === 'dark';
  const ink = night ? '#f3ecdd' : '#12131c';
  const picks = props.picks ?? {};
  // a color or a book you've since cleared goes back to all of them
  const mark = picks[env.configuration?.show] ?? picks['Everything'];
  if (!mark) {
    const lock = family === 'accessoryRectangular';
    return (
      <VStack
        alignment="leading"
        spacing={4}
        modifiers={[containerBackground(lock ? '#00000000' : night ? '#12131c' : '#f3ecdd', 'widget'), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: lock ? 'leading' : 'bottomLeading' }), accessibilityElement('combine'), widgetURL('biblecli://')]}
      >
        <Text modifiers={[font({ family: 'CompassSansMedium', size: lock ? 17 : 21 }), ...(lock ? [] : [foregroundStyle(ink)]), lineLimit(1), minimumScaleFactor(0.7)]}>Your highlights</Text>
        <Text modifiers={[font({ family: 'Figtree-Regular', size: 13 }), ...(lock ? [] : [foregroundStyle(`${ink}a6`)]), lineLimit(3), minimumScaleFactor(0.8)]}>Highlight a verse and it comes back here</Text>
      </VStack>
    );
  }
  const long = mark.text.length;
  const spoken = [accessibilityElement('ignore'), accessibilityLabel(`${mark.label}. ${mark.text} ${mark.ref}`), widgetURL(mark.url)];
  if (family === 'accessoryRectangular') {
    const whole = long <= 95; // a verse that can't be shown whole isn't shown in part
    return (
      <VStack alignment="leading" spacing={1} modifiers={[containerBackground('#00000000', 'widget'), frame({ maxWidth: Infinity, alignment: 'leading' }), ...spoken]}>
        <Text modifiers={[font({ family: 'Figtree-Regular', size: 13 }), lineLimit(whole ? 4 : 1), minimumScaleFactor(0.75)]}>{whole ? mark.text : mark.label}</Text>
        <Text modifiers={[font({ family: 'CompassSansMedium', size: whole ? 12 : 19 }), lineLimit(1), minimumScaleFactor(0.6)]}>{mark.ref}</Text>
      </VStack>
    );
  }
  const day: Record<string, string> = { amber: '#f4b13e', rose: '#ef9a7d', sage: '#9dbf9f', sky: '#9dbbd6', lilac: '#c0a6cf' };
  const dark: Record<string, string> = { amber: '#6a4a16', rose: '#6b3326', sage: '#2f4d40', sky: '#2c4560', lilac: '#4b3a5c' };
  const ground = (night ? mark.own?.night : mark.own?.day) ?? (night ? dark : day)[mark.color] ?? (night ? '#12131c' : '#f3ecdd');
  const small = family === 'systemSmall';
  const large = family === 'systemLarge';
  const fits = long <= (small ? 140 : large ? 460 : 290);
  const size = small ? (long <= 60 ? 16 : long <= 100 ? 14 : 13) : large ? (long <= 120 ? 26 : long <= 240 ? 21 : 18) : long <= 90 ? 20 : long <= 170 ? 17 : 15;
  const soft = `${ink}cc`;
  const foot = (
    <HStack spacing={6}>
      <Text modifiers={[font({ family: 'PlotMonoRegular', size: 12 }), foregroundStyle(soft), lineLimit(1), minimumScaleFactor(0.6)]}>{mark.ref.toUpperCase()}</Text>
      <Spacer minLength={0} />
      {small ? null : <Text modifiers={[font({ family: 'Figtree-Regular', size: 12 }), foregroundStyle(soft), lineLimit(1)]}>{mark.label}</Text>}
      <Text modifiers={[font({ family: 'PlotMonoRegular', size: 13 }), foregroundStyle(soft), accessibilityHidden(true)]}>{mark.notch ?? ''}</Text>
    </HStack>
  );
  return (
    <VStack alignment="leading" spacing={6} modifiers={[containerBackground(ground, 'widget'), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'topLeading' }), ...spoken]}>
      {fits ? (
        <>
          <Text modifiers={[font({ family: 'Literata-Regular', size }), foregroundStyle(ink), lineSpacing(1), lineLimit(16), minimumScaleFactor(0.62)]}>{mark.text}</Text>
          <Spacer minLength={0} />
          {foot}
        </>
      ) : (
        <>
          <Text modifiers={[font({ family: 'PlotMonoRegular', size: 20 }), foregroundStyle(ink)]}>{mark.notch ?? ''}</Text>
          <Spacer minLength={0} />
          <Text modifiers={[font({ family: 'Figtree-Regular', size: 13 }), foregroundStyle(soft), lineLimit(1), minimumScaleFactor(0.7)]}>{mark.label}</Text>
          <Text modifiers={[font({ family: 'CompassSansMedium', size: small ? 21 : 27 }), foregroundStyle(ink), lineLimit(2), minimumScaleFactor(0.6)]}>{mark.ref}</Text>
        </>
      )}
    </VStack>
  );
};

export default createWidget<MarksProps, MarksChoice>('Marks', Marks, { picks: {} });
