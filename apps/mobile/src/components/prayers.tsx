/**
 * What's under a prayer: how often you've prayed it, and what you can say about
 * it. It only ever tells you what you marked. Nothing here counts days in a row
 * or asks why you haven't.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import type { Note } from '@bible-cli/api-schema';
import { answeredLine, prayedLine, prayedMonths } from '@bible-cli/study/prayerWords';
import { dayOf, setPrayed, unmarked } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { ALL } from '@/lib/prayerTimes';
import { useReminder } from '@/sync/praying';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, TOUCH } from '@/theme/tokens';
import { Icon } from './Icon';
import { noteCalled } from './NoteCard';
import { NotePreview } from './NotePreview';
import { NoteText } from './NoteText';
import { Txt } from './Txt';
import { Button, LinkText, Press } from './ui';

const toReminder = (id?: string) => router.push({ pathname: '/remind', params: id ? { id } : {} });

/** A reminder to pray for this, or to pray at all: gold when there's one. */
export function Bell({ note }: { note?: Note }) {
  const { c } = useTheme();
  const when = useReminder(note?.id ?? ALL);
  const what = note ? ` for “${noteCalled(note)}”` : '';
  return (
    <Press accessibilityLabel={when ? `Reminder to pray${what}: ${when}` : `Remind me to pray${what}`} accessibilityHint={when ? 'Changes it, or turns it off' : undefined} onPress={() => toReminder(note?.id)} style={styles.bell} dip={0.92}>
      <View style={[styles.ring, when ? { backgroundColor: c.gold, borderColor: c.gold } : { borderColor: c.line }]}>
        <Icon name="bell" size={20} color={when ? c.onGold : c.text2} />
      </View>
    </Press>
  );
}

/** The one for praying at all in words, for the page that has no list yet. */
export function ReminderLink() {
  const when = useReminder(ALL);
  return (
    <LinkText onPress={() => toReminder()} label={when ? `Reminder to pray: ${when}` : undefined} style={{ alignSelf: 'center' }}>
      {when ?? 'Remind me to pray'}
    </LinkText>
  );
}

const toAnswered = (n: Note) => router.push({ pathname: '/answered', params: { id: n.id } });

/** `whole` is for the prayer's own page: the days can be opened there, and how it was answered isn't cut short. */
export function PrayerFoot({ note, today, whole }: { note: Note; today: string; whole?: boolean }) {
  return note.answered_on ? <Answered note={note} on={note.answered_on} today={today} whole={whole} /> : <Praying note={note} today={today} whole={whole} />;
}

function Praying({ note, today, whole }: { note: Note; today: string; whole?: boolean }) {
  const days = note.prayed ?? [];
  const done = days.includes(today);
  const called = noteCalled(note);
  // the button says it already when today is the only day
  const line = done && days.length === 1 ? null : prayedLine(days, today);
  return (
    <View style={{ gap: 10 }}>
      {line ? <Prayed line={line} days={days} today={today} opens={whole} /> : null}
      <View style={styles.acts}>
        <Button
          small
          variant={done ? 'gold' : 'secondary'}
          icon={done ? 'check' : undefined}
          title={done ? 'Prayed today' : 'I prayed'}
          label={done ? `Prayed today for “${called}”. Takes the mark off` : `I prayed for “${called}”`}
          onPress={() => {
            if (done) haptic.pick();
            else haptic.done();
            // the day it is now, not the one the page opened on
            void setPrayed(note.id, dayOf(Date.now()), !done);
          }}
        />
        <LinkText label={`Mark “${called}” as answered`} onPress={() => toAnswered(note)} style={{ alignSelf: 'center' }}>
          Mark as answered
        </LinkText>
      </View>
      {whole ? <Reminding id={note.id} /> : null}
    </View>
  );
}

/** The same bell on the prayer's own page, where there's room to say when. */
function Reminding({ id }: { id: string }) {
  const { c } = useTheme();
  const when = useReminder(id);
  return (
    <Press accessibilityLabel={when ? `Reminder: ${when}` : 'Remind me to pray for this'} accessibilityHint={when ? 'Changes it, or turns it off' : undefined} onPress={() => toReminder(id)} style={[styles.remind, { borderTopColor: c.line }]}>
      <Icon name="bell" size={19} color={c.text} />
      <Txt v="label" maxFontSizeMultiplier={cap.chrome} style={{ flex: 1 }}>
        {when ?? 'Remind me'}
      </Txt>
      <Icon name="right" size={17} color={c.text2} />
    </Press>
  );
}

/** "Prayed 6 times since December 3", which opens to the days themselves. */
function Prayed({ line, days, today, opens }: { line: string; days: readonly string[]; today: string; opens?: boolean }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const said = (
    <Txt v="note" soft style={{ flexShrink: 1 }}>
      {line}
    </Txt>
  );
  if (!opens || days.length < 2) return said;
  return (
    <View>
      <Press accessibilityLabel={line} accessibilityHint={open ? 'Closes the days' : 'Shows the days'} accessibilityState={{ expanded: open }} hitSlop={14} onPress={() => setOpen(!open)} style={styles.line}>
        {said}
        <View style={open ? styles.up : null}>
          <Icon name="down" size={16} color={c.text2} />
        </View>
      </Press>
      {open ? (
        <View style={{ gap: 3, paddingTop: 8 }}>
          {prayedMonths(days, today).map((m) => (
            <Txt key={m.month} v="small">
              {m.month} <Txt v="small" soft>{m.days.join(', ')}</Txt>
            </Txt>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Answered({ note, on, today, whole }: { note: Note; on: string; today: string; whole?: boolean }) {
  const { c } = useTheme();
  const line = answeredLine(on, today);
  const prayed = prayedLine(note.prayed, today);
  return (
    <View style={{ gap: 8 }}>
      <Press dip={0.99} hitSlop={{ top: 12, bottom: 12 }} accessibilityLabel={[line, note.answer ? unmarked(note.answer) : ''].filter(Boolean).join('. ')} accessibilityHint="Changes the day, or what happened" onPress={() => toAnswered(note)} style={{ gap: 6 }}>
        <View style={styles.line}>
          <View style={[styles.tick, { backgroundColor: c.gold }]}>
            <Icon name="check" size={13} color={c.onGold} weight={3} />
          </View>
          <Txt v="label" maxFontSizeMultiplier={cap.chrome} style={{ flexShrink: 1 }}>
            {line}
          </Txt>
        </View>
        {note.answer ? whole ? <NoteText md={note.answer} /> : <NotePreview md={note.answer} /> : null}
      </Press>
      {prayed ? <Prayed line={prayed} days={note.prayed ?? []} today={today} opens={whole} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  acts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 18, rowGap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  tick: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  bell: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  remind: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: TOUCH, borderTopWidth: StyleSheet.hairlineWidth, marginTop: 4, marginBottom: -10 },
  up: { transform: [{ rotate: '180deg' }] },
});
