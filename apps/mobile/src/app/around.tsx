/**
 * Around this passage: where it is, when it was, who's in it and what it echoes,
 * each as a picture, and what the study notes say about it. Each thing you open goes over
 * the last, so Back leads to where you were, and closing it leads to the page.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { BrowsePage, CalledPage, EveryPage, FindsPage, TimePage } from '@/components/around/Browse';
import { FindPage } from '@/components/around/FindPage';
import { JourneyPage } from '@/components/around/JourneyPage';
import { NamedPage } from '@/components/around/NamedPage';
import { ChapterAround, VersesAround } from '@/components/around/passage';
import { firstStop, type Opens } from '@/components/around/opens';
import { Peek } from '@/components/around/Peek';
import { ArticlePage, BookPage, EssayPage } from '@/components/around/reading';
import { AroundWay, type Range, type Stop, type Way } from '@/components/around/stops';
import { NavButtons } from '@/components/NavButtons';
import { Empty, ModalHeader } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { motion } from '@/theme/tokens';

function Show({ stop }: { stop: Stop }) {
  switch (stop.at) {
    case 'chapter':
      return <ChapterAround book={stop.book} chapter={stop.chapter} />;
    case 'verses':
      return <VersesAround verses={stop.verses} />;
    case 'named':
      return <NamedPage id={stop.id} from={stop.from} />;
    case 'journey':
      return <JourneyPage id={stop.id} first={stop.stop} />;
    case 'find':
      return <FindPage id={stop.id} from={stop.from} />;
    case 'essay':
      return <EssayPage id={stop.id} />;
    case 'article':
      return <ArticlePage id={stop.id} />;
    case 'book':
      return <BookPage book={stop.book} />;
    case 'browse':
      return <BrowsePage />;
    case 'time':
      return <TimePage />;
    case 'every':
      return <EveryPage of={stop.of} />;
    case 'called':
      return <CalledPage name={stop.name} />;
    case 'finds':
      return <FindsPage />;
  }
}

export default function AroundThisPassage() {
  const { c } = useTheme();
  const { v, who, article, journey, stop, find, browse, called } = useLocalSearchParams<{ [K in keyof Opens]: string }>();
  const first = useMemo(() => firstStop({ v, who, article, journey, stop, find, browse, called }), [v, who, article, journey, stop, find, browse, called]);
  const from = Number(v?.split(',')[0]);
  return (
    <View style={{ flex: 1, backgroundColor: c.raised }}>
      <NavButtons sheet />
      {first ? (
        <Stops key={[v, who, article, journey, stop, find, browse, called].join(' ')} first={first} from={from % 1000 ? from : undefined} />
      ) : (
        <>
          <ModalHeader title="Around this passage" />
          <Empty title="That passage isn’t in the Bible" body="Close this, tap a verse, and open it from there." />
        </>
      )}
    </View>
  );
}

function Stops({ first, from }: { first: Stop; /** the verse it was opened from, which the reader can lead back to. A whole chapter has none */ from?: number }) {
  const [stops, setStops] = useState<Stop[]>([first]);
  const [seen, setSeen] = useState<Range | null>(null);
  const deep = stops.length > 1;
  const go = useCallback((stop: Stop) => {
    setSeen(null);
    setStops((all) => [...all, stop]);
  }, []);
  const back = useCallback(() => {
    setSeen(null);
    setStops((all) => all.slice(0, -1));
  }, []);
  const see = useCallback((passage: Range) => {
    haptic.pick();
    setSeen({ start: passage.start, end: passage.end });
  }, []);
  // Android's own back button takes off what's on top, and then closes the sheet
  useEffect(() => {
    if (!deep && !seen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (seen) setSeen(null);
      else back();
      return true;
    });
    return () => sub.remove();
  }, [deep, seen, back]);
  const way = useMemo((): Way => ({ go, back: null, see }), [go, see]);
  const deeper = useMemo((): Way => ({ go, back, see }), [go, back, see]);
  return (
    <>
      {stops.map((stop, i) => (
        // the ones under it stay as they were, so Back finds the place you'd read to
        <AroundWay.Provider key={i} value={i ? deeper : way}>
          <Animated.View entering={i ? FadeIn.duration(motion.quick) : undefined} style={[{ flex: 1 }, i < stops.length - 1 && { display: 'none' }]}>
            <Show stop={stop} />
          </Animated.View>
        </AroundWay.Provider>
      ))}
      {seen ? <Peek key={`${seen.start} ${seen.end}`} at={seen} from={from} onClose={() => setSeen(null)} onAround={() => go({ at: 'verses', verses: seen })} /> : null}
    </>
  );
}
