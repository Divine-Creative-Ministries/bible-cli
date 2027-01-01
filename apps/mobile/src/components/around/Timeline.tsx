/**
 * Time, going down: who ruled, who spoke and who lived side by side. The line
 * stands at the year of the chapter, or in the middle of somebody's life, and
 * the card under it says who it crosses. Drag its year up or down, or touch the
 * picture, and it goes to another. Where everything stands and every date come
 * from packages/facts, and here they get their look.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Circle, G, Line, Rect, Text as Letters } from 'react-native-svg';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { ABOUT_DATES, handleWords, isIn, lineAt, lineParts, lineWords, nextChange, pictureOf, restOf, startFor, stageOf, stepFrom, SURE, whenWords, whoIn, whoKey, yearAt, yOf, type Bar, type Chart, type Group, type Picture, type Seen, type When, type Words } from '@bible-cli/facts/time';
import { nameWide } from '@bible-cli/facts/letters';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, fonts, motion, type Palette } from '@/theme/tokens';
import { Txt } from '../Txt';
import { Button, Card, LinkText } from '../ui';
import { Name } from './parts';
import { useWay } from './stops';

/** Over the picture, for the names of its columns. */
const TOP = 26;
const PAD = 13;
type Lined = Exclude<Chart, 'exodus'>;

/** What the colors of the picture are on this page. A night page has its lit names on gold, and a light one has gold names on night. */
function looks(c: Palette) {
  const dark = c.statusBar === 'light';
  return { night: c.agent.bg, onNight: dark ? c.text : c.onPrimary, lit: dark ? c.onGold : c.gold, litNight: dark ? c.gold : c.agent.bg };
}

function Said({ t, ink, plot, soft }: { t: Words; ink: string; plot?: boolean; soft?: boolean }) {
  const at = t.turned ? { transform: `translate(${t.x + t.size * 0.36} ${t.y}) rotate(-90)` } : { x: t.x, y: t.y + t.size * 0.36 };
  return (
    <Letters {...at} textAnchor="middle" fontFamily={plot ? fonts.plot : fonts.display} fontSize={t.size} fill={ink} fillOpacity={soft ? 0.78 : 1}>
      {t.text}
    </Letters>
  );
}

function Block({ b, lit }: { b: Bar; lit: boolean }) {
  const { c } = useTheme();
  const k = looks(c);
  const speaks = b.look === 'prophet';
  const dashed = b.look === 'loose' || b.look === 'thing';
  const outlined = b.look === 'empire' || dashed;
  const fill = b.look === 'loose' ? 'none' : speaks ? (lit ? k.litNight : k.night) : lit ? c.gold : outlined ? 'none' : c.block;
  const edge = outlined ? { stroke: lit ? c.cursor : c.text, strokeOpacity: lit ? 1 : 0.42, strokeWidth: 1.4, ...(dashed && { strokeDasharray: '4 4' }) } : speaks && c.statusBar === 'light' && !lit ? { stroke: c.text, strokeOpacity: 0.35, strokeWidth: 1 } : null;
  const round = Math.min(8, b.h / 2.4);
  return (
    <>
      {b.tail?.map((t, i) => <Rect key={i} x={t.x} y={t.y} width={t.w} height={t.h} rx={i ? 0 : 4} fill={fill} />)}
      <Rect x={b.x + (edge ? 0.7 : 0)} y={b.y} width={b.w - (edge ? 1.4 : 0)} height={b.h} rx={round} fill={fill} {...edge} />
      {/* whose page this is. Inside its edge, which can be the edge of the picture */}
      {b.here ? <Rect x={b.x + 1} y={b.y + 1} width={b.w - 2} height={Math.max(b.h - 2, 1)} rx={Math.max(round - 1, 1)} fill="none" stroke={c.text} strokeWidth={2} /> : null}
    </>
  );
}

function BlockName({ b, lit }: { b: Bar; lit: boolean }) {
  const { c } = useTheme();
  const k = looks(c);
  const outside = !!b.name && (b.name.y > b.y + b.h || b.name.y < b.y);
  const ink = outside || b.look === 'loose' ? c.text : b.look === 'prophet' ? (lit ? k.lit : k.onNight) : lit ? c.onGold : c.text;
  return (
    <>
      {b.name ? <Said t={b.name} ink={ink} /> : null}
      {b.under ? <Said t={b.under} ink={ink} plot={b.look !== 'empire'} soft /> : null}
    </>
  );
}

/** Everything that stays where it is while the line moves. The line makes way for a name, so it never strikes one out. */
const Drawing = React.memo(function Drawing({ p, w, year, start }: { p: Picture; w: When; year: number; start: number }) {
  const { c } = useTheme();
  const line = w.chart === 'exodus' ? null : lineAt(w.chart, start, year);
  const lit = (b: Bar) => (w.chart === 'exodus' ? !!b.here : isIn(b, year));
  // the years this chapter covers, beside the numbers, when they're more than one. Whole lives say it themselves
  const range = !w.era && (w.chart === 'kings' || w.chart === 'church') && w.to > w.from ? [Math.max(yOf(w.chart, start, w.from), 0), Math.min(yOf(w.chart, start, w.to + (w.chart === 'church' ? 1 : 0)), p.high)] : null;
  return (
    <Svg width={p.wide} height={p.high + TOP + 8} style={{ overflow: 'visible' }}>
      <G transform={`translate(0 ${TOP})`}>
        {p.ticks.map((t) => (
          <Line key={t.text} x1={p.left} x2={p.wide} y1={t.y} y2={t.y} stroke={c.text} strokeOpacity={0.12} strokeWidth={1} />
        ))}
        {p.ticks.map((t) =>
          line !== null && Math.abs(t.y - line) < 17 ? null : (
            <Letters key={t.text} x={0} y={t.y + 4} fontFamily={fonts.plot} fontSize={11} fill={c.text2}>
              {t.text}
            </Letters>
          ),
        )}
        {p.columns.map((col) => (
          <Letters key={col.title} x={col.x + col.w / 2} y={-10} textAnchor="middle" fontFamily={fonts.display} fontSize={13.5} fill={c.text2}>
            {col.title}
          </Letters>
        ))}
        {range && range[1]! > range[0]! ? <Rect x={p.left - 6} y={range[0]} width={4} height={Math.max(range[1]! - range[0]!, 4)} rx={2} fill={c.gold} /> : null}
        {p.bars.map((b) => (
          <Block key={b.key} b={b} lit={lit(b)} />
        ))}
        {line !== null ? lineParts(p, line).map(([from, to]) => <Line key={from} x1={from} x2={to} y1={line} y2={line} stroke={c.cursor} strokeWidth={2.2} />) : null}
        {p.bars.map((b) => (
          <BlockName key={b.key} b={b} lit={lit(b)} />
        ))}
        {p.dots.map((d) => (
          <React.Fragment key={d.key}>
            <Circle cx={d.x} cy={d.y} r={4.5} fill={d.year === year ? c.gold : c.text} stroke={c.text} strokeWidth={1.4} />
            {d.words.turned ? (
              <Letters transform={`translate(${d.x + 4} ${d.y + 9}) rotate(-90)`} textAnchor="end" fontFamily={fonts.display} fontSize={d.words.size} fill={c.text}>
                {d.words.text}
              </Letters>
            ) : (
              <Letters x={d.x + 9} y={d.y - 3.5} fontFamily={fonts.display} fontSize={d.words.size} fill={c.text}>
                {d.words.text}
              </Letters>
            )}
          </React.Fragment>
        ))}
        {p.turns.map((t) => {
          const [wide, high] = [Math.max(...t.lines.map((l) => nameWide(l, t.size))) + 14, t.lines.length * 14 + 5];
          return (
            <React.Fragment key={t.key}>
              <Rect x={t.x - wide / 2} y={t.y - high / 2} width={wide} height={high} rx={9} fill={c.card} stroke={c.text} strokeWidth={1.2} />
              {t.lines.map((l, i) => (
                <Letters key={l} x={t.x} y={t.y - high / 2 + 13 + i * 14} textAnchor="middle" fontFamily={fonts.display} fontSize={t.size} fill={c.text}>
                  {l}
                </Letters>
              ))}
            </React.Fragment>
          );
        })}
      </G>
    </Svg>
  );
});

/** The year the line is at, over the numbers, to take hold of. */
function Handle({ chart, start, year, left, onYear }: { chart: Lined; start: number; year: number; left: number; onYear: (year: number) => void }) {
  const { c } = useTheme();
  const y = lineAt(chart, start, year);
  const from = useRef(0);
  const drag = usePanGesture({
    runOnJS: true,
    // sooner than the page would start to scroll
    activeOffsetY: [-2, 2],
    onActivate: () => {
      from.current = y;
    },
    onUpdate: (e) => onYear(yearAt(chart, start, from.current + e.translationY)),
  });
  return (
    <GestureDetector gesture={drag}>
      <View style={[styles.hold, { left: -PAD, width: left + PAD + 14, top: TOP + y - 26 }]}>
        <View style={[styles.year, { marginLeft: PAD - 8, width: left + 6, backgroundColor: c.cursor }]}>
          <Txt v="refSmall" color={c.onGold} allowFontScaling={false} numberOfLines={1}>
            {handleWords(chart, year)}
          </Txt>
        </View>
      </View>
    </GestureDetector>
  );
}

/** Everybody the line crosses, to be read out. */
const aloud = (groups: readonly Group[]) => groups.map((g) => `${g.title}: ${g.all.map((o) => `${o.maybe ? 'perhaps ' : ''}${o.book ? byBookNum.get(o.book)?.name : o.name}${o.age === undefined ? '' : `, ${o.age}`}`).join(', ')}`).join('. ');

export function Timeline({ w, of, about = null, named, beyond }: {
  w: When;
  /** what it's the time of: "Isaiah 7", or somebody's name */
  of: string;
  /** whose page it's on, by their id */
  about?: string | null;
  /** who the chapter names. A prophet nobody can date is still in his own */
  named?: ReadonlySet<string>;
  /** among all of time: the picture before this one and the one after, for where this one ends. Null at the first and the last */
  beyond?: { up: (() => void) | null; down: (() => void) | null };
}) {
  const { chart } = w;
  const rest = restOf(w);
  const [width, setWidth] = useState(0);
  const [{ year, start }, setAt] = useState(() => ({ year: rest, start: startFor(chart, rest) }));
  const p = useMemo(() => (width ? pictureOf(w, width, start, about) : null), [w, width, start, about]);
  const who = useMemo(() => whoIn(chart, year), [chart, year]);

  const last = useRef(year);
  const to = useCallback(
    (next: number) => {
      if (next === last.current) return;
      // a click for each one who comes or goes, not for each year
      if (whoKey(chart, next) !== whoKey(chart, last.current)) haptic.tick();
      last.current = next;
      setAt((at) => ({ ...at, year: next }));
    },
    [chart],
  );
  const show = (next: number, from: number) => {
    last.current = next;
    setAt({ year: next, start: from });
  };
  const step = (by: -1 | 1) => {
    haptic.pick();
    if (p && (by < 0 ? p.ends.up : p.ends.down)) return beyond?.[by < 0 ? 'up' : 'down']?.();
    if (chart === 'exodus') return;
    const from = stepFrom(chart, start, by);
    // the line stays where it is, and the years go by under it
    show(yearAt(chart, from, lineAt(chart, start, year)), from);
  };
  /** for a screen reader: on to whoever comes next, and the picture goes along */
  const adjust = (by: -1 | 1) => {
    const next = nextChange(chart, year, by);
    show(next, p && (next < p.from || next > p.to) ? startFor(chart, next) : start);
  };
  const tap = useTapGesture({
    runOnJS: true,
    maxDistance: 10,
    onActivate: (e) => {
      if (chart === 'exodus') return;
      haptic.pick();
      to(yearAt(chart, start, e.y - TOP));
    },
  });
  const lined = chart !== 'exodus';
  const steps = p && (beyond || !(p.ends.up && p.ends.down));
  return (
    <View style={{ gap: 10 }}>
      <Card style={styles.card}>
        <View
          onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
          accessible
          accessibilityRole={lined ? 'adjustable' : 'image'}
          accessibilityLabel={lined ? `Timeline of ${of}` : `Timeline of ${of}, with an early and a late date for the Exodus`}
          accessibilityHint={lined ? 'Swipe up or down to go to who came before or after' : undefined}
          accessibilityValue={lined ? { text: `${lineWords(chart, year)}. ${aloud(who)}` } : undefined}
          accessibilityActions={lined ? [{ name: 'increment' }, { name: 'decrement' }] : undefined}
          onAccessibilityAction={(e) => adjust(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        >
          {p ? (
            <>
              <GestureDetector gesture={tap}>
                <Animated.View key={start} entering={FadeIn.duration(motion.quick)}>
                  <Drawing p={p} w={w} year={year} start={start} />
                </Animated.View>
              </GestureDetector>
              {chart !== 'exodus' ? <Handle chart={chart} start={start} year={year} left={p.left} onYear={to} /> : null}
            </>
          ) : null}
        </View>
        {steps ? (
          <View style={styles.steps}>
            <Button small variant="secondary" icon="up" title="Earlier" disabled={p.ends.up && !beyond?.up} onPress={() => step(-1)} style={{ flex: 1 }} />
            <Button small variant="secondary" icon="down" title="Later" disabled={p.ends.down && !beyond?.down} onPress={() => step(1)} style={{ flex: 1 }} />
          </View>
        ) : null}
      </Card>
      <Card style={{ gap: 12 }}>
        {chart === 'exodus' ? <Both w={w} /> : <Who w={w} of={of} year={year} who={who} named={named} onBack={w.era || year === rest ? null : () => show(rest, startFor(chart, rest))} />}
        <Sure w={w} />
      </Card>
    </View>
  );
}

/** Who was there in the year the line is at, each a way to their own page. */
function Who({ w, of, year, who, named, onBack }: { w: When; of: string; year: number; who: readonly Group[]; named?: ReadonlySet<string>; onBack: (() => void) | null }) {
  const { go } = useWay();
  const big = useWindowDimensions().fontScale >= 1.5;
  const said = whenWords(w);
  const one = w.from === w.to || !!w.or;
  const at = !onBack && one && said ? said : lineWords(w.chart, year);
  return (
    <>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Txt v="h3">{at}</Txt>
          {said && at !== said ? (
            <Txt v="note" soft>
              {`${of}: ${said[0]!.toLowerCase()}${said.slice(1)}`}
            </Txt>
          ) : null}
        </View>
        {onBack ? <Button small variant="secondary" icon="back" title="Back" label={`Back to ${of}`} onPress={onBack} /> : null}
      </View>
      {who.map((g) => (
        <View key={g.title} style={big ? { gap: 5 } : styles.row}>
          <Txt v="note" soft style={big ? undefined : styles.title}>
            {g.title}
          </Txt>
          <View style={styles.names}>
            {g.all.map((o) => (
              <React.Fragment key={o.id ?? `${o.name}${o.book}`}>
                {o.after ? (
                  <Txt v="note" soft maxFontSizeMultiplier={cap.tile}>
                    {o.after}
                  </Txt>
                ) : null}
                <Name
                  name={o.book ? byBookNum.get(o.book)!.name : o.name}
                  // nobody has to wonder whether Joel was there on his own page
                  maybe={o.maybe && !(o.id && named?.has(o.id))}
                  after={o.age === undefined ? undefined : String(o.age)}
                  onPress={o.book ? () => go({ at: 'book', book: o.book! }) : o.id ? () => go({ at: 'named', id: o.id! }) : undefined}
                />
              </React.Fragment>
            ))}
          </View>
        </View>
      ))}
      {!onBack && w.more ? <Txt v="small">{w.more}</Txt> : null}
    </>
  );
}

/** From Egypt to the judges, with each of the two dates scholars give. */
function Both({ w }: { w: When }) {
  const stage = stageOf(w);
  if (!stage) return null;
  return (
    <View style={{ gap: 8 }}>
      <Txt v="h3">{stage.name}</Txt>
      {(['early', 'late'] as const).map((which) => (
        <View key={which} style={{ gap: 1 }}>
          <Txt v="note" soft>
            {which === 'early' ? 'If the Exodus was early' : 'If it was late'}
          </Txt>
          <Txt>{stage[which]}</Txt>
        </View>
      ))}
    </View>
  );
}

/** How sure the years are, and where they were read. */
function Sure({ w }: { w: When }) {
  const { c } = useTheme();
  const { go, see } = useWay();
  const [first] = w.seen;
  const read = (first: Seen) => {
    if ('note' in first) return go({ at: 'verses', verses: { start: first.note, end: first.note } });
    if ('verse' in first) return see({ start: first.verse, end: first.verse });
    const [kind, id] = String(first.page).split(' ') as [string, string];
    return kind === 'book' ? go({ at: 'book', book: Number(id) }) : go({ at: 'article', id });
  };
  return (
    // with two dates for everything, the picture has said it all, and there's nothing over this
    <View style={w.era && w.chart === 'exodus' ? { gap: 4 } : [styles.sure, { borderTopColor: c.line }]}>
      <Txt v="note" soft>
        {SURE[w.chart]}
      </Txt>
      <View style={styles.links}>
        {first ? <LinkText onPress={() => read(first)}>{'verse' in first ? 'The verse it’s counted from' : 'Where this date is from'}</LinkText> : null}
        <LinkText onPress={() => go({ at: 'article', id: ABOUT_DATES[w.chart] })}>How Bible dates are worked out</LinkText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: PAD, paddingTop: 12, paddingBottom: 12, overflow: 'visible' },
  hold: { position: 'absolute', height: 52, justifyContent: 'center' },
  year: { height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  steps: { flexDirection: 'row', gap: 8, marginTop: 6 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 38 },
  row: { flexDirection: 'row', gap: 10 },
  title: { width: 78, paddingTop: 10 },
  names: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  sure: { borderTopWidth: StyleSheet.hairlineWidth * 2, paddingTop: 12, gap: 4 },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18 },
});
