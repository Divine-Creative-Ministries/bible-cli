/**
 * What your AI has been doing in your study. It's always on night, like anything
 * an agent makes in the app. Everything it needs is inside the function or comes
 * in as props, because a widget runs apart from the app.
 */
import { HStack, Image, RoundedRectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { accessibilityElement, containerBackground, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, resizable, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { AgentRow, AgentsProps } from './types';

const Agents = (props: AgentsProps, env: WidgetEnvironment) => {
  'widget';
  const tinted = env.widgetRenderingMode === 'accented' || env.widgetRenderingMode === 'vibrant';
  const ink = '#f3ecdd';
  const soft = '#f3ecdda6';
  const gold = '#f4b13e';
  const wide = env.widgetFamily === 'systemMedium';
  const root = [containerBackground('#12131c', 'widget'), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'topLeading' }), widgetURL(props.url)];
  // the icons are in the widget's own bundle (plugins/withWidgetFiles), whole for color and as a line drawing for a tinted home screen
  const icon = (r: AgentRow, size: number) =>
    r.icon ? (
      <Image assetName={tinted ? `ai_${r.icon}_line` : `ai_${r.icon}`} modifiers={[resizable(), frame({ width: size, height: size })]} />
    ) : (
      <ZStack modifiers={[frame({ width: size, height: size })]}>
        <RoundedRectangle cornerRadius={size * 0.26} modifiers={[foregroundStyle(tinted ? '#ffffff26' : '#2a2c3b')]} />
        <Text modifiers={[font({ family: 'PlotMonoRegular', size: size * 0.38 }), foregroundStyle(gold)]}>{r.initials}</Text>
      </ZStack>
    );
  const mono = (text: string, color: string) => <Text modifiers={[font({ family: 'PlotMonoRegular', size: 11.5 }), foregroundStyle(color), lineLimit(1), minimumScaleFactor(0.7)]}>{text.toUpperCase()}</Text>;
  const waiting = props.waiting ? `${props.waiting} for your OK` : '';
  const newest = props.rows[0];

  if (!newest) {
    return (
      <VStack alignment="leading" spacing={3} modifiers={[...root, accessibilityElement('combine')]}>
        <Spacer />
        <Text modifiers={[font({ family: 'CompassSansMedium', size: 21 }), foregroundStyle(ink), lineLimit(2), minimumScaleFactor(0.7)]}>{waiting ? 'Waiting for you' : props.connected ? 'Nothing yet' : 'Connect your AI'}</Text>
        <Text modifiers={[font({ family: 'Figtree-Regular', size: 13 }), foregroundStyle(soft), lineLimit(3), minimumScaleFactor(0.8)]}>{waiting || (props.connected ? 'What your AI does in your study shows up here' : 'Its work in your study shows up here')}</Text>
      </VStack>
    );
  }
  if (wide && props.rows.length > 1) {
    return (
      <VStack alignment="leading" spacing={11} modifiers={[containerBackground('#12131c', 'widget'), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'leading' }), widgetURL(props.url)]}>
        {waiting ? <HStack>{mono(waiting, gold)}</HStack> : null}
        {props.rows.slice(0, waiting ? 2 : 3).map((r) => (
          <HStack key={String(r.at)} spacing={11} modifiers={[accessibilityElement('combine')]}>
            {icon(r, 30)}
            <Text modifiers={[font({ family: 'CompassSansMedium', size: 16 }), foregroundStyle(ink), lineLimit(1), minimumScaleFactor(0.7)]}>{r.says}</Text>
            <Spacer minLength={4} />
            {mono(r.when, soft)}
          </HStack>
        ))}
      </VStack>
    );
  }
  return (
    <VStack alignment="leading" spacing={3} modifiers={[...root, accessibilityElement('combine')]}>
      {icon(newest, 36)}
      <Spacer minLength={4} />
      <Text modifiers={[font({ family: 'CompassSansMedium', size: 20 }), foregroundStyle(ink), lineLimit(2), minimumScaleFactor(0.7)]}>{newest.says}</Text>
      {mono(waiting || (wide ? [newest.name, newest.steps, newest.when].filter(Boolean).join(' · ') : newest.when), waiting ? gold : soft)}
    </VStack>
  );
};

export default createWidget<AgentsProps>('Agents', Agents, { connected: false, waiting: 0, rows: [], url: 'biblecli://connect' });
