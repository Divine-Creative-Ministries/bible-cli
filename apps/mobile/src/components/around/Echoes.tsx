/**
 * Where else a chapter's words are heard: the 66 books in a row, with an arc
 * from this one to each passage, and under them the passages themselves, with
 * the words both verses have picked out. Touch an arc or a passage to read it.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect, Text as Letters } from 'react-native-svg';
import { nameWide } from '@bible-cli/facts/letters';
import { arcAt, arcsOf, namesUnder, type Arc } from '@bible-cli/scripture/arcs';
import { clearest, type Echoing, type Heard } from '@bible-cli/scripture/echoes';
import { haptic } from '@/lib/haptics';
import { chapterName, passageName } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, motion, type } from '@/theme/tokens';
import { Txt } from '../Txt';
import { Card, Group } from '../ui';
import { short } from './parts';
import { useWay } from './stops';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const NAME = 14.5;
/** How near an arc a finger has to be. */
const REACH = 44;

function Line({ arc, t, wait, lit, dim }: { arc: Arc; t: SharedValue<number>; wait: number; lit: boolean; dim: boolean }) {
  const { c } = useTheme();
  const long = arc.long + 2;
  // drawn from this chapter to the other, one after another
  const props = useAnimatedProps(() => ({ strokeDashoffset: long * (1 - Math.min(1, Math.max(0, (t.value - wait) / (1 - wait)))) }));
  return <AnimatedPath animatedProps={props} d={arc.d} fill="none" stroke={c.gold} strokeWidth={lit ? 3.6 : 2.2} strokeOpacity={dim ? 0.5 : 1} strokeLinecap="round" strokeDasharray={[long, long]} />;
}

/** `on` is the one that's lit, by its place in `all`. */
function Arcs({ all, book, chapter, on, onPick, onRead }: { all: readonly Heard[]; book: number; chapter: number; on: number; onPick: (n: number) => void; onRead: (n: number) => void }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const [wide, setWide] = useState(0);
  const p = useMemo(() => (wide ? arcsOf(all, book, wide) : null), [all, book, wide]);
  const t = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (wide && !still) t.value = withTiming(1, { duration: motion.open * 1.3, easing: Easing.bezier(...motion.curve) });
  }, [wide, still, t]);

  const last = useRef(on);
  useEffect(() => {
    last.current = on;
  }, [on]);
  const pick = useCallback(
    (x: number, y: number) => {
      const n = p && arcAt(p, x, y, REACH);
      if (n === null || n === undefined || n === last.current) return;
      last.current = n;
      haptic.tick();
      onPick(n);
    },
    [p, onPick],
  );
  const slide = usePanGesture({ runOnJS: true, activeOffsetX: [-6, 6], failOffsetY: [-12, 12], onUpdate: (e) => pick(e.x, e.y) });
  const tap = useTapGesture({
    runOnJS: true,
    maxDistance: 10,
    onActivate: (e) => {
      const n = p && arcAt(p, e.x, e.y, REACH);
      if (n !== null && n !== undefined) onRead(n);
    },
  });
  const touch = useSimultaneousGestures(slide, tap);

  const lit = all[on]!;
  const there = passageName(lit.there);
  // the page says which chapter this is, so it's the one that's shortened when there's no room for both
  const here = nameWide(passageName(lit.here), NAME) + nameWide(there, NAME) + 12 > wide ? short(lit.here) : passageName(lit.here);
  const arc = p?.arcs.find((a) => a.n === on);
  const names = p && arc ? namesUnder([{ text: here, x: p.from }, { text: there, x: arc.x }], NAME, wide) : [];
  const reached = new Set(all.map((e) => Math.floor(e.there / 1e6)));
  return (
    <GestureDetector gesture={touch}>
      <View
        onLayout={(e) => setWide(Math.round(e.nativeEvent.layout.width))}
        style={{ minHeight: 120 }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Where else ${chapterName(book, chapter)} is heard, ${all.length} ${all.length === 1 ? 'passage' : 'passages'}`}
        accessibilityHint="Swipe up or down to go through them"
        accessibilityValue={{ text: `${passageName(lit.here)} and ${passageName(lit.there)}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'activate' ? onRead(on) : onPick((on + (e.nativeEvent.actionName === 'increment' ? 1 : -1) + all.length) % all.length))}
      >
        {p && arc ? (
          <Svg width={wide} height={p.base + 52}>
            {p.books.map((x, i) => {
              const own = i + 1 === book;
              const high = own || reached.has(i + 1) ? 11 : 6;
              return <Rect key={i} x={x - p.mark / 2} y={p.base + 5} width={p.mark} height={high} rx={p.mark / 2} fill={high > 6 ? c.text : c.fillStrong} />;
            })}
            {p.arcs.map((a) => (a.n === on ? null : <Line key={a.n} arc={a} t={t} wait={(a.n / all.length) * 0.4} lit={false} dim />))}
            <Line key={`lit ${on}`} arc={arc} t={t} wait={(on / all.length) * 0.4} lit dim={false} />
            <Circle cx={arc.x} cy={p.base} r={5} fill={c.text} />
            <Circle cx={p.from} cy={p.base} r={6.5} fill={c.gold} stroke={c.text} strokeWidth={2} />
            {[here, there].map((name, i) => (
              <Letters key={i} x={names[i]} y={p.base + 31} textAnchor="middle" fontFamily={i ? fonts.display : fonts.displayBold} fontSize={NAME} fill={c.text}>
                {name}
              </Letters>
            ))}
            <Letters x={0} y={p.base + 49} fontFamily={fonts.plot} fontSize={10.5} fill={c.text2}>
              Genesis
            </Letters>
            <Letters x={wide} y={p.base + 49} textAnchor="end" fontFamily={fonts.plot} fontSize={10.5} fill={c.text2}>
              Revelation
            </Letters>
          </Svg>
        ) : null}
      </View>
    </GestureDetector>
  );
}

/** A passage a verse is heard in, with the words they share on gold. */
function HeardRow({ e, lit, last, onRead }: { e: Heard; lit?: boolean; last: boolean; onRead: () => void }) {
  const { c } = useTheme();
  const ref = passageName(e.there);
  const both = [...new Set(e.words.filter((w) => w.both).map((w) => w.s.toLowerCase()))];
  const words = e.words.map((w) => w.s).join('');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${ref}. ${words}${both.length ? `${/[.!?…]”?$/.test(words) ? '' : '.'} Both have: ${both.join(', ')}` : ''}`}
      accessibilityHint="Shows the passage"
      onPress={onRead}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.fill }]}
    >
      <View style={[styles.lit, { backgroundColor: lit ? c.gold : 'transparent' }]} />
      <View style={[styles.words, !last && { borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth * 2 }]}>
        <Txt v="ref">{ref}</Txt>
        {words ? (
          <Text style={[type.quote, styles.quote, { color: c.text }]}>
            {e.words.map((w, i) => (w.both ? <Text key={i} style={{ backgroundColor: `${c.gold}${c.statusBar === 'light' ? '55' : '66'}` }}>{w.s}</Text> : w.s))}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Verses of this passage, each over the ones it's heard in. */
function Groups({ groups, on, start, onRead }: { groups: readonly Echoing[]; on?: Heard; /** the first verse of a page about one verse, which is there already */ start?: number; onRead: (e: Heard) => void }) {
  const { c } = useTheme();
  return groups.map((g) => (
    <View key={g.verse}>
      {start === g.verse && groups.length === 1 ? null : (
        <Text style={[type.quote, styles.verse, { color: c.text }]}>
          <Text style={{ fontFamily: fonts.plot, color: c.verseNum, fontSize: 12.5 }}>{short(g.verse)}  </Text>
          {g.words}
        </Text>
      )}
      <Group style={{ marginBottom: 6 }}>
        {g.heard.map((e, i) => (
          <HeardRow key={e.there} e={e} lit={on === e} last={i === g.heard.length - 1} onRead={() => onRead(e)} />
        ))}
      </Group>
    </View>
  ));
}

export function Echoes({ groups, book, chapter }: { groups: readonly Echoing[]; book: number; chapter: number }) {
  const { see } = useWay();
  const all = useMemo(() => groups.flatMap((g) => g.heard), [groups]);
  const [on, setOn] = useState(() => clearest(all));
  const read = (e: Heard) => {
    setOn(all.indexOf(e));
    see(e);
  };
  return (
    <View>
      <Card style={styles.card}>
        <Arcs all={all} book={book} chapter={chapter} on={on} onPick={setOn} onRead={(n) => read(all[n]!)} />
      </Card>
      <Groups groups={groups} on={all[on]} onRead={read} />
    </View>
  );
}

/** The same without the arcs, for a verse or two. */
export function EchoRows({ groups, start }: { groups: readonly Echoing[]; start: number }) {
  const { see } = useWay();
  return <Groups groups={groups} start={start} onRead={see} />;
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 14, paddingHorizontal: 14, paddingTop: 18, paddingBottom: 12 },
  verse: { fontSize: 17, lineHeight: 25, paddingHorizontal: 26, marginTop: 22, marginBottom: 10 },
  row: { flexDirection: 'row' },
  lit: { width: 5, borderRadius: 3, marginVertical: 14, marginLeft: 5 },
  words: { flex: 1, marginLeft: 10, paddingRight: 18, paddingVertical: 14, gap: 4 },
  quote: { fontSize: 17, lineHeight: Platform.OS === 'android' ? 26 : 25 },
});
