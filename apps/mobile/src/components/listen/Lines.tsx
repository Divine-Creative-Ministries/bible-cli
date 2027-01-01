/**
 * The chapter as it's read: each word comes up into the light as it's said, on
 * lines cut the way they're spoken. The one you're hearing stays in view, and a
 * tap on any other plays from there.
 */
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View, type GestureResponderEvent, type ScrollViewInstance, type TextStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, type SharedValue } from 'react-native-reanimated';
import { ScrollView } from 'react-native-gesture-handler';
import { Txt } from '@/components/Txt';
import { Button } from '@/components/ui';
import type { VoiceId } from '@/data/narration';
import { downloadPack, PACKS, packStates, type TranslationId } from '@/data/packs';
import { useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { useFollow } from '@/listen/follow';
import { resume, seek } from '@/listen/player';
import { chapterWords, type ChapterWords } from '@/listen/chapterWords';
import type { Phrase, Said } from '@/listen/words';
import { useTheme } from '@/theme/ThemeProvider';

/** Leave the page alone this long after someone moves it. */
const PATIENCE = 4500;
/** how long a word takes to come up, in seconds, and how far */
const COMING = 0.22;
const RISE = 3;
/** the lines around the voice that have each of their words apart */
const BEFORE = 6;
const AFTER = 12;
/** a line that has been said steps back a little */
const SAID = 0.72;
const EDGE = 30;
const PAD = 4;

export function Lines({ voice, translation, book, chapter, width }: { voice: VoiceId; translation: TranslationId; book: number; chapter: number; width: number }) {
  const { reader } = useTheme();
  const { fontScale } = useWindowDimensions();
  // larger than on the page, because it's read from further away
  const more = width > 600 ? 11 : 5;
  const size = Math.max(22, Math.min(29 + more, reader.size + more));
  // cut to what fits, so that nearly all of them are one row. A letter is about half as wide as it's tall
  const most = Math.max(20, Math.min(44, Math.round(((width - EDGE * 2) / (size * fontScale)) * 1.9)));
  // a voice can read a version whose words aren't on this phone
  const pack = useStore(packStates, (s) => s[translation].status);
  const [page, setPage] = useState<{ key: string; words: ChapterWords } | null>(null);
  const key = `${voice}:${book}:${chapter}:${most}`;
  useEffect(() => {
    let live = true;
    chapterWords(voice, translation, book, chapter, most)
      .then((words) => live && setPage({ key, words }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [voice, translation, book, chapter, most, key, pack]);
  if (pack !== 'installed')
    return (
      <View style={styles.missing}>
        <Txt soft accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
          {pack === 'downloading' ? `Getting the ${PACKS[translation].title} to read along…` : `The words being read aren’t on this phone. They’re about ${Math.ceil(PACKS[translation].sizeMB)} MB.`}
        </Txt>
        {pack === 'downloading' ? null : <Button title={pack === 'error' ? 'Try again' : `Get the ${PACKS[translation].short}`} icon="download" onPress={() => void downloadPack(translation)} />}
      </View>
    );
  return page?.key === key ? <Page key={key} chapter={chapter} size={size} family={reader.family} {...page.words} /> : null;
}

function Page({ chapter, size, family, verses, starts }: ChapterWords & { chapter: number; size: number; family: string }) {
  const still = useReducedMotion();
  const ahead = useStrongContrast() ? 0.75 : 0.5;
  const speed = useSettings((s) => s.speed);
  const [begins] = useState(() => (starts.length ? verses.flatMap((v) => v.lines.map((l) => starts[l.from]!)) : []));
  const { line, now } = useFollow(begins);

  const scroller = useRef<ScrollViewInstance>(null);
  const tops = useRef({ verse: new Map<number, number>(), line: new Map<number, number>() });
  const view = useRef(0);
  const [room, setRoom] = useState(0);
  const touched = useRef(0);
  const settled = useRef(false);
  const settle = useCallback(() => {
    if (Date.now() - touched.current < PATIENCE || !view.current) return;
    const verse = verses.findLast((v) => v.lines[0] && v.lines[0].id <= line);
    const [top, down] = [verse && tops.current.verse.get(verse.verse), tops.current.line.get(line)];
    if (line >= 0 && (top === undefined || down === undefined)) return;
    // about a third of the way down, with what's next under it
    scroller.current?.scrollTo({ y: Math.max(0, (top ?? 0) + (down ?? 0) - view.current * 0.3), animated: settled.current && !still });
    settled.current = true;
  }, [verses, line, still]);
  const latest = useRef(settle);
  useEffect(() => {
    latest.current = settle;
    settle();
  }, [settle]);
  const measured = useCallback((kind: 'verse' | 'line', id: number, y: number) => {
    tops.current[kind].set(id, y);
    // the page opens where the voice is, as soon as it's known where that is
    if (!settled.current) latest.current();
  }, []);
  const play = useCallback(
    (at: number) => {
      haptic.pick();
      touched.current = 0;
      seek(Math.max(0, begins[at]! - 0.05));
      resume();
    },
    [begins],
  );
  return (
    <ScrollView
      ref={scroller}
      showsVerticalScrollIndicator={false}
      onLayout={(e) => {
        view.current = e.nativeEvent.layout.height;
        setRoom(view.current);
        settle();
      }}
      onContentSizeChange={settle}
      onScrollBeginDrag={() => (touched.current = Date.now())}
      onMomentumScrollEnd={() => touched.current && (touched.current = Date.now())}
      contentContainerStyle={{ paddingTop: 22, paddingBottom: room * 0.6 }}
    >
      {verses.map((v) => {
        const [from, to] = [v.lines[0]?.id ?? 0, v.lines.at(-1)?.id ?? 0];
        return (
          <Verse
            key={v.verse}
            said={v}
            chapter={chapter}
            starts={starts}
            // the same for every verse that's far away, so only the ones near the voice are drawn again
            line={Math.max(from - AFTER - 1, Math.min(to + BEFORE + 1, line))}
            now={now}
            size={size}
            family={family}
            ahead={ahead}
            rise={still ? 0 : RISE}
            coming={still ? 0 : COMING * speed}
            measured={measured}
            play={play}
          />
        );
      })}
    </ScrollView>
  );
}

interface Look {
  starts: number[];
  now: SharedValue<number>;
  /** how lit a word is that hasn't been said. It can still be read */
  ahead: number;
  rise: number;
  coming: number;
}

const Verse = memo(function Verse({
  said,
  chapter,
  line,
  size,
  family,
  measured,
  play,
  ...look
}: Look & { said: Said; chapter: number; line: number; size: number; family: string; measured: (kind: 'verse' | 'line', id: number, y: number) => void; play: (line: number) => void }) {
  const { c } = useTheme();
  const { verse, text, lines } = said;
  const timed = look.starts.length > 0;
  const first = lines[0]?.id ?? 0;
  const spots = useRef(new Map<number, number>());
  // a psalm's title is read too, and is smaller than its verses
  const letters = verse ? size : Math.round(size * 0.8);
  const ink: TextStyle = { fontFamily: family, fontSize: letters, lineHeight: Math.round(letters * 1.34), color: c.text };
  return (
    <Pressable
      disabled={!timed}
      accessibilityRole={timed ? 'button' : 'text'}
      accessibilityLabel={verse ? `Verse ${verse}. ${text}` : text}
      accessibilityHint={timed ? 'Plays from here' : undefined}
      accessibilityState={{ selected: line >= first && line < first + lines.length }}
      onAccessibilityTap={() => play(first)}
      onLayout={(e) => measured('verse', verse, e.nativeEvent.layout.y)}
      onPress={(e: GestureResponderEvent) => {
        const y = e.nativeEvent.locationY ?? 0;
        play(lines.findLast((l) => (spots.current.get(l.id) ?? 0) <= y)?.id ?? first);
      }}
      style={({ pressed }) => [styles.verse, pressed && { opacity: 0.6 }]}
    >
      {verse ? (
        <View pointerEvents="none">
          <Txt v="ref" soft>
            {chapter}:{verse}
          </Txt>
        </View>
      ) : null}
      {lines.map((l) => (
        <Line
          key={l.id}
          phrase={l}
          place={Math.max(-BEFORE - 1, Math.min(AFTER + 1, l.id - line))}
          ink={ink}
          timed={timed}
          moved={(y) => {
            spots.current.set(l.id, y);
            measured('line', l.id, y);
          }}
          {...look}
        />
      ))}
    </Pressable>
  );
});

/**
 * One line, laid out once as text. Near the voice its words are drawn apart in
 * the same places, so that each can come up by itself.
 */
function Line({ phrase, place, ink, timed, moved, ...look }: Look & { phrase: Phrase; place: number; ink: TextStyle; timed: boolean; moved: (y: number) => void }) {
  const [rows, setRows] = useState<string[] | null>(null);
  const apart = timed && rows && place >= -BEFORE && place <= AFTER;
  // only the line being said and the ones beside it have anything moving in them
  const live = apart && Math.abs(place) <= 1;
  const dim = timed && place > 0;
  return (
    <View pointerEvents="none" onLayout={(e) => moved(e.nativeEvent.layout.y)} style={[styles.line, timed && place < 0 && !live && { opacity: SAID }]}>
      <Text
        lineBreakStrategyIOS="push-out"
        textBreakStrategy="balanced"
        onTextLayout={(e) => setRows(e.nativeEvent.lines.map((l) => l.text))}
        style={[ink, { opacity: apart ? 0 : dim ? look.ahead : 1, transform: [{ translateY: dim ? look.rise : 0 }] }]}
      >
        {phrase.text}
      </Text>
      {apart ? (
        <View style={styles.apart}>
          {bits(phrase, rows).map((row, i) => (
            <View key={i} style={styles.row}>
              {row.map((b) =>
                live ? (
                  <Word key={b.word} text={b.text} start={look.starts[phrase.from + b.word]!} next={look.starts[phrase.from + phrase.ends.length] ?? Infinity} ink={ink} {...look} />
                ) : (
                  <Text key={b.word} style={[ink, dim && { opacity: look.ahead, transform: [{ translateY: look.rise }] }]}>
                    {b.text}
                  </Text>
                ),
              )}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Comes up when it's said, and steps back when the next line starts. */
function Word({ text, start, next, ink, now, ahead, rise, coming }: Look & { text: string; start: number; next: number; ink: TextStyle }) {
  const lit = useAnimatedStyle(() => {
    const since = (moment: number) => {
      const share = coming ? Math.max(0, Math.min(1, (now.value - moment) / coming)) : now.value >= moment ? 1 : 0;
      return 1 - (1 - share) * (1 - share);
    };
    const k = since(start);
    return { opacity: (ahead + (1 - ahead) * k) * (1 - (1 - SAID) * since(next)), transform: [{ translateY: rise * (1 - k) }] };
  });
  return <Animated.Text style={[ink, lit]}>{text}</Animated.Text>;
}

/** The words on each row of a line. One that's broken in two has a piece on both. */
function bits(phrase: Phrase, rows: string[]): Array<Array<{ word: number; text: string }>> {
  let from = 0;
  return rows.map((row) => {
    const to = from + row.length;
    const out = phrase.ends.flatMap((end, word) => {
      // the space in front goes with the word, and it's one that is never left out
      const text = phrase.text.slice(Math.max(from, phrase.ends[word - 1] ?? 0), Math.min(to, end));
      return text.trim() ? [{ word, text: text.replace(/ /g, ' ') }] : [];
    });
    from = to;
    return out;
  });
}

/** Someone who asked their phone for stronger contrast gets it in the words that haven't been said too. */
function useStrongContrast(): boolean {
  const [strong, setStrong] = useState(false);
  useEffect(() => {
    void (Platform.OS === 'ios' ? AccessibilityInfo.isDarkerSystemColorsEnabled() : AccessibilityInfo.isHighTextContrastEnabled()).then(setStrong, () => undefined);
    const heard = AccessibilityInfo.addEventListener(Platform.OS === 'ios' ? 'darkerSystemColorsChanged' : 'highTextContrastChanged', setStrong);
    return () => heard.remove();
  }, []);
  return strong;
}

const styles = StyleSheet.create({
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 40, paddingBottom: 40 },
  verse: { paddingBottom: 14, paddingHorizontal: EDGE },
  line: { paddingVertical: PAD },
  // wider than the text, so that a row is never too long for itself
  apart: { position: 'absolute', top: PAD, left: 0, right: -EDGE },
  row: { flexDirection: 'row' },
});
