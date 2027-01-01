/**
 * A family as a tree, seen from one of them: those they came from over them, and
 * under them their children, each beside their mother. Touch anybody and they
 * come to the middle, with their own family around them. Where everyone stands,
 * and the verse behind each line, come from packages/facts.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, type ViewInstance } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { lineOf, type Person } from '@bible-cli/facts';
import { familyPicture, FEW, lineIn, tiesOf, toldIn, treeOf, type Node } from '@bible-cli/facts/family';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, fonts, motion } from '@/theme/tokens';
import { Icon } from '../Icon';
import { Txt } from '../Txt';
import { Button, Card, Group, Press, Row } from '../ui';
import { Names, useBring } from './parts';
import { useWay, type Range } from './stops';

const upper = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** One of the family. It moves to its new place when somebody else is in the middle. */
function Somebody({ n, onPress }: { n: Node; onPress: () => void }) {
  const { c } = useTheme();
  const me = n.look === 'me';
  const says = [n.maybe ? `perhaps ${n.name}` : n.name, me ? 'in the middle' : n.of ? `${n.kin} of ${n.of}` : n.kin].filter(Boolean).join(', ');
  return (
    <Animated.View layout={LinearTransition.duration(motion.base)} entering={FadeIn.duration(motion.base)} exiting={FadeOut.duration(motion.quick)} style={{ position: 'absolute', left: n.x, top: n.y, width: n.w, height: n.h }}>
      <Press
        accessibilityLabel={says}
        accessibilityHint={me ? undefined : 'Shows their own family'}
        accessibilityState={{ selected: me }}
        disabled={me}
        hitSlop={{ top: 4, bottom: 4 }}
        onPress={onPress}
        style={[
          styles.node,
          { borderRadius: n.h / 2, backgroundColor: me ? c.agent.bg : n.look === 'blood' ? c.card : c.raised },
          n.look === 'married' && { borderWidth: 1.5, borderColor: c.text2 },
          me && c.statusBar === 'light' && { borderWidth: 1.5, borderColor: c.gold },
        ]}
      >
        <Txt allowFontScaling={false} numberOfLines={1} color={me ? c.agent.ink : c.text} style={{ fontFamily: me ? fonts.displayBold : fonts.display, fontSize: n.size, lineHeight: Math.ceil(n.size * 1.35) }}>
          {n.name}
        </Txt>
      </Press>
    </Animated.View>
  );
}

export function FamilyTree({ of, all, own }: { /** who it opens on */ of: Person; all: readonly Person[]; /** it's on their own page, which says who they are already */ own?: boolean }) {
  const { c } = useTheme();
  const { go } = useWay();
  const [me, setMe] = useState(of);
  const [whole, setWhole] = useState(false);
  const [sources, setSources] = useState(false);
  const [wide, setWide] = useState(0);
  const tree = useMemo(() => treeOf(me, all), [me, all]);
  const p = useMemo(() => (tree && wide ? familyPicture(tree, new Set(lineIn(tree, all)), wide, whole ? Infinity : FEW) : null), [tree, all, wide, whole]);
  const ties = useMemo(() => tiesOf(me, all), [me, all]);
  const box = useRef<ViewInstance>(null);
  const bring = useBring();
  const says = lineOf(me, all);

  const pick = (next: Person | undefined) => {
    if (!next || next === me) return;
    haptic.pick();
    setMe(next);
    setWhole(false);
    setSources(false);
  };
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // somebody far down the page went to the top of their own tree
    bring(box);
    AccessibilityInfo.announceForAccessibility(`${me.name}’s family`);
  }, [me, bring]);

  if (!tree) return null;
  const dark = c.statusBar === 'light';
  const gold = !!p?.lines.some((l) => l.line);
  return (
    <View ref={box} style={{ gap: 12 }}>
      <View onLayout={(e) => setWide(Math.round(e.nativeEvent.layout.width))} style={{ height: p?.high ?? 240 }}>
        {p ? (
          <>
            <Animated.View key={`${me.id}${whole}`} entering={FadeIn.duration(motion.base).delay(motion.quick)} pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={p.wide} height={p.high}>
                {p.lines.map((l, i) => (
                  <Path key={i} d={l.d} fill="none" stroke={l.line ? (dark ? c.gold : c.cursor) : c.text} strokeOpacity={l.line ? 1 : 0.36} strokeWidth={l.line ? 3 : 1.8} strokeLinejoin="round" strokeDasharray={l.maybe ? [4, 4] : undefined} />
                ))}
              </Svg>
            </Animated.View>
            {p.nodes.map((n) => (
              <Somebody key={n.id} n={n} onPress={() => pick(all.find((x) => x.id === n.id))} />
            ))}
          </>
        ) : null}
      </View>
      {p?.more || me !== of ? (
        <View style={styles.buttons}>
          {me === of ? null : <Button small variant="secondary" icon="back" title={`Back to ${of.name}`} onPress={() => pick(of)} />}
          {p?.more ? <Button small variant="secondary" title={`Show ${p.more} more`} onPress={() => setWhole(true)} /> : null}
        </View>
      ) : null}
      <Group style={{ marginHorizontal: 0 }}>
        {own && me === of ? null : <Row title={me.name} subtitle={says ? upper(says) : undefined} label={`${me.name}. ${says ? `${upper(says)}. ` : ''}Opens their page`} onPress={() => go({ at: 'named', id: me.id })} chevron />}
        <Row title="The verses that say so" subtitle={`${ties.length} ${ties.length === 1 ? 'tie' : 'ties'}, each with its verse`} onPress={() => setSources(!sources)} right={<Turn open={sources} />} last={!sources} />
        {sources ? ties.map((t, i) => <TieRow key={`${t.who}${t.kin}`} name={all[t.who]!.name} kin={t.kin} at={toldIn(me, all[t.who]!, t.verse)} maybe={t.maybe} last={i === ties.length - 1} />) : null}
      </Group>
      {tree.siblings.length ? (
        <Card style={{ gap: 4 }}>
          <Txt v="note" soft>
            Brothers and sisters
          </Txt>
          <Names all={tree.siblings.map((s) => ({ x: s.p, from: s.verse, maybe: s.maybe }))} onPick={(x) => pick(x as Person)} />
        </Card>
      ) : null}
      <Txt v="note" soft style={{ paddingHorizontal: 12 }}>
        {[gold ? 'The gold line leads to Jesus.' : '', 'Touch a name to see the family from there.', p?.lines.some((l) => l.maybe) ? 'A dashed line is one nobody is sure of.' : ''].filter(Boolean).join(' ')}
      </Txt>
    </View>
  );
}

/** Which way a row that opens will go. */
const Turn = ({ open }: { open: boolean }) => <Icon name={open ? 'up' : 'down'} size={18} />;

/** "Jesse, father, Ruth 4:17" */
function TieRow({ name, kin, at, maybe, last }: { name: string; kin: string; at: Range; maybe: boolean; last: boolean }) {
  const { see } = useWay();
  const ref = passageName(at.start, at.end);
  const says = `${upper(kin)}${maybe ? ', though nobody is sure' : ''}`;
  return <Row title={name} subtitle={says} right={<Txt v="refSmall" soft maxFontSizeMultiplier={cap.chrome}>{ref}</Txt>} label={`${name}. ${says}. ${ref}`} onPress={() => see(at)} last={last} />;
}

const styles = StyleSheet.create({
  node: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
});
