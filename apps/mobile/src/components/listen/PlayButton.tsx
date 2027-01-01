/** Play and pause, with the chapter going round it as a ring when there's room for nothing longer. */
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { haptic } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { listening, toggle } from '@/listen/player';
import { useTheme } from '@/theme/ThemeProvider';
import { Cursor } from '../brand';
import { Press } from '../ui';

export function PlayButton({ size, ring }: { size: number; ring?: boolean }) {
  const { c } = useTheme();
  const status = useStore(listening, (l) => l?.status ?? 'paused');
  const share = useStore(listening, (l) => (ring && l?.duration ? Math.round((l.time / l.duration) * 200) / 200 : 0));
  const going = status === 'playing' || status === 'waiting';
  // every jump is a wait, and most are over before there's any use in saying so
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (status !== 'waiting') return;
    const soon = setTimeout(() => setLong(true), 300);
    return () => {
      clearTimeout(soon);
      setLong(false);
    };
  }, [status]);
  const r = size / 2 - 1.5;
  const round = 2 * Math.PI * r;
  const inner = ring ? size - 10 : size;
  const glyph = inner * 0.46;
  return (
    <Press
      dip={0.93}
      accessibilityLabel={status === 'failed' ? 'Try again' : going ? 'Pause' : 'Play'}
      accessibilityState={{ busy: long }}
      onPress={() => {
        haptic.pick();
        toggle();
      }}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      {ring ? (
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.fillStrong} strokeWidth={3} fill="none" />
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.gold} strokeWidth={3} fill="none" strokeDasharray={`${round * share} ${round}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        </Svg>
      ) : null}
      <View style={[styles.face, { width: inner, height: inner, borderRadius: inner / 2, backgroundColor: c.gold }]}>
        {long ? (
          <Cursor height={glyph} width={Math.max(4, glyph * 0.28)} color={c.onGold} />
        ) : (
          <Svg width={glyph} height={glyph} viewBox="0 0 24 24">
            {going ? <Path d="M4.5 3h5v18h-5zM14.5 3h5v18h-5z" fill={c.onGold} /> : <Path d="M6.5 2.5L22 12L6.5 21.5z" fill={c.onGold} />}
          </Svg>
        )}
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({ face: { alignItems: 'center', justifyContent: 'center' } });
