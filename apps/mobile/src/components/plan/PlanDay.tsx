/**
 * One day of a reading plan, opened up: what to know before reading, what to
 * read, and whatever there is to do once you have. An agent may have put any of
 * it there, or none. A plan without a guide is just its readings.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { askKey, asksOn, covered, guideDay, type Ask, type Note, type Plan, type QuizAnswer } from '@bible-cli/api-schema';
import { quote } from '@/data/quote';
import { useSettings } from '@/data/settings';
import { inOwnWords, paceOf, peopleFor, portionName, spokenSeconds, unitsOn, writtenFor, type PlanGuide } from '@/data/user';
import type { FollowTyping } from '@/lib/followTyping';
import { haptic } from '@/lib/haptics';
import { createStore, useRevision } from '@/lib/store';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, TOUCH, type as ramp } from '@/theme/tokens';
import { Icon } from '../Icon';
import { AgentMark, StateMark } from '../marks';
import { NotePreview } from '../NotePreview';
import { withScripts } from '../Passage';
import { openAt, openChapter } from '../reader/travel';
import { RecordButton } from '../spoken/Recorder';
import { SpokenMark, useSpokenSeconds } from '../spoken/Recordings';
import { Txt } from '../Txt';
import { Button, Card, Press } from '../ui';
import { Quiz } from './Quiz';
import { Writing } from './Writing';

/** The plan you last opened a reading from. Two plans can share a chapter, and its end belongs to this one. */
export const readingBy = createStore<string | null>(null);
/** A chapter opens at its top, as several do, and part of one at its first verse. */
export function readUnit(u: Plan['units'][number], planId: string | null = null) {
  readingBy.set(planId);
  if (u.start % 1000 <= 1 && u.end % 1000 === 999) openChapter(Math.floor(u.start / 1e6), Math.floor(u.start / 1e3) % 1000);
  else openAt(u.start, { end: u.end });
}

/** Everything there is about a plan on this phone. */
export interface OpenPlan {
  plan: Plan;
  guide: PlanGuide | null;
  notes: Note[];
  /** what you chose in its quizzes */
  answers: QuizAnswer[];
  /** the lists of people that are yours by now, empty or not */
  started: Set<string>;
}

export function Readings({ plan, day }: { plan: Plan; day: number }) {
  const { c } = useTheme();
  const first = (day - 1) * paceOf(plan);
  return (
    <View>
      {unitsOn(plan, day).map((u, i) => {
        const done = first + i < plan.cursor;
        const name = portionName([u]);
        return (
          <View key={first + i} style={[styles.unit, { borderTopColor: c.line }]}>
            <StateMark state={done ? 'answered' : 'inbox'} size={26} />
            <Txt v="h3" soft={done} accessibilityLabel={done ? `${name}, read` : name} style={{ flex: 1 }}>
              {name}
            </Txt>
            <Button small title={done ? 'Open' : 'Read'} variant={done ? 'secondary' : 'primary'} label={`${done ? 'Open' : 'Read'} ${name}`} onPress={() => readUnit(u, plan.id)} />
          </View>
        );
      })}
    </View>
  );
}

/** What to know before reading, in the agent's words. */
export function DayNote({ guide, day }: { guide: PlanGuide | null; day: number }) {
  const note = guideDay(guide?.guide, day)?.note;
  if (!note) return null;
  return (
    <View style={styles.note}>
      {guide!.by ? <AgentMark name={guide!.by} size={24} /> : null}
      <Txt style={{ flex: 1 }}>{withScripts(note)}</Txt>
    </View>
  );
}

/**
 * What there is after the reading, and anything else you've kept for this day: a note on
 * one of its verses, or one of your own. `more` is for a day you've come to, which has room for another.
 */
export function AfterReading({ open, day, typed, more }: { open: OpenPlan; day: number; typed: FollowTyping; more: boolean }) {
  const { c } = useTheme();
  const { plan, guide, notes, answers, started } = open;
  const asks = asksOn(guide?.guide, day);
  const keys = new Set(asks.flatMap((a) => (a.type === 'quiz' ? a.questions.flatMap((q) => inOwnWords(q) ?? []) : [a])).map(askKey));
  const others = notes.filter((n) => n.plan_day === day && !keys.has(n.plan_ask ?? ''));
  if (!asks.length && !others.length && !more) return null;
  const add = (record: boolean) => {
    const a = unitsOn(plan, day).map((u) => `${u.start}-${u.end}`).join(',');
    router.push({ pathname: '/note', params: { a, plan: plan.id, day: String(day), ...(record ? { record: '1' } : {}) } });
  };
  return (
    <View style={[styles.after, { borderTopColor: c.line }]}>
      <Txt v="name" soft heading>
        After you read
      </Txt>
      {asks.map((a) =>
        a.type === 'quiz' ? (
          <Quiz key={`${day}${askKey(a)}`} {...{ plan, ask: a, day, notes, answers, typed }} />
        ) : a.type === 'verse' ? (
          <Remember key={`${day}${askKey(a)}`} at={a.at} />
        ) : (
          <View key={`${day}${askKey(a)}`} style={{ gap: 10 }}>
            <Txt v="h3">{withScripts(a.text)}</Txt>
            {a.type === 'pray' ? <People {...{ plan, ask: a, notes, started, typed }} /> : null}
            <Writing
              plan={plan}
              ask={a}
              day={day}
              note={writtenFor(notes, a, day)}
              label={a.type === 'question' ? `Your answer. ${a.text}` : a.type === 'pray' ? `Your prayer. ${a.text}` : a.text}
              placeholder={a.type === 'question' ? 'Your answer' : a.type === 'pray' ? 'Write a prayer' : 'Write what comes to mind'}
              typed={typed}
            />
          </View>
        ),
      )}
      {others.length ? <Others notes={others} /> : null}
      {more ? (
        <View style={styles.add}>
          <Button small variant="secondary" icon="pen" title="Write a note" label={`Write a note for day ${day}`} onPress={() => add(false)} />
          <RecordButton title="Record one" label={`Record a note for day ${day}`} onPress={() => add(true)} />
        </View>
      ) : null}
    </View>
  );
}

/** What you've kept on a day that nothing in the plan asked for. */
function Others({ notes }: { notes: Note[] }) {
  const { c } = useTheme();
  const spoken = useSpokenSeconds();
  return (
    <>
      {notes.map((n) => {
        const seconds = spoken.get(n.id);
        return (
          <Card key={n.id} onPress={() => router.push({ pathname: '/note', params: { id: n.id } })} style={{ backgroundColor: c.fill, gap: 4 }}>
            {n.title ? <Txt v="name">{n.title}</Txt> : null}
            {n.body_md ? <NotePreview md={n.body_md} /> : null}
            {seconds ? <SpokenMark seconds={seconds} /> : null}
          </Card>
        );
      })}
    </>
  );
}

/** The same list every day. An agent may have begun it; from your first change it's yours. */
function People({ plan, ask, notes, started, typed }: { plan: Plan; ask: Extract<Ask, { type: 'pray' }>; notes: Note[]; started: Set<string>; typed: FollowTyping }) {
  const names = peopleFor(ask, notes, started);
  return <Writing plan={plan} ask={ask} day={null} note={writtenFor(notes, ask, null)} start={names.join('\n')} label="People to pray for, one on each line" placeholder="Who you’re praying for, one on each line" lines={Math.max(1, names.length)} silent typed={typed} />;
}

/** A verse to say from memory: cover it, try, and look. */
function Remember({ at }: { at: { ref: string; start: number; end: number } }) {
  const { c } = useTheme();
  const translation = useSettings((s) => s.translation);
  const [text, setText] = useState('');
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let live = true;
    void quote(translation, at.start, at.end).then((t) => live && setText(t), () => undefined);
    return () => {
      live = false;
    };
  }, [translation, at.start, at.end]);
  return (
    <Press
      dip={0.985}
      accessibilityLabel={hidden ? `${at.ref}, covered. Show it` : `Remember ${at.ref}. ${text} Cover it`}
      onPress={() => {
        haptic.pick();
        setHidden(!hidden);
      }}
      style={[styles.verse, { backgroundColor: c.fill }]}
    >
      <Txt v="h3">A verse to remember</Txt>
      <Text style={[ramp.quote, { color: c.text }]}>{hidden ? covered(text) : text}</Text>
      <View style={styles.cover}>
        <Txt v="ref" style={{ flex: 1 }}>
          {at.ref}
        </Txt>
        <Icon name={hidden ? 'eye' : 'eyeOff'} size={18} color={c.text} />
        <Txt v="label">{hidden ? 'Show it' : 'Cover it'}</Txt>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  unit: { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 58, borderTopWidth: 1 },
  note: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  after: { borderTopWidth: 1, paddingTop: 16, marginTop: 4, gap: 18 },
  add: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  verse: { borderRadius: radius.m, padding: 15, gap: 8 },
  cover: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: TOUCH - 12 },
});
