/** Your year in the Bible. Android draws this one with Glance, which has the phone's own typeface and no more. */
import { Box, Column, Image, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, height, openURL, paddingAll, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { YearProps } from './types';

const Year = (props: YearProps, env: WidgetEnvironment) => {
  'widget';
  const night = env.colorScheme === 'dark';
  const ink = night ? '#f3ecdd' : '#12131c';
  const soft = night ? '#b3aea7' : '#5b584f';
  const file = night ? props.fanNight : props.fanDay;
  const first = props.top[0];
  return (
    <Box modifiers={[openURL('biblecli://plans?show=time'), fillMaxSize(), background(night ? '#12131c' : '#f3ecdd'), cornerRadius(24)]}>
      <Column verticalArrangement="top" modifiers={[fillMaxSize(), paddingAll(16)]}>
        {file ? <Image source={{ uri: file }} contentDescription={props.says} modifiers={[width(124), height(62)]} /> : null}
      </Column>
      <Column verticalArrangement="bottom" modifiers={[fillMaxSize(), paddingAll(16)]}>
        <Text color={ink} maxLines={1} style={{ fontSize: 22, fontWeight: '500' }}>
          {first ? first.name : `Your ${props.year}`}
        </Text>
        <Text color={soft} maxLines={2} style={{ fontSize: 13 }}>
          {first ? `${first.time} this year` : 'Your reading fills this in'}
        </Text>
      </Column>
    </Box>
  );
};

export default createWidget<YearProps>('Year', Year, { year: String(new Date().getFullYear()), top: [], total: '', says: 'Your year in the Bible. Your reading fills this in.', fanDay: '', fanNight: '' });
