/** A prayer that was answered: the day, and what happened. Params: id (the prayer). */
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MAX_PRAYER_ANSWER, type Note } from '@bible-cli/api-schema';
import { DateField } from '@/components/DateField';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { AboveKeyboard, Button, LinkText, ModalHeader, pageWidth, TextField, useBottomPad } from '@/components/ui';
import { dayOf, getNote, noteName, setAnswered } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';

export default function AnsweredPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const paddingBottom = useBottomPad(30);
  const [note, setNote] = useState<Note | null>(null);
  const [day, setDay] = useState(() => dayOf(Date.now()));
  const [how, setHow] = useState('');
  useEffect(() => {
    void getNote(id).then((n) => {
      // deleted meanwhile, or not a prayer any more
      if (n?.type !== 'prayer') return router.back();
      setNote(n);
      if (n.answered_on) setDay(n.answered_on);
      setHow(n.answer ?? '');
    });
  }, [id]);
  if (!note) return <View style={{ flex: 1, backgroundColor: c.raised }} />;

  const save = async () => {
    await setAnswered(note.id, { on: day, how });
    haptic.done();
    router.back();
  };
  const stillPraying = async () => {
    await setAnswered(note.id, null);
    haptic.pick();
    router.back();
  };
  const undo = () =>
    note.answer
      ? Alert.alert('Still praying for this?', 'What you wrote about how it was answered goes.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Still praying', style: 'destructive', onPress: () => void stillPraying() },
        ])
      : void stillPraying();

  return (
    <AboveKeyboard style={{ backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader title="Answered" left={<Button small variant="secondary" title="Cancel" onPress={() => router.back()} style={{ alignSelf: 'flex-start' }} />} right={<Button small title="Save" onPress={() => void save()} />} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[pageWidth, styles.page, { paddingBottom }]}>
        <Txt v="h2" heading numberOfLines={3} style={{ paddingHorizontal: 6 }}>
          {noteName(note) || 'A recorded prayer'}
        </Txt>
        <DateField label="When" day={day} onChange={setDay} latest={dayOf(Date.now())} />
        <TextField value={how} onChangeText={setHow} multiline placeholder="What happened? (optional)" accessibilityLabel="What happened, optional" maxLength={MAX_PRAYER_ANSWER} box={{ alignItems: 'flex-start' }} style={{ minHeight: 120, textAlignVertical: 'top' }} />
        {note.answered_on ? (
          <LinkText onPress={undo} style={{ marginLeft: 6 }}>
            I’m still praying for this
          </LinkText>
        ) : null}
      </ScrollView>
    </AboveKeyboard>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 18, paddingTop: 12, gap: 14 },
});
