/**
 * A reading plan, opened up: what it's for, today's reading with whatever comes
 * after it, and every day of it. `day` opens on one you've just read.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { asksOn, guideDay } from '@bible-cli/api-schema';
import { showMenu } from '@/components/ActionMenu';
import { Arriving } from '@/components/Arriving';
import { Icon } from '@/components/Icon';
import { AgentMark, StateMark } from '@/components/marks';
import { withScripts } from '@/components/Passage';
import { AfterReading, DayNote, Readings, type OpenPlan } from '@/components/plan/PlanDay';
import { Track } from '@/components/plan/Track';
import { AgentBadge } from '@/components/questions';
import { Txt } from '@/components/Txt';
import { Button, Card, Group, LinkText, pageWidth, PushedHeader, RoundButton } from '@/components/ui';
import { advancePlan, answersFor, CAN_COME_BACK, deletePlan, getGuide, getPlan, handPicked, listsStarted, notesForPlan, paceOf, planDay, planParts, planWords, portionName, readyAbout, removeGuide, setPlanCursor, unitsOn } from '@/data/user';
import { useFollowTyping, type FollowTyping } from '@/lib/followTyping';
import { haptic } from '@/lib/haptics';
import { useRevision, useStore } from '@/lib/store';
import { agentsStore } from '@/sync/agents';
import { linkGoesToo } from '@/sync/links';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, TOUCH } from '@/theme/tokens';

const when = (ts: number) => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** undefined while it's being looked up, null once it's gone */
function useOpenPlan(id: string): OpenPlan | null | undefined {
  const rev = `${useRevision('plans')}.${useRevision('notes')}`;
  const [open, setOpen] = useState<OpenPlan | null>();
  useEffect(() => {
    let live = true;
    void Promise.all([getPlan(id), getGuide(id), notesForPlan(id), answersFor(id), listsStarted(id)]).then(([plan, guide, notes, answers, started]) => {
      if (live) setOpen(plan && { plan, guide, notes, answers, started });
    });
    return () => {
      live = false;
    };
  }, [id, rev]);
  return open;
}

export default function PlanScreen() {
  const { c } = useTheme();
  const { id, day } = useLocalSearchParams<{ id: string; day?: string }>();
  const open = useOpenPlan(id);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader right={open ? <PlanMenu open={open} /> : undefined} />
      {open ? (
        <Whole key={id} open={open} read={day ? Number(day) : null} />
      ) : open === null ? (
        <Arriving what="plan" />
      ) : null}
    </View>
  );
}

function PlanMenu({ open: { plan, guide } }: { open: OpenPlan }) {
  const connected = useStore(agentsStore, (s) => !!s.agents?.length);
  const by = guide?.by || 'your agent';
  const takeOut = () =>
    Alert.alert(`Take out what ${by} added?`, 'The plan stays, and so does everything you’ve written.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Take out', style: 'destructive', onPress: () => void removeGuide(plan.id) },
    ]);
  const remove = () =>
    Alert.alert('Delete plan?', `${plan.name}. ${CAN_COME_BACK} What you’ve written stays in your journal.${linkGoesToo('plan', plan.id)}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void deletePlan(plan.id).then(() => router.back()) },
    ]);
  return (
    <RoundButton
      icon="more"
      label="Plan options"
      onPress={() =>
        showMenu({
          title: plan.name,
          items: [
            ...(connected ? [{ label: 'Ask an agent to add to it', onPress: () => router.push({ pathname: '/send', params: { plan: plan.name } }) }] : []),
            { label: 'Share this plan', onPress: () => router.push({ pathname: '/share-link', params: { kind: 'plan', id: plan.id } }) },
            ...(guide ? [{ label: `Take out what ${by} added`, onPress: takeOut }] : []),
            { label: 'Delete plan', destructive: true, onPress: remove },
          ],
        })
      }
    />
  );
}

function Whole({ open, read }: { open: OpenPlan; read: number | null }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { plan, guide } = open;
  // who can read what you're writing is said right under it
  const typed = useFollowTyping(TOUCH);
  const pace = paceOf(plan);
  const { day: now, days } = planDay(plan);
  const over = plan.cursor >= plan.units.length;
  // a day you've just read stays up for what comes after it, until you go on
  const [stay, setStay] = useState(read);
  const staying = stay !== null && stay >= 1 && stay <= days && (over || stay < now);
  const day = staying ? stay : over ? null : now;

  const card = useRef(0);
  const after = useRef(0);
  const goTo = useCallback((y: number) => typed.page.ref.current?.scrollTo({ y: Math.max(0, y), animated: true }), [typed.page.ref]);
  const toCard = useCallback(() => goTo(card.current - 10), [goTo]);
  /** What comes after the reading, with as much of the day above it as fits. */
  const toAfter = useCallback(() => goTo(card.current - 10 + Math.max(0, after.current - 280)), [goTo]);
  const arrived = useRef(read === null);

  const finish = async () => {
    haptic.done();
    const next = asksOn(guide?.guide, now).length ? now : null;
    await advancePlan(plan.id, plan.pace);
    setStay(next);
    if (next) requestAnimationFrame(toAfter);
  };
  const pickUp = async (from: number) => {
    haptic.done();
    await setPlanCursor(plan.id, (from - 1) * pace, null);
    setStay(null);
    toCard();
  };

  const title = day ? guideDay(guide?.guide, day)?.title : undefined;
  const readings = day ? unitsOn(plan, day).length : 0;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <View {...typed.frame}>
        <ScrollView {...typed.page} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
          <View style={styles.head}>
            <Txt v="title" heading>
              {plan.name}
            </Txt>
            <View style={styles.byline}>
              <AgentBadge source={plan.source} size={24} named />
              <Txt v="small" soft>
                {plan.source.kind === 'agent' ? 'made this' : 'You started this'} · {when(plan.created_at)}
              </Txt>
            </View>
            {guide?.by && !(plan.source.kind === 'agent' && plan.source.display_name === guide.by) ? (
              <View style={[styles.byline, { paddingTop: 6 }]}>
                <AgentMark name={guide.by} size={24} />
                <Txt v="small" soft>
                  {guide.by} added to it
                </Txt>
              </View>
            ) : null}
            {(guide?.guide.about ?? readyAbout(plan)) ? <About text={(guide?.guide.about ?? readyAbout(plan))!} /> : null}
            <Track plan={plan} style={{ marginTop: 22 }} />
            <View style={styles.facts}>
              <Txt v="ref" accessibilityLabel={over ? 'Finished' : `Day ${now} of ${days}`}>
                {over ? 'FINISHED' : `DAY ${now} / ${days}`}
              </Txt>
              <Txt v="small" soft>
                {planWords(plan)}
              </Txt>
            </View>
          </View>

          <View
            onLayout={(e) => {
              card.current = e.nativeEvent.layout.y;
              if (arrived.current) return;
              arrived.current = true;
              requestAnimationFrame(toAfter);
            }}
            style={styles.cards}
          >
            {day ? (
              <Card key={day}>
                {title ? <Txt v="ref">DAY {day}</Txt> : null}
                <Txt v="h2" heading style={{ marginBottom: 14 }}>
                  {title ?? `Day ${day}`}
                </Txt>
                <DayNote guide={guide} day={day} />
                <Readings plan={plan} day={day} />
                {staying ? null : <Button title={readings > 1 ? `Mark all ${readings} read` : 'Mark read'} variant="gold" icon="check" onPress={() => void finish()} style={{ marginTop: 6, marginBottom: 14 }} />}
                <View
                  onLayout={(e) => {
                    after.current = e.nativeEvent.layout.y;
                  }}
                >
                  <AfterReading open={open} day={day} typed={typed} more />
                </View>
                {staying ? (
                  <Button
                    variant="secondary"
                    title={over ? 'Done' : `Go on to day ${now}`}
                    onPress={() => {
                      setStay(null);
                      toCard();
                    }}
                    style={{ marginTop: 20 }}
                  />
                ) : null}
              </Card>
            ) : (
              <Card>
                <Txt v="h2" heading>
                  You’ve read all of it
                </Txt>
                <Txt soft style={{ marginTop: 6 }}>
                  Every day is still here, with what you wrote.
                </Txt>
                <Button variant="secondary" title="Read it again from day 1" onPress={() => void pickUp(1)} style={{ marginTop: 16 }} />
              </Card>
            )}
          </View>

          <View style={styles.wholeHead}>
            <Txt v="h3" heading style={{ flex: 1 }}>
              The whole plan
            </Txt>
            <Txt v="ref" soft>
              {days} {days === 1 ? 'DAY' : 'DAYS'}
              {handPicked(plan) ? '' : ` · ${plan.units.length} CHAPTERS`}
            </Txt>
          </View>
          <Schedule open={open} up={day} now={over ? null : now} days={days} typed={typed} onUp={toCard} onPickUp={(d) => void pickUp(d)} />
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const LONG = 280;
/** An agent's own words about the plan, or where one that was ready is from. */
function About({ text }: { text: string }) {
  const [all, setAll] = useState(text.length <= LONG);
  return (
    <View style={{ marginTop: 16, gap: 8 }}>
      <Txt numberOfLines={all ? undefined : 5}>{withScripts(text)}</Txt>
      {all ? null : <LinkText onPress={() => setAll(true)}>Read all of it</LinkText>}
    </View>
  );
}

interface ScheduleProps {
  open: OpenPlan;
  /** the day in the card above */
  up: number | null;
  now: number | null;
  days: number;
  typed: FollowTyping;
  onUp: () => void;
  onPickUp: (day: number) => void;
}

/** Every day, by its books when there are several. The one you're in starts open. */
function Schedule(p: ScheduleProps) {
  const { plan } = p.open;
  // the readings never change, only how far you are in them
  const units = plan.units.length;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- units: their number stands for all of them
  const parts = useMemo(() => planParts(plan), [plan.id, plan.pace, units]);
  const [shown, setShown] = useState<ReadonlySet<number>>(() => new Set([(parts.find((x) => p.now !== null && x.from <= p.now && p.now <= x.to) ?? parts[0]!).from]));
  if (parts.length === 1) {
    return (
      <Group>
        <Days {...p} from={1} to={p.days} />
      </Group>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      {parts.map((x) => (
        <Group key={x.from}>
          <PartRow
            name={x.name}
            from={x.from}
            to={x.to}
            done={p.now === null || p.now > x.to}
            open={shown.has(x.from)}
            onPress={() => {
              const next = new Set(shown);
              if (!next.delete(x.from)) next.add(x.from);
              setShown(next);
            }}
          />
          {shown.has(x.from) ? <Days {...p} from={x.from} to={x.to} /> : null}
        </Group>
      ))}
    </View>
  );
}

function PartRow({ name, from, to, done, open, onPress }: { name: string; from: number; to: number; done: boolean; open: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const days = from === to ? `Day ${from}` : `Days ${from}–${to}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, name === days ? '' : days, done ? 'read' : ''].filter(Boolean).join(', ')}
      accessibilityState={{ expanded: open }}
      onPress={() => {
        haptic.pick();
        onPress();
      }}
      style={({ pressed }) => [styles.part, pressed && { backgroundColor: c.fill }]}
    >
      <Txt v="h3" soft={done} style={{ flex: 1 }}>
        {name}
      </Txt>
      {name === days ? null : (
        <Txt v="ref" soft maxFontSizeMultiplier={cap.title}>
          {days.toUpperCase()}
        </Txt>
      )}
      {done ? <StateMark state="answered" size={22} /> : null}
      <Icon name={open ? 'down' : 'right'} size={18} color={c.text2} />
    </Pressable>
  );
}

function Days({ open, up, now, from, to, typed, onUp, onPickUp }: ScheduleProps & { from: number; to: number }) {
  const { c } = useTheme();
  const { plan, guide, notes } = open;
  const [shown, setShown] = useState<number | null>(null);
  const wrote = new Set(notes.map((n) => n.plan_day));
  return (
    <>
      {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((day) => {
        const done = now === null || day < now;
        const name = portionName(unitsOn(plan, day));
        const title = guideDay(guide?.guide, day)?.title;
        const opened = shown === day && day !== up;
        return (
          <View key={day}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={[`Day ${day}`, name, title, done ? 'read' : day === now ? 'where you are' : '', wrote.has(day) ? 'you wrote here' : ''].filter(Boolean).join(', ')}
              accessibilityState={{ expanded: opened }}
              onPress={() => {
                if (day === up) return onUp();
                haptic.pick();
                setShown(opened ? null : day);
              }}
              style={({ pressed }) => [styles.day, pressed && { backgroundColor: c.fill }]}
            >
              <View style={styles.disc}>
                {done ? (
                  <StateMark state="answered" size={26} />
                ) : (
                  <View style={[styles.number, day === now && { backgroundColor: c.primary }]}>
                    <Txt v="refSmall" color={day === now ? c.onPrimary : c.text2} maxFontSizeMultiplier={1.2} numberOfLines={1}>
                      {day}
                    </Txt>
                  </View>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Txt v="name" soft={done}>
                  {name}
                </Txt>
                {title ? (
                  <Txt v="note" soft numberOfLines={opened ? undefined : 2}>
                    {title}
                  </Txt>
                ) : null}
              </View>
              {wrote.has(day) ? <Icon name="note" size={17} color={c.text2} /> : null}
            </Pressable>
            {opened ? (
              <View style={styles.opened}>
                <DayNote guide={guide} day={day} />
                <Readings plan={plan} day={day} />
                <AfterReading open={open} day={day} typed={typed} more={done} />
                {day === now ? null : <Button small variant="outline" title={done ? 'Go back to this day' : 'Skip ahead to this day'} onPress={() => onPickUp(day)} style={{ alignSelf: 'flex-start', marginTop: 16 }} />}
              </View>
            ) : null}
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 24, paddingTop: 10 },
  byline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingTop: 10 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 14, rowGap: 2, marginTop: 10 },
  cards: { paddingHorizontal: 14, paddingTop: 22 },
  wholeHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, paddingHorizontal: 24, paddingTop: 32, paddingBottom: 12 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingVertical: 10, paddingHorizontal: 18 },
  day: { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 54, paddingVertical: 8, paddingHorizontal: 18 },
  disc: { width: 28, alignItems: 'center' },
  number: { minWidth: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  opened: { paddingLeft: 18, paddingRight: 18, paddingTop: 8, paddingBottom: 20, minHeight: TOUCH },
});
