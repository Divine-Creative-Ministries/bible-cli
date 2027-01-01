/**
 * A map of then, with the names of its own day, or of today with its borders,
 * from close by or farther out. The shapes and where each name goes come from
 * packages/facts, and here they get their look. On a map of a whole passage you
 * can touch a place to open it.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { MAP, type MapLabel, type MapLevel, type MapPin, type PlaceMap } from '@bible-cli/facts/map';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, motion, radius, TOUCH } from '@/theme/tokens';
import { Icon } from '../Icon';
import { Txt } from '../Txt';

type When = 'then' | 'today';
/** From this wide there's room for every name. Narrower, the map says which to leave out. */
const WIDE = 540;
/** Suggestions this close to each other, in the map's units, share a pin, or one would hide the other. */
const CLOSE = 45;
/** With more pins than this they're smaller. */
const CROWD = 24;

function together(pins: readonly MapPin[]): MapPin[][] {
  const groups: MapPin[][] = [];
  for (const p of pins) {
    const near = groups.find(([q]) => Math.hypot(q!.x - p.x, q!.y - p.y) < CLOSE);
    if (near) near.push(p);
    else groups.push([p]);
  }
  return groups;
}

interface Props {
  map: PlaceMap;
  /** what it's a map of, for VoiceOver and TalkBack: "Sychar", "the places in John 4" */
  of: string;
  /** opens a place on a map of several, by its number */
  onPick?: (n: number) => void;
  /** the stop a journey is at, from 1: the way to it is gold, and its pin is larger */
  stop?: number;
}

export function BibleMap({ map, of, onPick, stop }: Props) {
  const { c } = useTheme();
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState(map.start);
  const [when, setWhen] = useState<When>('then');
  const level = map.levels[at] ?? map.levels[0]!;
  const labels = level[when].filter((l) => l.narrow || width >= WIDE);
  const px = width / MAP.wide;
  // a map of one place has every spot suggested for it, by the numbers in the list under it
  const numbered = !onPick && map.levels.some((l) => l.pins.length > 1);
  const names = labels.filter((l) => l.kind !== 'here').map((l) => l.text);
  const way = level.routes?.length ? ' A line shows the way they went.' : '';
  const says = `Map of ${of}, ${when === 'today' ? 'with the towns and borders of today' : 'with the names of its own day'}.${way}${names.length ? ` On it: ${names.join(', ')}.` : ''}`;

  const press = (e: GestureResponderEvent) => {
    const { locationX: x, locationY: y } = e.nativeEvent;
    // a name is as good as its pin, and a name reaches out from it
    const spots = [...level.pins.map((p) => ({ n: p.n, off: Math.hypot(p.x * px - x, p.y * px - y) })), ...labels.flatMap((l) => (l.n ? [{ n: l.n, off: offLabel(l, x, y, px) }] : []))];
    const [near] = spots.sort((a, b) => a.off - b.off);
    if (!near || near.off > TOUCH / 2) return;
    haptic.pick();
    onPick!(near.n);
  };
  const go = (by: number) => {
    haptic.pick();
    setAt((i) => i + by);
  };

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={[styles.map, { backgroundColor: c.map.sea }]}>
      {width ? (
        <>
          <Pressable accessible accessibilityRole="image" accessibilityLabel={says} onPress={onPick ? press : undefined} disabled={!onPick} style={StyleSheet.absoluteFill}>
            {/* what's under a finger is always the map itself, so where it was pressed is measured from its corner */}
            <Animated.View key={`${at}${when}`} entering={FadeIn.duration(motion.quick)} pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Ground level={level} today={when === 'today'} px={px} />
              {level.routes ? <Routes level={level} px={px} stop={stop} /> : null}
              {labels.map((l, i) => (
                <Label key={i} l={l} px={px} several={!!onPick} shared={l.kind === 'here' && numbered ? together(level.pins)[0]!.length - 1 : 0} way={!!level.routes} />
              ))}
              <Pins level={level} px={px} numbered={numbered} stop={stop} />
              <Scale level={level} px={px} />
            </Animated.View>
          </Pressable>
          <View accessibilityRole="radiogroup" accessibilityLabel="Then or today" style={[styles.when, { backgroundColor: c.raised }]}>
            {(['then', 'today'] as const).map((w) => (
              <Pressable
                key={w}
                accessibilityRole="radio"
                accessibilityState={{ checked: when === w }}
                hitSlop={{ top: 6, bottom: 6 }}
                onPress={() => {
                  if (when !== w) haptic.pick();
                  setWhen(w);
                }}
                style={[styles.choice, when === w && { backgroundColor: c.gold }]}
              >
                <Txt v="label" color={when === w ? c.onGold : c.text} maxFontSizeMultiplier={1.15} style={{ fontSize: 14 }}>
                  {w === 'then' ? 'Then' : 'Today'}
                </Txt>
              </Pressable>
            ))}
          </View>
          {map.levels.length > 1 ? (
            <View style={[styles.near, { backgroundColor: c.raised }]}>
              <Step icon="plus" label="Closer" off={at === 0} onPress={() => go(-1)} />
              <Step icon="minus" label="Farther out" off={at === map.levels.length - 1} onPress={() => go(1)} />
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function Step({ icon, label, off, onPress }: { icon: 'plus' | 'minus'; label: string; off: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPress={onPress} style={({ pressed }) => [styles.step, { opacity: off ? 0.35 : pressed ? 0.6 : 1 }]}>
      <Icon name={icon} size={20} />
    </Pressable>
  );
}

const Ground = React.memo(function Ground({ level, today, px }: { level: MapLevel; today: boolean; px: number }) {
  const { c } = useTheme();
  // lines are as wide in points on any size of map
  const w = (points: number) => points / px;
  const line = { fill: 'none', strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  const { shape } = level;
  const dark = c.statusBar === 'light';
  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${MAP.wide} ${MAP.high}`}>
      <Path d={level.land} fill={c.map.ground} fillRule="evenodd" />
      {shape?.paths.map((d, i) =>
        shape.how === 'line' ? (
          <Path key={i} d={d} {...line} stroke={c.gold} strokeWidth={w(5)} />
        ) : (
          <Path key={i} d={d} fill={c.gold} fillOpacity={shape.how === 'ring' ? (dark ? 0.22 : 0.3) : dark ? 0.17 : 0.24} stroke={shape.how === 'ring' ? c.gold : 'none'} strokeWidth={w(1.5)} />
        ),
      )}
      {level.rivers ? <Path d={level.rivers} {...line} stroke={c.map.stream} strokeWidth={w(1.6)} /> : null}
      {level.river ? <Path d={level.river} {...line} stroke={c.map.own} strokeWidth={w(3.5)} /> : null}
      {level.lakes ? <Path d={level.lakes} fill={c.map.sea} /> : null}
      {today && level.borders ? <Path d={level.borders} {...line} stroke={c.map.edge} strokeWidth={w(1.3)} /> : null}
      {today && level.argued ? <Path d={level.argued} {...line} stroke={c.map.edge} strokeWidth={w(1.3)} strokeDasharray={[w(4), w(5)]} /> : null}
      {level.pins.map((p) => (p.around ? <Circle key={p.n} cx={p.x} cy={p.y} r={p.around} fill={c.gold} fillOpacity={0.2} stroke={c.map.ink} strokeWidth={w(1.5)} strokeDasharray={[w(5), w(5)]} /> : null))}
    </Svg>
  );
});

/** The way they went: an ink line with arrows, broken where nobody can say. The rest of a journey is thin behind it, and the way to `stop` is gold. */
const Routes = React.memo(function Routes({ level, px, stop }: { level: MapLevel; px: number; stop?: number }) {
  const { c } = useTheme();
  const w = (points: number) => points / px;
  const line = { fill: 'none', strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${MAP.wide} ${MAP.high}`} style={StyleSheet.absoluteFill}>
      {level.routes!.map((r, i) => {
        const broken = r.loose ? [w(5), w(5)] : undefined;
        const [to] = r.legs.filter((l) => l.to === stop);
        return (
          <React.Fragment key={i}>
            {r.rest ? <Path d={r.rest} {...line} stroke={c.map.ink} strokeOpacity={0.32} strokeWidth={w(1.6)} strokeDasharray={broken} /> : null}
            {r.legs.map((l) => (l === to ? null : <Path key={l.to} d={l.path} {...line} stroke={c.map.ink} strokeWidth={w(2.4)} strokeDasharray={broken} />))}
            {to ? (
              <>
                <Path d={to.path} {...line} stroke={c.map.ink} strokeWidth={w(6.5)} strokeDasharray={r.loose ? [w(5), w(10)] : undefined} />
                <Path d={to.path} {...line} stroke={c.gold} strokeWidth={w(3.5)} strokeDasharray={r.loose ? [w(5), w(10)] : undefined} />
              </>
            ) : null}
            {r.arrows.map((a) => (
              <Path key={`${a.x} ${a.y}`} d={`M${w(-3.4)} ${w(-4.8)}L${w(3.4)} 0L${w(-3.4)} ${w(4.8)}`} transform={`translate(${a.x} ${a.y}) rotate(${a.turn})`} {...line} stroke={c.map.ink} strokeWidth={w(2.2)} />
            ))}
          </React.Fragment>
        );
      })}
    </Svg>
  );
});

const LETTERS: Record<MapLabel['kind'], { size: number; font: string; upper?: true }> = {
  here: { size: 15, font: fonts.displayBold }, named: { size: 13.5, font: fonts.displayBold }, town: { size: 12.5, font: fonts.body }, city: { size: 12.5, font: fonts.body },
  region: { size: 10.5, font: fonts.body, upper: true }, country: { size: 10.5, font: fonts.body, upper: true }, water: { size: 12, font: fonts.bodyItalic }, river: { size: 12, font: fonts.bodyItalic },
};
/** As it was measured: a long name that lies on what it names goes over two lines. */
const twoLines = (l: MapLabel) => l.side === 'c' && l.text.length > 12 && l.text.includes(' ');
const offOf = (l: MapLabel) => (l.kind === 'here' ? 16 : l.kind === 'named' ? 11 : 6);

/** How far a touch was from a name, near enough to tell which one was meant. */
function offLabel(l: MapLabel, x: number, y: number, px: number): number {
  const wide = l.text.length * 7.4;
  const off = offOf(l);
  const left = l.x * px + (l.side === 'r' ? off : l.side === 'l' ? -off - wide : -wide / 2);
  const middle = l.y * px + (l.side === 't' ? -off - 8 : l.side === 'b' ? off + 8 : 0);
  return Math.hypot(Math.max(left - x, 0, x - left - wide), Math.max(Math.abs(y - middle) - 8, 0));
}

/** A name, and the dot it belongs to. A pin with more numbers on it is wider, by `shared` of them. With a way on the map, its line stops at the letters. */
function Label({ l, px, several, shared, way }: { l: MapLabel; px: number; several: boolean; shared: number; way: boolean }) {
  const { c } = useTheme();
  const { size, font, upper } = LETTERS[l.kind];
  const two = twoLines(l);
  const off = offOf(l) + (l.side === 'r' || l.side === 'l' ? shared * 11 : 0);
  const color = l.kind === 'region' || l.kind === 'country' ? c.map.far : l.kind === 'water' || l.kind === 'river' ? c.map.wet : c.map.ink;
  const across = l.side === 'r' ? [{ translateX: off }] : l.side === 'l' ? [{ translateX: '-100%' as const }, { translateX: -off }] : [{ translateX: '-50%' as const }];
  const down = l.side === 't' ? [{ translateY: '-100%' as const }, { translateY: -off + 2 }] : l.side === 'b' ? [{ translateY: off - 2 }] : [{ translateY: '-50%' as const }];
  const at = { left: l.x * px, top: l.y * px };
  // one shadow is enough over a thin line. Two more under it, in the color of the ground, cover a road
  const under = way && l.kind !== 'water' ? 2 : 0;
  return (
    <>
      {l.kind === 'town' || l.kind === 'city' ? <View style={[styles.dot, at, { backgroundColor: c.map.ink }]} /> : null}
      {Array.from({ length: under + 1 }, (_, i) => (
        <Text
          key={i}
          allowFontScaling={false}
          numberOfLines={two ? 2 : 1}
          style={[
            styles.label,
            at,
            { fontFamily: font, fontSize: size, lineHeight: Math.round(size * 1.2), color: i < under ? c.map.ground : color, transform: [...across, ...down] },
            upper && { textTransform: 'uppercase', letterSpacing: 1.1 },
            two && { maxWidth: l.text.length * size * (upper ? 0.62 : 0.4), textAlign: 'center' },
            // a halo of the ground, so a name can be read over a river or a border
            l.kind !== 'water' && { textShadowColor: c.map.ground, textShadowRadius: 3, textShadowOffset: { width: 0, height: 0 } },
            several && l.kind === 'region' && { opacity: 0.8 },
          ]}
        >
          {l.text}
        </Text>
      ))}
    </>
  );
}

/** Filled where it's known or likely, and only an outline where it's a suggestion. */
function Pins({ level, px, numbered, stop }: { level: MapLevel; px: number; numbered: boolean; stop?: number }) {
  const { c } = useTheme();
  // a stop can share its pin with one next to it, or be somewhere they'd been before
  const [x, y] = (stop && level.routes?.[0]?.stops[stop - 1]) || [NaN, NaN];
  const here = level.pins.reduce<MapPin | null>((a, p) => (Math.hypot(p.x - x, p.y - y) < (a ? Math.hypot(a.x - x, a.y - y) : CLOSE / 2) ? p : a), null);
  const pins = here ? [here, ...level.pins.filter((p) => p !== here)] : level.pins;
  const groups = numbered ? together(pins) : pins.map((p) => [p]);
  const usual = groups.length > CROWD ? 9 : numbered ? 23 : level.pins.length > 1 ? 13 : 18;
  // the likeliest is drawn last, on top
  return [...groups].reverse().map(([p, ...rest]) => {
    const size = p === here ? 20 : usual;
    return (
    <View
      key={p!.n}
      style={[
        styles.pin,
        {
          left: p!.x * px, top: p!.y * px, minWidth: size, height: size, borderRadius: size / 2, borderWidth: size > 13 ? 2.5 : size > 9 ? 2 : 1.5,
          borderColor: c.map.ink, backgroundColor: p!.sure > 1 ? c.gold : c.map.ground, transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
        },
        numbered && { paddingHorizontal: 4 },
      ]}
    >
      {numbered ? (
        <Text allowFontScaling={false} style={{ fontFamily: fonts.plot, fontSize: 12, lineHeight: 15, color: p!.sure > 1 ? c.onGold : c.map.ink }}>
          {[p!, ...rest].map((q) => q.n).join(', ')}
        </Text>
      ) : null}
    </View>
    );
  });
}

function Scale({ level, px }: { level: MapLevel; px: number }) {
  const { c } = useTheme();
  return (
    <View style={styles.scale}>
      <View style={[styles.rule, { width: level.scale.wide * px, borderColor: c.map.ink }]} />
      <Text allowFontScaling={false} style={{ fontFamily: fonts.plot, fontSize: 11, lineHeight: 14, color: c.map.ink, textShadowColor: c.map.ground, textShadowRadius: 3 }}>
        {level.scale.miles} mi · {level.scale.km} km
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  map: { aspectRatio: MAP.wide / MAP.high, borderRadius: radius.xl, overflow: 'hidden' },
  label: { position: 'absolute' },
  dot: { position: 'absolute', width: 5, height: 5, marginLeft: -2.5, marginTop: -2.5, borderRadius: 2.5 },
  pin: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  scale: { position: 'absolute', left: 14, bottom: 10, gap: 3 },
  rule: { height: 5, borderWidth: 1.5, borderTopWidth: 0 },
  when: { position: 'absolute', left: 9, top: 9, flexDirection: 'row', borderRadius: 18, padding: 2, boxShadow: '0px 1px 5px rgba(18,19,28,0.2)' },
  choice: { minHeight: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center' },
  near: { position: 'absolute', right: 9, bottom: 9, borderRadius: TOUCH / 2, boxShadow: '0px 1px 5px rgba(18,19,28,0.2)' },
  step: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
});
