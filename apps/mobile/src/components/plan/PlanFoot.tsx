/**
 * The end of a day's reading, under the last chapter of it: mark it read
 * without leaving the page, and go on to whatever your plan has after it. When
 * a day reads from several places, each of them leads on to the next. Any other
 * chapter ends as it always has.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { asksOn, type Ask, type Plan } from '@bible-cli/api-schema';
import { advancePlan, afterWords, allGuides, isWholeChapter, listPlans, paceOf, planDay, planHere, portionName, startsWith, unitsOn } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { revisions, useRevision, useStore } from '@/lib/store';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { StateMark } from '../marks';
import { Txt } from '../Txt';
import { Button } from '../ui';
import { readingBy, readUnit } from './PlanDay';

/** A plan's reading for the day. */
interface Ending {
  plan: Plan;
  day: number;
  days: number;
  asks: Ask[];
}
/** This chapter is one of today's, and the next of them is somewhere else in the Bible. */
interface Onward {
  from: Ending;
  to: NonNullable<NonNullable<ReturnType<typeof planHere>>['to']>;
}

let asOf = -1;
let found: Promise<Ending[]> = Promise.resolve([]);
/** Looked up once for all the pages the reader keeps ready, and again when a plan changes. */
function endings(): Promise<Ending[]> {
  const rev = revisions.get().plans ?? 0;
  if (rev === asOf) return found;
  asOf = rev;
  return (found = Promise.all([listPlans(), allGuides()]).then(([plans, guides]) =>
    plans.flatMap((plan) => {
      if (plan.cursor >= plan.units.length) return [];
      const { day, days } = planDay(plan);
      return [{ plan, day, days, asks: asksOn(guides.get(plan.id)?.guide, day) }];
    }),
  ));
}

export function PlanFoot({ book, chapter }: { book: number; chapter: number }) {
  const { c } = useTheme();
  const rev = useRevision('plans');
  const by = useStore(readingBy);
  const [here, setHere] = useState<ReturnType<typeof planHere<Ending>>>(null);
  // once it's read the plan has moved on, and this page still says so
  const [read, setRead] = useState<Ending | null>(null);
  useEffect(() => {
    let live = true;
    void endings().then(
      (all) => {
        if (!live) return;
        const now = planHere(all, book * 1000 + chapter, by);
        setHere(now);
        if (now && !now.to) setRead((r) => (r?.plan.id === now.its.plan.id ? null : r)); // you went back to this day
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [rev, by, book, chapter]);
  if (!read && here?.to) return <Next from={here.its} to={here.to} />;
  const e = read ?? here?.its;
  if (!e) return null;
  const { plan, day, days, asks } = e;
  const next = day < days ? unitsOn(plan, day + 1) : [];
  const today = unitsOn(plan, day);
  // another day may read the rest of this chapter
  const part = isWholeChapter(today.at(-1)!) ? '' : portionName(today.slice(-1));
  const toDay = () => router.push({ pathname: '/plan/[id]', params: { id: plan.id, day: String(day) } });
  return (
    <View style={[styles.box, { backgroundColor: c.card }]}>
      <View style={styles.head}>
        {read ? <StateMark state="answered" size={26} /> : null}
        <View style={{ flex: 1 }}>
          <Txt v="name">{plan.name}</Txt>
          <Txt v="ref" soft accessibilityLabel={`Day ${day} of ${days}${part ? `, ${part}` : ''}${read ? ', read' : ''}`}>
            DAY {day} / {days}
            {part ? ` · ${part.toUpperCase()}` : ''}
            {read ? ' · READ' : ''}
          </Txt>
        </View>
      </View>
      {read ? (
        <>
          {asks.length ? <Button small variant="secondary" title={`Now ${afterWords(asks)}`} onPress={toDay} style={styles.button} /> : null}
          {next[0] ? <Button small variant="outline" title={`Next: ${startsWith(next)}`} onPress={() => readUnit(next[0]!, plan.id)} style={styles.button} /> : null}
        </>
      ) : (
        <Button
          variant="gold"
          icon="check"
          title={paceOf(plan) > 1 ? `Mark day ${day} read` : 'Mark read'}
          onPress={() => {
            haptic.done();
            setRead(e);
            void advancePlan(plan.id, plan.pace).then(() => asks.length && toDay());
          }}
        />
      )}
    </View>
  );
}

function Next({ from: { plan, day, days }, to: { next, at, of } }: Onward) {
  const { c } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: c.card }]}>
      <View>
        <Txt v="name">{plan.name}</Txt>
        <Txt v="ref" soft accessibilityLabel={`Day ${day} of ${days}, reading ${at} of ${of}`}>
          DAY {day} / {days} · READING {at} / {of}
        </Txt>
      </View>
      <Button variant="secondary" title={`Next: ${portionName([next])}`} onPress={() => readUnit(next, plan.id)} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.l, padding: 18, marginTop: 30, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  button: { alignSelf: 'flex-start' },
});
