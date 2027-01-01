import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { NavButtons } from '@/components/NavButtons';
import { PackStatus } from '@/components/PackStatus';
import { clearSelection } from '@/components/reader/selection';
import { Txt } from '@/components/Txt';
import { Button, Card, Group, ModalHeader, pageWidth, Row, SectionLabel, useBottomPad } from '@/components/ui';
import { compare, type VerseRow } from '@/data/bible';
import { PACKS, packStates, TRANSLATIONS, type TranslationId } from '@/data/packs';
import { updateSettings, useSettings } from '@/data/settings';
import { passageName } from '@/lib/names';
import { selectionLabel } from '@/lib/share';
import { useStore } from '@/lib/store';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

export default function Compare() {
  const paddingBottom = useBottomPad(48);
  const { c, reader } = useTheme();
  const params = useLocalSearchParams<{ v?: string; s?: string; e?: string }>();
  const verseIds = params.v ? params.v.split(',').map(Number) : [Number(params.s), Number(params.e ?? params.s)];
  const start = Math.min(...verseIds);
  const end = Math.max(...verseIds);
  const keep = params.v ? new Set(verseIds) : null; // a gapped selection shows only its verses
  const current = useSettings((x) => x.translation);
  const states = useStore(packStates);
  const [rows, setRows] = useState<Array<{ translation: TranslationId; verses: VerseRow[] }>>([]);
  const installed = TRANSLATIONS.filter((t) => states[t].status === 'installed');
  const missing = TRANSLATIONS.filter((t) => states[t].status !== 'installed');

  useEffect(() => {
    compare(start, end, TRANSLATIONS).then((rs) => setRows(keep ? rs.map((r) => ({ ...r, verses: r.verses.filter((v) => keep.has(v.verse_id)) })) : rs));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.v, start, end, installed.length]);

  return (
    <View style={{ flex: 1, backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader title={`Compare ${params.v ? selectionLabel(verseIds) : passageName(start, end)}`} />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom }]}>
        <View style={styles.list}>
          {rows.map((r) => (
            <Card key={r.translation} bar={r.translation === current ? c.gold : undefined}>
              <View style={styles.head}>
                <Txt v="ref">{r.translation}</Txt>
                <Txt v="note" soft style={{ flex: 1 }}>
                  {PACKS[r.translation].title}
                  {r.translation === current ? ' · reading now' : ''}
                </Txt>
              </View>
              <Text style={{ color: c.text, fontFamily: reader.family, fontSize: 18, lineHeight: 28 }}>
                {r.verses.map((v) => (
                  <Text key={v.verse_id}>
                    {r.verses.length > 1 ? <Text style={{ fontFamily: fonts.plot, color: c.verseNum, fontSize: 11.5 }}>{v.verse} </Text> : null}
                    {v.text}{' '}
                  </Text>
                ))}
              </Text>
              {r.translation !== current ? (
                <Button
                  small
                  variant="secondary"
                  icon="compare"
                  title="Read in parallel"
                  label={`Read the ${r.translation} in parallel`}
                  onPress={() => {
                    updateSettings({ parallel: r.translation });
                    clearSelection();
                    router.back();
                  }}
                  style={{ alignSelf: 'flex-start', marginTop: 14 }}
                />
              ) : null}
            </Card>
          ))}
        </View>
        {missing.length ? (
          <>
            <SectionLabel>Download to compare</SectionLabel>
            <Group>
              {missing.map((t, i) => (
                <Row key={t} title={PACKS[t].title} subtitle={t} right={<PackStatus id={t} />} last={i === missing.length - 1} />
              ))}
            </Group>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 14, paddingTop: 8, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginBottom: 8 },
});
