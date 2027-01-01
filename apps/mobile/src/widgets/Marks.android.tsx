/**
 * Verses you've highlighted, coming back through the day. Android draws this one
 * with Glance, which has the phone's own typeface and no more. It's drawn again
 * every hour and picks the verse whose time has come.
 */
import { Box, Column, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, openURL, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { MarksProps } from './types';

const Marks = (props: MarksProps, env: WidgetEnvironment) => {
  'widget';
  const night = env.colorScheme === 'dark';
  const ink = night ? '#f3ecdd' : '#12131c';
  const slots = props.slots ?? [];
  const now = Date.now();
  let mark = slots[0]?.mark;
  for (const s of slots) if (s.at <= now) mark = s.mark;
  const day: Record<string, string> = { amber: '#f4b13e', rose: '#ef9a7d', sage: '#9dbf9f', sky: '#9dbbd6', lilac: '#c0a6cf' };
  const dark: Record<string, string> = { amber: '#6a4a16', rose: '#6b3326', sage: '#2f4d40', sky: '#2c4560', lilac: '#4b3a5c' };
  const ground = (mark && ((night ? mark.own?.night : mark.own?.day) ?? (night ? dark : day)[mark.color])) ?? (night ? '#12131c' : '#f3ecdd');
  const soft = mark ? (night ? '#ddd6c9' : '#2b2a2c') : night ? '#b3aea7' : '#5b584f';
  const long = mark?.text.length ?? 0;
  // a verse that can't be shown whole isn't shown in part
  const fits = !!mark && long <= 230;
  return (
    <Box modifiers={[openURL(mark ? mark.url : 'biblecli://'), fillMaxSize(), background(ground), cornerRadius(24)]}>
      <Column verticalArrangement="top" modifiers={[fillMaxSize(), paddingAll(18)]}>
        {mark && fits ? (
          <Text color={ink} style={{ fontSize: long <= 90 ? 18 : long <= 150 ? 15 : 13 }}>
            {mark.text}
          </Text>
        ) : null}
      </Column>
      <Column verticalArrangement="bottom" modifiers={[fillMaxSize(), paddingAll(18)]}>
        <Text color={fits ? soft : ink} maxLines={2} style={{ fontSize: fits ? 13 : 24, fontWeight: '500' }}>
          {mark ? mark.ref : 'Your highlights'}
        </Text>
        {fits ? null : (
          <Text color={soft} maxLines={2} style={{ fontSize: 14 }}>
            {mark ? mark.label : 'Highlight a verse and it comes back here'}
          </Text>
        )}
      </Column>
    </Box>
  );
};

export default createWidget<MarksProps>('Marks', Marks, { slots: [] });
