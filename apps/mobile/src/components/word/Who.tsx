/** Who or where the word you're holding is, over the Greek or Hebrew of it. One thing to press, which leads to their page. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import type { Who } from '@/data/who';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { Icon } from '../Icon';
import { Txt } from '../Txt';
import { Group, Press, Row } from '../ui';

const open = (w: Who, verse: number) => router.push({ pathname: '/around', params: { v: String(verse), [w.to.at === 'named' ? 'who' : 'article']: w.to.id } });

export function WhoCard({ who, verse }: { who: readonly Who[]; verse: number }) {
  const { c } = useTheme();
  const [one, more] = who;
  if (!one) return null;
  // two the verse can't tell apart, or a tribe and the man it came from
  if (more)
    return (
      <Group style={styles.several}>
        {who.map((w, i) => (
          <Row key={w.to.id} title={w.name} subtitle={w.line ?? undefined} onPress={() => open(w, verse)} chevron last={i === who.length - 1} />
        ))}
      </Group>
    );
  return (
    <Press dip={0.985} accessibilityLabel={[one.name, one.line, one.short].filter(Boolean).join('. ')} accessibilityHint="Opens the page about them" onPress={() => open(one, verse)} style={[styles.card, { backgroundColor: c.card }]}>
      <View style={{ flex: 1 }}>
        <Txt v="h3" heading>
          {one.name}
        </Txt>
        {one.line ? (
          <Txt v="small" soft>
            {one.line}
          </Txt>
        ) : null}
        {one.short ? (
          <Txt numberOfLines={3} style={{ marginTop: 6 }}>
            {one.short}
          </Txt>
        ) : null}
      </View>
      <Icon name="right" size={18} color={c.text2} />
    </Press>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.l, paddingLeft: 18, paddingRight: 14, paddingVertical: 14, marginTop: 14 },
  several: { marginTop: 14, marginHorizontal: 0 },
});
