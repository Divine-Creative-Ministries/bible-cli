/**
 * Verses in the other Testament that say something with the same Greek words. The New Testament's
 * writers mostly quoted the Septuagint, so the words they chose lead back to a verse.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { inOldTestament, type Echo } from '@/data/septuagint';
import type { Span } from '@/data/words';
import { passageName } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, radius } from '@/theme/tokens';
import { Txt } from '../Txt';
import { LinkText, Press } from '../ui';

const FEW = 3;

export function Echoes({ list, from, onOpen }: { list: Echo[]; from: number; onOpen: (e: Echo) => void }) {
  const { c } = useTheme();
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const old = !inOldTestament(from);
  const shown = all || list.length <= FEW + 1 ? list : list.slice(0, FEW);
  return (
    <View style={{ marginTop: 26 }}>
      <Txt v="h3" heading>
        {old ? 'Shares its words with the Old Testament' : 'Shares its words with the New Testament'}
      </Txt>
      <Txt v="note" soft style={{ marginTop: 3, marginBottom: 10 }}>
        {old ? 'The same Greek is in the Septuagint, lit up below.' : 'The same Greek is there, lit up below.'}
      </Txt>
      <View style={{ gap: 9 }}>
        {shown.map((e) => (
          <Press
            key={e.verseId}
            dip={0.98}
            accessibilityLabel={`${passageName(e.verseId)}. ${e.english}`}
            accessibilityHint="Opens this verse word by word"
            onPress={() => onOpen(e)}
            style={[styles.card, { backgroundColor: c.card }]}
          >
            <Txt v="ref" color={c.gold}>
              {passageName(e.verseId)}
              {e.ref ? <Text style={{ color: c.text2 }}>{`  ${e.ref} in the Septuagint`}</Text> : null}
            </Txt>
            <Text style={{ fontFamily: fonts.greek, fontSize: 19, lineHeight: 30, color: c.text2 }}>{lit(e.greek, e.lit, c.gold)}</Text>
            {e.english ? <Txt style={{ fontFamily: fonts.scripture, lineHeight: 25 }}>{lit(e.english, e.spans, c.gold)}</Txt> : null}
          </Press>
        ))}
      </View>
      {shown.length < list.length ? <LinkText onPress={() => setAll(true)} style={{ marginTop: 10 }}>{`Show all ${list.length}`}</LinkText> : null}
    </View>
  );
}

/** Text with some of it in another color. */
export function lit(text: string, spans: readonly Span[], color: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.start < at) continue;
    out.push(
      text.slice(at, s.start),
      <Text key={s.start} style={{ color }}>
        {text.slice(s.start, s.end)}
      </Text>,
    );
    at = s.end;
  }
  out.push(text.slice(at));
  return out;
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.l, paddingVertical: 14, paddingHorizontal: 18, gap: 4 },
});
