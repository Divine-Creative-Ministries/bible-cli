/**
 * Looking around without a passage in mind: all of time, everybody and everywhere
 * the Bible names, the journeys and the finds. Search leads here, and each page
 * leads on to the ones "Around this passage" has.
 */
import React, { useDeferredValue, useMemo, useState } from 'react';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { everyone, everyPlace, JOURNEYS, SOURCES, type Named, type Person, type Place } from '@bible-cli/facts';
import { calledWords, listed, namesakes, PEOPLE_SORTS, PLACE_SORTS, type Sort } from '@bible-cli/facts/browse';
import { ERAS, eraWhen, type Chart } from '@bible-cli/facts/time';
import { CREDIT as ARTICLES } from '@bible-cli/dictionary';
import { FIND_TIMES, FINDS, FINDS_CREDIT, type Find } from '@bible-cli/finds';
import { CREDIT as NOTES } from '@bible-cli/study-notes';
import { FIND_PHOTOS } from '@/data/findPhotos';
import { passageName } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { Txt } from '../Txt';
import { Empty, Group, Press, RoundButton, Row, SectionLabel, TextField } from '../ui';
import { JourneyRow } from './JourneyPage';
import { Choices, Page, part, saysOf, type Part } from './parts';
import { useLoaded, useWay } from './stops';
import { Timeline } from './Timeline';

// ---------------------------------------------------------------- the ways in

export function BrowsePage() {
  const { go } = useWay();
  const { got, failed } = useLoaded('browse', async () => ({ people: (await everyone()).length, places: (await everyPlace()).length }));
  // at the largest sizes the words need the room more than their picture does
  const big = useWindowDimensions().fontScale > 2;
  const parts = useMemo((): Part[] | null => {
    if (!got) return null;
    const small = (el: React.ReactElement) => (big ? undefined : el);
    return [
      part(
        'ways',
        <Group style={{ marginTop: 8 }}>
          <Row title="The whole timeline" subtitle="Adam to John on Patmos" left={small(<TimeArt />)} onPress={() => go({ at: 'time' })} chevron />
          <Row title="People" subtitle={`All ${got.people.toLocaleString()} the Bible names`} left={small(<PeopleArt />)} onPress={() => go({ at: 'every', of: 'people' })} chevron />
          <Row title="Places" subtitle={`All ${got.places.toLocaleString()} the Bible names`} left={small(<PlacesArt />)} onPress={() => go({ at: 'every', of: 'places' })} chevron />
          <Row title="Finds" subtitle={`${FINDS.length} things dug up, with photos`} left={small(<Image source={FIND_PHOTOS['pilate-stone']!.small} accessible={false} style={styles.art} />)} onPress={() => go({ at: 'finds' })} chevron last />
        </Group>,
      ),
      part('journeys', <SectionLabel>Journeys</SectionLabel>),
      part('journey rows', <Group>{JOURNEYS.map((j, i) => <JourneyRow key={j.id} journey={j} last={i === JOURNEYS.length - 1} />)}</Group>),
    ];
  }, [got, big, go]);
  return <Page title="Browse" failed={failed} parts={parts} />;
}

/** What's behind a row, in small: the line across the kings, a family, a town by the sea. */
function Art({ children, ground }: { children: React.ReactNode; ground?: string }) {
  const { c } = useTheme();
  return (
    <View style={[styles.art, { backgroundColor: ground ?? c.fill }]}>
      <Svg width={48} height={48} viewBox="0 0 48 48" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {children}
      </Svg>
    </View>
  );
}
function TimeArt() {
  const { c } = useTheme();
  const block = (x: number, y: number, h: number, fill: string) => <Rect key={`${x} ${y}`} x={x} y={y} width={9} height={h} rx={2.5} fill={fill} />;
  return (
    <Art>
      {[block(8, 6, 12, c.text), block(8, 20, 20, c.gold), block(19.5, 10, 20, c.gold), block(19.5, 32, 10, c.text), block(31, 6, 7, c.text), block(31, 15, 24, c.gold)]}
      <Path d="M4 25.5H44" stroke={c.text} strokeWidth={2} strokeLinecap="round" />
    </Art>
  );
}
function PeopleArt() {
  const { c } = useTheme();
  return (
    <Art>
      <Path d="M17 13H31M24 13V24M12 35V29.5Q12 24 17.5 24H30.5Q36 24 36 29.5V35" stroke={c.text} strokeWidth={2} fill="none" />
      {([[14, 13], [34, 13], [12, 35], [36, 35]] as const).map(([x, y]) => <Circle key={`${x} ${y}`} cx={x} cy={y} r={5} fill={c.text} />)}
      <Circle cx={24} cy={35} r={6} fill={c.gold} />
      <Path d="M24 24V29" stroke={c.text} strokeWidth={2} />
    </Art>
  );
}
function PlacesArt() {
  const { c } = useTheme();
  return (
    <Art ground={c.map.sea}>
      <Path d="M48 0H30C27 7 24 11 23 18C22 25 18 31 14 37C12 40 8 44 6 48H48Z" fill={c.map.ground} />
      <Path d="M38 6C36 12 39 17 37 23C36 28 39 33 37 39" stroke={c.map.stream} strokeWidth={2.4} fill="none" strokeLinecap="round" />
      <Circle cx={28} cy={26} r={6} fill={c.gold} stroke={c.map.ink} strokeWidth={2.2} />
    </Art>
  );
}

// ---------------------------------------------------------------- all of time

/** One picture after the other, and the buttons under each lead on to the next. */
export function TimePage() {
  const [{ chart, from }, setOn] = useState<{ chart: Chart; from: 'before' | 'after' }>({ chart: ERAS[0]!.chart, from: 'before' });
  const parts = useMemo((): Part[] => {
    const at = ERAS.findIndex((e) => e.chart === chart);
    const [before, after] = [ERAS[at - 1], ERAS[at + 1]];
    return [
      part('time', (
        <View style={styles.time}>
          <Timeline
            key={`${chart} ${from}`}
            w={eraWhen(chart, from)}
            of={ERAS[at]!.name}
            beyond={{
              up: before ? () => setOn({ chart: before.chart, from: 'after' }) : null,
              down: after ? () => setOn({ chart: after.chart, from: 'before' }) : null,
            }}
          />
        </View>
      )),
    ];
  }, [chart, from]);
  return (
    <Page
      title="The whole timeline"
      parts={parts}
      top={<Choices all={ERAS.map((e) => ({ key: e.chart, name: e.name }))} on={chart} onPick={(key) => setOn({ chart: key as Chart, from: 'before' })} />}
      credit={`The years are read from the study notes and the dictionary. ${ARTICLES} ${NOTES}`}
    />
  );
}

// ---------------------------------------------------------------- everybody and everywhere

/** Who or what one of them was. Of somebody no verse says more of than the name, it's where the name is. */
function EveryRow({ x, people, last }: { x: Named; people: readonly Person[]; last: boolean }) {
  const { go } = useWay();
  return <Row title={x.name} subtitle={saysOf(x, people) ?? `Named in ${passageName(x.verses[0]!)}`} onPress={() => go({ at: 'named', id: x.id })} chevron last={last} />;
}
/** Each is a part of its own, so only the ones on the screen are drawn. Together they look like one card. */
const everyParts = (all: readonly Named[], people: readonly Person[]): Part[] =>
  all.map((x, i) =>
    part(
      x.id,
      <Group style={[i > 0 && styles.under, i < all.length - 1 && styles.over]}>
        <EveryRow x={x} people={people} last={i === all.length - 1} />
      </Group>,
    ),
  );

const EVERY = {
  people: { title: 'People', find: 'Find somebody', sorts: PEOPLE_SORTS as ReadonlyArray<Sort<Named>>, none: 'Nobody by that name', one: 'person', many: 'people' },
  places: { title: 'Places', find: 'Find a place', sorts: PLACE_SORTS as ReadonlyArray<Sort<Named>>, none: 'Nowhere by that name', one: 'place', many: 'places' },
} as const;

export function EveryPage({ of }: { of: 'people' | 'places' }) {
  const { title, find, sorts, none, one, many } = EVERY[of];
  const { got, failed } = useLoaded(of, async () => {
    const people = await everyone();
    const all: readonly (Person | Place)[] = of === 'people' ? people : await everyPlace();
    return { people, all };
  });
  const [said, setSaid] = useState('');
  const [sort, setSort] = useState<string | null>(null);
  // the list is long, and typing goes before it
  const wanted = useDeferredValue(said);
  const all = useMemo(() => got && listed<Named>(got.all, sorts.find((s) => s.key === sort), wanted), [got, sorts, sort, wanted]);
  const parts = useMemo(() => {
    if (!got || !all) return null;
    return all.length ? everyParts(all, got.people) : [part('none', <Empty compact title={none} body={sort ? 'Try fewer letters, or look among all of them.' : 'Try fewer letters, or another spelling.'} />)];
  }, [got, all, sort, none]);
  return (
    <Page
      title={title}
      failed={failed}
      parts={parts}
      top={
        <View style={{ paddingBottom: 10 }}>
          <TextField
            icon="search"
            value={said}
            onChangeText={setSaid}
            placeholder={find}
            accessibilityLabel={find}
            autoCorrect={false}
            autoCapitalize="words"
            returnKeyType="search"
            box={styles.field}
            right={said ? <RoundButton icon="close" label="Clear" onPress={() => setSaid('')} /> : null}
          />
          <Choices all={[{ key: null, name: 'All' }, ...sorts]} on={sort} onPick={setSort} />
          <Txt v="note" soft accessibilityLiveRegion="polite" style={styles.many}>
            {all?.length ? `${all.length.toLocaleString()} ${all.length > 1 ? (sort === 'peoples' ? 'peoples' : many) : one}${wanted.trim() ? '' : ', the ones named most first'}` : ' '}
          </Txt>
        </View>
      }
      credit={of === 'people' ? SOURCES.person : SOURCES.place}
    />
  );
}

/** Everybody and everywhere of one name, for when a search can't tell which. */
export function CalledPage({ name }: { name: string }) {
  const { got, failed } = useLoaded(name, async () => ({ all: await namesakes(name), people: await everyone() }));
  const has = (what: Named['what']) => !!got?.all.some((x) => x.what === what);
  const parts = useMemo(() => got && (got.all.length ? everyParts(got.all, got.people) : [part('none', <Empty compact title="Nobody and nowhere by that name" body="Try another spelling." />)]), [got]);
  return <Page title={!got ? '' : got.all.length ? calledWords(got.all, name) : name} failed={failed} parts={parts} credit={[has('person') && SOURCES.person, has('place') && SOURCES.place].filter(Boolean).join(' ')} />;
}

// ---------------------------------------------------------------- the finds

export function FindsPage() {
  // one beside the other, until the words need the whole width
  const wide = useWindowDimensions().fontScale >= 1.6 ? 1 : 2;
  const parts = useMemo(
    () =>
      FIND_TIMES.flatMap(({ name, finds }) => [
        part(name, <SectionLabel>{name}</SectionLabel>),
        ...Array.from({ length: Math.ceil(finds.length / wide) }, (_, i) => finds.slice(i * wide, (i + 1) * wide)).map((row) =>
          part(
            row[0]!.id,
            <View style={styles.row}>
              {row.map((f) => <FindTile key={f.id} find={f} />)}
              {row.length < wide ? <View style={{ flex: 1 }} /> : null}
            </View>,
          ),
        ),
      ]),
    [wide],
  );
  return <Page title="Finds" parts={parts} top={<Txt style={{ paddingHorizontal: 24 }}>Things that were dug up, the oldest first.</Txt>} credit={FINDS_CREDIT} />;
}
function FindTile({ find }: { find: Find }) {
  const { go } = useWay();
  const { c } = useTheme();
  return (
    <Press dip={0.985} accessibilityLabel={`${find.name}. ${find.what}. ${find.when}`} onPress={() => go({ at: 'find', id: find.id })} style={{ flex: 1 }}>
      <Image source={FIND_PHOTOS[find.id]!.photo} accessible={false} resizeMode="cover" style={[styles.photo, { backgroundColor: c.fill }]} />
      <Txt v="name" style={{ marginTop: 8, marginHorizontal: 4 }}>
        {find.name}
      </Txt>
      <Txt v="note" soft style={{ marginTop: 1, marginHorizontal: 4 }}>
        {find.when}
      </Txt>
    </Press>
  );
}

const styles = StyleSheet.create({
  art: { width: 48, height: 48, borderRadius: 11, overflow: 'hidden' },
  time: { marginHorizontal: 14, marginTop: 4 },
  field: { marginHorizontal: 14, marginTop: 4 },
  many: { marginHorizontal: 26 },
  under: { borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  over: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  row: { flexDirection: 'row', gap: 12, marginHorizontal: 14, marginBottom: 20 },
  // a photo in the app comes with a height of its own
  photo: { width: '100%', height: undefined, aspectRatio: 4 / 3, borderRadius: radius.m },
});
