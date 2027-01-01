/**
 * Today's reading. Android draws this one with Glance, which has the phone's own
 * typeface and no more. An app can't find out about a button pressed here while
 * it was closed, so there's no Done: a tap opens the reading.
 */
import { Box, Column, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, openURL, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { TodayProps } from './types';

const Today = (props: TodayProps, env: WidgetEnvironment) => {
  'widget';
  const night = env.colorScheme === 'dark';
  const ink = night ? '#f3ecdd' : '#12131c';
  const soft = night ? '#b3aea7' : '#5b584f';
  const next = props.portions[props.done];
  const last = props.portions[props.done - 1];
  const today = !!last && props.doneAt > 0 && new Date(props.doneAt).toDateString() === new Date().toDateString();
  const finished = !!props.plan && !next;
  const title = today && last ? (finished ? 'All done' : `Day ${last.day} done`) : next ? next.label : finished ? 'All done' : 'Read with a plan';
  const line = today && next ? `Next: ${next.label}` : props.plan ? props.name : 'Pick a stretch of Scripture and a pace';
  const day = (today ? last : next)?.day;
  return (
    <Box modifiers={[openURL(next ? next.url : 'biblecli://plans'), fillMaxSize(), background(night ? '#12131c' : '#f3ecdd'), cornerRadius(24)]}>
      <Column verticalArrangement="top" modifiers={[fillMaxSize(), paddingAll(18)]}>
        <Text color={night ? '#f4b13e' : soft} maxLines={1} style={{ fontSize: 13, fontWeight: '500' }}>
          {day ? `Day ${day} of ${props.days}` : 'Today’s reading'}
        </Text>
      </Column>
      <Column verticalArrangement="bottom" modifiers={[fillMaxSize(), paddingAll(18)]}>
        <Text color={ink} maxLines={2} style={{ fontSize: 24, fontWeight: '500' }}>
          {title}
        </Text>
        <Text color={soft} maxLines={2} style={{ fontSize: 14 }}>
          {line}
        </Text>
      </Column>
    </Box>
  );
};

export default createWidget<TodayProps>('Today', Today, { plan: '', name: '', days: 0, portions: [], done: 0, doneAt: 0, from: 0, cursor: 0, pace: 1, length: 0 });
