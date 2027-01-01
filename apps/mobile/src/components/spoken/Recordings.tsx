/** The recordings of a note: each one to play, and where its words have got to. */
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import * as Sharing from 'expo-sharing';
import { deleteVoice, kvGet, runTime, runTimeSaid, spokenSeconds, voicesOf, type VoiceHere } from '@/data/user';
import { useRevision, useStore } from '@/lib/store';
import { soundFile, forgetSound, namedCopy } from '@/listen/soundFile';
import { closeSpoken, hearing, playSpoken } from '@/listen/spoken';
import { writeDown, writing } from '@/listen/writeDown';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, radius, TOUCH } from '@/theme/tokens';
import { showMenu } from '../ActionMenu';
import { Cursor } from '../brand';
import { Icon } from '../Icon';
import { Txt } from '../Txt';
import { LinkText, Press } from '../ui';
import { levelsOf, Shape } from './Shape';

/** What's been said in a note, kept up to date. */
export function useVoices(noteId: string | null | undefined): VoiceHere[] {
  const rev = useRevision('notes');
  const [voices, setVoices] = useState<VoiceHere[]>([]);
  useEffect(() => {
    if (!noteId) return setVoices([]);
    let live = true;
    voicesOf(noteId).then(
      (v) => live && setVoices(v),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [noteId, rev]);
  return voices;
}

/** How long each note's recordings are together, for lists of notes. */
export function useSpokenSeconds(): ReadonlyMap<string, number> {
  const rev = useRevision('notes');
  const [seconds, setSeconds] = useState<ReadonlyMap<string, number>>(new Map());
  useEffect(() => {
    let live = true;
    void spokenSeconds().then((m) => live && setSeconds(m), () => undefined);
    return () => {
      live = false;
    };
  }, [rev]);
  return seconds;
}

/** `empty` is a note with no words in it. `onGone` is called when deleting a recording left nothing of the note. */
export function Recordings({ voices, empty, onGone }: { voices: VoiceHere[]; empty: boolean; onGone?: () => void }) {
  // a recording stops when its page is put away
  useEffect(() => () => closeSpoken(), []);
  if (!voices.length) return null;
  return (
    <View style={{ gap: 10 }}>
      {voices.map((v, i) => (
        <One key={v.id} v={v} n={voices.length > 1 ? i + 1 : 0} empty={empty} onGone={onGone} />
      ))}
    </View>
  );
}

function One({ v, n, empty, onGone }: { v: VoiceHere; n: number; empty: boolean; onGone?: () => void }) {
  const { c } = useTheme();
  const h = useStore(hearing, (x) => (x?.id === v.id ? x : null));
  const words = useStore(writing, (w) => w[v.id]);
  const [full, setFull] = useState(false);
  const here = v.here >= v.parts;
  useEffect(() => {
    if (!here) void kvGet<boolean>('voicesFull').then((f) => setFull(!!f), () => undefined);
  }, [here]);
  const levels = useMemo(() => levelsOf(v.shape), [v.shape]);
  const [width, setWidth] = useState(0);

  const playing = h?.status === 'playing' || h?.status === 'opening';
  const length = h?.duration || v.seconds;
  const at = h && length ? Math.min(1, h.time / length) : 0;
  const name = n ? `Recording ${n}` : 'Recording';
  const seek = (to: number) => void playSpoken(v, Math.max(0, Math.min(length - 0.2, to)));

  const send = async () => {
    try {
      const file = await soundFile(v);
      if (!file) return;
      await Sharing.shareAsync((await namedCopy(file, v.created_at)).uri, { mimeType: 'audio/mp4', UTI: 'com.apple.m4a-audio', dialogTitle: 'Send the recording' });
    } catch {
      Alert.alert('The recording couldn’t be sent', 'Please try again.');
    }
  };
  const remove = () =>
    Alert.alert('Delete this recording?', empty ? 'It has no words, so nothing is left of it. This can’t be undone.' : 'The words stay, and the sound is erased from all your devices. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (hearing.get()?.id === v.id) closeSpoken();
          const { noteGone } = await deleteVoice(v.id);
          forgetSound(v.id);
          if (noteGone) onGone?.();
        },
      },
    ]);

  return (
    <View style={[styles.box, { backgroundColor: c.fill }]}>
      <View style={styles.row}>
        <Press
          dip={0.92}
          accessibilityLabel={`${playing ? 'Pause' : 'Play'}. ${name}, ${runTimeSaid(v.seconds)}`}
          accessibilityState={{ disabled: !here, busy: h?.status === 'opening' }}
          disabled={!here}
          onPress={() => void playSpoken(v)}
          style={[styles.play, { backgroundColor: c.primary, opacity: here ? 1 : 0.4 }]}
        >
          <Icon name={playing ? 'pause' : 'play'} size={20} color={c.primaryIcon} />
        </Press>
        <Press
          dip={1}
          disabled={!here}
          accessible={here}
          accessibilityRole="adjustable"
          accessibilityLabel={`Place in ${name.toLowerCase()}`}
          accessibilityValue={{ text: `${runTimeSaid(h?.time ?? 0)} of ${runTimeSaid(length)}` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => seek((h?.time ?? 0) + (e.nativeEvent.actionName === 'increment' ? 10 : -10))}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          onPress={(e: GestureResponderEvent) => width && seek((e.nativeEvent.locationX / width) * length)}
          style={styles.shape}
        >
          <Shape levels={levels} at={at} height={28} lit={c.text} dim={h ? c.fillStrong : c.text2} />
        </Press>
        <Txt v="ref" maxFontSizeMultiplier={cap.chrome} accessibilityElementsHidden importantForAccessibility="no">
          {runTime(h && (h.time > 0 || playing) ? h.time : v.seconds)}
        </Txt>
        <Press
          accessibilityLabel={`More for ${name.toLowerCase()}`}
          onPress={() => showMenu({ title: `${name}, ${runTime(v.seconds)}`, items: [...(here ? [{ label: 'Send it to somebody', onPress: () => void send() }] : []), { label: 'Delete the recording', destructive: true, onPress: remove }] })}
          style={styles.more}
        >
          <Icon name="more" size={20} />
        </Press>
      </View>
      <Words v={v} here={here} full={full} failed={h?.status === 'failed'} words={words} empty={empty} />
    </View>
  );
}

/** One line under a recording, only when there's something to say. */
function Words({ v, here, full, failed, words, empty }: { v: VoiceHere; here: boolean; full: boolean; failed: boolean; words: 'working' | 'later' | 'never' | undefined; empty: boolean }) {
  const { c } = useTheme();
  const say = (text: string, link?: string) => (
    <View style={styles.words}>
      <Txt v="note" soft accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}>
        {text}
      </Txt>
      {link ? (
        <LinkText onPress={() => void writeDown(v.id)}>{link}</LinkText>
      ) : null}
    </View>
  );
  if (!here) return say(full ? 'The sound is only on the device you recorded it on. There’s no more room to share recordings.' : 'Still on its way from your other device.');
  if (failed) return say('This recording couldn’t be played.');
  if (words === 'working') {
    return (
      <View style={styles.words}>
        <Txt v="note" soft accessibilityLiveRegion="polite">
          Turning it into words
        </Txt>
        <Cursor height={13} color={c.text2} />
      </View>
    );
  }
  if (v.heard) return empty ? say('No words were heard in it.') : null;
  if (words === 'never') return say('This phone can’t turn speech into words, so write them yourself if you want them.');
  if (words === 'later') return say('It couldn’t be turned into words just now. This phone tries again by itself.', 'Try now');
  return say('Not written down yet.', 'Turn it into words');
}

/** "a recording, 1:32", for lists of notes. */
export function SpokenMark({ seconds, soft = true }: { seconds: number; soft?: boolean }) {
  const { c } = useTheme();
  return (
    <View accessible accessibilityLabel={`Recording, ${runTimeSaid(seconds)}`} style={styles.mark}>
      <Icon name="mic" size={15} color={soft ? c.text2 : c.text} />
      <Txt v="refSmall" soft={soft} maxFontSizeMultiplier={cap.title}>
        {runTime(seconds)}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.l, padding: 10, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  play: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
  shape: { flex: 1, height: TOUCH, justifyContent: 'center' },
  more: { width: TOUCH, height: TOUCH, marginHorizontal: -4, alignItems: 'center', justifyContent: 'center' },
  words: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, paddingHorizontal: 6, paddingBottom: 4 },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
