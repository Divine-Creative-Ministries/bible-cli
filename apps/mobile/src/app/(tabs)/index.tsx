import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, FlatList, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeVerseId } from '@divine-creative-ministries/bible-core';
import { Icon } from '@/components/Icon';
import { Txt } from '@/components/Txt';
import { BottomFade, Button, Press, RoundButton, useTabBarSpace } from '@/components/ui';
import { ChapterPage } from '@/components/reader/ChapterPage';
import { UpdateCard } from '@/components/Update';
import { VerseActionSheet } from '@/components/reader/VerseActionSheet';
import { clearSelection, panelHeight, selection } from '@/components/reader/selection';
import { arrival, goBack, placeName, resumeAt, trail, wander } from '@/components/reader/travel';
import { CHAPTERS, chapterIndex } from '@/data/bible';
import { settings, updateSettings, useSettings } from '@/data/settings';
import { recordRead } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { listen, listening } from '@/listen/player';
import { chapterName, passageName } from '@/lib/names';
import { useStore } from '@/lib/store';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { cap, motion, radius } from '@/theme/tokens';
import { readElsewhere, stayHere } from '@/sync/pickup';
import { putCardAway, useUpdateCard } from '@/sync/update';

const HEADER_H = 58;

export default function ReaderScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const translation = useSettings((s) => s.translation);
  const parallel = useSettings((s) => s.parallel);
  const position = useSettings((s) => s.position);
  const coach = useSettings((s) => s.coachWordTip);
  const update = useUpdateCard();
  const selecting = useStore(selection, (s) => s.verses.length > 0);
  const covered = useStore(panelHeight);
  const cameFrom = useStore(trail, (t) => t.at(-1));
  const there = useStore(readElsewhere);
  const barSpace = useTabBarSpace();
  const heard = useStore(listening, (l) => (l ? l.book * 1000 + l.chapter : 0));
  const listRef = useRef<FlatList>(null);
  const [index, setIndex] = useState(() => chapterIndex(position.book, position.chapter));
  const current = CHAPTERS[index]!;

  // The controls step aside while you read down the page and come back when you
  // scroll up, reach the end, or turn to another chapter.
  const [chrome] = useState(() => new Animated.Value(1));
  const lastY = useRef(0);
  const hidden = useRef(false);
  const [away, setAway] = useState(false);
  const showChrome = useCallback(
    (show: boolean) => {
      if (hidden.current === !show) return;
      hidden.current = !show;
      setAway(!show);
      Animated.timing(chrome, { toValue: show ? 1 : 0, duration: motion.quick, useNativeDriver: true }).start();
    },
    [chrome],
  );
  const onPageScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>, byHand: boolean) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      const y = contentOffset.y;
      const dy = y - lastY.current;
      lastY.current = y;
      if (!byHand) return; // the page moving itself isn't you reading down it
      if (y > 40) putCardAway();
      const atEnd = y + layoutMeasurement.height > contentSize.height - 60;
      if (dy < -6 || y < 40 || atEnd) showChrome(true);
      else if (y > 80 && dy > 4) showChrome(false);
    },
    [showChrome],
  );

  /**
   * The page the reader is sending itself to. A scroll that isn't yours says
   * when it's over too, sometimes after the next one has begun, and that must
   * not be taken for you turning back. Only for a moment: a page that was
   * already there never says so, and a screen reader's swipe comes with no
   * finger down.
   */
  const sentTo = useRef<{ page: number; until: number } | null>(null);
  const send = useCallback((i: number, animated: boolean) => {
    sentTo.current = { page: i, until: Date.now() + 1500 };
    listRef.current?.scrollToIndex({ index: i, animated });
  }, []);

  /** Where your eyes are, for the next time the app opens and for the widget. */
  const rest = useCallback((verse: number) => {
    const { position: at, place } = settings.get();
    if (Math.floor(verse / 1000) === at.book * 1000 + at.chapter && verse !== place) updateSettings({ place: verse });
  }, []);

  // follow position changes from the picker / search / journal
  useEffect(() => {
    const target = chapterIndex(position.book, position.chapter);
    if (target !== index) {
      clearSelection(); // a jump from search/journal/plans must not keep the old selection
      setIndex(target);
      send(target, false);
      showChrome(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position.book, position.chapter]);

  // wherever you land, you see where that is and how to get back
  const trip = useStore(arrival, (a) => a?.trip);
  useEffect(() => {
    if (trip) showChrome(true);
  }, [trip, showChrome]);

  // you've read on somewhere else, and that's held out to you once
  useEffect(() => {
    if (there) showChrome(true);
  }, [there, showChrome]);

  // Android's own back button puts the verse panel away, then does the same as the button on the page
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!selection.get().verses.length) return goBack();
        clearSelection();
        return true;
      });
      return () => sub.remove();
    }, []),
  );

  // the pager keeps its offset in points, so a new width (rotation, split view) needs the page again
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: width * index, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  // reading history (chapter level), unless paused
  useEffect(() => {
    const t = setTimeout(() => {
      if (!settings.get().pauseHistory) void recordRead(current.book, current.chapter, translation);
    }, 4000);
    return () => clearTimeout(t);
  }, [current.book, current.chapter, translation]);

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    const sent = sentTo.current;
    if (sent && Date.now() < sent.until) {
      if (i === sent.page) sentTo.current = null;
      return;
    }
    sentTo.current = null;
    if (i !== index && CHAPTERS[i]) {
      setIndex(i);
      clearSelection();
      putCardAway();
      wander(i);
      updateSettings({ position: { book: CHAPTERS[i]!.book, chapter: CHAPTERS[i]!.chapter }, place: null });
      showChrome(true);
    }
  };

  const go = (delta: number) => {
    putCardAway();
    const i = Math.min(CHAPTERS.length - 1, Math.max(0, index + delta));
    haptic.pick();
    send(i, true);
    setIndex(i);
    clearSelection();
    wander(i);
    updateSettings({ position: { book: CHAPTERS[i]!.book, chapter: CHAPTERS[i]!.chapter }, place: null });
    showChrome(true);
  };

  const topPad = insets.top + HEADER_H + 14;
  const mainHeight = parallel ? Math.round(height * 0.52) : undefined;
  const name = chapterName(current.book, current.chapter);
  // the bar above the tabs has the controls once this chapter is playing
  const offer = !there && heard !== current.book * 1000 + current.chapter;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ height: mainHeight, flex: parallel ? undefined : 1 }}>
        <FlatList
          ref={listRef}
          data={CHAPTERS}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          windowSize={3}
          initialNumToRender={1}
          maxToRenderPerBatch={1}
          removeClippedSubviews
          keyExtractor={(ch) => `${ch.book}:${ch.chapter}`}
          onScrollBeginDrag={() => {
            sentTo.current = null; // your own finger from here
          }}
          onMomentumScrollEnd={onMomentumEnd}
          renderItem={({ item }) => (
            <ChapterPage
              translation={translation}
              book={item.book}
              chapter={item.chapter}
              width={width}
              topPad={topPad}
              bottomPad={Math.max(selecting && item === current ? covered + 32 : 0, barSpace + 84)}
              onScroll={onPageScroll}
              onRest={rest}
            />
          )}
        />
      </View>

      {parallel ? (
        <View style={[styles.parallel, { backgroundColor: c.card }]}>
          <ChapterPage key={`${parallel}:${index}`} translation={parallel} book={current.book} chapter={current.chapter} width={width} topPad={22} bottomPad={barSpace} compact />
          <View style={styles.parallelClose}>
            <RoundButton icon="close" label="Close split view" onPress={() => updateSettings({ parallel: null })} />
          </View>
        </View>
      ) : null}

      {/* header */}
      <Animated.View
        pointerEvents={away ? 'none' : 'box-none'}
        accessibilityElementsHidden={away}
        importantForAccessibility={away ? 'no-hide-descendants' : 'auto'}
        style={[
          styles.header,
          { paddingTop: insets.top, height: insets.top + HEADER_H, backgroundImage: `linear-gradient(to bottom, ${c.bg} 82%, ${c.bg}00 100%)` },
          { opacity: chrome, transform: [{ translateY: chrome.interpolate({ inputRange: [0, 1], outputRange: [-HEADER_H, 0] }) }] },
        ]}
      >
        <View style={styles.headerRow}>
          <Press accessibilityLabel={`${name}. Choose book and chapter`} onPress={() => router.push('/picker')} hitSlop={{ top: 4, bottom: 4 }} style={[styles.pill, { backgroundColor: c.fill, flexShrink: 1 }]}>
            <Txt v="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={cap.chrome} style={{ flexShrink: 1 }}>
              {name}
            </Txt>
            <Icon name="down" size={16} />
          </Press>
          <Press accessibilityLabel={`${translation}. Choose translation`} onPress={() => router.push('/versions')} hitSlop={{ top: 4, bottom: 4 }} style={[styles.pill, { backgroundColor: c.fill }]}>
            <Txt v="label" maxFontSizeMultiplier={cap.chrome}>
              {translation}
            </Txt>
          </Press>
          <View style={{ flexGrow: 1 }} />
          <View style={styles.actions}>
            <RoundButton icon="search" label="Search" onPress={() => router.push('/search')} />
            <RoundButton label="Text and display settings" onPress={() => router.push('/display')}>
              <Txt v="label" maxFontSizeMultiplier={1.2} accessibilityElementsHidden importantForAccessibility="no">
                Aa
              </Txt>
            </RoundButton>
          </View>
        </View>
      </Animated.View>
      {/* text never runs under the clock */}
      <View pointerEvents="none" style={[styles.status, { height: insets.top, backgroundColor: c.bg }]} />

      {/* first-run coach mark */}
      {coach && !selecting ? (
        <>
          <BottomFade height={barSpace + 60} color={c.bg} solid={0.8} />
          <Field field="night">
            <Coach bottom={barSpace + 14} />
          </Field>
        </>
      ) : null}

      {/* a newer version, only as the app opens */}
      {update && !coach && !selecting ? (
        <>
          <BottomFade height={barSpace + 60} color={c.bg} solid={0.8} />
          <UpdateCard update={update} bottom={barSpace + 14} />
        </>
      ) : null}

      {/* previous / next chapter */}
      {!selecting && !parallel && !coach && !update ? (
        <Animated.View pointerEvents={away ? 'none' : 'box-none'} style={[styles.nav, { height: barSpace + 82, opacity: chrome }]}>
          {/* the words fade out before they reach the buttons */}
          <BottomFade height={barSpace + 82} color={c.bg} solid={0.7} />
          <View pointerEvents="box-none" style={[styles.turns, { bottom: barSpace - 14 }]}>
            <Turn icon="left" label="Previous chapter" off={index === 0} onPress={() => go(-1)} />
            {offer ? (
              <Press
                accessibilityLabel={`Listen to ${name}`}
                onPress={() => {
                  haptic.pick();
                  listen(current.book, current.chapter);
                }}
                style={[styles.listen, cameFrom ? styles.listenSmall : null, { backgroundColor: c.gold, boxShadow: '0px 3px 12px rgba(18,19,28,0.16)' }]}
              >
                <Icon name="listen" size={20} color={c.onGold} />
                {cameFrom ? null : (
                  <Txt v="label" color={c.onGold} maxFontSizeMultiplier={cap.chrome}>
                    Listen
                  </Txt>
                )}
              </Press>
            ) : null}
            <Turn icon="right" label="Next chapter" off={index === CHAPTERS.length - 1} onPress={() => go(1)} />
          </View>
        </Animated.View>
      ) : null}

      {/* you've read on since, on another device */}
      {there && !selecting && !coach && !update ? (
        <Animated.View pointerEvents={away ? 'none' : 'box-none'} accessibilityElementsHidden={away} importantForAccessibility={away ? 'no-hide-descendants' : 'auto'} style={[styles.return, { bottom: barSpace - 14, opacity: chrome }]}>
          <GoOn verse={makeVerseId(there.book, there.chapter, there.verse)} back={parallel ? c.bg : c.card} />
        </Animated.View>
      ) : null}

      {/* the way back, after following a verse somewhere */}
      {cameFrom && !there && !selecting && !coach && !update ? (
        <Animated.View pointerEvents={away ? 'none' : 'box-none'} accessibilityElementsHidden={away} importantForAccessibility={away ? 'no-hide-descendants' : 'auto'} style={[styles.return, offer && !parallel ? { right: 124 } : null, { bottom: barSpace - 14, opacity: chrome }]}>
          <Press
            accessibilityLabel={`Go back to ${placeName(cameFrom)}`}
            onPress={() => {
              haptic.pick();
              goBack();
            }}
            style={[styles.returnPill, { backgroundColor: parallel ? c.bg : c.card, boxShadow: '0px 3px 12px rgba(18,19,28,0.14)' }]}
          >
            <Icon name="return" size={19} />
            <Txt v="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={cap.chrome} style={{ flexShrink: 1 }}>
              {`Back to ${placeName(cameFrom)}`}
            </Txt>
          </Press>
        </Animated.View>
      ) : null}

      {/* the page also fades out under the panel, so no words show below it or behind Android's buttons */}
      {selecting ? <BottomFade height={insets.bottom + 72} color={c.bg} /> : null}
      {selecting ? <VerseActionSheet translation={translation} /> : null}
    </View>
  );
}

function Turn({ icon, label, off, onPress }: { icon: 'left' | 'right'; label: string; off: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPress={onPress} dip={0.92} style={[styles.turn, { backgroundColor: c.card, opacity: off ? 0 : 1, boxShadow: '0px 3px 12px rgba(18,19,28,0.14)' }]}>
      <Icon name={icon} size={21} />
    </Press>
  );
}

/** Where you stopped on another device, and a way to say you're fine here. */
function GoOn({ verse, back }: { verse: number; back: string }) {
  const { c } = useTheme();
  const name = passageName(verse);
  return (
    <View accessibilityLiveRegion="polite" style={[styles.goOn, { backgroundColor: back, boxShadow: '0px 3px 12px rgba(18,19,28,0.14)' }]}>
      <Press
        accessibilityLabel={`Pick up at ${name}, where you stopped on another device`}
        onPress={() => {
          haptic.pick();
          resumeAt(verse);
          stayHere();
        }}
        style={styles.goOnTo}
      >
        <Txt v="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={cap.chrome}>
          {`Pick up at ${name}`}
        </Txt>
      </Press>
      <Press accessibilityLabel="Stay here" onPress={stayHere} style={styles.goOnNo}>
        <Icon name="close" size={17} color={c.text2} />
      </Press>
    </View>
  );
}

/** Shown once, where the thumb already is. */
function Coach({ bottom }: { bottom: number }) {
  const { c } = useTheme();
  return (
    <View pointerEvents="box-none" style={[styles.coachRow, { bottom }]}>
      <View style={[styles.coach, { backgroundColor: c.bg }]}>
        <Txt maxFontSizeMultiplier={cap.title}>Tap a verse to highlight, note, or send it. Press and hold a word for the Greek or Hebrew behind it, or a name to see who it is.</Txt>
        <Button title="Got it" variant="gold" small label="Got it. Dismiss tip" onPress={() => updateSettings({ coachWordTip: false })} style={{ alignSelf: 'flex-start', marginTop: 12 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { position: 'absolute', left: 0, right: 0, top: 0 },
  headerRow: { height: HEADER_H - 6, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 18, paddingRight: 14 },
  status: { position: 'absolute', left: 0, right: 0, top: 0 },
  pill: { minHeight: 40, borderRadius: 20, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 6 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  nav: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  turns: { position: 'absolute', left: 18, right: 18, flexDirection: 'row', justifyContent: 'space-between' },
  listen: { minHeight: 44, borderRadius: 22, paddingLeft: 14, paddingRight: 18, flexDirection: 'row', alignItems: 'center', gap: 8 },
  // makes room for the way back
  listenSmall: { width: 44, paddingLeft: 0, paddingRight: 0, justifyContent: 'center', marginLeft: 'auto', marginRight: 10 },
  turn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  // sits between the two chapter buttons
  return: { position: 'absolute', left: 70, right: 70, alignItems: 'center' },
  returnPill: { minHeight: 44, maxWidth: '100%', borderRadius: 22, paddingLeft: 14, paddingRight: 18, flexDirection: 'row', alignItems: 'center', gap: 8 },
  goOn: { height: 44, maxWidth: '100%', borderRadius: 22, flexDirection: 'row', alignItems: 'center' },
  goOnTo: { height: 44, flexShrink: 1, justifyContent: 'center', paddingLeft: 18 },
  goOnNo: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  coachRow: { position: 'absolute', left: 18, right: 18, alignItems: 'center' },
  coach: { borderRadius: radius.xl, padding: 20, maxWidth: 440 },
  parallel: { flex: 1, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: 'hidden', boxShadow: '0px -6px 24px rgba(18,19,28,0.12)' },
  parallelClose: { position: 'absolute', right: 10, top: 8 },
});
