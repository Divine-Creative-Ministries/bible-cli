/**
 * Ask sheet. New question: /ask?v=<verse ids>&status=<column>
 * Your own answer:        /ask?answer=<question id>
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { Anchor, QuestionStatus } from '@bible-cli/api-schema';
import { Icon } from '@/components/Icon';
import { clearSelection } from '@/components/reader/selection';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Button, Group, keyboard, Press, Row, TextField, Toggle, useBottomPad } from '@/components/ui';
import { verseTexts } from '@/data/bible';
import { answerQuestion, createQuestion, getQuestion, parseTags } from '@/data/questions';
import { useSettings } from '@/data/settings';
import { answerWaits, kvDrop, kvGet, kvSet } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { runs } from '@/lib/share';
import { useWriting } from '@/lib/writing';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, type } from '@/theme/tokens';

export default function AskSheet() {
  const paddingBottom = useBottomPad(40);
  const { c } = useTheme();
  const p = useLocalSearchParams<{ v?: string; status?: QuestionStatus; answer?: string }>();
  const translation = useSettings((s) => s.translation);
  const answering = !!p.answer;
  const [text, setText] = useState('');
  const [anchors, setAnchors] = useState<Anchor[]>(() => (p.v ? runs(p.v.split(',').map(Number)).map(([s, e]) => ({ start: s, end: e })) : []));
  const [tagInput, setTagInput] = useState('');
  const [tagError, setTagError] = useState<string | null>(null);
  const [quote, setQuote] = useState('');
  const [question, setQuestion] = useState<string | null>(null);
  const [alsoNote, setAlsoNote] = useState(true);
  /** one that was waiting is in the fields now. Closed without saving, it waits on as it is by then, or not at all when it was emptied */
  const waited = useRef(false);
  const now = useRef({ text, anchors });
  useEffect(() => void (now.current = { text, anchors }), [text, anchors]);
  useEffect(
    () => () => {
      if (waited.current) void (now.current.text.trim() ? kvSet(answerWaits(p.answer!), now.current) : kvDrop(answerWaits(p.answer!)));
    },
    [p.answer],
  );

  useEffect(() => {
    if (!p.answer) return;
    getQuestion(p.answer).then((q) => {
      if (!q) return;
      setQuestion(q.text);
      setAnchors(q.anchors);
    });
    // what you'd written when the app was closed on you
    void kvGet<{ text: string; anchors: Anchor[] }>(answerWaits(p.answer)).then((was) => {
      if (!was) return;
      waited.current = true;
      setText((t) => t || was.text);
      setAnchors(was.anchors);
    });
  }, [p.answer]);

  useEffect(() => {
    if (!anchors.length || answering) return setQuote('');
    const a = anchors[0]!;
    verseTexts(translation, a.start, Math.min(a.end, a.start + 2)).then((rows) => setQuote(rows.map((r) => r.text).join(' ')));
  }, [anchors, translation, answering]);

  /** Turns what's typed into tags. Returns them all, or null when part of it can't be read. */
  const addTags = (): Anchor[] | null => {
    if (!tagInput.trim()) return anchors;
    const { anchors: more, bad } = parseTags(tagInput);
    const all = [...anchors, ...more.filter((m) => !anchors.some((x) => x.start === m.start && x.end === m.end))];
    setAnchors(all);
    setTagError(bad.length ? `Couldn’t read “${bad.join('”, “')}”` : null);
    setTagInput(bad.join(', '));
    return bad.length ? null : all;
  };

  const canSave = text.trim().length > 1;
  useWriting(!canSave ? null : answering ? { kind: 'answer', id: p.answer!, text, anchors } : { kind: 'question', id: null, text: text.trim(), anchors });
  const save = async () => {
    if (!canSave) return;
    const tags = addTags();
    if (!tags) return; // the field says which part it couldn't read
    if (answering) {
      await answerQuestion(p.answer!, { body_md: text, refs: tags, alsoAsNote: alsoNote });
      waited.current = false;
      await kvDrop(answerWaits(p.answer!));
    } else {
      await createQuestion({ text, anchors: tags, status: p.status ?? 'inbox' });
      clearSelection();
    }
    haptic.done();
    router.back();
  };

  const tagLabel = useMemo(() => anchors.map((a) => passageName(a.start, a.end)), [anchors]);

  return (
    // ScrollView as the sheet's root (iOS form sheets pin their scroll view to the
    // sheet frame); the sheet manages the keyboard natively.
    <ScrollView contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: c.raised }} contentContainerStyle={[styles.wrap, { paddingBottom }]}>
      <NavButtons sheet />
      <View style={styles.head}>
        <Button small variant="secondary" title="Cancel" onPress={() => router.back()} />
        <Txt v="name" heading numberOfLines={1} maxFontSizeMultiplier={cap.chrome} style={{ flexShrink: 1 }}>
          {answering ? 'Your answer' : 'New question'}
        </Txt>
        <Button small title="Save" onPress={save} disabled={!canSave} />
      </View>

      {answering && question ? (
        <Txt soft style={{ paddingHorizontal: 6 }}>
          {question}
        </Txt>
      ) : null}

      <TextInput
        value={text}
        onChangeText={setText}
        autoFocus
        multiline
        placeholder={answering ? 'What did you find?' : 'What do you want to understand?'}
        accessibilityLabel={answering ? 'Your answer' : 'Your question'}
        placeholderTextColor={c.text2}
        selectionColor={c.cursor}
        keyboardAppearance={keyboard(c)}
        style={[answering ? type.body : type.h2, styles.input, { color: c.text }]}
      />

      {quote ? (
        <Text style={[type.quote, { fontSize: 17, lineHeight: 26, color: c.text2, paddingHorizontal: 6 }]} numberOfLines={3}>
          {quote}
        </Text>
      ) : null}

      {tagLabel.length ? (
        <View style={styles.tags}>
          {tagLabel.map((t, i) => (
            <Press key={t + i} accessibilityLabel={`Remove ${t}`} hitSlop={4} onPress={() => setAnchors((a) => a.filter((_, j) => j !== i))} style={[styles.tag, { backgroundColor: c.fill }]}>
              <Txt v="ref">{t}</Txt>
              <Icon name="close" size={14} color={c.text2} />
            </Press>
          ))}
        </View>
      ) : null}
      <TextField
        value={tagInput}
        onChangeText={setTagInput}
        onSubmitEditing={addTags}
        onBlur={addTags}
        placeholder={answering ? 'Passages your answer cites (e.g. Rom 8:28)' : 'Tag passages (optional), e.g. John 15:5, Rom 8'}
        accessibilityLabel={answering ? 'Passages your answer cites' : 'Tag passages, optional'}
        autoCorrect={false}
        returnKeyType="done"
        style={{ fontSize: 16 }}
      />
      {tagError ? (
        <Txt v="small" color={c.danger} accessibilityLiveRegion="polite" style={{ paddingHorizontal: 6 }}>
          {tagError}
        </Txt>
      ) : null}

      {answering ? (
        <Group style={{ marginHorizontal: 0 }}>
          <Row title="Also save as a note" subtitle="A conclusion note linked to this question, in Journal → Notes" right={<Toggle value={alsoNote} onValueChange={setAlsoNote} label="Also save as a note" />} last />
        </Group>
      ) : (
        <Txt v="small" soft style={{ paddingHorizontal: 6 }}>
          It waits in Questions. Agents you connect can see what’s open and offer to look into it, and they ask before saving an answer.
        </Txt>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 18, paddingTop: 24, gap: 14, width: '100%', maxWidth: 640, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  input: { minHeight: 92, textAlignVertical: 'top', paddingHorizontal: 6 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 18, paddingHorizontal: 13, minHeight: 36 },
});
