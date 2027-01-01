/** A line with a day or a time on it that can be changed, with the phone's own calendar and clock. */
import React, { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import DateTimePicker from '@expo/ui/community/datetime-picker';
import { dayOf, timeOf } from '@bible-cli/study/days';
import { clock, momentOf } from '@/sync/daylight';
import { useTheme } from '@/theme/ThemeProvider';
import { PickIn } from './PickIn';
import { Txt } from './Txt';
import { Chip } from './ui';
import { isNight } from './WidgetPreview';

/** Days are "2026-12-28". `latest` is the last one there is to pick. */
export function DateField({ label, day, onChange, latest }: { label: string; day: string; onChange: (day: string) => void; latest?: string }) {
  const at = new Date(timeOf(day));
  return (
    <Field
      label={label}
      mode="date"
      at={at}
      said={at.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
      most={latest ? new Date(timeOf(latest)) : undefined}
      onPick={(d) => {
        const to = dayOf(d.getTime());
        onChange(latest && to > latest ? latest : to);
      }}
    />
  );
}

/** Times are "08:00". */
export function TimeField({ label, time, onChange }: { label: string; time: string; onChange: (time: string) => void }) {
  return <Field label={label} mode="time" at={momentOf(new Date(), time)} said={clock(time)} onPick={(d) => onChange(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)} />;
}

function Field({ label, mode, at, said, most, onPick }: { label: string; mode: 'date' | 'time'; at: Date; said: string; most?: Date; onPick: (d: Date) => void }) {
  const [picking, setPicking] = useState(false);
  const { c } = useTheme();
  const night = isNight(c);
  return (
    <>
      <View style={styles.line}>
        <Txt v="name" style={{ flexGrow: 1 }}>
          {label}
        </Txt>
        {Platform.OS === 'ios' ? (
          // in the page's own colors, whatever the phone is set to
          <DateTimePicker value={at} mode={mode} display="compact" maximumDate={most} accentColor={night ? c.gold : c.cursor} themeVariant={night ? 'dark' : 'light'} onValueChange={(_, d) => onPick(d)} />
        ) : (
          <Chip label={said} onPress={() => setPicking(true)} a11y={`${label}, ${said}`} />
        )}
      </View>
      {picking ? (
        <PickIn
          mode={mode}
          at={at}
          most={most}
          onPick={(d) => {
            setPicking(false);
            onPick(d);
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // the largest text puts the day or the time on a line of its own
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, paddingHorizontal: 6, minHeight: 44 },
});
