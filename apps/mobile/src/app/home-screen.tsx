/** The app on your home screen: which icon it wears, and how to put its widgets there, or on your watch. */
import React, { useEffect, useState } from 'react';
import { Alert, Image, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import AppIcon from '../../modules/app-icon';
import WatchLink from '../../modules/watch-link';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Button, CloseButton, useBottomPad } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';

const ICONS = [
  { id: null, name: 'Gold', art: require('../../assets/icon.png') },
  { id: 'IconNight', name: 'Night', art: require('../../assets/icon-dark.png') },
  { id: 'IconInk', name: 'One ink', art: require('../../assets/icon-tinted.png') },
];

const IOS = Platform.OS === 'ios';
const WIDGETS = [
  { name: 'Pick up your Bible', about: 'Your chapter and verse, one tap away.' },
  { name: 'Today’s reading', about: IOS ? 'What’s next in your plan, with a Done button.' : 'What’s next in your plan, one tap away.' },
  ...(IOS ? [{ name: 'Light for today', about: 'A verse a day, in the valley.' }] : []),
  { name: 'Your highlights', about: IOS ? 'Verses you’ve marked come back through the day. Hold it to pick one color or one book.' : 'Verses you’ve marked come back through the day.' },
  { name: 'Your year in the Bible', about: 'The books you’ve spent the most time in. The count stays on this phone.' },
  { name: 'Agents at work', about: 'What your AI has been doing in your study.' },
];

const HOW =
  IOS
    ? 'Hold an empty spot on your home screen, tap Edit, then Add Widget, and look for Bible CLI. All but Agents at work fit the lock screen too: hold it and tap Customize.'
    : 'Hold an empty spot on your home screen, tap Widgets, and look for Bible CLI.';

export default function HomeScreen() {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(26);
  const [icon, setIcon] = useState<string | null>(null);
  // only for someone who has it on their wrist
  const [watch] = useState(() => !!WatchLink?.here());
  useEffect(() => {
    void AppIcon?.current().then(setIcon, () => undefined);
  }, []);
  const choose = async (id: string | null) => {
    if (id === icon) return;
    haptic.pick();
    const was = icon;
    setIcon(id);
    try {
      await AppIcon?.choose(id);
    } catch {
      setIcon(was);
      Alert.alert('The icon didn’t change', 'Please try again.');
    }
  };
  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ backgroundColor: c.raised }} contentContainerStyle={[styles.wrap, { paddingBottom }]}>
      <NavButtons sheet />
      <View style={styles.head}>
        <Txt v="h1" heading style={{ flex: 1 }}>
          Home screen
        </Txt>
        <CloseButton />
      </View>
      {AppIcon ? (
        <View style={styles.icons} accessibilityRole="radiogroup">
          {ICONS.map((i) => {
            const on = i.id === icon;
            return (
              <Pressable key={i.name} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${i.name} icon`} onPress={() => void choose(i.id)} style={({ pressed }) => [styles.icon, pressed && { opacity: 0.75 }]}>
                <View style={[styles.ring, { borderColor: on ? c.text : 'transparent' }]}>
                  <Image source={i.art} style={[styles.art, { borderColor: c.line }]} />
                </View>
                <Txt v="label" soft={!on}>
                  {i.name}
                </Txt>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View style={styles.widgets}>
        <Txt v="name" soft heading>
          Widgets
        </Txt>
        <View style={[styles.mine, { backgroundColor: c.card }]}>
          <Txt v="name">Make your own</Txt>
          <Txt v="small" soft>
            A verse to memorize, a prayer list, a countdown. Or ask your AI for one.
          </Txt>
          <Button title="My widgets" icon="widget" onPress={() => router.push('/my-widgets')} style={{ marginTop: 10 }} />
        </View>
        {WIDGETS.map((w) => (
          <View key={w.name}>
            <Txt v="name">{w.name}</Txt>
            <Txt v="small" soft>
              {w.about}
            </Txt>
          </View>
        ))}
        <Txt v="note" soft>
          {HOW}
        </Txt>
        {watch ? (
          <View>
            <Txt v="name">On your Apple Watch</Txt>
            <Txt v="small" soft>
              Speak a note, read or hear today’s reading, and pray your list. To record with one tap, hold your watch face, tap Edit, and pick Bible CLI for a corner.
            </Txt>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 22, width: '100%', maxWidth: 640, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 24, paddingRight: 14, marginBottom: 14 },
  icons: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 22, marginBottom: 26 },
  icon: { alignItems: 'center', gap: 8, flex: 1 },
  ring: { borderWidth: 2.5, borderRadius: 26, borderCurve: 'continuous', padding: 4 },
  art: { width: 84, height: 84, borderRadius: 19, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth },
  widgets: { paddingHorizontal: 24, gap: 14 },
  mine: { borderRadius: 22, borderCurve: 'continuous', padding: 18, marginHorizontal: -8 },
});
