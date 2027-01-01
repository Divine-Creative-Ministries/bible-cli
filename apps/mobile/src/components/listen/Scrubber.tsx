/** The chapter as a line. Drag the cursor along it and the phone clicks at every verse. */
import React, { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { startOf, verseAt, type ChapterTimes } from '@/data/narration';
import { haptic } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { listening, seek, skip } from '@/listen/player';
import { useTheme } from '@/theme/ThemeProvider';
import { cap } from '@/theme/tokens';
import { Txt } from '../Txt';

export const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function Scrubber({ times }: { times: ChapterTimes | null }) {
  const { c } = useTheme();
  // a fifth of a second is as fine as the line can show
  const time = useStore(listening, (l) => Math.round((l?.time ?? 0) * 5) / 5);
  const duration = useStore(listening, (l) => l?.duration ?? 0);
  const [width, setWidth] = useState(1);
  const [held, setHeld] = useState<number | null>(null);
  const last = useRef(0);
  const to = useRef(0);
  const move = (x: number) => {
    const at = Math.max(0, Math.min(1, x / width)) * duration;
    to.current = at;
    setHeld(at);
    const verse = times ? verseAt(times, at) : Math.floor(at / 15);
    if (verse !== last.current) haptic.tick();
    last.current = verse;
  };
  const drag = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onBegin: (e) => {
      last.current = -1;
      move(e.x);
    },
    onUpdate: (e) => move(e.x),
    onFinalize: () => {
      seek(to.current);
      setHeld(null);
    },
  });
  const at = held ?? time;
  const verse = times ? verseAt(times, at) : 0;
  const share = duration ? Math.min(1, at / duration) : 0;
  return (
    <View>
      <GestureDetector gesture={drag}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Place in the chapter"
          accessibilityValue={{ text: `${verse ? `Verse ${verse}, ` : ''}${minutes(at)} of ${minutes(duration)}` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => skip(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={styles.touch}
        >
          <View style={[styles.track, { backgroundColor: c.fillStrong }]} />
          <View style={[styles.track, styles.done, { backgroundColor: c.gold, width: share * width }]} />
          {/* where each verse begins, while a thumb is looking for one */}
          {held !== null && times
            ? times.starts.map((s, i) => (s === null || !i ? null : <View key={i} style={[styles.tick, { left: (s / duration) * width, backgroundColor: startOf(times, i + 1) <= at ? c.bg : c.text2 }]} />))
            : null}
          <View style={[styles.head, { left: share * width - 2, backgroundColor: c.text }, held !== null && styles.headHeld]} />
        </View>
      </GestureDetector>
      <View style={styles.marks} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Txt v="ref" soft maxFontSizeMultiplier={cap.chrome} style={styles.side}>
          {minutes(at)}
        </Txt>
        <Txt v="ref" color={held !== null ? c.gold : c.text2} maxFontSizeMultiplier={cap.chrome}>
          {verse ? `VERSE ${verse}` : ' '}
        </Txt>
        <Txt v="ref" soft maxFontSizeMultiplier={cap.chrome} style={[styles.side, { textAlign: 'right' }]}>
          {minutes(duration)}
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  touch: { height: 44, justifyContent: 'center' },
  track: { position: 'absolute', left: 0, right: 0, height: 5, borderRadius: 2.5 },
  done: { right: undefined },
  tick: { position: 'absolute', width: 1, height: 5 },
  head: { position: 'absolute', width: 5, height: 20, borderRadius: 1 },
  headHeld: { height: 30 },
  marks: { flexDirection: 'row', justifyContent: 'space-between' },
  side: { minWidth: 60 },
});
