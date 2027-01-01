/** What's being read, just above the tabs. It stays while you move around the app. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { voiceById } from '@/data/narration';
import { chapterName } from '@/lib/names';
import { useStore } from '@/lib/store';
import { close, listening } from '@/listen/player';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, miniPlayer, motion } from '@/theme/tokens';
import { Icon } from '../Icon';
import { Txt } from '../Txt';
import { Press } from '../ui';
import { PlayButton } from './PlayButton';

export function MiniPlayer({ width }: { width: number }) {
  const { c } = useTheme();
  const name = useStore(listening, (l) => (l ? chapterName(l.book, l.chapter) : null));
  const line = useStore(listening, (l) => (!l ? '' : l.status === 'failed' ? 'Can’t reach the recording' : l.resting ? `Go on from verse ${Math.max(1, l.verse)}` : l.verse ? `Verse ${l.verse}` : voiceById(l.voice).name));
  const resting = useStore(listening, (l) => !!l?.resting);
  if (!name) return null;
  return (
    <Animated.View entering={FadeInDown.duration(motion.base)} exiting={FadeOutDown.duration(motion.quick)} style={[styles.bar, { width, backgroundColor: c.bg, boxShadow: '0px 6px 18px rgba(10,8,14,0.24)' }]}>
      <PlayButton size={46} ring />
      <Press dip={0.985} accessibilityLabel={`${name}. ${line}. Open the player`} onPress={() => router.push('/listen')} style={styles.words}>
        <Txt v="name" numberOfLines={1} maxFontSizeMultiplier={cap.chrome}>
          {name}
        </Txt>
        <Txt v="ref" soft numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ marginTop: -1 }}>
          {line}
        </Txt>
      </Press>
      <Press accessibilityLabel={resting ? 'Put it away' : 'Stop listening'} onPress={close} dip={0.92} style={styles.close}>
        <Icon name="close" size={19} color={c.text2} />
      </Press>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { height: miniPlayer.height, borderRadius: miniPlayer.height / 2, marginBottom: miniPlayer.gap, flexDirection: 'row', alignItems: 'center', paddingLeft: 7, paddingRight: 4 },
  words: { flex: 1, height: '100%', justifyContent: 'center', paddingLeft: 13 },
  close: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
});
