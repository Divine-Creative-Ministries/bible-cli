/**
 * What your AI has been doing in your study. Android draws this one with Glance,
 * which has the phone's own typeface and no more, and draws it again only every
 * hour, so it gives the time of day rather than how long ago.
 */
import { Box, Column, Image, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, height, openURL, paddingAll, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';
import type { AgentsProps } from './types';

const Agents = (props: AgentsProps) => {
  'widget';
  const newest = props.rows[0];
  const when = !newest ? '' : new Date(newest.at).toDateString() === new Date().toDateString() ? newest.clock : newest.date;
  const waiting = props.waiting ? `${props.waiting} for your OK` : '';
  const title = newest ? newest.says : waiting ? 'Waiting for you' : props.connected ? 'Nothing yet' : 'Connect your AI';
  const line = waiting || when || (props.connected ? 'What your AI does in your study shows up here' : 'Its work in your study shows up here');
  return (
    <Box modifiers={[openURL(props.url), fillMaxSize(), background('#12131c'), cornerRadius(24)]}>
      <Column verticalArrangement="top" modifiers={[fillMaxSize(), paddingAll(18)]}>
        {newest?.icon ? <Image source={{ uri: `ai_${newest.icon}` }} contentDescription={newest.name} modifiers={[width(38), height(38)]} /> : null}
        {newest && !newest.icon ? (
          <Text color="#f4b13e" maxLines={1} style={{ fontSize: 14, fontWeight: '500' }}>
            {newest.name}
          </Text>
        ) : null}
      </Column>
      <Column verticalArrangement="bottom" modifiers={[fillMaxSize(), paddingAll(18)]}>
        <Text color="#f3ecdd" maxLines={2} style={{ fontSize: 20, fontWeight: '500' }}>
          {title}
        </Text>
        <Text color={waiting ? '#f4b13e' : '#b3aea7'} maxLines={3} style={{ fontSize: 13 }}>
          {line}
        </Text>
      </Column>
    </Box>
  );
};

export default createWidget<AgentsProps>('Agents', Agents, { connected: false, waiting: 0, rows: [], url: 'biblecli://connect' });
