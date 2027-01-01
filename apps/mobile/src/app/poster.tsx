/** Make a poster from the verses you chose: pick a light, a shape and a typeface, then share it. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, PixelRatio, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { FACES, fitting, LOOK_IDS, LOOKS, pictureName, PIXELS, SHAPE_NAMES, shapesFor, SWATCH as SMALL, type LookId, type Measured, type PosterFace, type Setting, type ShapeId } from '@bible-cli/open-light/poster';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import { Mark } from '@/components/brand';
import { NavButtons } from '@/components/NavButtons';
import { families, Poster } from '@/components/poster/Poster';
import { Txt } from '@/components/Txt';
import { Button, ModalHeader, Segmented } from '@/components/ui';
import type { TranslationId } from '@/data/packs';
import { posterWords, type PosterWords } from '@/data/quote';
import { settings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { selectionLabel } from '@/lib/share';
import { useTheme } from '@/theme/ThemeProvider';
import { motion } from '@/theme/tokens';

/** words are measured this big, so rounding never shows */
const PROBE = 100;
/** one look and the gap after it */
const SWATCH = 69;

export default function PosterScreen() {
  const params = useLocalSearchParams<{ v: string; t?: TranslationId }>();
  const translation = params.t ?? settings.get().translation;
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  // Android fades the page out behind its buttons, so nothing you press can sit against them
  const bottom = Platform.OS === 'android' ? insets.bottom + 12 : Math.max(insets.bottom, 14);
  const { width, height } = useWindowDimensions();
  const [look, setLook] = useState<LookId>('ember');
  const [face, setFace] = useState<PosterFace>('compass');
  const [shape, setShape] = useState<ShapeId>('post');
  const [choices, setChoices] = useState<PosterWords[]>([]);
  const [measured, setMeasured] = useState<Record<string, Measured>>({});
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const sheet = useRef<ViewInstance>(null);
  const looks = useRef<ScrollViewInstance>(null);

  const picked = useMemo(() => (params.v ?? '').split(',').map(Number).filter(Boolean), [params.v]);
  useEffect(() => {
    let live = true;
    void posterWords(translation, picked).then((all) => live && setChoices(all));
    return () => {
      live = false;
    };
  }, [picked, translation]);

  const shapes = useMemo(() => shapesFor(Math.max(width, height) / Math.min(width, height)), [width, height]);
  const cut = shapes[shape];
  const { chosen, next } = useMemo(() => fitting(choices, (text) => measured[`${face}|${text}`], face, cut), [choices, measured, face, cut]);

  const reference = chosen ? `${selectionLabel(chosen.words.verses)} ${translation}` : '';
  const at = (w: number): Setting | null => (chosen ? { lines: chosen.setting.lines, size: chosen.setting.size * w } : null);
  const shown = Math.floor(Math.min(room.width - 36, (room.height - 12) / cut.tall, 520));
  const print = PIXELS / PixelRatio.get();

  const share = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const taken = new File(await captureRef(sheet, { format: 'png', result: 'tmpfile' }));
      // whoever it's sent to sees the name of the file
      const named = new File(Paths.cache, pictureName(reference));
      if (named.exists) named.delete();
      await taken.move(named);
      haptic.done();
      await Sharing.shareAsync(named.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: reference });
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.raised }}>
      <NavButtons sheet />
      {/* the full-size print waits underneath, out of sight, ready to be taken */}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.print}>
        <View ref={sheet} collapsable={false}>
          <Poster look={look} face={face} shape={cut} width={print} setting={at(print)} reference={reference} />
        </View>
        {next ? <Probe key={`${face}|${next}`} text={next} face={face} onDone={(m) => setMeasured((all) => ({ ...all, [`${face}|${next}`]: m }))} /> : null}
      </View>
      <View style={{ flex: 1, backgroundColor: c.raised }}>
        <ModalHeader title="Make a poster" />
        <View style={styles.stage} onLayout={(e) => setRoom({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
          {shown > 40 && chosen ? (
            <Animated.View key={`${look}${shape}`} entering={FadeIn.duration(motion.base)} accessible accessibilityRole="image" accessibilityLabel={`Poster, ${LOOKS[look].name}. ${chosen.words.text} ${reference}`} style={[styles.poster, { boxShadow: `0px 10px 30px ${c.shadow.replace(/[\d.]+\)$/, '0.3)')}` }]}>
              <Poster look={look} face={face} shape={cut} width={shown} setting={at(shown)} reference={reference} />
            </Animated.View>
          ) : (
            <ActivityIndicator color={c.text2} />
          )}
        </View>
        {chosen && chosen.words.verses.length < picked.length ? (
          <Txt v="note" soft accessibilityLiveRegion="polite" style={styles.said}>
            {`Shortened to ${selectionLabel(chosen.words.verses)}, so it can still be read.`}
          </Txt>
        ) : null}
        {failed ? (
          <Txt v="note" color={c.danger} accessibilityLiveRegion="polite" style={styles.said}>
            That didn’t work. Try sharing it again.
          </Txt>
        ) : null}
        <View style={{ paddingBottom: bottom }}>
          <ScrollView ref={looks} horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" contentContainerStyle={styles.looks}>
            {LOOK_IDS.map((id, i) => (
              <Swatch
                key={id}
                id={id}
                on={id === look}
                onPress={() => {
                  haptic.pick();
                  setLook(id);
                  looks.current?.scrollTo({ x: Math.max(0, 14 + (i + 0.5) * SWATCH - width / 2), animated: true });
                }}
              />
            ))}
          </ScrollView>
          <Segmented
            style={styles.shapes}
            options={[...SHAPE_NAMES]}
            value={shape}
            onChange={setShape}
          />
          <View style={styles.foot}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Typeface: ${face === 'compass' ? 'Compass' : 'Literata'}`}
              accessibilityHint="Changes to the other one"
              onPress={() => {
                haptic.pick();
                setFace(face === 'compass' ? 'literata' : 'compass');
              }}
              style={({ pressed }) => [styles.face, { backgroundColor: c.fill }, pressed && { opacity: 0.7 }]}
            >
              <Text allowFontScaling={false} style={{ fontFamily: families[face], fontSize: 24, lineHeight: 30, color: c.text }}>
                Aa
              </Text>
            </Pressable>
            <Button title={busy ? 'Making it…' : 'Share'} icon="share" onPress={() => void share()} disabled={busy || !chosen} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </View>
  );
}

/** Every word on a line of its own, so one layout pass gives all their widths. */
function Probe({ text, face, onDone }: { text: string; face: PosterFace; onDone: (m: Measured) => void }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <Text
      allowFontScaling={false}
      onTextLayout={(e) => {
        const widths = e.nativeEvent.lines.map((l) => l.width / PROBE);
        const [spaced = 0, close = 0] = widths.slice(words.length);
        if (widths.length >= words.length + 2) onDone({ words, widths: widths.slice(0, words.length), space: spaced - close });
      }}
      style={{ position: 'absolute', width: PROBE * 40, fontFamily: families[face], fontSize: PROBE, letterSpacing: PROBE * FACES[face].spacing }}
    >
      {[...words, 'n n', 'nn'].join('\n')}
    </Text>
  );
}

function Swatch({ id, on, onPress }: { id: LookId; on: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const look = LOOKS[id];
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={look.name} onPress={onPress} style={({ pressed }) => [styles.swatch, { borderColor: on ? c.text : 'transparent' }, pressed && { opacity: 0.75 }]}>
      <View style={styles.chip}>
        {'light' in look ? <Poster look={id} face="compass" shape={SMALL} width={52} setting={null} reference="" /> : (
          <View style={[styles.plain, { backgroundColor: look.bg, borderColor: c.line }]}>
            <Mark width={32} ink={look.fan} cursor={look.cursor} />
          </View>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  print: { position: 'absolute', left: 0, top: 0 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  poster: { borderRadius: 10, overflow: 'hidden' },
  said: { textAlign: 'center', paddingHorizontal: 24, paddingBottom: 6 },
  looks: { gap: 6, paddingHorizontal: 14, paddingVertical: 10, flexGrow: 1, justifyContent: 'center' },
  swatch: { borderWidth: 2.5, borderRadius: 19, padding: 3 },
  chip: { width: 52, height: 52, borderRadius: 13, overflow: 'hidden' },
  plain: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 13, borderWidth: 1 },
  shapes: { marginHorizontal: 18, alignSelf: 'center', width: '92%', maxWidth: 460 },
  foot: { flexDirection: 'row', gap: 10, paddingHorizontal: 18, paddingTop: 14, width: '100%', maxWidth: 500, alignSelf: 'center' },
  face: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
});
