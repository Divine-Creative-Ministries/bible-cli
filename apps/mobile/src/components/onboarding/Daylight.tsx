/** What Light for today looks like when it arrives, and when you'd like it. */
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { dailyVerse, type DailyVerse } from '@/data/daily';
import { useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { clock } from '@/sync/daylight';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, cap, radius } from '@/theme/tokens';
import { AppTile } from '../agents';
import { Txt } from '../Txt';

/** A notification of ours, the way it looks when it arrives. */
export function NoticeCard({ title, time, label, children }: { title: string; time: string; /** all of it, read out as one */ label: string; children: React.ReactNode }) {
  return (
    <View accessible accessibilityLabel={label} style={styles.card}>
      <AppTile size={42} />
      <View style={{ flex: 1 }}>
        <View style={styles.head}>
          <Txt v="name" color={brand.night} maxFontSizeMultiplier={cap.title} style={{ flex: 1 }}>
            {title}
          </Txt>
          <Txt v="note" color="rgba(18,19,28,0.6)" maxFontSizeMultiplier={cap.title}>
            {clock(time)}
          </Txt>
        </View>
        {children}
      </View>
    </View>
  );
}

/** Today's own verse, drawn as the notification that brings it. */
export function DaylightCard({ time }: { time: string }) {
  const translation = useSettings((s) => s.translation);
  const [verse, setVerse] = useState<DailyVerse | null>(null);
  useEffect(() => {
    let here = true;
    void dailyVerse(translation).then((v) => here && setVerse(v));
    return () => {
      here = false;
    };
  }, [translation]);
  const ref = verse ? passageName(verse.start, verse.end) : ' ';
  return (
    <NoticeCard title="Light for today" time={time} label={verse ? `Today’s notification: ${verse.text} ${ref}` : 'Today’s verse'}>
      <Txt v="small" color={brand.night} numberOfLines={5} style={{ marginTop: 2 }}>
        {verse?.text ?? ' \n '}
      </Txt>
      <Txt v="ref" color="rgba(18,19,28,0.72)" style={{ marginTop: 6 }}>
        {ref}
      </Txt>
    </NoticeCard>
  );
}

const TIMES = ['06:00', '07:00', '08:00', '09:00', '12:00', '18:00', '21:00'];

export function TimePicker({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  const { c } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" style={{ marginHorizontal: -24 }} contentContainerStyle={styles.times}>
      {TIMES.map((t) => {
        const on = t === value;
        return (
          <Pressable
            key={t}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => {
              haptic.pick();
              onChange(t);
            }}
            style={[styles.time, { backgroundColor: on ? c.text : c.card }]}
          >
            <Txt v="label" color={on ? c.bg : c.text} maxFontSizeMultiplier={cap.chrome}>
              {clock(t)}
            </Txt>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: 13, padding: 15, borderRadius: radius.xl, backgroundColor: 'rgba(255,253,246,0.94)', boxShadow: '0px 14px 34px rgba(18,19,28,0.28)' },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  times: { gap: 8, paddingHorizontal: 24 },
  time: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
