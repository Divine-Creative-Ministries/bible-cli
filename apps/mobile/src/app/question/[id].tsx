import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Note, QuestionStatus } from '@bible-cli/api-schema';
import { showMenu } from '@/components/ActionMenu';
import { AnswerText } from '@/components/AnswerText';
import { Arriving } from '@/components/Arriving';
import { StateMark } from '@/components/marks';
import { NotePreview } from '@/components/NotePreview';
import { PassageCard, withScripts } from '@/components/Passage';
import { AgentBadge, COLUMNS } from '@/components/questions';
import { SpokenMark, useSpokenSeconds } from '@/components/spoken/Recordings';
import { Txt } from '@/components/Txt';
import { Button, Card, LinkText, pageWidth, Press, PushedHeader, RoundButton } from '@/components/ui';
import { deleteQuestion, getQuestion, moveQuestion, type BoardQuestion } from '@/data/questions';
import { useSettings } from '@/data/settings';
import { CAN_COME_BACK, notesForQuestion } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { useRevision } from '@/lib/store';
import { linkGoesToo } from '@/sync/links';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, TOUCH } from '@/theme/tokens';

const when = (ts: number) => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export default function QuestionDetail() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const translation = useSettings((s) => s.translation);
  const rev = useRevision('questions');
  const notesRev = useRevision('notes');
  const [q, setQ] = useState<BoardQuestion | null | undefined>();
  const [notes, setNotes] = useState<Note[]>([]);
  const spoken = useSpokenSeconds();

  useEffect(() => {
    getQuestion(id).then(setQ);
  }, [id, rev]);
  useEffect(() => {
    notesForQuestion(id).then(setNotes);
  }, [id, notesRev, rev]);

  if (!q)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <PushedHeader />
        {q === null ? <Arriving what="question" /> : null}
      </View>
    );

  const move = (s: QuestionStatus) => {
    if (s === q.status) return;
    haptic.pick();
    if (s === 'answered' && !q.answer) return router.push({ pathname: '/ask', params: { answer: q.id } });
    void moveQuestion(q.id, s);
  };
  const remove = () =>
    Alert.alert('Delete this question?', `“${q.text}” ${CAN_COME_BACK}${linkGoesToo('question', q.id)}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => (await deleteQuestion(q.id), router.back()) },
    ]);
  const ask = () => router.push({ pathname: '/send', params: { v: q.anchors.length ? String(q.anchors[0]!.start) : '', t: translation, question: q.text, q: q.id } });
  const note = () => router.push({ pathname: '/note', params: { q: q.id, a: q.anchors.map((a) => `${a.start}-${a.end}`).join(',') } });
  const answer = () => router.push({ pathname: '/ask', params: { answer: q.id } });
  const menu = () =>
    showMenu({
      items: [
        { label: q.answer ? 'Write a new answer' : 'Write my own answer', onPress: answer },
        { label: 'Ask an agent', onPress: ask },
        { label: 'Share this question', onPress: () => router.push({ pathname: '/share-link', params: { kind: 'question', id: q.id } }) },
        { label: 'Delete question', destructive: true, onPress: remove },
      ],
    });
  const researcher = q.status === 'researching' && q.researching_by?.kind === 'agent' ? q.researching_by : null;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader
        right={
          <>
            <RoundButton icon="send" label="Ask an agent" onPress={ask} />
            <RoundButton icon="note" label="Add note" onPress={note} />
            <RoundButton icon="more" label="More" onPress={menu} />
          </>
        }
      />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
        <Txt v="h1" heading style={{ paddingHorizontal: 24, paddingTop: 12 }}>
          {withScripts(q.text)}
        </Txt>
        <View style={styles.byline}>
          <AgentBadge source={q.source} size={24} named />
          <Txt v="small" soft>
            {q.source.kind === 'agent' ? 'added this' : 'You asked'} · {when(q.created_at)}
          </Txt>
        </View>

        {/* where it stands: shape, words, and a gold line under the current one */}
        <View style={styles.steps} accessibilityRole="tablist">
          {COLUMNS.map((col) => {
            const on = col.status === q.status;
            return (
              <Pressable key={col.status} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={col.title} onPress={() => move(col.status)} style={styles.step}>
                <View style={styles.stepRow}>
                  <StateMark state={col.status} size={19} />
                  <Txt v="label" soft={!on} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={cap.chrome} style={{ flexShrink: 1 }}>
                    {col.title}
                  </Txt>
                </View>
                <View style={[styles.underline, { backgroundColor: on ? c.gold : c.line }]} />
              </Pressable>
            );
          })}
        </View>

        {researcher ? (
          <View style={styles.working}>
            <AgentBadge source={researcher} size={28} working />
            <Txt v="small" style={{ flex: 1 }}>
              {researcher.display_name} is researching this. It will ask you before saving an answer.
            </Txt>
          </View>
        ) : null}

        {q.answer ? (
          <View style={{ paddingHorizontal: 24, paddingTop: 20 }}>
            <View style={styles.answerHead}>
              <AgentBadge source={q.answer.answered_by} size={28} named />
              <Txt v="small" soft>
                {q.answer.answered_by.kind === 'agent' ? 'answered' : 'Your answer'} · {when(q.answer.answered_at)}
              </Txt>
            </View>
            <AnswerText md={q.answer.body_md} />
          </View>
        ) : null}

        <View style={styles.cards}>
          {q.anchors.map((a) => (
            <PassageCard key={`q${a.start}-${a.end}`} start={a.start} end={a.end} bar={c.gold} />
          ))}
          {q.answer?.refs
            .filter((a) => !q.anchors.some((x) => x.start === a.start && x.end === a.end))
            .map((a) => (
              <PassageCard key={`a${a.start}-${a.end}`} start={a.start} end={a.end} />
            ))}
        </View>

        {q.answer?.sources.length ? (
          <View style={{ paddingHorizontal: 24, paddingTop: 20, gap: 6 }}>
            <Txt v="name" soft heading>
              Sources
            </Txt>
            <Txt v="code">{q.answer.sources.join('\n')}</Txt>
          </View>
        ) : null}
        {q.answer?.research_id ? (
          <LinkText onPress={() => router.push({ pathname: '/research/[id]', params: { id: q.answer!.research_id! } })} style={{ marginLeft: 24, marginTop: 14 }}>
            Read the full write-up
          </LinkText>
        ) : null}

        {!q.answer ? (
          <View style={styles.actions}>
            <Button icon="send" title="Ask an agent" onPress={ask} style={{ flexGrow: 1, flexBasis: 160 }} />
            <Button variant="outline" title="Write my own answer" onPress={answer} style={{ flexGrow: 1, flexBasis: 200 }} />
          </View>
        ) : null}

        <View style={styles.notesHead}>
          <Txt v="h3" heading style={{ flex: 1 }}>
            Notes{notes.length ? ` ${notes.length}` : ''}
          </Txt>
          <LinkText onPress={note} style={{ alignSelf: 'center' }}>
            Add note
          </LinkText>
        </View>
        <View style={[styles.cards, { paddingTop: 4 }]}>
          {notes.map((n) => (
            <Card key={n.id} onPress={() => router.push({ pathname: '/note', params: { id: n.id } })}>
              {n.title ? (
                <Txt v="h3" style={{ marginBottom: 4 }}>
                  {n.title}
                </Txt>
              ) : null}
              {n.body_md ? <NotePreview md={n.body_md} /> : null}
              {spoken.has(n.id) ? <SpokenMark seconds={spoken.get(n.id)!} soft={!!n.body_md} /> : null}
            </Card>
          ))}
          {!notes.length ? (
            <Txt soft style={{ paddingHorizontal: 10 }}>
              Jot down what you notice while you study this. Notes stay linked to the question.
            </Txt>
          ) : null}
        </View>

        <Press onPress={remove} style={styles.delete}>
          <Txt v="label" color={c.danger}>
            Delete question
          </Txt>
        </Press>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  byline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingHorizontal: 24, paddingTop: 12 },
  steps: { flexDirection: 'row', gap: 6, paddingHorizontal: 24, paddingTop: 14 },
  step: { flex: 1, minHeight: TOUCH, justifyContent: 'flex-end' },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  underline: { height: 3.5, borderRadius: 2, marginTop: 9 },
  working: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingTop: 20 },
  answerHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  cards: { paddingHorizontal: 14, paddingTop: 20, gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 18, paddingTop: 18 },
  notesHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingTop: 30, paddingBottom: 6 },
  delete: { minHeight: TOUCH, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 16, marginTop: 24 },
});
