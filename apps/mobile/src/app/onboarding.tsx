/**
 * The first few minutes, as one morning. It opens in the dark, and each step
 * brings the day on: the valley stays where it is while the light changes.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, View, useColorScheme, useWindowDimensions } from 'react-native';
import { router, Stack, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CONSENT_LEAD } from '@bible-cli/study';
import { ConsentButtons, ConsentText } from '@/components/ConsentText';
import { Icon } from '@/components/Icon';
import { NavButtons } from '@/components/NavButtons';
import { DaylightCard, TimePicker } from '@/components/onboarding/Daylight';
import { PickAIs } from '@/components/onboarding/PickAIs';
import { PressAWord } from '@/components/onboarding/PressAWord';
import { SamplePage } from '@/components/onboarding/SamplePage';
import { ProviderIcon } from '@/components/ProviderIcon';
import { openChapter } from '@/components/reader/travel';
import { SizePicker, ThemePicker } from '@/components/ThemePicker';
import { Tour, TOUR_LENGTH } from '@/components/tour/Tour';
import { Txt } from '@/components/Txt';
import { BackButton, BottomFade, Button, LinkText, pageWidth, Press, Toggle } from '@/components/ui';
import { LIGHTS, Valley, type Light } from '@/components/Valley';
import { downloadPack, PACKS, packStates } from '@/data/packs';
import { saySaving, settings, updateSettings, useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { goOn, later } from '@/lib/later';
import { providerById, type ProviderId } from '@bible-cli/study/providers';
import { useStore } from '@/lib/store';
import { clock, turnOnDaylight } from '@/sync/daylight';
import { keepStudy } from '@/sync/devices';
import { declineConsent, giveConsent, linkState } from '@/sync/gateway';
import { Paint, useTheme } from '@/theme/ThemeProvider';
import { cap, motion, palettes, radius } from '@/theme/tokens';

type Step = 'arrive' | 'word' | 'ai' | 'tour' | 'consent' | 'light' | 'daily' | 'begin';

/** Somewhere to start, with the line it opens on (BSB). */
const STARTS = [
  { book: 43, chapter: 1, name: 'John 1', line: 'In the beginning was the Word' },
  { book: 1, chapter: 1, name: 'Genesis 1', line: 'In the beginning God created' },
  { book: 19, chapter: 23, name: 'Psalm 23', line: 'The LORD is my shepherd' },
  { book: 41, chapter: 1, name: 'Mark 1', line: 'The quickest way through Jesus’ life' },
] as const;

const ease = Easing.bezier(...motion.curve);
/** pieces of a step come up one after the other */
const rise = (i: number) => FadeInDown.duration(520).delay(180 + i * 80).easing(ease);

export default function Onboarding() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const still = useReducedMotion();
  const night = useColorScheme() === 'dark';
  const theme = useSettings((s) => s.theme);
  const picked = useSettings((s) => s.myAIs);
  const first = providerById(picked[0]);
  const [step, setStep] = useState<Step>('arrive');
  const [lit, setLit] = useState(still);
  useEffect(() => {
    const t = setTimeout(() => setLit(true), 700);
    return () => clearTimeout(t);
  }, []);

  // logged in from here, with that page put away: there's nothing left to set up
  useFocusEffect(
    useCallback(() => {
      const { onboarded, position } = settings.get();
      if (onboarded && !goOn()) openChapter(position.book, position.chapter);
    }, []),
  );

  // whoever reads at night isn't given a bright screen to get past
  const page: Light = theme === 'dark' || (theme === 'system' && night) ? 'night' : theme === 'sepia' ? 'lamp' : 'morning';
  const light: Record<Step, Light> = { arrive: lit ? 'ember' : 'night', word: 'ember', ai: night ? 'ember' : 'gold', tour: night ? 'ember' : 'gold', consent: night ? 'ember' : 'gold', light: page, daily: page, begin: page };
  const wide = Math.min(width, 640);
  const low = height < 720;
  const land: Record<Step, { horizon: number; sun: number }> = {
    arrive: { horizon: height * (low ? 0.43 : 0.5), sun: Math.min(width - 52, 560, height * 0.62) },
    word: { horizon: height * 0.84, sun: wide * 0.34 },
    // on a small phone the sun sits lower, clear of what's there to press
    ai: { horizon: height * (low ? 0.9 : 0.8), sun: wide * 0.44 },
    tour: { horizon: height * 0.88, sun: wide * 0.44 },
    consent: { horizon: height * 0.9, sun: wide * 0.44 },
    light: { horizon: height * (low ? 0.93 : 0.84), sun: wide * (low ? 0.3 : 0.5) },
    daily: { horizon: height * 0.7, sun: wide * 0.66 },
    // on a phone the page is full by now, and the sun would be behind the last line of it
    begin: { horizon: height * (low ? 0.93 : 0.82), sun: width < 600 ? 0 : wide * 0.5 },
  };

  const steps: Step[] = picked.length ? ['arrive', 'word', 'ai', 'tour', 'consent', 'light', 'daily', 'begin'] : ['arrive', 'word', 'ai', 'light', 'daily', 'begin'];
  const at = steps.indexOf(step);
  // the tour is one step with scenes of its own
  const [scene, setScene] = useState(0);
  const turn = (by: 1 | -1) => {
    if (step === 'tour' && scene + by >= 0 && scene + by < TOUR_LENGTH) return setScene(scene + by);
    const next = steps[at + by]!;
    if (next === 'tour') {
      setScene(by === 1 ? 0 : TOUR_LENGTH - 1);
      updateSettings({ tourSeen: true });
    }
    setStep(next);
  };
  const go = (by: 1 | -1) => {
    haptic.pick();
    turn(by);
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (at < 1) return false;
      turn(-1);
      return true;
    });
    return () => sub.remove();
  });

  const [keepCopy, setKeepCopy] = useState(true);
  const finish = (book: number, chapter: number, then?: { connect: ProviderId }) => {
    haptic.done();
    saySaving(keepCopy);
    updateSettings({ onboarded: true });
    openChapter(book, chapter);
    goOn();
    void keepStudy();
    if (then) router.push({ pathname: '/connect/[id]', params: { id: then.connect } });
  };

  const ink = LIGHTS[light[step]].ink;
  return (
    <Paint palette={ink}>
      <NavButtons picture={step !== 'consent'} sheet />
      <Stack.Screen options={{ statusBarStyle: palettes[ink].statusBar }} />
      <StatusBar style={palettes[ink].statusBar} />
      <View style={{ flex: 1, backgroundColor: LIGHTS[light[step]].ground }}>
        <Valley light={light[step]} {...land[step]} opens={500} />
        <Animated.View key={step} entering={FadeIn.duration(200)} exiting={FadeOut.duration(170)} style={StyleSheet.absoluteFill}>
          {step === 'arrive' ? (
            <Arrive onNext={() => go(1)} />
          ) : step === 'word' ? (
            <Words onNext={() => go(1)} />
          ) : step === 'ai' ? (
            <AIs onNext={() => go(1)} />
          ) : step === 'tour' ? (
            <Tour at={scene} who={{ name: first?.name ?? 'your agent', provider: first }} top={insets.top + 58} actions={<Button title={scene === TOUR_LENGTH - 1 ? 'Continue' : 'Next'} onPress={() => go(1)} />} />
          ) : step === 'consent' ? (
            <Consent onNext={() => go(1)} />
          ) : step === 'light' ? (
            <ChooseLight onNext={() => go(1)} />
          ) : step === 'daily' ? (
            <Daily onNext={() => go(1)} />
          ) : (
            <Begin keepCopy={keepCopy} onKeepCopy={setKeepCopy} onStart={finish} />
          )}
        </Animated.View>
        {at > 0 ? (
          <View style={[styles.top, { top: insets.top + 4 }]} pointerEvents="box-none">
            <View style={styles.side}>
              <BackButton onPress={() => go(-1)} />
            </View>
            <Dots at={at - 1} of={steps.length - 1} />
            <View style={[styles.side, { alignItems: 'flex-end' }]}>
              {step === 'tour' && scene < TOUR_LENGTH - 1 ? (
                <Button
                  small
                  variant="secondary"
                  title="Skip"
                  label="Skip the tour"
                  onPress={() => {
                    haptic.pick();
                    setStep('consent');
                  }}
                />
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    </Paint>
  );
}

function Dots({ at, of }: { at: number; of: number }) {
  const { c } = useTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={`Step ${at + 1} of ${of}`} style={styles.dots}>
      {Array.from({ length: of }, (_, i) => (
        <Animated.View key={i} layout={LinearTransition.duration(300)} style={[styles.dot, { width: i === at ? 22 : 7, backgroundColor: i <= at ? c.text : c.fillStrong }]} />
      ))}
    </View>
  );
}

/** One idea at the top, something to do in the middle, and the way on at the bottom. */
function Scene({ title, says, children, actions }: { title: string; says?: string; children?: React.ReactNode; actions: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const short = useWindowDimensions().height < 740;
  return (
    <View style={{ flex: 1, paddingBottom: insets.bottom + 10 }}>
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={[pageWidth, styles.scene, { paddingTop: insets.top + 66 }]}>
        <Animated.View entering={rise(0)}>
          <Txt v="hero" heading maxFontSizeMultiplier={1.25} style={short ? styles.shortTitle : styles.title}>
            {title}
          </Txt>
        </Animated.View>
        {says ? (
          <Animated.View entering={rise(1)}>
            <Txt style={{ marginTop: short ? 8 : 12 }}>{says}</Txt>
          </Animated.View>
        ) : null}
        {children}
      </ScrollView>
      <Animated.View entering={rise(3)} style={[pageWidth, styles.actions]}>
        {actions}
      </Animated.View>
    </View>
  );
}

/** The other answer, on paper of its own so it can be read over the hills. */
function Quiet({ title, onPress }: { title: string; onPress: () => void }) {
  const { c } = useTheme();
  return <Button variant="secondary" title={title} onPress={onPress} style={{ backgroundColor: c.statusBar === 'light' ? c.card : 'rgba(255,253,246,0.92)' }} />;
}

/** By a login, or let in by another device: the page asks which. */
const haveOne = () => router.push({ pathname: '/sign-in', params: { why: 'in' } });

function Arrive({ onNext }: { onNext: () => void }) {
  const insets = useSafeAreaInsets();
  // the words stay under the sun on any phone and at any text size: these are the only two on this screen with a limit
  const size = Math.min(46, (useWindowDimensions().width - 48) / 7.2);
  const later = (i: number) => FadeInDown.duration(700).delay(900 + i * 160).easing(ease);
  return (
    <View style={{ flex: 1 }}>
      <Animated.View entering={FadeIn.delay(500).duration(600)} style={{ alignItems: 'center', paddingTop: insets.top + 12 }}>
        <Txt v="h2" maxFontSizeMultiplier={1.2}>
          Bible CLI
        </Txt>
      </Animated.View>
      <ScrollView bounces={false} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }}>
        <View style={[pageWidth, styles.arrive, { paddingBottom: insets.bottom + 14 }]}>
          <Animated.View entering={later(0)}>
            <Txt v="hero" heading maxFontSizeMultiplier={1} style={{ fontSize: size, lineHeight: size * 1.05 }}>
              Open the Word.{'\n'}Follow the light.
            </Txt>
          </Animated.View>
          <Animated.View entering={later(1)}>
            <Txt maxFontSizeMultiplier={1.35} style={{ marginTop: 14, marginBottom: 26 }}>The Bible, the Greek and Hebrew under it, and the AI you already use to study with. Free, with nothing to sign up for.</Txt>
          </Animated.View>
          <Animated.View entering={later(2)}>
            <Button title="Get started" onPress={onNext} />
            <LinkText style={{ alignSelf: 'center', minHeight: 44, marginTop: 6 }} onPress={haveOne}>
              Log in
            </LinkText>
          </Animated.View>
        </View>
      </ScrollView>
    </View>
  );
}

function Words({ onNext }: { onNext: () => void }) {
  const { c } = useTheme();
  const [pressed, setPressed] = useState(false);
  const [get, setGet] = useState(true);
  const pack = useStore(packStates, (s) => s.originals.status);
  return (
    <Scene
      title="Press a word."
      says={pressed ? 'Hold any word while you read and its Greek or Hebrew opens, just like this.' : 'Go on, any of these.'}
      actions={
        <Button
          title="Continue"
          onPress={() => {
            if (get && pack !== 'installed') void downloadPack('originals');
            onNext();
          }}
        />
      }
    >
      <Animated.View entering={rise(2)} style={{ marginTop: 26, flex: 1 }}>
        <PressAWord onPressed={() => setPressed(true)} />
      </Animated.View>
      {pack === 'installed' ? null : (
        <Animated.View entering={rise(3)} style={[styles.toggle, { backgroundColor: c.card }]}>
          <View style={{ flex: 1 }}>
            <Txt v="name">Get it for the whole Bible</Txt>
            <Txt v="note" soft style={{ marginTop: 2 }}>
              {PACKS.originals.sizeMB.toFixed(0)} MB, downloads while you read
            </Txt>
          </View>
          <Toggle value={get} onValueChange={setGet} label="Download Greek and Hebrew for the whole Bible" />
        </Animated.View>
      )}
    </Scene>
  );
}

function AIs({ onNext }: { onNext: () => void }) {
  const picked = useSettings((s) => s.myAIs);
  const [all, setAll] = useState(picked.some((id) => ['claudecode', 'codex', 'cursor', 'vscode'].includes(id)));
  return (
    <Scene
      title="Bring your own AI."
      says="Which ones do you use? They can look up any verse here, and save what they find with their name on it."
      actions={picked.length ? <Button title="Continue" onPress={onNext} /> : <Quiet title="I don’t use any" onPress={onNext} />}
    >
      <View style={{ marginTop: 26, marginHorizontal: -6 }}>
        <PickAIs all={all} picked={picked} onPick={(id) => updateSettings({ myAIs: picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id] })} />
      </View>
      {all ? null : (
        <Animated.View entering={FadeIn.delay(1100)} style={{ alignItems: 'center', marginTop: 22 }}>
          <LinkText style={{ alignSelf: 'center' }} onPress={() => setAll(true)}>And coding agents</LinkText>
        </Animated.View>
      )}
    </Scene>
  );
}

/** A page to read, so it's set like one: plain, on the theme's own paper. */
function Consent({ onNext }: { onNext: () => void }) {
  const insets = useSafeAreaInsets();
  const night = useColorScheme() === 'dark';
  const c = palettes[night ? 'dark' : 'light'];
  return (
    <Paint palette={night ? 'dark' : 'light'}>
      <View style={{ flex: 1, paddingTop: insets.top + 60 }}>
        <Animated.View entering={rise(0)} style={[styles.sheet, { backgroundColor: c.raised, paddingBottom: insets.bottom + 10 }]}>
          <View style={{ flex: 1 }}>
            <ScrollView contentContainerStyle={[pageWidth, styles.sheetPage]}>
              <Txt v="title" heading>
                Your notes and AI agents
              </Txt>
              <Txt soft style={{ marginTop: 8, marginBottom: 20 }}>
                {CONSENT_LEAD}
              </Txt>
              <ConsentText />
            </ScrollView>
            <BottomFade height={30} color={c.raised} solid={0} />
          </View>
          <ConsentButtons
            onChoose={(yes) => {
              void (yes ? giveConsent() : declineConsent());
              onNext();
            }}
          />
        </Animated.View>
      </View>
    </Paint>
  );
}

function ChooseLight({ onNext }: { onNext: () => void }) {
  return (
    <Scene title="Choose your light." actions={<Button title="Continue" onPress={onNext} />}>
      <Animated.View entering={rise(1)} style={{ marginTop: 20 }}>
        <SamplePage />
      </Animated.View>
      <Animated.View entering={rise(2)} style={{ marginTop: 20, marginHorizontal: -18 }}>
        <ThemePicker />
        <SizePicker />
      </Animated.View>
    </Scene>
  );
}

function Daily({ onNext }: { onNext: () => void }) {
  const [time, setTime] = useState('08:00');
  const [asking, setAsking] = useState(false);
  return (
    <Scene
      title="Light for today."
      says="One verse a day, waiting on your lock screen."
      actions={
        <>
          <Button
            title={`Send it at ${clock(time)}`}
            icon="bell"
            disabled={asking}
            onPress={async () => {
              setAsking(true);
              await turnOnDaylight(time).catch(() => false);
              onNext();
            }}
          />
          <Quiet title="Not now" onPress={onNext} />
        </>
      }
    >
      {/* together, because the card grows when its verse arrives, and on Android a view still coming in doesn't move for it */}
      <Animated.View entering={rise(2)} style={{ marginTop: 28, gap: 18 }}>
        <DaylightCard time={time} />
        <TimePicker value={time} onChange={setTime} />
      </Animated.View>
    </Scene>
  );
}

function Begin({ keepCopy, onKeepCopy, onStart }: { keepCopy: boolean; onKeepCopy: (on: boolean) => void; onStart: (book: number, chapter: number, then?: { connect: ProviderId }) => void }) {
  const { c } = useTheme();
  // the account there was before, if this is an app being set up again
  const fresh = useStore(linkState, (s) => s.status !== 'linked');
  const first = providerById(useSettings((s) => s.myAIs)[0]);
  // you came by a link, so that's what opens, over whichever of these you start with. An AI can wait: the Agents tab has it
  const linked = useStore(later.waiting, (link) => !!link);
  // two by two where there's less room, so the switch below is on the screen without scrolling
  const { height, fontScale } = useWindowDimensions();
  const pairs = height < 840 && fontScale <= 1.2;
  return (
    <Scene
      title="Where shall we begin?"
      actions={
        first && !linked ? (
          <Press accessibilityLabel={`Connect ${first.name} first`} onPress={() => onStart(43, 1, { connect: first.id })} style={[styles.connect, { backgroundColor: c.primary }]}>
            <ProviderIcon art={first.art} size={36} style={{ borderWidth: 0 }} />
            <Txt v="button" color={c.onPrimary} maxFontSizeMultiplier={cap.chrome}>
              Connect {first.name} first
            </Txt>
          </Press>
        ) : (
          <Button title={linked ? 'Open your link' : 'Open the Bible'} onPress={() => onStart(43, 1)} />
        )
      }
    >
      <View style={[styles.starts, pairs && { marginTop: 18 }]}>
        {STARTS.map((s, i) => (
          <Animated.View key={s.name} entering={rise(1 + i)} style={{ flexBasis: pairs ? '45%' : '100%', flexGrow: 1 }}>
            <Press accessibilityLabel={`${s.name}. ${s.line}`} onPress={() => onStart(s.book, s.chapter)} style={[styles.start, pairs && { flexGrow: 1, alignItems: 'flex-start', paddingLeft: 16 }, { backgroundColor: c.card }]}>
              <View style={{ flex: 1 }}>
                <Txt v="h3">{s.name}</Txt>
                <Txt v="small" soft>
                  {s.line}
                </Txt>
              </View>
              {pairs ? null : <Icon name="right" size={20} color={c.text2} />}
            </Press>
          </Animated.View>
        ))}
      </View>
      <Animated.View entering={rise(5)} style={[styles.toggle, { backgroundColor: c.card, marginTop: 10 }]}>
        <View style={{ flex: 1 }}>
          <Txt v="name">Save my study to my account</Txt>
          <Txt v="note" soft style={{ marginTop: 2 }}>
            So it’s on every device you add. It’s locked on this phone first.
          </Txt>
        </View>
        <Toggle value={keepCopy} onValueChange={onKeepCopy} label="Save my study to my account" />
      </Animated.View>
      {fresh ? (
        <Animated.View entering={rise(6)} style={{ alignItems: 'center', marginTop: 14 }}>
          <LinkText style={{ alignSelf: 'center' }} onPress={haveOne}>Log in</LinkText>
        </Animated.View>
      ) : null}
    </Scene>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  side: { flex: 1, alignItems: 'flex-start' },
  dots: { flexDirection: 'row', gap: 6, height: 44, alignItems: 'center' },
  dot: { height: 7, borderRadius: 3.5 },
  scene: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 20 },
  title: { fontSize: 42, lineHeight: 45 },
  shortTitle: { fontSize: 34, lineHeight: 38 },
  actions: { paddingHorizontal: 18, paddingTop: 8, gap: 10 },
  arrive: { paddingHorizontal: 24 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: radius.l, padding: 18 },
  sheet: { flex: 1, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: 'hidden' },
  sheetPage: { paddingHorizontal: 24, paddingTop: 28, paddingBottom: 26 },
  starts: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 24, gap: 10 },
  start: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.l, paddingVertical: 14, paddingLeft: 20, paddingRight: 16, minHeight: 64 },
  connect: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 13, minHeight: 60, borderRadius: 30, paddingHorizontal: 20 },
});
