import React from 'react';
import { StyleSheet, View } from 'react-native';
import { downloadPack, PACKS, packStates, type PackId } from '@/data/packs';
import { useStore } from '@/lib/store';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, TOUCH } from '@/theme/tokens';
import { Icon } from './Icon';
import { Txt } from './Txt';
import { Press } from './ui';

export function PackStatus({ id }: { id: PackId }) {
  const { c } = useTheme();
  const st = useStore(packStates, (s) => s[id]);
  if (PACKS[id].bundled || st.status === 'installed')
    return (
      <Txt v="note" soft>
        {PACKS[id].bundled ? 'Built in' : 'Downloaded'}
      </Txt>
    );
  if (st.status === 'downloading') {
    const done = Math.round(st.progress * 100);
    return (
      <View accessible accessibilityRole="progressbar" accessibilityLabel={`Downloading ${PACKS[id].title}`} accessibilityValue={{ min: 0, max: 100, now: done }} style={{ alignItems: 'flex-end', gap: 5 }}>
        <Txt v="ref">{done}%</Txt>
        <View style={[styles.track, { backgroundColor: c.fillStrong }]}>
          <View style={{ width: `${done}%`, height: 5, backgroundColor: c.text }} />
        </View>
      </View>
    );
  }
  return (
    <Press accessibilityLabel={`${st.status === 'error' ? 'Retry download of' : 'Download'} ${PACKS[id].title}, ${PACKS[id].sizeMB.toFixed(0)} megabytes`} onPress={() => downloadPack(id)} style={[styles.get, { backgroundColor: c.fill }]}>
      <Icon name="download" size={17} />
      <Txt v="label" maxFontSizeMultiplier={cap.chrome}>
        {st.status === 'error' ? 'Retry' : `${PACKS[id].sizeMB.toFixed(0)} MB`}
      </Txt>
    </Press>
  );
}

const styles = StyleSheet.create({
  track: { width: 64, height: 5, borderRadius: 3, overflow: 'hidden' },
  get: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: TOUCH, borderRadius: TOUCH / 2, paddingHorizontal: 14 },
});
