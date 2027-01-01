import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { DEFAULT_LEGEND, isPlain, isYours, kindsShown, type ColorLegendEntry, type HighlightKey } from '@bible-cli/api-schema';
import { freeSpot, type Hue } from '@bible-cli/open-light/hues';
import { KindName, useKindForm, useLegend, Wheel } from '@/components/HighlightColors';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Button, CloseButton, LinkText, pageWidth, useBottomPad, useModalTop } from '@/components/ui';
import { addKind, changeKind } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, fonts, glyphOf, inkBehind, measure, type Kind } from '@/theme/tokens';
import { useUsed } from './legend';

/** One kind of highlight: its color and what it's for. Without a key it's a new one. */
export default function KindPage() {
  const { key } = useLocalSearchParams<{ key?: string }>();
  const legend = useLegend();
  const kind = legend.find((l) => l.key === key);
  if (!legend.length || (key && !kind)) return null;
  return <Form key={key ?? 'new'} legend={legend} kind={kind} />;
}

function Form({ legend, kind }: { legend: readonly ColorLegendEntry[]; kind?: ColorLegendEntry }) {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(36);
  const paddingTop = useModalTop();
  const width = Math.min(useWindowDimensions().width, measure.page) - 48;
  const used = useUsed();
  const [hue, setHue] = useState<Hue>(() => kind ?? freeSpot(kindsShown(legend)));
  const form = useKindForm({ legend, label: kind?.label ?? '', but: kind?.key });

  // One you have is changed as you change it. What a thumb runs over on the way isn't worth saving, so it waits for it to rest.
  const latest = useRef<() => void>(() => undefined);
  /** as it was last read or saved. Only what's different is sent, so a name an agent just gave it isn't undone by a color you pick */
  const was = useRef({ page: hue.page, shade: hue.shade, label: kind?.label ?? '' });
  const { page, shade } = hue;
  const label = form.problem ? '' : form.label.trim();
  useEffect(() => {
    latest.current = () => {
      if (!kind) return;
      const set = { ...(page !== was.current.page || shade !== was.current.shade ? { page, shade } : {}), ...(label && label !== was.current.label ? { label } : {}) };
      was.current = { ...was.current, ...set };
      if (Object.keys(set).length) void changeKind(kind.key, set);
    };
    const t = setTimeout(latest.current, 500);
    return () => clearTimeout(t);
  }, [kind, page, shade, label]);
  useEffect(() => () => latest.current(), []);

  const make = () =>
    form.make(async (name) => {
      haptic.done();
      await addKind({ label: name, page, shade });
      router.back();
    });
  const n = kind ? (used.get(kind.key) ?? 0) : 0;
  const mine = kind && isYours(kind.key);
  const first = kind && DEFAULT_LEGEND.find((d) => d.key === kind.key);
  const alone = kindsShown(legend).length < 2;
  const look: Kind = { key: kind?.key ?? ('amber.new' as HighlightKey), page, shade };
  return (
    <ScrollView contentInsetAdjustmentBehavior="never" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={{ backgroundColor: c.raised }} contentContainerStyle={[pageWidth, { paddingTop, paddingBottom }]}>
      <NavButtons sheet />
      <View style={styles.head}>
        <Txt v="h1" heading style={{ flex: 1 }}>
          {kind ? 'Edit highlight' : 'New highlight'}
        </Txt>
        <CloseButton />
      </View>
      <View style={styles.page}>
        <View accessible accessibilityLabel={`It looks like this: ${label || 'a verse you mark'}`} style={styles.sample}>
          <Txt v="h2" maxFontSizeMultiplier={cap.title} style={{ backgroundColor: inkBehind(c, look), textAlign: 'center' }}>
            {' '}
            <Txt v="ref" style={{ fontFamily: fonts.plot, color: c.verseNum }}>
              {glyphOf(look)}
            </Txt>{' '}
            {form.label.trim() || 'What is it for?'}{' '}
          </Txt>
        </View>
        <Wheel hue={hue} onHue={setHue} width={Math.min(width, 360)} />
        <Txt v="note" soft style={{ textAlign: 'center' }}>
          Slide for a color. Hold for lighter and deeper.
        </Txt>
        <KindName form={form} onSubmit={kind ? undefined : () => void make()} />
        {kind ? (
          <>
            {first && !isPlain({ ...kind, page, shade }) ? <LinkText onPress={() => (haptic.pick(), setHue({ page: first.page, shade: first.shade }))} style={{ alignSelf: 'center' }}>Go back to its first color</LinkText> : null}
            <Txt v="small" soft style={{ textAlign: 'center' }}>
              {n ? (n === 1 ? 'It’s on 1 highlight, which changes with it.' : `It’s on ${n} highlights, which change with it.`) : 'Nothing is marked with it yet.'}
            </Txt>
            {alone ? null : (
              <Button
                variant="secondary"
                title={mine && !n ? 'Delete' : 'Put away'}
                label={mine && !n ? 'Delete this highlight' : 'Put this highlight away'}
                onPress={() => {
                  haptic.pick();
                  void changeKind(kind.key, { hidden: true });
                  router.back();
                }}
              />
            )}
            {alone || (mine && !n) ? null : (
              <Txt v="note" soft style={{ textAlign: 'center', marginTop: -8 }}>
                {n ? 'It won’t be there to pick. What’s marked stays.' : 'You can bring it back any time.'}
              </Txt>
            )}
          </>
        ) : (
          <Button title="Add highlight" onPress={() => void make()} />
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 24, paddingRight: 14 },
  page: { paddingHorizontal: 24, paddingTop: 18, gap: 18 },
  sample: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
