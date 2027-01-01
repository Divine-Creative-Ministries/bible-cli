/**
 * Today's reading, with a Done button that works without opening the app. The
 * widget only counts presses; the app moves the plan along when it next opens
 * (src/sync/widgets). Everything it needs is inside the function or comes in as
 * props, because a widget runs apart from the app.
 */
import { Button, HStack, Image, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { accessibilityElement, accessibilityLabel, background, buttonStyle, containerBackground, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, padding, progressViewStyle, shapes, tint, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { TodayProps } from './types';

const Today = (props: TodayProps, env: WidgetEnvironment) => {
  'widget';
  const family = env.widgetFamily;
  const wide = family === 'systemMedium';
  const night = env.colorScheme === 'dark';
  // a tinted home screen keeps shapes and drops colors, so there a filled button would hide its own words
  const tinted = env.widgetRenderingMode === 'accented' || env.widgetRenderingMode === 'vibrant';
  const ink = night ? '#f3ecdd' : '#12131c';
  const soft = `${ink}a6`;

  const next = props.portions[props.done];
  const last = props.portions[props.done - 1];
  const today = !!last && props.doneAt > 0 && new Date(props.doneAt).toDateString() === new Date().toDateString();
  const finished = !!props.plan && props.from + props.pace * props.done >= props.length;
  let title = 'Read with a plan';
  let line = 'Pick a stretch of Scripture and a pace';
  let url = 'biblecli://plans';
  if (today) {
    title = finished ? 'All done' : `Day ${last.day} done`;
    line = finished || !next ? props.name : `Next: ${next.label}`;
    url = next ? next.url : url;
  } else if (finished) {
    title = 'All done';
    line = props.name;
  } else if (next) {
    title = next.label;
    line = props.name;
    url = next.url;
  } else if (props.plan) {
    title = 'Carry on';
    line = props.name;
  }
  const count = props.plan && !finished ? `DAY ${(today ? last : next)?.day ?? props.portions.length} / ${props.days}` : '';

  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={1} modifiers={[containerBackground('#00000000', 'widget'), frame({ maxWidth: Infinity, alignment: 'leading' }), accessibilityElement('combine'), widgetURL(url)]}>
        <Text modifiers={[font({ family: 'CompassSansMedium', size: 19 }), lineLimit(1), minimumScaleFactor(0.6)]}>{title}</Text>
        <Text modifiers={[font({ family: 'Figtree-Regular', size: 14 }), lineLimit(count ? 1 : 2), minimumScaleFactor(0.8)]}>{line}</Text>
        {count ? <Text modifiers={[font({ family: 'PlotMonoRegular', size: 12 }), lineLimit(1)]}>{count}</Text> : null}
      </VStack>
    );
  }

  const pill = (gold: boolean) => [
    padding({ horizontal: gold ? 16 : 14, vertical: 9 }),
    ...(gold && !wide ? [frame({ maxWidth: Infinity })] : []),
    background(tinted ? '#ffffff26' : gold ? '#f4b13e' : `${ink}1a`, shapes.capsule()),
  ];
  const label = [font({ family: 'CompassSansMedium', size: 16 }), lineLimit(1)];
  // Drawn again when it's pressed, so an Undo left over from yesterday finds nothing to undo and only makes way for today's.
  const button = today ? (
    <Button target="undo" onPress={() => ({ done: props.done - 1, doneAt: 0 })} modifiers={[buttonStyle('plain'), accessibilityLabel(`Undo day ${last.day}`)]}>
      <HStack modifiers={pill(false)}>
        <Text modifiers={[...label, foregroundStyle(ink)]}>Undo</Text>
      </HStack>
    </Button>
  ) : next ? (
    <Button target="done" onPress={() => ({ done: props.done + 1, doneAt: Date.now() })} modifiers={[buttonStyle('plain'), accessibilityLabel(`${next.label} is done`)]}>
      <HStack spacing={6} modifiers={pill(true)}>
        <Image systemName="checkmark" size={13} color={tinted ? ink : '#12131c'} />
        <Text modifiers={[...label, foregroundStyle(tinted ? ink : '#12131c')]}>Done</Text>
      </HStack>
    </Button>
  ) : null;
  const words = (
    <VStack alignment="leading" spacing={2} modifiers={[accessibilityElement('combine')]}>
      <Text modifiers={[font({ family: 'CompassSansMedium', size: wide ? 27 : 22 }), foregroundStyle(ink), lineLimit(2), minimumScaleFactor(0.6)]}>{title}</Text>
      <Text modifiers={[font({ family: 'Figtree-Regular', size: 13 }), foregroundStyle(soft), lineLimit(wide || !button ? 2 : 1), minimumScaleFactor(0.8)]}>{line}</Text>
    </VStack>
  );
  const day = count ? <Text modifiers={[font({ family: 'PlotMonoRegular', size: 12 }), foregroundStyle(night && !today ? '#f4b13e' : soft), lineLimit(1), minimumScaleFactor(0.7), accessibilityLabel(count.replace('/', 'of').toLowerCase())]}>{count}</Text> : null;
  const root = [containerBackground(night ? '#12131c' : '#f3ecdd', 'widget'), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'topLeading' }), widgetURL(url)];

  if (wide) {
    return (
      <VStack alignment="leading" spacing={0} modifiers={root}>
        {day}
        <Spacer minLength={4} />
        <HStack alignment="bottom" spacing={12}>
          {words}
          <Spacer minLength={0} />
          {button}
        </HStack>
        <Spacer minLength={4} />
        {props.plan ? <ProgressView value={Math.min(1, (props.from + props.pace * props.done) / Math.max(1, props.length))} modifiers={[progressViewStyle('linear'), tint(night ? '#f4b13e' : '#12131c'), accessibilityLabel('How far along you are')]} /> : null}
      </VStack>
    );
  }
  return (
    <VStack alignment="leading" spacing={0} modifiers={root}>
      {day}
      {day ? <Spacer minLength={2} /> : null}
      {words}
      <Spacer minLength={6} />
      {button}
    </VStack>
  );
};

export default createWidget<TodayProps>('Today', Today, { plan: '', name: '', days: 0, portions: [], done: 0, doneAt: 0, from: 0, cursor: 0, pace: 1, length: 0 });
