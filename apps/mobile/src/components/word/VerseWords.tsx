/**
 * A verse in Greek or Hebrew, a tile for each word with its English under it, or in English with the
 * word behind each piece under that. As one line you slide along while a word is open, or all of it at once.
 */
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import type { WordOrder } from '@/data/settings';
import { inEnglishOrder, type EnglishStep, type Interlinear, type VerseWord } from '@/data/words';
import { hang } from '@/lib/greek';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, fonts, radius, type } from '@/theme/tokens';
import { Txt } from '../Txt';
import { Press } from '../ui';

interface Props {
  il: Interlinear;
  /** the word that's open */
  on: string | null;
  order: WordOrder;
  onWord: (w: VerseWord) => void;
  /** English from a word that isn't in the Greek or Hebrew here */
  onNumber: (strongs: string, phrase: string) => void;
}

const plainGloss = (w: VerseWord) => w.gloss.replace(/<[^>]*>/g, '');

type Placed = { onPlace?: (x: number, width: number) => void };
const placed = ({ onPlace }: Placed) => (onPlace ? (e: LayoutChangeEvent) => onPlace(e.nativeEvent.layout.x, e.nativeEvent.layout.width) : undefined);
/** Room for a long word on one line (ἐπληθύνθησαν), and more of it with larger text. Its English wraps sooner. */
function useTileWidth() {
  const { width, fontScale } = useWindowDimensions();
  const most = width - 96;
  const by = Math.min(cap.tile, Math.max(1, fontScale));
  return { maxWidth: Math.min(250 * by, most), english: Math.min(144 * by, most - 26) };
}

function Tile({ w, on, onPress, onPlace }: { w: VerseWord; on: boolean; onPress: () => void } & Placed) {
  const { c } = useTheme();
  const hebrew = w.lang !== 'G';
  const { word, room } = hang(w.surface, 22);
  const { maxWidth, english } = useTileWidth();
  return (
    <View onLayout={placed({ onPlace })}>
      <Press
        dip={0.95}
        accessibilityLabel={`${w.surface}, ${w.translit}, ${w.eng || `${plainGloss(w)}, with no English word of its own here`}`}
        accessibilityState={{ selected: on }}
        onPress={onPress}
        style={[styles.tile, { maxWidth, backgroundColor: on ? c.gold : c.card }]}
      >
        <Text maxFontSizeMultiplier={cap.tile} style={[room, { fontFamily: hebrew ? fonts.hebrew : fonts.greek, fontSize: hebrew ? 26 : 22, lineHeight: hebrew ? 42 : 32, color: on ? c.onGold : c.gold }]}>{word}</Text>
        <Txt v="note" color={on ? c.onGold : c.text2} maxFontSizeMultiplier={cap.tile} style={{ fontFamily: fonts.bodyItalic }}>
          {w.translit}
        </Txt>
        <Txt v="note" color={on ? c.onGold : w.eng ? c.text : c.text2} maxFontSizeMultiplier={cap.tile} numberOfLines={2} style={{ textAlign: 'center', maxWidth: english }}>
          {w.eng || '–'}
        </Txt>
      </Press>
    </View>
  );
}

/** The same the other way up: a piece of the English, over the word it came from. */
function EnglishTile({ step, on, onPress, onPlace }: { step: EnglishStep; on: boolean; onPress?: () => void } & Placed) {
  const { c } = useTheme();
  const { maxWidth } = useTileWidth();
  const w = step.word;
  const hebrew = !!w && w.lang !== 'G';
  const { word, room } = hang(w?.surface ?? '', 18);
  const english = <Text maxFontSizeMultiplier={cap.tile} style={{ fontFamily: w || step.strongs ? fonts.scripture : fonts.scriptureItalic, fontSize: 18, lineHeight: 26, textAlign: 'center', color: on ? c.onGold : w || step.strongs ? c.text : c.text2 }}>{step.text}</Text>;
  if (!onPress)
    return (
      <View onLayout={placed({ onPlace })} accessible accessibilityLabel={`${step.text}, with no one word behind it`} style={[styles.tile, styles.bare, { maxWidth }]}>
        {english}
      </View>
    );
  return (
    <View onLayout={placed({ onPlace })}>
      <Press
        dip={0.95}
        accessibilityLabel={w ? `${step.text}, from ${w.surface}, ${w.translit}` : `${step.text}, from a word that isn’t in this text`}
        accessibilityState={{ selected: on }}
        onPress={onPress}
        style={[styles.tile, { maxWidth, backgroundColor: on ? c.gold : c.card }]}
      >
        {english}
        {w ? (
          <>
            <Text maxFontSizeMultiplier={cap.tile} style={[room, { fontFamily: hebrew ? fonts.hebrew : fonts.greek, fontSize: hebrew ? 21 : 18, lineHeight: hebrew ? 34 : 27, color: on ? c.onGold : c.gold }]}>{word}</Text>
            <Txt v="note" color={on ? c.onGold : c.text2} maxFontSizeMultiplier={cap.tile} style={{ fontFamily: fonts.bodyItalic }}>
              {w.translit}
            </Txt>
          </>
        ) : null}
      </Press>
    </View>
  );
}

/** One line of tiles, with the open word in the middle. Hebrew starts at the right, unless it's in English order. */
export function VerseLine({ il, on, order, onWord, onNumber }: Props) {
  const still = useReducedMotion();
  const scroller = useRef<ScrollViewInstance>(null);
  const width = useRef(0);
  const spots = useRef(new Map<string, { x: number; w: number }>());
  const shown = useRef<string | null>(null);
  const english = useMemo(() => (order === 'english' ? inEnglishOrder(il) : null), [il, order]);
  const hebrew = il.words[0]?.lang !== 'G' && !english;
  // the other order is another line: where its words are is still to be heard
  const line = useRef(order);
  if (line.current !== order) {
    line.current = order;
    spots.current.clear();
    shown.current = null;
  }
  const settle = useCallback(() => {
    const spot = on ? spots.current.get(on) : undefined;
    if (!width.current || (on && !spot)) return;
    const animated = !!shown.current && !still;
    if (spot) scroller.current?.scrollTo({ x: Math.max(0, spot.x + spot.w / 2 - width.current / 2), animated });
    else if (hebrew) scroller.current?.scrollToEnd({ animated });
    else scroller.current?.scrollTo({ x: 0, animated });
    shown.current = on;
  }, [on, still, hebrew]);
  useEffect(settle, [settle]);
  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width;
        settle();
      }}
      onContentSizeChange={() => {
        shown.current = null;
        settle();
      }}
      contentContainerStyle={[styles.line, { flexDirection: hebrew ? 'row-reverse' : 'row' }]}
    >
      {english?.steps.map((step) => (
        <EnglishTile
          key={step.key}
          step={step}
          on={!!on && step.word?.key === on}
          onPress={step.word ? () => onWord(step.word!) : step.strongs ? () => onNumber(step.strongs!, step.text) : undefined}
          onPlace={(x, tile) => {
            // a word in two places is shown at the first
            if (!step.word || (spots.current.get(step.word.key)?.x ?? Infinity) < x) return;
            spots.current.set(step.word.key, { x, w: tile });
            if (step.word.key === on && !shown.current) settle();
          }}
        />
      ))}
      {(english?.silent ?? il.words).map((w) => (
        <Tile
          key={w.key}
          w={w}
          on={w.key === on}
          onPress={() => onWord(w)}
          onPlace={(x, tile) => {
            spots.current.set(w.key, { x, w: tile });
            // the line and its tiles can say where they are in any order
            if (w.key === on && !shown.current) settle();
          }}
        />
      ))}
    </ScrollView>
  );
}

/** The whole verse: its English, then every word. */
export function WholeVerse({ il, on, order, onWord, onNumber }: Props) {
  const { c } = useTheme();
  const english = useMemo(() => (order === 'english' ? inEnglishOrder(il) : null), [il, order]);
  const hebrew = il.words[0]?.lang !== 'G';
  const open = il.words.find((w) => w.key === on);
  const marks = [...il.supplied.map((s) => ({ ...s, lit: false })), ...(open?.spans ?? []).map((s) => ({ ...s, lit: true }))].sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.start < at) continue;
    parts.push(
      il.text.slice(at, m.start),
      <Text key={m.start} style={m.lit ? { color: c.gold } : { fontFamily: fonts.scriptureItalic, color: c.text2 }}>
        {il.text.slice(m.start, m.end)}
      </Text>,
    );
    at = m.end;
  }
  parts.push(il.text.slice(at));
  return (
    <View>
      <Text style={[type.quote, { fontSize: 20, lineHeight: 32, color: c.text }]}>{parts}</Text>
      <Txt v="note" soft style={{ marginTop: 8 }}>
        {il.supplied.length ? `${il.translation === 'LXX' ? 'The translator' : 'The translators'} added the words in italics so it reads well. ` : ''}
        {il.translation === 'LXX' ? 'Tap a word to study it.' : 'Tap a word to study it, or hold one on the page.'}
      </Txt>
      {english ? (
        <>
          <View style={[styles.all, { flexDirection: 'row' }]}>
            {english.steps.map((step) => (
              <EnglishTile key={step.key} step={step} on={!!on && step.word?.key === on} onPress={step.word ? () => onWord(step.word!) : step.strongs ? () => onNumber(step.strongs!, step.text) : undefined} />
            ))}
          </View>
          {english.silent.length ? (
            <Txt v="note" soft heading style={{ marginTop: 20, marginBottom: -8 }}>
              {hebrew ? 'In the Hebrew, with no English of its own' : 'In the Greek, with no English of its own'}
            </Txt>
          ) : null}
        </>
      ) : null}
      {(english?.silent ?? il.words).length ? (
        <View style={[styles.all, { flexDirection: hebrew ? 'row-reverse' : 'row' }]}>
          {(english?.silent ?? il.words).map((w) => (
            <Tile key={w.key} w={w} on={w.key === on} onPress={() => onWord(w)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: radius.m, paddingVertical: 8, paddingHorizontal: 13, minWidth: 64, alignItems: 'center' },
  bare: { paddingHorizontal: 4, minWidth: 0 },
  line: { gap: 7, paddingHorizontal: 24, paddingVertical: 2 },
  all: { flexWrap: 'wrap', gap: 7, marginTop: 18 },
});
