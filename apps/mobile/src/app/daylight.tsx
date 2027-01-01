/** Light for today: on or off, and when. */
import React, { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { NavButtons } from '@/components/NavButtons';
import { DaylightCard, TimePicker } from '@/components/onboarding/Daylight';
import { Txt } from '@/components/Txt';
import { Button, CloseButton, LinkText, pageWidth, useBottomPad } from '@/components/ui';
import { useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { clock, turnOffDaylight, turnOnDaylight } from '@/sync/daylight';
import { useTheme } from '@/theme/ThemeProvider';

export default function DaylightSheet() {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(26);
  const on = useSettings((s) => s.daylight);
  const [time, setTime] = useState(on ?? '08:00');
  const [refused, setRefused] = useState(false);
  const set = async (t: string) => {
    haptic.done();
    setRefused(!(await turnOnDaylight(t).catch(() => false)));
  };
  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ backgroundColor: c.raised }} contentContainerStyle={[pageWidth, { paddingTop: 22, paddingHorizontal: 24, paddingBottom, gap: 18 }]}>
      <NavButtons sheet />
      <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -10 }}>
        <Txt v="h1" heading style={{ flex: 1 }}>
          Light for today
        </Txt>
        <CloseButton />
      </View>
      <DaylightCard time={time} />
      <TimePicker
        value={time}
        onChange={(t) => {
          setTime(t);
          if (on) void set(t);
        }}
      />
      {refused ? (
        <View style={{ gap: 6 }}>
          <Txt v="small" color={c.danger} accessibilityLiveRegion="polite">
            Notifications are off for Bible CLI on this phone.
          </Txt>
          <LinkText onPress={() => void Linking.openSettings()}>Open Settings</LinkText>
        </View>
      ) : null}
      {on ? (
        <Button variant="outline" title="Turn off" onPress={() => void turnOffDaylight()} />
      ) : (
        <Button title={`Send it at ${clock(time)}`} icon="bell" onPress={() => void set(time)} />
      )}
    </ScrollView>
  );
}
