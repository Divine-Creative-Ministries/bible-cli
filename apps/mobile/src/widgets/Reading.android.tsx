/** Your place, on the home screen. Android draws this one with Glance, which has the phone's own typeface and no more. */
import { Box, Column, Image, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, height, openURL, paddingAll, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { ReadingProps } from './types';

const Reading = (props: ReadingProps, env: WidgetEnvironment) => {
  'widget';
  const night = env.colorScheme === 'dark';
  return (
    <Box modifiers={[openURL(props.url), fillMaxSize(), background(night ? '#12131c' : '#f4b13e'), cornerRadius(24)]}>
      <Column verticalArrangement="top" modifiers={[fillMaxSize(), paddingAll(18)]}>
        <Image source={{ uri: night ? 'widget_mark_night' : 'widget_mark_day' }} contentDescription={null} modifiers={[width(56), height(28)]} />
      </Column>
      <Column verticalArrangement="bottom" modifiers={[fillMaxSize(), paddingAll(18)]}>
        <Text color={night ? '#f3ecdd' : '#12131c'} style={{ fontSize: 26, fontWeight: '500' }}>
          {props.chapter}
        </Text>
        <Text color={night ? '#c9c3b8' : '#33302c'} style={{ fontSize: 14 }}>
          {props.line}
        </Text>
      </Column>
    </Box>
  );
};

export default createWidget<ReadingProps>('Reading', Reading, { chapter: 'John 1', line: 'Start with verse 1', short: 'John 1', url: 'biblecli://read/43001001', marks: '' });
