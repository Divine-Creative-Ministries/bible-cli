/**
 * A place to write inside a plan, or to say it instead. There's no Save: it's
 * kept as you go, as a note of your own in your journal, and it says who can
 * read it while you write. What you say is turned into words here too.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import type { Note, Plan } from '@bible-cli/api-schema';
import { useSettings } from '@/data/settings';
import { deleteNote, withWords, writeForPlan, type Written } from '@/data/user';
import type { FollowTyping } from '@/lib/followTyping';
import { haptic } from '@/lib/haptics';
import { keepRecorded } from '@/listen/keepRecorded';
import type { Recorded } from '@/listen/recorder';
import { editing } from '@/listen/writeDown';
import { usePrayersHidden } from '@/sync/devices';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, radius, TOUCH, type as ramp } from '@/theme/tokens';
import { Icon } from '../Icon';
import { Live, RecordButton, useRecorder } from '../spoken/Recorder';
import { Recordings, useVoices } from '../spoken/Recordings';
import { Txt } from '../Txt';
import { keyboard, LinkText, Press } from '../ui';

/** Long enough to finish a word, short enough that putting the phone away never costs you one. */
const PAUSE_MS = 700;

interface Props {
  plan: Plan;
  ask: Written;
  /** null is the same on every day */
  day: number | null;
  note: Note | null;
  /** what's there before you've written anything, like names an agent began a list with */
  start?: string;
  label: string;
  placeholder: string;
  lines?: number;
  /** a list of names, say, isn't something to record */
  silent?: boolean;
  typed: FollowTyping;
}

export function Writing({ plan, ask, day, note, start = '', label, placeholder, lines = 3, silent, typed }: Props) {
  const { c } = useTheme();
  const visibleDefault = useSettings((s) => s.notesVisibleDefault);
  const [text, setText] = useState(note?.body_md ?? start);
  const [focused, setFocused] = useState(false);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const prayersHidden = usePrayersHidden();
  const visible = chosen ?? note?.agent_visible ?? (ask.type === 'pray' && prayersHidden ? false : visibleDefault);

  // what's on the page and what's kept, for a save that happens after either has moved on
  const now = useRef({ text, visible, plan, ask, day });
  now.current = { text, visible, plan, ask, day };
  const kept = useRef({ id: note?.id ?? null, text: note?.body_md ?? start, visible: note?.agent_visible ?? null });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const line = useRef(Promise.resolve());
  const keep = useCallback((done: boolean) => {
    clearTimeout(timer.current);
    // one at a time, so a second save never starts a second note
    line.current = line.current
      .then(async () => {
        const { text: body, visible: seen, plan: p, ask: a, day: d } = now.current;
        const was = kept.current;
        if (body.trim() === was.text.trim() && (!was.id || was.visible === seen)) return;
        // cleared to start over, maybe: the note goes when you leave it empty
        if (!body.trim() && !done) return;
        const id = await writeForPlan(p, a, { id: was.id, day: d, text: body, visible: seen });
        kept.current = { id, text: body.trim(), visible: seen };
      })
      .catch(() => undefined); // the next change tries again
  }, []);
  useEffect(() => () => keep(true), [keep]);

  const voices = useVoices(note?.id);
  const keepVoice = (r: Recorded) => {
    clearTimeout(timer.current);
    const work = line.current.then(async () => {
      const { text: body, visible: seen, plan: p, ask: a, day: d } = now.current;
      const had = kept.current.id;
      const id = (await writeForPlan(p, a, { id: had, day: d, text: body, visible: seen, spoken: true }))!;
      kept.current = { id, text: body.trim(), visible: seen };
      try {
        await keepRecorded(r, id);
      } catch (e) {
        if (!had && !body.trim()) {
          await deleteNote(id).catch(() => undefined);
          kept.current = { id: null, text: '', visible: null };
        }
        throw e;
      }
    });
    line.current = work.catch(() => undefined);
    return work;
  };
  const { on: recording, start: record } = useRecorder(`${plan.id} ${day} ${label}`, keepVoice);
  // its words go under whatever is here, and are kept the way your own are
  useEffect(() => {
    if (!note?.id) return;
    return editing(note.id, (words) => {
      now.current.text = withWords(now.current.text, words);
      setText(now.current.text);
      keep(false);
      return true;
    });
  }, [note?.id, keep]);

  // changed or deleted in the journal, or on another device
  const had = useRef(!!note);
  useEffect(() => {
    if (focused) return;
    if (now.current.text.trim() !== kept.current.text.trim()) return; // yours is on its way
    if (!note && !had.current) return;
    had.current = !!note;
    kept.current = { id: note?.id ?? null, text: note?.body_md ?? '', visible: note?.agent_visible ?? null };
    setText(note?.body_md ?? '');
    setChosen(null);
  }, [note, focused]);

  const speak = silent || recording ? null : ask.type === 'pray' ? 'Record a prayer' : ask.type === 'question' ? 'Record your answer' : 'Record it';
  // asked for out loud, so that comes first until there's something here
  const first = !!ask.voice && !!speak && !voices.length && !text.trim();
  return (
    <View style={{ gap: 10 }}>
      {first ? <RecordButton big title={speak} label={`${speak}. ${ask.text}`} onPress={record} /> : null}
      {recording ? <Live /> : null}
      <Recordings voices={voices} empty={!text.trim()} />
      <TextInput
        {...typed.cursor(text, `${label}${day}`)}
        value={text}
        onChangeText={(t) => {
          setText(t);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => keep(false), PAUSE_MS);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          keep(true);
        }}
        multiline
        textAlignVertical="top"
        placeholder={first ? 'Or write it' : voices.length ? 'Add to it, if you like' : placeholder}
        accessibilityLabel={label}
        placeholderTextColor={c.text2}
        selectionColor={c.cursor}
        cursorColor={c.cursor}
        keyboardAppearance={keyboard(c)}
        style={[ramp.body, styles.field, { color: c.text, backgroundColor: c.fill, minHeight: 24 + lines * 24 }]}
      />
      {speak && !first ? <RecordButton title={voices.length ? 'Record more' : speak} label={`${voices.length ? 'Record more' : speak}. ${ask.text}`} onPress={record} style={{ alignSelf: 'flex-start' }} /> : null}
      {focused || note ? (
        <View style={[styles.foot, { marginVertical: -6 }]}>
          <Press
            accessibilityRole="switch"
            accessibilityLabel="Visible to your agents"
            accessibilityState={{ checked: visible }}
            onPress={() => {
              haptic.pick();
              setChosen(!visible);
              now.current.visible = !visible;
              keep(false);
            }}
            style={styles.who}
          >
            <Icon name={visible ? 'eye' : 'eyeOff'} size={18} color={c.text} />
            <Txt v="note" maxFontSizeMultiplier={cap.title} style={{ flexShrink: 1 }}>
              {visible ? 'Visible to your agents' : 'Hidden from agents'}
            </Txt>
          </Press>
          {note ? (
            <LinkText label={`${label}, in your journal`} onPress={() => router.push({ pathname: '/note', params: { id: note.id } })} style={{ alignSelf: 'center' }}>
              In your journal
            </LinkText>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { borderRadius: radius.m, paddingHorizontal: 15, paddingTop: 12, paddingBottom: 12 },
  foot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 14, paddingHorizontal: 4 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: TOUCH, flexShrink: 1 },
});
