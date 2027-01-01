/**
 * What an agent can do here, in five short scenes on one stage: it looks things
 * up, you mark something, it finds that again, what it makes comes back, and you
 * hold the switch. "Your study" stays where it is from the second scene to the
 * fourth, so you see one collection fill up and get used.
 *
 * It's an example and says so: nothing here is saved, and no agent is asked. The
 * verse, the word counts, the renderings and the references are the Bible's own
 * data. Trying it for real comes after connecting one (`/try/[id]`).
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, interpolateColor, LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IN_FRONT, kindOf, kindsShown, type ColorLegendEntry, type HighlightKey } from '@bible-cli/api-schema';
import { DEFAULT_LEGEND } from '@bible-cli/study';
import type { Provider } from '@bible-cli/study/providers';
import { colorLegend } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { cap, fonts, inkBehind, motion, radius, TOUCH, type Kind } from '@/theme/tokens';
import { Cursor } from '../brand';
import { Icon, type IconName } from '../Icon';
import { HighlightDot, StateMark, VisibleMark } from '../marks';
import { AgentIcon } from '../ProviderIcon';
import { Txt } from '../Txt';
import { pageWidth } from '../ui';

const SCENES = ['looks', 'keeps', 'finds', 'makes', 'yours'] as const;
type Scene = (typeof SCENES)[number];
export const TOUR_LENGTH = SCENES.length;

/** Who the tour is about: the agent on its way in, or the one they'd most likely use. */
export interface Guest {
  /** as it reads in a sentence: "Claude", or "your agent" */
  name: string;
  provider: Provider | null;
}

const upper = (s: string) => s[0]!.toUpperCase() + s.slice(1);

const WORDS: Record<Scene, { title: string; says: (who: string) => string; shows: (who: string) => string }> = {
  looks: {
    title: 'It looks things up.',
    says: (who) => `Ask ${who} about any verse. It works from the Bible itself, Greek and Hebrew included, instead of from memory.`,
    shows: (who) =>
      `An example. You ask: what does “remain” mean in John 15:4? ${upper(who)} studies the word: menō, to stay, 118 times in the New Testament. It compares translations: the BSB and WEB say remain, the KJV and ASV say abide. It follows cross-references to Jeremiah 2:21, Isaiah 27:2 and Psalm 80:8. It can also read whole books, search by grammar, compare manuscripts, find quotations and look up names.`,
  },
  keeps: {
    title: 'Everything you mark is kept.',
    says: () => 'Highlights, notes and questions stay with their verses, all in one place. Pick a color.',
    shows: () => '',
  },
  finds: {
    title: 'So it can be found again.',
    says: (who) => `Your study works like a library. Ask in your own words, and ${who} looks through it for you.`,
    shows: (who) => `An example. You ask: what have I kept on John 15? ${upper(who)} reads your highlights and searches your notes, then answers from them: the highlight on John 15:5, your note, and the question that’s still open.`,
  },
  makes: {
    title: 'What it finds comes back.',
    says: (who) => `${upper(who)} can save to your study too, with its name on it. Every agent you connect shares the same study.`,
    shows: (who) => `An example. ${upper(who)} adds to your study: a report, a note, an answer to your question, a reading plan and a home screen widget.`,
  },
  yours: {
    title: 'You decide what it sees.',
    says: () => 'No agent reads your study until you say yes. After that you can hide anything, and change your mind at any time.',
    shows: () => 'Your study is read only if you agree. Any note or prayer can be hidden. What it saves can go straight in, wait for your OK, or not be allowed. Every command it runs is listed for you.',
  },
};

/** When each part of a scene arrives, in ms. The second scene's clock starts when a color is picked. */
const CLOCK: Record<Scene, readonly number[]> = {
  looks: [350, 1100, 1900, 3300, 4700, 6000],
  keeps: [650, 1650, 2650],
  finds: [350, 1000, 1800, 2900, 4100],
  makes: [500, 1400, 2300, 3200, 4100],
  yours: [350, 1050, 1750, 2450],
};

const ease = Easing.bezier(...motion.curve);
const comeIn = FadeInDown.duration(420).easing(ease);

export function Tour({ at, who, top, actions }: { at: number; who: Guest; /** where the title starts, below the header */ top: number; actions: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const low = height < 740;
  const scene = SCENES[at]!;
  const { title, says } = WORDS[scene];
  const spoken = `${title} ${says(who.name)}`;
  const still = useReducedMotion();
  const [first] = useState(at);
  const page = useRef<ScrollViewInstance>(null);
  const room = useRef(0);
  const large = fontScale > 1.3;
  // on a small phone the page keeps up with what's arriving, until you move it yourself
  const follows = useRef(false);
  useEffect(() => {
    page.current?.scrollTo({ y: 0, animated: false });
    // the page changes under the same buttons, so it says where you are now
    if (at !== first) AccessibilityInfo.announceForAccessibility(spoken);
    // only when the scene changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);
  return (
    <View style={{ flex: 1, paddingTop: top - ROOM, paddingBottom: insets.bottom + 10 }}>
      <ScrollView
        ref={page}
        bounces={false}
        showsVerticalScrollIndicator={false}
        onLayout={(e) => (room.current = e.nativeEvent.layout.height)}
        onScrollBeginDrag={() => (follows.current = false)}
        onContentSizeChange={(_, tall) => {
          if (follows.current && tall > room.current) page.current?.scrollToEnd({ animated: true });
        }}
        contentContainerStyle={[pageWidth, styles.page, low && { paddingBottom: 8 }, height > 1000 && styles.tablet]}
      >
        <Animated.View key={scene} entering={FadeIn.duration(260)} style={{ paddingHorizontal: 6 }}>
          <Txt v="hero" heading maxFontSizeMultiplier={1.2} style={low ? styles.lowTitle : styles.title}>
            {title}
          </Txt>
          <Txt v={low ? 'small' : 'body'} style={{ marginTop: low ? 6 : 10 }}>
            {says(who.name)}
          </Txt>
        </Animated.View>
        {/* large text needs the room, and then the page scrolls */}
        <View style={[styles.space, { marginTop: low ? 12 : 18, maxHeight: large ? undefined : 560 }]}>
          <Field field="night">
            <Stage
              scene={scene}
              at={at}
              who={who}
              low={low}
              // large text is read at your own pace, and with Reduce Motion it's all there at once
              onPlay={(on) => (follows.current = on && !still && !large)}
            />
          </Field>
        </View>
      </ScrollView>
      <View style={[pageWidth, styles.actions]}>{actions}</View>
    </View>
  );
}

function Stage({ scene, at, who, low, onPlay }: { scene: Scene; at: number; who: Guest; low: boolean; /** whether its parts are arriving, or it's waiting for you to pick a color */ onPlay: (on: boolean) => void }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const [color, setColor] = useState<HighlightKey | null>(null);
  const [legend, setLegend] = useState<ColorLegendEntry[]>([...DEFAULT_LEGEND]);
  const front = kindsShown(legend).slice(0, IN_FRONT);
  useEffect(() => void colorLegend().then(setLegend, () => undefined), []);

  // how far this scene has got
  const [play, setPlay] = useState({ scene, beat: 0 });
  if (play.scene !== scene) setPlay({ scene, beat: 0 });
  const running = scene !== 'keeps' || color !== null;
  useEffect(() => {
    onPlay(running);
    if (!running) return;
    const clock = CLOCK[scene];
    if (still) return setPlay({ scene, beat: clock.length });
    const ts = clock.map((ms, i) => setTimeout(() => setPlay((p) => (p.scene === scene ? { scene, beat: Math.max(p.beat, i + 1) } : p)), ms));
    return () => ts.forEach(clearTimeout);
    // onPlay only sets a flag
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, running, still]);
  const beat = play.scene === scene ? play.beat : 0;

  const shelf = scene === 'keeps' || scene === 'finds' || scene === 'makes';
  const chosen = kindOf(legend, color ?? front[0]?.key ?? 'amber');
  const { shows } = WORDS[scene];
  const label = shows(who.name);
  return (
    <View
      accessible={!!label}
      accessibilityLabel={label || undefined}
      style={[styles.stage, { backgroundColor: c.bg, padding: low ? 14 : 18 }]}
    >
      <Progress at={at} low={low} />
      <Animated.View key={scene} entering={FadeIn.duration(260)} exiting={still ? undefined : FadeOut.duration(140)} style={styles.scene}>
        {scene === 'looks' ? (
          <Looks beat={beat} who={who} low={low} />
        ) : scene === 'keeps' ? (
          <Keeps
            color={color && kindOf(legend, color)}
            front={front}
            low={low}
            onPick={(k) => {
              haptic.mark();
              if (!color) AccessibilityInfo.announceForAccessibility(`John 15:5 is highlighted as ${k.label}. It’s kept in your study, and so are a note and a question.`);
              setColor(k.key);
            }}
          />
        ) : scene === 'finds' ? (
          <Finds beat={beat} who={who} mark={chosen.label} low={low} />
        ) : scene === 'makes' ? (
          <Makes beat={beat} who={who} />
        ) : (
          <Yours beat={beat} low={low} />
        )}
      </Animated.View>
      {shelf ? <Shelf scene={scene} beat={beat} who={who} color={chosen} mark={chosen.label} low={low} /> : null}
    </View>
  );
}

function Progress({ at, low }: { at: number; low: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[styles.progress, low && { marginBottom: 5 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {SCENES.map((s, i) => (
        <View key={s} style={[styles.bar, { backgroundColor: i <= at ? c.gold : c.fillStrong }]} />
      ))}
      <Txt v="refSmall" soft maxFontSizeMultiplier={1.2} style={{ marginLeft: 6 }}>
        Example
      </Txt>
    </View>
  );
}

// ------------------------------------------------------------------ the talk

/** What you ask, on your side of the stage. */
function Ask({ children }: { children: string }) {
  const { c } = useTheme();
  return (
    <Animated.View entering={comeIn} style={[styles.ask, { backgroundColor: c.fillStrong }]}>
      <Txt v="small" style={{ fontSize: 16 }}>
        {children}
      </Txt>
    </Animated.View>
  );
}

function Speaker({ who, working, did }: { who: Guest; working: boolean; did?: string }) {
  return (
    <Animated.View entering={FadeIn.duration(300)} style={styles.speaker}>
      <AgentIcon name={who.name} provider={who.provider} size={26} />
      <Txt v="label" maxFontSizeMultiplier={cap.chrome}>
        {upper(who.name)}
      </Txt>
      {working ? <Cursor height={15} /> : null}
      {did ? (
        <Animated.View key={did} entering={FadeIn.duration(200)} style={{ flex: 1 }}>
          <Txt v="small" soft numberOfLines={1} style={{ textAlign: 'right' }}>
            {did}
          </Txt>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/** One thing it looked up: the same words and icon the app's own log uses. */
function Found({ icon, did, children, side }: { icon: IconName; did: string; children?: React.ReactNode; side?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <Animated.View entering={comeIn} style={[styles.found, { backgroundColor: c.card }]}>
      <Icon name={icon} size={20} color={c.gold} />
      <View style={{ flex: 1 }}>
        <Txt v="label" maxFontSizeMultiplier={1.6}>
          {did}
        </Txt>
        {children ? (
          <Txt v="note" soft style={{ marginTop: 1 }}>
            {children}
          </Txt>
        ) : null}
      </View>
      {side}
    </Animated.View>
  );
}

// ---------------------------------------------------------------- the scenes

const MORE = ['Whole books', 'Grammar', 'Manuscripts', 'Quotations', 'Names'];

function Looks({ beat, who, low }: { beat: number; who: Guest; low: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[styles.talk, { gap: low ? 7 : 9 }]}>
      {beat >= 1 ? <Ask>What does “remain” mean in John 15:4?</Ask> : null}
      {beat >= 2 ? <Speaker who={who} working={beat < 6} /> : null}
      {beat >= 3 ? (
        <Found
          icon="original"
          did="Studied a word"
          side={
            <Text maxFontSizeMultiplier={1.3} style={[styles.greek, { color: c.gold }]}>
              μένω
            </Text>
          }
        >
          menō, to stay. 118 times in the New Testament.
        </Found>
      ) : null}
      {beat >= 4 ? (
        <Found icon="compare" did="Compared translations">
          Remain in the BSB and WEB, abide in the KJV and ASV.
        </Found>
      ) : null}
      {beat >= 5 ? (
        <Found icon="refs" did="Followed cross-references">
          Jeremiah 2:21, Isaiah 27:2, Psalm 80:8
        </Found>
      ) : null}
      {beat >= 6 ? (
        <Animated.View entering={comeIn} style={styles.more}>
          <Txt v="note" soft maxFontSizeMultiplier={1.4} style={{ width: low ? undefined : '100%', marginTop: 2 }}>
            And more
          </Txt>
          {MORE.map((m) => (
            <View key={m} style={[styles.chip, { borderColor: c.line }]}>
              <Txt v="note" maxFontSizeMultiplier={1.4}>
                {m}
              </Txt>
            </View>
          ))}
        </Animated.View>
      ) : null}
    </View>
  );
}

/** John 15:5 (BSB), word by word so a color can run along it. */
const VERSE = 'I am the vine and you are the branches.'.split(' ');

function Keeps({ color, onPick, front, low }: { color: ColorLegendEntry | null; onPick: (k: ColorLegendEntry) => void; front: readonly ColorLegendEntry[]; low: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[styles.talk, { justifyContent: 'center', gap: low ? 6 : 18 }]}>
      <View accessible accessibilityLabel={`John 15:5. I am the vine and you are the branches.${color ? ` Highlighted as ${color.label}.` : ''}`}>
        <Txt v="ref" soft style={{ marginBottom: 4, paddingHorizontal: 3 }}>
          John 15:5
        </Txt>
        <View style={styles.verse}>
          {VERSE.map((w, i) => (
            <Swept key={i} word={w} i={i} color={color ? inkBehind(c, color) : null} size={low ? 21 : 25} />
          ))}
        </View>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Highlight color" style={styles.colors}>
        {front.map((k, i) => (
          <Swatch key={k.key} kind={k} name={k.label} on={color?.key === k.key} nudge={color === null} i={i} onPress={() => onPick(k)} />
        ))}
      </View>
    </View>
  );
}

function Swept({ word, i, color, size }: { word: string; i: number; color: string | null; size: number }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const [from, setFrom] = useState(c.bg);
  const [to, setTo] = useState(c.bg);
  if (color && color !== to) {
    setFrom(to);
    setTo(color);
  }
  const on = useSharedValue(0);
  useEffect(() => {
    if (to === from) return;
    on.value = 0;
    on.value = still ? 1 : withDelay(i * 45, withTiming(1, { duration: 160 }));
  }, [to, from, i, still, on]);
  const anim = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(on.value, [0, 1], [from, to]) }));
  return (
    <Animated.View style={[styles.word, anim]}>
      <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: fonts.scripture, fontSize: size, lineHeight: size * 1.44, color: c.text }}>
        {word}
      </Text>
    </Animated.View>
  );
}

/** A color to pick. Until one is, a ring runs along them. */
function Swatch({ kind, name, on, nudge, i, onPress }: { kind: Kind; name: string; on: boolean; nudge: boolean; i: number; onPress: () => void }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const lift = useSharedValue(0);
  useEffect(() => {
    if (!nudge || still) {
      lift.value = withTiming(0, { duration: 120 });
      return;
    }
    lift.value = withDelay(700 + i * 110, withRepeat(withSequence(withTiming(1, { duration: 200 }), withTiming(0, { duration: 300 }), withDelay(1700, withTiming(0, { duration: 0 }))), -1));
  }, [nudge, still, i, lift]);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateY: -5 * lift.value }, { scale: 1 + 0.08 * lift.value }] }));
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: on }} onPress={onPress} style={styles.swatch}>
      <Animated.View style={[styles.ring, { borderColor: on ? c.text : 'transparent' }, anim]}>
        <HighlightDot notch kind={kind} size={32} />
      </Animated.View>
    </Pressable>
  );
}

function Finds({ beat, who, mark, low }: { beat: number; who: Guest; mark: string; low: boolean }) {
  return (
    <View style={[styles.talk, { gap: 8 }]}>
      {beat >= 1 ? <Ask>What have I kept on John 15?</Ask> : null}
      {beat >= 2 ? <Speaker who={who} working={beat < 5} /> : null}
      {beat >= 3 && !(low && beat >= 5) ? <Did icon="pen">Read your highlights</Did> : null}
      {beat >= 4 && !(low && beat >= 5) ? <Did icon="journal">Searched your notes</Did> : null}
      {beat >= 5 ? (
        <Animated.View entering={comeIn}>
          <Txt v="small" style={{ fontSize: 16, lineHeight: 23, marginTop: 2 }}>
            You marked verse 5 as {mark} and wrote “Not on my own.” One question is still open: how do I remain?
          </Txt>
        </Animated.View>
      ) : null}
    </View>
  );
}

function Did({ icon, children }: { icon: IconName; children: string }) {
  const { c } = useTheme();
  return (
    <Animated.View entering={comeIn} style={styles.did}>
      <Icon name={icon} size={18} color={c.gold} />
      <Txt v="small" soft>
        {children}
      </Txt>
    </Animated.View>
  );
}

/** In the log's own words, in the order the shelf fills. */
const MADE = ['Saved a report', 'Saved a note', 'Answered a question', 'Saved a plan', 'Made a widget'];

function Makes({ beat, who }: { beat: number; who: Guest }) {
  return (
    <View style={[styles.talk, { justifyContent: 'flex-start' }]}>
      <Speaker who={who} working={beat < 5} did={MADE[beat - 1]} />
    </View>
  );
}

function Yours({ beat, low }: { beat: number; low: boolean }) {
  const { c } = useTheme();
  const rows: Array<{ mark: React.ReactNode; title: string; says: string }> = [
    { mark: <VisibleMark visible size={38} />, title: 'Your study', says: 'Agents read it only if you agree' },
    { mark: <VisibleMark visible={false} size={38} />, title: 'Any note or prayer', says: 'Hidden with one tap' },
    { mark: <Tile icon="pen" />, title: 'What it saves', says: 'At once, after your OK, or never' },
    { mark: <Tile icon="live" />, title: 'What it did', says: 'Every command, as it happens' },
  ];
  return (
    <View style={[styles.talk, { justifyContent: 'center', gap: low ? 6 : 10 }]}>
      {rows.slice(0, beat).map((r) => (
        <Animated.View key={r.title} entering={comeIn} style={[styles.rule, { backgroundColor: c.card, paddingVertical: low ? 9 : 13 }]}>
          {r.mark}
          <View style={{ flex: 1 }}>
            <Txt v="name">{r.title}</Txt>
            <Txt v="note" soft>
              {r.says}
            </Txt>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

function Tile({ icon }: { icon: IconName }) {
  const { c } = useTheme();
  return (
    <View style={[styles.tile, { borderColor: c.line }]}>
      <Icon name={icon} size={21} />
    </View>
  );
}

// ----------------------------------------------------------------- the shelf

interface Kept {
  key: string;
  mark: React.ReactNode;
  name: string;
  /** where or what it is, on the right */
  tag: string;
  /** an agent made it */
  new?: boolean;
  /** an agent is reading it */
  lit?: boolean;
}

/** Your study, as the records it's made of. */
function Shelf({ scene, beat, who, color, mark, low }: { scene: Scene; beat: number; who: Guest; color: Kind; mark: string; low: boolean }) {
  const { c } = useTheme();
  const agent = <AgentIcon name={who.name} provider={who.provider} size={20} />;
  const has = (n: number) => scene !== 'keeps' || beat >= n;
  const made = (n: number) => scene === 'makes' && beat >= n;
  const answered = made(3);
  const all: Array<Kept | false> = [
    has(1) && { key: 'mark', mark: <HighlightDot kind={color} size={18} />, name: mark, tag: 'John 15:5', lit: scene === 'finds' && beat >= 3 },
    has(2) && { key: 'note', mark: <Icon name="note" size={19} />, name: 'Not on my own.', tag: 'John 15:5', lit: scene === 'finds' && beat >= 4 },
    has(3) && { key: 'question', mark: <StateMark state={answered ? 'answered' : 'inbox'} size={18} />, name: 'How do I remain?', tag: answered ? 'Answered' : 'John 15:4', new: answered, lit: scene === 'finds' && beat >= 5 },
    made(1) && { key: 'report', mark: agent, name: 'Remaining in the vine', tag: 'Report', new: true },
    made(2) && { key: 'theirs', mark: agent, name: 'Fruit in John 15', tag: 'Note', new: true },
    made(4) && { key: 'plan', mark: agent, name: 'John in 21 days', tag: 'Plan', new: true },
    made(5) && { key: 'widget', mark: agent, name: 'Seven verses on peace', tag: 'Widget', new: true },
  ];
  const rows = all.filter((r) => !!r);
  return (
    <Animated.View layout={LinearTransition.duration(260)} style={[styles.shelf, { borderTopColor: c.line }, low && { marginTop: 6, paddingTop: 6 }]}>
      <View style={styles.shelfHead}>
        <Txt v="label" soft maxFontSizeMultiplier={cap.chrome} style={{ flex: 1 }}>
          Your study
        </Txt>
        <Txt v="ref" soft maxFontSizeMultiplier={cap.chrome}>
          {rows.length}
        </Txt>
      </View>
      {rows.length ? null : (
        <Txt v="note" soft style={{ paddingBottom: 6 }}>
          What you mark lands here. This one’s practice, so it won’t be saved.
        </Txt>
      )}
      <View style={{ gap: low ? 4 : 6 }}>
        {rows.map((r) => (
          <Record key={r.key} r={r} low={low} arrives={scene === 'keeps' || (scene === 'makes' && !!r.new)} />
        ))}
      </View>
    </Animated.View>
  );
}

function Record({ r, low, arrives }: { r: Kept; low: boolean; arrives: boolean }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const drop = useSharedValue(arrives && !still ? 0 : 1);
  const lit = useSharedValue(r.lit ? 1 : 0);
  useEffect(() => {
    drop.value = still ? 1 : withSpring(1, { damping: 15, stiffness: 170 });
  }, [still, drop]);
  useEffect(() => {
    lit.value = withTiming(r.lit ? 1 : 0, { duration: still ? 0 : 260 });
  }, [r.lit, still, lit]);
  const anim = useAnimatedStyle(() => ({ opacity: Math.min(1, drop.value * 1.5), transform: [{ translateY: (1 - drop.value) * -46 }], borderColor: interpolateColor(lit.value, [0, 1], [c.card, c.gold]) }));
  return (
    <Animated.View accessible accessibilityLabel={`${r.name}. ${r.tag}`} style={[styles.record, { backgroundColor: c.card, minHeight: low ? 30 : 38 }, anim]}>
      <Animated.View key={r.new ? 'new' : 'old'} entering={r.new && !still ? ZoomIn.duration(260) : undefined} style={styles.recordMark}>
        {r.mark}
      </Animated.View>
      <Txt v="small" numberOfLines={1} style={{ flex: 1 }}>
        {r.name}
      </Txt>
      <Txt v="refSmall" color={r.new ? c.gold : c.text2} maxFontSizeMultiplier={1.5} numberOfLines={1}>
        {r.tag}
      </Txt>
    </Animated.View>
  );
}

/** between the header and where the page scrolls out of sight */
const ROOM = 6;

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingTop: ROOM, paddingHorizontal: 18, paddingBottom: 14 },
  // there's more page than the stage needs
  tablet: { justifyContent: 'center', paddingBottom: 58 },
  title: { fontSize: 41, lineHeight: 44 },
  lowTitle: { fontSize: 25, lineHeight: 30 },
  space: { flexGrow: 1 },
  actions: { paddingHorizontal: 18, paddingTop: 4, gap: 10 },
  stage: { flexGrow: 1, borderRadius: radius.sheet, overflow: 'hidden' },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 10 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
  scene: { flexGrow: 1 },
  talk: { flexGrow: 1 },
  ask: { alignSelf: 'flex-end', maxWidth: '100%', borderRadius: 20, borderBottomRightRadius: 6, paddingVertical: 10, paddingHorizontal: 14 },
  speaker: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 30 },
  found: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.m, paddingVertical: 9, paddingHorizontal: 13 },
  greek: { fontFamily: fonts.greek, fontSize: 25, lineHeight: 34 },
  more: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  chip: { borderWidth: 1, borderRadius: 14, paddingVertical: 3, paddingHorizontal: 10 },
  verse: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 2 },
  // each word lies a little under the next, or a hairline shows between them on some screens
  word: { paddingLeft: 3.5, paddingRight: 4.5, marginRight: -1 },
  colors: { flexDirection: 'row', justifyContent: 'space-between', maxWidth: 320, marginHorizontal: -4 },
  swatch: { width: TOUCH + 8, height: TOUCH + 4, alignItems: 'center', justifyContent: 'center' },
  ring: { padding: 3, borderWidth: 2.5, borderRadius: 24 },
  did: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: 4 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: radius.m, paddingHorizontal: 14 },
  tile: { width: 38, height: 38, borderRadius: 11.4, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  shelf: { borderTopWidth: StyleSheet.hairlineWidth * 2, marginTop: 10, paddingTop: 11 },
  shelfHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  record: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.s, borderWidth: 1.5, paddingHorizontal: 11, paddingVertical: 4 },
  recordMark: { width: 22, alignItems: 'center' },
});
