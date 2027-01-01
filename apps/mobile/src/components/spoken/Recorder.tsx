/**
 * The button that starts a recording, and what takes its place while there is
 * one. Nothing is lost by leaving: a recording stops and is kept.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { runTime, runTimeSaid } from '@/data/user';
import { useStore } from '@/lib/store';
import { useKeyboardUp } from '@/lib/useKeyboardUp';
import { dropRecording, finishRecording, MOST_SECONDS, pauseRecording, resumeRecording, startRecording, taking, type Recorded } from '@/listen/recorder';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { cap, radius, TOUCH } from '@/theme/tokens';
import { Icon } from '../Icon';
import { Txt } from '../Txt';
import { Button, Press } from '../ui';
import { VoiceFan } from './VoiceFan';

export function useRecorder(id: string, keep: (r: Recorded) => Promise<unknown>) {
  const mine = useStore(taking, (t) => (t?.key === id ? t.status : null));
  // whatever is on the page when it's over, not when it began
  const latest = useRef(keep);
  latest.current = keep;
  const start = () => {
    Keyboard.dismiss();
    void startRecording(id, (r) => latest.current(r));
  };
  useEffect(
    () => () => {
      if (taking.get()?.key === id) void finishRecording();
    },
    [id],
  );
  return { on: !!mine, start };
}

/** `big` is for where speaking is what's asked for. */
export function RecordButton({ title = 'Record', label, big, onPress, style }: { title?: string; label?: string; big?: boolean; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return <Button title={title} label={label} icon="mic" small={!big} variant={big ? 'primary' : 'secondary'} onPress={onPress} style={style} />;
}

/** A recording under way: the fan, with the button that ends it where its light comes from. Smaller while the keyboard is up. */
export function Live() {
  return (
    <Field field="night">
      <Panel />
    </Field>
  );
}

function Panel() {
  const { c } = useTheme();
  const t = useStore(taking);
  const typing = useKeyboardUp();
  const [room, setRoom] = useState(0);
  if (!t) return null;
  const { status, seconds } = t;
  const going = status === 'on' || status === 'paused';
  const left = MOST_SECONDS - seconds;
  const soon = left < 120 && going;
  const words = soon ? `Stops by itself in ${runTime(left)}` : { starting: 'Getting the microphone…', on: 'Recording', paused: 'Paused', ending: 'Keeping it…', stuck: 'It couldn’t be kept. Your phone may be full.' }[status];
  const drop = () => {
    if (seconds < 4) return void dropRecording();
    Alert.alert('Throw this recording away?', `It’s ${runTimeSaid(seconds)} long, and can’t be brought back.`, [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Throw it away', style: 'destructive', onPress: () => void dropRecording() },
    ]);
  };
  const wide = typing ? 108 : Math.min(300, room);
  // it fills the arch, as near as a finger lets it
  const hub = typing ? TOUCH : Math.max(TOUCH, Math.round(wide * 0.215));
  const fan = <VoiceFan levels={t.tail} width={wide} quiet={status !== 'on'} />;
  const time = (
    <View accessible accessibilityRole="timer" accessibilityLabel={`${words}. ${runTimeSaid(seconds)}`} style={[styles.time, typing ? { alignItems: 'flex-start', flex: 1 } : null]}>
      <Txt v="ref" maxFontSizeMultiplier={cap.title} style={{ fontSize: 23, lineHeight: 29 }}>
        {runTime(seconds)}
      </Txt>
      {/* with the keyboard up there's only room for what you'd want to know */}
      {typing && !soon && status !== 'stuck' ? null : (
        <Txt v="small" soft maxFontSizeMultiplier={cap.title} style={{ textAlign: typing ? 'left' : 'center' }}>
          {words}
        </Txt>
      )}
    </View>
  );
  const done = (
    <Press
      accessibilityLabel={status === 'stuck' ? 'Try to keep it again' : 'Done. Keep the recording'}
      onPress={() => void finishRecording()}
      disabled={!going && status !== 'stuck'}
      style={[styles.round, { width: hub, height: hub, borderRadius: hub / 2, backgroundColor: c.gold }]}
      dip={0.92}
    >
      {status === 'ending' || status === 'starting' ? <ActivityIndicator color={c.onGold} /> : status === 'stuck' ? <Icon name="restore" size={24} color={c.onGold} /> : <View style={{ width: hub * 0.32, height: hub * 0.32, borderRadius: 4, backgroundColor: c.onGold }} />}
    </Press>
  );
  const pause = going ? (
    <Press accessibilityLabel={status === 'on' ? 'Pause' : 'Go on recording'} onPress={status === 'on' ? pauseRecording : resumeRecording} style={[styles.round, styles.side, { backgroundColor: c.fill }]}>
      <Icon name={status === 'on' ? 'pause' : 'mic'} size={22} />
    </Press>
  ) : (
    <View style={styles.side} />
  );
  if (typing) {
    return (
      <View style={[styles.panel, styles.low, { backgroundColor: c.bg }]}>
        {fan}
        {time}
        {pause}
        {done}
      </View>
    );
  }
  return (
    <View style={[styles.panel, { backgroundColor: c.bg }]}>
      <View onLayout={(e) => setRoom(e.nativeEvent.layout.width)} style={{ alignItems: 'center' }}>
        {room ? fan : null}
        <View style={[styles.controls, { marginTop: -hub / 2 }]}>
          <Press accessibilityLabel="Throw the recording away" onPress={drop} disabled={status === 'ending'} style={[styles.round, styles.side, { backgroundColor: c.fill, marginTop: hub / 2 + 12 }]}>
            <Icon name="trash" size={22} />
          </Press>
          <View style={styles.middle}>
            {done}
            {time}
          </View>
          <View style={{ marginTop: hub / 2 + 12 }}>{pause}</View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: radius.l, padding: 16 },
  low: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  controls: { flexDirection: 'row', alignItems: 'flex-start', alignSelf: 'stretch', justifyContent: 'space-between' },
  middle: { flex: 1, alignItems: 'center', gap: 8 },
  time: { alignItems: 'center' },
  round: { alignItems: 'center', justifyContent: 'center' },
  side: { width: 50, height: 50, borderRadius: 25 },
});
