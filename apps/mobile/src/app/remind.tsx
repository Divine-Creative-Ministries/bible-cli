/** A reminder to pray: when, and on which days. Params: id (the prayer it's for), or nothing for one that's for praying at all. */
import React, { useEffect, useState } from 'react';
import { AppState, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { TimeField } from '@/components/DateField';
import { NavButtons } from '@/components/NavButtons';
import { NoticeCard } from '@/components/onboarding/Daylight';
import { Txt } from '@/components/Txt';
import { Button, CloseButton, LinkText, pageWidth, useBottomPad } from '@/components/ui';
import { useSettings } from '@/data/settings';
import { getNote, noteName } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { ALL, DAY_NAMES, daysSaid, reminderBody, WEEK, type Reminder } from '@/lib/prayerTimes';
import { clock, mayNotify } from '@/sync/daylight';
import { askForTheMinute, onTheMinute, PRAY_TITLE, remindMe, stopReminding } from '@/sync/praying';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, cap } from '@/theme/tokens';

export default function RemindSheet() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const key = id ?? ALL;
  const { c } = useTheme();
  const paddingBottom = useBottomPad(26);
  const reminders = useSettings((s) => s.reminders);
  const on = reminders[key];
  // the time you chose last, so prayers for the same hour come together
  const [draft, setDraft] = useState<Reminder>(() => on ?? { time: Object.values(reminders).at(-1)?.time ?? '08:00', days: WEEK });
  const [name, setName] = useState<string | null>(id ? null : '');
  const [trouble, setTrouble] = useState<'refused' | 'full' | 'failed' | null>(null);
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!id) return;
    void getNote(id).then((n) => {
      // deleted or answered meanwhile, or not a prayer any more
      if (n?.type !== 'prayer' || n.answered_on) return router.back();
      setName(noteName(n) || 'A recorded prayer');
    });
  }, [id]);
  // one that's set brings nothing while the phone says no, and you may be coming back from saying yes
  useEffect(() => {
    const look = () => {
      void mayNotify().then((yes) => setTrouble((t) => (yes ? (t === 'refused' ? null : t) : on ? 'refused' : t)));
      void onTheMinute().then((yes) => setLate(!yes));
    };
    look();
    const back = AppState.addEventListener('change', (s) => s === 'active' && look());
    return () => back.remove();
  }, [on]);

  const keep = async (r: Reminder) => {
    const how = await remindMe(key, r).catch(() => 'failed' as const);
    setTrouble(how === 'on' ? null : how);
    return how;
  };
  /** Once it's on, a change is kept as you make it, and the sheet never shows one that wasn't. */
  const change = (r: Reminder) => {
    const was = draft;
    setDraft(r);
    if (on) void keep(r).then((how) => (how === 'full' || how === 'failed') && setDraft(was));
  };
  const turnDay = (day: number) => {
    const days = WEEK.filter((d) => (d === day) !== draft.days.includes(d));
    // the last one stays: a reminder on no day at all is one that's off
    if (!days.length) return;
    haptic.pick();
    change({ ...draft, days });
  };
  const body = reminderBody(name ? [name] : []);
  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ backgroundColor: c.raised }} contentContainerStyle={[pageWidth, { paddingTop: 22, paddingHorizontal: 24, paddingBottom, gap: 18 }]}>
      <NavButtons sheet />
      <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -10 }}>
        <Txt v="h1" heading style={{ flex: 1 }}>
          Remind me to pray
        </Txt>
        <CloseButton />
      </View>
      <NoticeCard title={PRAY_TITLE} time={draft.time} label={`The notification: ${PRAY_TITLE}. ${body}`}>
        <Txt v="small" color={brand.night} numberOfLines={3} maxFontSizeMultiplier={cap.title} style={{ marginTop: 2 }}>
          {name === null ? ' ' : body}
        </Txt>
      </NoticeCard>
      <View style={{ gap: 10 }}>
        <TimeField label="When" time={draft.time} onChange={(time) => change({ ...draft, time })} />
        <View style={styles.week}>
          {WEEK.map((d) => {
            const yes = draft.days.includes(d);
            return (
              <Pressable key={d} accessibilityRole="checkbox" accessibilityLabel={DAY_NAMES[d]} accessibilityState={{ checked: yes }} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} onPress={() => turnDay(d)} style={[styles.day, { backgroundColor: yes ? c.text : c.card }]}>
                <Txt v="label" color={yes ? c.bg : c.text} maxFontSizeMultiplier={cap.chrome}>
                  {DAY_NAMES[d]![0]}
                </Txt>
              </Pressable>
            );
          })}
        </View>
      </View>
      {trouble === 'refused' ? (
        <View style={{ gap: 6 }}>
          <Txt v="small" color={c.danger} accessibilityLiveRegion="polite">
            Notifications are off for Bible CLI on this phone.
          </Txt>
          <LinkText onPress={() => void Linking.openSettings()}>Open Settings</LinkText>
        </View>
      ) : trouble ? (
        <Txt v="small" color={c.danger} accessibilityLiveRegion="polite">
          {trouble === 'full' ? 'That’s more times than a phone can keep. Choose a time you already use, and they’ll come together.' : 'Your phone didn’t keep that. Try again.'}
        </Txt>
      ) : late ? (
        <View style={{ gap: 6 }}>
          <Txt v="small" soft>
            Android may bring this up to an hour late.
          </Txt>
          <LinkText onPress={askForTheMinute}>Bring it on time</LinkText>
        </View>
      ) : null}
      {on ? (
        <Button
          variant="outline"
          title="Turn off"
          onPress={() => {
            haptic.pick();
            stopReminding(key);
            router.back();
          }}
        />
      ) : (
        <Button
          title={`${daysSaid(draft.days)} at ${clock(draft.time)}`}
          label={`Remind me: ${daysSaid(draft.days)} at ${clock(draft.time)}`}
          icon="bell"
          disabled={name === null}
          onPress={() =>
            void keep(draft).then((how) => {
              if (how !== 'on') return;
              haptic.done();
              router.back();
            })
          }
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  day: { flex: 1, maxWidth: 44, aspectRatio: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
