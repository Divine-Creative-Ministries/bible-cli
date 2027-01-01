import 'react-native-reanimated';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { router, Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_400Regular_Italic } from '@expo-google-fonts/figtree/400Regular_Italic';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Figtree_700Bold_Italic } from '@expo-google-fonts/figtree/700Bold_Italic';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_400Regular_Italic } from '@expo-google-fonts/inter/400Regular_Italic';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Literata_400Regular } from '@expo-google-fonts/literata/400Regular';
import { Literata_400Regular_Italic } from '@expo-google-fonts/literata/400Regular_Italic';
import { Literata_700Bold } from '@expo-google-fonts/literata/700Bold';
import { NotoSerifHebrew_400Regular } from '@expo-google-fonts/noto-serif-hebrew/400Regular';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActionMenuHost } from '@/components/ActionMenu';
import { openWhereYouStopped } from '@/components/reader/travel';
import { LaunchCover } from '@/components/LaunchCover';
import { NavButtons, NavScrim } from '@/components/NavButtons';
import { NewsBanner } from '@/components/NewsBanner';
import { TooOld } from '@/components/Update';
import { initPacks } from '@/data/packs';
import { CONSENT_TEXT_VERSION, loadSettings, updateSettings, useSettings } from '@/data/settings';
import { clearOldDeleted } from '@/data/user';
import { useStore } from '@/lib/store';
import { keepWhatWasLeft } from '@/lib/writing';
import { startListening } from '@/listen/player';
import { clearSounds } from '@/listen/soundFile';
import { startWritingDown } from '@/listen/writeDown';
import { agentsStore, startAgents, useStudyFeed } from '@/sync/agents';
import { initLink, linkState } from '@/sync/gateway';
import { startBackground } from '@/sync/background';
import { startLinks } from '@/sync/links';
import { startLive } from '@/sync/live';
import { offering } from '@/sync/logins';
import { startDaylight } from '@/sync/daylight';
import { openPressed, pressed, startPraying } from '@/sync/praying';
import { keepStudy, notYetTold, startSync, studySync, syncStudy, useLocked, useNewWording } from '@/sync/devices';
import { startReadingClock, touched, wentTo } from '@/sync/readingClock';
import { startReadingContext } from '@/sync/readingContext';
import { startStudy } from '@/sync/study';
import { startUpdates, useTooOld } from '@/sync/update';
import { startPickingUp } from '@/sync/pickup';
import { startWatch } from '@/sync/watch';
import { startWidgets } from '@/sync/widgets';
import { fieldPalette, ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

/** A link that opens the app on a sheet still gets the tabs underneath it. */
export const unstable_settings = { anchor: '(tabs)' };

/** Pages that something shouldn't open on top of. */
const BUSY = /^\/(note|send|ask|consent|approve|add-device|sign-in|me|open-study|recovery-code|keeping|one-step|onboarding|scan|listen|share-link|shared|remind)\b/;

function Navigator() {
  const { c } = useTheme();
  const path = usePathname();
  useEffect(() => wentTo(path), [path]);
  useStudyFeed();
  // once, on the page you read on, to someone who had the app before saving was the default
  const untold = useSettings((s) => s.onboarded && s.keepCopy === null);
  useEffect(() => {
    if (!untold || path !== '/') return;
    const t = setTimeout(() => void notYetTold().then((yes) => yes && router.push('/keeping')), 1200);
    return () => clearTimeout(t);
  }, [untold, path]);
  // once for each new wording, to someone who agreed to an earlier one and has an agent it's about. After that it's in Settings
  const newWording = useNewWording() && !untold;
  const unasked = useSettings((s) => s.wordingAsked !== CONSENT_TEXT_VERSION);
  const connected = useStore(agentsStore, (s) => !!s.agents?.length);
  const ask = newWording && unasked && connected;
  useEffect(() => {
    if (!ask || path !== '/') return;
    const t = setTimeout(() => {
      updateSettings({ wordingAsked: CONSENT_TEXT_VERSION });
      router.push('/consent');
    }, 1200);
    return () => clearTimeout(t);
  }, [ask, path]);
  // once, to someone who had a login before one could open the study
  const keyUnasked = useSettings((s) => !s.keyAsked);
  const noAnswer = useStore(linkState, (l) => l.status === 'linked' && !!l.logins && l.keyCopy === 'ask');
  const kept = useStore(studySync, (s) => s.on);
  const askKey = !useLocked() && keyUnasked && noAnswer && kept && !untold && !ask;
  useEffect(() => {
    if (!askKey || path !== '/') return;
    const t = setTimeout(() => {
      updateSettings({ keyAsked: true });
      router.push('/one-step');
    }, 1200);
    return () => clearTimeout(t);
  }, [askKey, path]);
  // once, after the first note that's saved, when its page has closed and nothing else has opened
  const offer = useStore(offering);
  useEffect(() => {
    if (!offer || BUSY.test(path)) return;
    const t = setTimeout(() => {
      offering.set(false);
      updateSettings({ loginOffered: true });
      router.push({ pathname: '/sign-in', params: { why: 'save' } });
    }, 900);
    return () => clearTimeout(t);
  }, [offer, path]);
  // a reminder to pray that was pressed, which may be what started the app
  const reminded = useStore(pressed);
  useEffect(() => {
    if (reminded) void openPressed(reminded);
  }, [reminded]);
  const tooOld = useTooOld();
  if (tooOld) return <TooOld update={tooOld} />;
  const modal = { presentation: 'modal' as const, contentStyle: { backgroundColor: c.raised } };
  const sheet = {
    presentation: 'formSheet' as const,
    sheetGrabberVisible: true,
    sheetCornerRadius: radius.sheet,
    contentStyle: { backgroundColor: c.raised },
  };
  // Greek and Hebrew always open on night, like a lamp being lit
  const nightSheet = { ...sheet, contentStyle: { backgroundColor: fieldPalette(c.name, 'night').raised } };
  // over a dimmed page iOS draws its grabber black, which night hides, so these draw their own (NightGrip)
  const dimmedNight = { ...nightSheet, sheetGrabberVisible: false };
  return (
    <>
      <StatusBar style={c.statusBar} />
      <NavButtons />
      {/* Android draws the app behind the keyboard, so the page has to make room for it. On iOS the screens you write on do that themselves. */}
      <KeyboardAvoidingView behavior="padding" enabled={Platform.OS === 'android'} style={{ flex: 1, backgroundColor: c.bg }}>
        {/* iOS takes the status bar from the screen on top, so <StatusBar> alone isn't enough */}
        <Stack screenOptions={{ headerShown: false, statusBarStyle: c.statusBar, contentStyle: { backgroundColor: c.bg } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="onboarding" options={{ gestureEnabled: false, animation: 'fade' }} />
          <Stack.Screen name="picker" options={{ presentation: 'fullScreenModal', contentStyle: { backgroundColor: fieldPalette(c.name, 'gold').bg } }} />
          <Stack.Screen name="listen" options={{ presentation: 'fullScreenModal', contentStyle: { backgroundColor: fieldPalette(c.name, 'gold').bg } }} />
          <Stack.Screen name="voice" options={{ ...sheet, sheetAllowedDetents: 'fitToContents' }} />
          <Stack.Screen name="versions" options={modal} />
          <Stack.Screen name="search" options={modal} />
          <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', contentStyle: { backgroundColor: fieldPalette(c.name, 'night').bg } }} />
          <Stack.Screen name="lexicon" options={{ ...modal, contentStyle: { backgroundColor: fieldPalette(c.name, 'night').raised } }} />
          <Stack.Screen name="note" options={modal} />
          <Stack.Screen name="compare" options={modal} />
          <Stack.Screen name="refs" options={modal} />
          <Stack.Screen name="around" options={modal} />
          <Stack.Screen name="send" options={modal} />
          <Stack.Screen name="poster" options={modal} />
          <Stack.Screen name="word" options={{ ...nightSheet, sheetAllowedDetents: [0.62, 1], sheetInitialDetentIndex: 0, sheetLargestUndimmedDetentIndex: 0 }} />
          <Stack.Screen name="display" options={{ ...sheet, sheetAllowedDetents: 'fitToContents' }} />
          <Stack.Screen name="pack-prompt" options={{ ...dimmedNight, sheetAllowedDetents: 'fitToContents' }} />
          <Stack.Screen name="whole-bible" options={{ ...dimmedNight, sheetAllowedDetents: 'fitToContents' }} />
          <Stack.Screen name="daylight" options={{ ...sheet, sheetAllowedDetents: 'fitToContents' }} />
          <Stack.Screen name="remind" options={{ ...sheet, sheetAllowedDetents: 'fitToContents' }} />
          <Stack.Screen name="home-screen" options={{ ...sheet, sheetAllowedDetents: 'fitToContents' }} />
          <Stack.Screen name="my-widgets" options={modal} />
          <Stack.Screen name="my-widget" options={modal} />
          {/* a link can come while something is open, and this goes over all of it */}
          <Stack.Screen name="shared" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="share-link" options={{ ...sheet, sheetAllowedDetents: 'fitToContents' }} />
          <Stack.Screen name="keeping" options={{ ...sheet, sheetAllowedDetents: 'fitToContents' }} />
          <Stack.Screen name="one-step" options={{ ...sheet, sheetAllowedDetents: 'fitToContents' }} />
          <Stack.Screen name="legend" options={modal} />
          <Stack.Screen name="kind" options={modal} />
          <Stack.Screen name="folder" options={modal} />
          <Stack.Screen name="answered" options={modal} />
          <Stack.Screen name="sharing" options={{ ...sheet, sheetAllowedDetents: [0.7, 0.95], sheetInitialDetentIndex: 0 }} />
          <Stack.Screen name="read/[v]" options={{ animation: 'none' }} />
          <Stack.Screen name="open" options={{ animation: 'none' }} />
          <Stack.Screen name="settings" />
          <Stack.Screen name="tools" />
          <Stack.Screen name="tour" />
          <Stack.Screen name="try/[id]" />
          <Stack.Screen name="connect/index" />
          <Stack.Screen name="connect/[id]" />
          <Stack.Screen name="approve" options={modal} />
          <Stack.Screen name="consent" options={modal} />
          <Stack.Screen name="add-device" options={modal} />
          <Stack.Screen name="sign-in" options={modal} />
          <Stack.Screen name="me" options={modal} />
          <Stack.Screen name="open-study" options={modal} />
          <Stack.Screen name="recovery-code" options={modal} />
          <Stack.Screen name="logins" />
          <Stack.Screen name="devices" />
          <Stack.Screen name="links" />
          <Stack.Screen name="approvals" />
          <Stack.Screen name="changes" />
          <Stack.Screen name="deleted" />
          <Stack.Screen name="agent/[id]" />
          <Stack.Screen name="sent/[id]" />
          <Stack.Screen name="research/[id]" />
          <Stack.Screen name="question/[id]" />
          <Stack.Screen name="plan/[id]" />
          <Stack.Screen name="ask" options={{ ...sheet, sheetAllowedDetents: [0.6, 0.95], sheetInitialDetentIndex: 0 }} />
          <Stack.Screen name="about" />
          <Stack.Screen name="request" />
        </Stack>
      </KeyboardAvoidingView>
      <NewsBanner />
      <NavScrim />
      <ActionMenuHost root />
    </>
  );
}

const sawTouch = () => {
  touched();
  return false;
};

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    'CompassSans-Medium': require('../../assets/fonts/CompassSans-Medium.ttf'),
    'CompassSans-Bold': require('../../assets/fonts/CompassSans-Bold.ttf'),
    'PlotMono-Regular': require('../../assets/fonts/PlotMono-Regular.ttf'),
    Figtree_400Regular,
    Figtree_400Regular_Italic,
    Figtree_600SemiBold,
    // the note editor asks for these by family, when you make something bold
    Figtree_700Bold,
    Figtree_700Bold_Italic,
    Inter_400Regular,
    Inter_400Regular_Italic,
    Inter_600SemiBold,
    Literata_400Regular,
    Literata_400Regular_Italic,
    Literata_700Bold,
    NotoSerifHebrew_400Regular,
  });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([initPacks(), loadSettings()])
      .then(() => {
        openWhereYouStopped();
        setReady(true);
        startDaylight();
        startPraying();
        startListening();
        clearSounds();
        startWritingDown();
        startReadingClock();
        startWidgets();
        void clearOldDeleted().catch(() => undefined);
        void keepWhatWasLeft().catch(() => undefined);
        startSync();
        startPickingUp();
        startLinks();
        startUpdates();
        // agents and what they may see (all of it does nothing until you connect one)
        const linked = initLink();
        // whether a prayer spoken on a watch starts hidden can depend on the account, but it doesn't wait long for that
        void Promise.race([linked.catch(() => undefined), new Promise((r) => setTimeout(r, 5000))]).then(startWatch);
        void linked.then(() => {
          void startReadingContext();
          startAgents();
          startLive();
          startBackground();
          startStudy();
          void syncStudy();
          void keepStudy();
        });
      })
      .catch((e) => setError(String(e)));
  }, []);
  useEffect(() => {
    // LaunchCover hides the splash; this is only for when the app can't start
    if (error) SplashScreen.hideAsync().catch(() => undefined);
  }, [error]);
  if (error) throw new Error(error);
  const open = ready && fontsLoaded;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        {open ? (
          <SafeAreaProvider>
            {/* the reading timer rests when nobody has touched the app for a while; this only listens */}
            <View style={{ flex: 1 }} onStartShouldSetResponderCapture={sawTouch}>
              <Navigator />
            </View>
          </SafeAreaProvider>
        ) : null}
        <LaunchCover open={open} />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
