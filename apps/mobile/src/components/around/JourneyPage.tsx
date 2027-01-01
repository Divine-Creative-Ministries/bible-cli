/** A journey from stop to stop: the whole way on one map, and what the Bible says at each place. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, useWindowDimensions, View, type ViewInstance } from 'react-native';
import { byId, everyPlace, journeyById, mapNear, mapOfWay, SOURCES, stopPlace, stopsLine, sureOfPlace, type Journey, type OnWay, type Person, type Place, type PlaceMap } from '@bible-cli/facts';
import { wayWords } from '@bible-cli/facts/time';
import { wayName } from '@bible-cli/scripture/names';
import { CREDIT } from '@bible-cli/study-notes';
import { verseTexts } from '@/data/bible';
import { useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, type } from '@/theme/tokens';
import { openAt } from '../reader/travel';
import { Txt } from '../Txt';
import { Card, Group, LinkText, Press, RoundButton, Row, SectionLabel } from '../ui';
import { BibleMap } from './BibleMap';
import { Few, Known, Names, Page, part, useBring, type Part } from './parts';
import { useLoaded, useWay } from './stops';

/** The way in to a journey. `on` is how much of it a passage tells, and `stop` where on it a place is, from 0. */
export function JourneyRow({ journey, on, stop, last }: { journey: Journey; on?: OnWay; stop?: number; last: boolean }) {
  const { go } = useWay();
  // where a passage takes it up, which is the first place it says they went to
  const first = on ? (on.legs[0] ?? on.stops[0]) : stop;
  return (
    <Row
      title={journey.name}
      subtitle={on ? stopsLine(on) : stop === undefined ? wayWords(journey) : `Stop ${stop + 1} of ${journey.stops.length}`}
      onPress={() => go({ at: 'journey', id: journey.id, stop: first })}
      chevron
      last={last}
    />
  );
}
/** Under the map of a passage that's on one. */
export function JourneyRows({ all }: { all: readonly OnWay[] }) {
  if (!all.length) return null;
  return <Group style={styles.under}>{all.map((on, i) => <JourneyRow key={on.journey.id} journey={on.journey} on={on} last={i === all.length - 1} />)}</Group>;
}

interface Stops {
  it: Place;
  /** where it is on the map, when the verse only names the land */
  stands: Place;
  name: string;
}

export function JourneyPage({ id, first = 0 }: { id: string; first?: number }) {
  const { go } = useWay();
  const [stop, setStop] = useState(first);
  const { got, failed } = useLoaded(id, async () => {
    const journey = journeyById(id);
    if (!journey) throw new Error(`no journey is ${id}`);
    const [places, map, who] = await Promise.all([everyPlace(), mapOfWay(journey, [first]), Promise.all(journey.who.map((p) => byId(p)))]);
    return { journey, map, stops: journey.stops.map((_, i): Stops => stopPlace(journey, i, places)), who: who.filter((p): p is Person => p?.what === 'person') };
  });
  // the whole way stays as it is, and from close by the map follows along
  const [near, setNear] = useState<PlaceMap | null>(null);
  const journey = got?.journey;
  const whole = got?.map;
  useEffect(() => {
    if (!journey || !whole) return;
    let live = true;
    void mapNear(journey, [stop]).then((close) => live && setNear({ ...whole, levels: [close, ...whole.levels.slice(1)] }), () => undefined);
    return () => {
      live = false;
    };
  }, [journey, whole, stop]);
  const drawn = useRef<ViewInstance>(null);
  const turn = useCallback((to: number) => {
    haptic.pick();
    setStop(to);
  }, []);
  const parts = useMemo((): Part[] | null => {
    if (!got) return null;
    const { stops, who } = got;
    const j = got.journey;
    // the pin of a place they came back to is for the next time they were there
    const pick = (n: number) => {
      const there = stops.flatMap((s, i) => (s.stands === stops[n - 1]!.stands ? [i] : []));
      setStop(there.find((i) => i > stop) ?? there[0]!);
    };
    return [
      part('map', <View ref={drawn} collapsable={false} style={styles.map}><BibleMap map={near ?? got.map} of={j.name} stop={stop + 1} onPick={pick} /></View>),
      part('stop', <StopCard journey={j} stops={stops} at={stop} onTurn={turn} />),
      part('known', <View style={styles.known}><Known rows={[['Who went', <Names key="who" all={who.map((x) => ({ x, from: j.stops[0]!.verse }))} />], ['Good to know', j.more ?? null]]} /></View>),
      ...(j.doubt ? [part('doubt', <Group style={styles.doubt}><Row title={j.doubt.title} subtitle="Every place that’s been suggested" onPress={() => go({ at: 'named', id: stops.find((s) => s.it.slug === j.doubt!.place)!.it.id })} chevron last /></Group>)] : []),
      part('stops', <SectionLabel>{`All ${stops.length} stops`}</SectionLabel>),
      part('stop rows', <StopRows journey={j} stops={stops} map={drawn} onTurn={turn} />),
    ];
  }, [got, near, stop, turn, go]);
  return (
    <Page
      title={journey?.name ?? ''}
      failed={failed}
      parts={parts}
      top={journey ? <Txt style={{ paddingHorizontal: 24 }}>{`${wayName(journey.start, journey.end)}${journey.years ? ` · ${wayWords(journey).replace(/^A/, 'a')}` : `\n${wayWords(journey)}`}`}</Txt> : undefined}
      credit={journey ? `${SOURCES.route} ${SOURCES.map} ${SOURCES.place} The years are read from the study notes. ${CREDIT}` : undefined}
    />
  );
}

/** Where they are, and the verse that says so, with the way on and the way back. */
function StopCard({ journey, stops, at, onTurn }: { journey: Journey; stops: readonly Stops[]; at: number; onTurn: (to: number) => void }) {
  const { c } = useTheme();
  const { go } = useWay();
  const translation = useSettings((s) => s.translation);
  const { it, stands, name } = stops[at]!;
  const { verse } = journey.stops[at]!;
  const [said, setSaid] = useState<{ verse: number; text: string } | null>(null);
  useEffect(() => {
    let live = true;
    void verseTexts(translation, verse, verse).then((rows) => live && setSaid({ verse, text: rows[0]?.text ?? '' }), () => undefined);
    return () => {
      live = false;
    };
  }, [verse, translation]);
  const many = `Stop ${at + 1} of ${stops.length}`;
  const where = stands !== it ? `most likely ${stands.name}` : sureOfPlace(it) > 1 ? null : 'nobody is sure where';
  const step = (to: number) => {
    onTurn(to);
    AccessibilityInfo.announceForAccessibility(`${stops[to]!.name}. Stop ${to + 1} of ${stops.length}`);
  };
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <RoundButton icon="left" label="The stop before" disabled={!at} onPress={() => step(at - 1)} />
        <View accessible accessibilityRole="header" style={{ flex: 1, alignItems: 'center' }}>
          <Txt v="h2" numberOfLines={2} maxFontSizeMultiplier={cap.chrome} style={{ textAlign: 'center' }}>
            {name}
          </Txt>
          <Txt v="note" soft maxFontSizeMultiplier={cap.chrome} style={{ textAlign: 'center' }}>
            {[many, where].filter(Boolean).join(' · ')}
          </Txt>
        </View>
        <RoundButton icon="right" label="The next stop" disabled={at === stops.length - 1} onPress={() => step(at + 1)} />
      </View>
      <Press dip={0.99} accessibilityLabel={`${passageName(verse)}. ${said?.text ?? ''}`} accessibilityHint="Opens it in the reader" onPress={() => void openAt(verse)}>
        <Txt v="ref">{passageName(verse)}</Txt>
        {/* the last one stays until the next is read, so nothing jumps */}
        <Text style={[type.quote, { color: c.text, marginTop: 5, minHeight: type.quote.lineHeight * 2 }]}>{said?.text}</Text>
      </Press>
      <LinkText onPress={() => go({ at: 'named', id: it.id, from: verse })}>{`About ${name}`}</LinkText>
    </Card>
  );
}

/** Every stop, to go to one without stepping there. */
function StopRows({ journey, stops, map, onTurn }: { journey: Journey; stops: readonly Stops[]; map: React.RefObject<ViewInstance | null>; onTurn: (to: number) => void }) {
  const bring = useBring();
  // with very large text the name needs the whole width
  const big = useWindowDimensions().fontScale >= 1.6;
  return (
    <Few
      all={journey.stops.map(({ verse }, i) => ({ i, verse, name: stops[i]!.name }))}
      few={4}
      row={({ i, verse, name }, last) => (
        <Row
          key={i}
          title={name}
          subtitle={big ? passageName(verse) : undefined}
          left={<Txt v="ref" soft maxFontSizeMultiplier={cap.chrome}>{String(i + 1)}</Txt>}
          right={big ? undefined : <Txt v="refSmall" soft maxFontSizeMultiplier={cap.chrome}>{passageName(verse)}</Txt>}
          label={`Stop ${i + 1}, ${name}. ${passageName(verse)}`}
          onPress={() => {
            onTurn(i);
            bring(map);
          }}
          last={last}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  under: { marginTop: 10, marginHorizontal: 0 },
  map: { marginHorizontal: 14, marginTop: 12 },
  card: { marginHorizontal: 14, marginTop: 10, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: -6 },
  known: { marginTop: 12 },
  doubt: { marginTop: 12 },
});
