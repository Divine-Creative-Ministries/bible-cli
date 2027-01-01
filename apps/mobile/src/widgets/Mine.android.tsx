/**
 * The widget you've made, or asked your AI to make. Android has one of these,
 * and the app is where you choose which design it shows. Glance has the phone's
 * own typeface and no more. It's drawn again every hour and picks the day it's in.
 * What goes where is decided in plain.ts, which the maker's drawing uses too.
 */
import { Box, Column, LazyColumn, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, openURL, padding, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { MineDaysProps } from './types';

const Mine = (props: MineDaysProps, env: WidgetEnvironment) => {
  'widget';
  const night = env.colorScheme === 'dark';
  const days = props.days ?? [];
  const now = Date.now();
  let face = days[0]?.face;
  for (const d of days) if (d.at <= now) face = d.face;
  const c = face ? (night ? face.night : face.day) : { ground: night ? '#12131c' : '#f3ecdd', ink: night ? '#f3ecdd' : '#12131c', soft: night ? '#b3aea7' : '#5b584f', strong: night ? '#f4b13e' : '#12131c', wash: night ? '#282930' : '#ddd7ca' };
  const { url, title, items, text, size, light, strong, foot, scrolls } = face ?? { url: 'biblecli://my-widgets', title: '', items: [] as string[], text: 'My widget', size: 22, light: false, strong: false, foot: 'Make one in the app and it shows here', scrolls: false };
  // one kept from before there were buttons has none of these
  const urls = face?.urls ?? [];
  const words = text ? <Text color={strong ? c.strong : c.ink} style={{ fontSize: size, fontWeight: light ? '400' : '500' }}>{text}</Text> : null;
  const under = foot ? <Text color={c.soft} maxLines={scrolls ? 20 : 2} style={{ fontSize: 13, fontWeight: '500' }}>{foot}</Text> : null;
  const named = title ? <Text color={c.ink} maxLines={1} style={{ fontSize: 17, fontWeight: '500' }}>{title}</Text> : null;
  // a row that scrolls takes the tap itself, so each one has to know where it goes
  const row = [openURL(url), fillMaxWidth()];
  /** One thing on a list, or a button that goes somewhere of its own. */
  const thing = (i: string, n: number) =>
    urls[n] ? (
      <Column modifiers={[openURL(urls[n]), fillMaxWidth(), background(c.wash), cornerRadius(14), padding(12, 11, 12, 11)]}>
        <Text color={c.ink} maxLines={1} style={{ fontSize: 15, fontWeight: '500' }}>{i}</Text>
      </Column>
    ) : (
      <Text color={c.ink} style={{ fontSize: 15 }}>{i}</Text>
    );
  return (
    <Box modifiers={[openURL(url), fillMaxSize(), background(c.ground), cornerRadius(24)]}>
      {scrolls ? (
        <LazyColumn modifiers={[fillMaxSize(), padding(18, 0, 18, 0)]}>
          <Column modifiers={[...row, padding(0, 18, 0, named || words ? (items.length ? 4 : 10) : 0)]}>
            {named}
            {words}
          </Column>
          {items.map((i, n) => (
            <Column key={`${n}`} modifiers={[...row, padding(0, 3, 0, n === items.length - 1 ? 18 : 3)]}>{thing(i, n)}</Column>
          ))}
          {under ? <Column modifiers={[...row, padding(0, 0, 0, 18)]}>{under}</Column> : null}
        </LazyColumn>
      ) : (
        <>
          <Column verticalArrangement="top" modifiers={[fillMaxSize(), paddingAll(18)]}>
            {named}
            {items.map((i, n) => (
              <Column key={`${n}`} modifiers={[fillMaxWidth(), padding(0, 3, 0, 3)]}>{thing(i, n)}</Column>
            ))}
            {words}
          </Column>
          <Column verticalArrangement="bottom" modifiers={[fillMaxSize(), paddingAll(18)]}>{under}</Column>
        </>
      )}
    </Box>
  );
};

export default createWidget<MineDaysProps>('Mine', Mine, { days: [] });
