/** Listening, full screen: where you are in the Bible, the words as they're read, and everything the voice can do. */
import React, { useEffect } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeVerseId } from '@divine-creative-ministries/bible-core';
import { ActionMenuHost, showMenu } from '@/components/ActionMenu';
import { Icon, type IconName } from '@/components/Icon';
import { FanPlace } from '@/components/listen/FanPlace';
import { Lines } from '@/components/listen/Lines';
import { PlayButton } from '@/components/listen/PlayButton';
import { Scrubber } from '@/components/listen/Scrubber';
import { NavButtons } from '@/components/NavButtons';
import { openAt } from '@/components/reader/travel';
import { Txt } from '@/components/Txt';
import { BottomFade, Press, RoundButton, TopFade } from '@/components/ui';
import { allHere, whole } from '@/data/keepAudio';
import { chapterTimes, voiceById } from '@/data/narration';
import { useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { chapterName } from '@/lib/names';
import { useStore } from '@/lib/store';
import { listening, setSleep, setSpeed, skip, SPEEDS, turnChapter } from '@/listen/player';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { cap, radius } from '@/theme/tokens';

const NAPS = [15, 30, 45, 60];
/** the words are never wider than this */
const WORDS = 640;
/** its buttons sit under the panel, and the page fades out behind them */
const android = Platform.OS === 'android';

export default function Listen() {
  const open = useStore(listening, (l) => !!l);
  useEffect(() => {
    if (!open) router.back();
  }, [open]);
  return (
    <Field field="gold">
      <NavButtons />
      {open ? <Page /> : null}
    </Field>
  );
}

function Page() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const book = useStore(listening, (l) => l?.book ?? 1);
  const chapter = useStore(listening, (l) => l?.chapter ?? 1);
  const voice = voiceById(useStore(listening, (l) => l?.voice ?? 'hays'));
  const kept = useStore(whole, (all) => allHere(all[voice.id]));
  const times = chapterTimes(voice.id, book, chapter);
  // a wide screen turned on its side puts the words beside the fan
  const wide = width > height && width > 700;
  // over the words it's small, because they're what you came to see, and smaller still when they're large
  const fan = wide ? Math.min(width * 0.4, 400, (height - insets.top) * 0.44) : Math.min(width * 0.52, (height - insets.top) * (height < 700 ? 0.18 : 0.26)) / Math.max(1, Math.min(1.8, fontScale));
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + 6 }}>
      <View style={styles.head}>
        <RoundButton icon="down" label="Back to the app, and keep listening" onPress={() => router.back()} />
        <View style={{ flex: 1 }} />
        <Press accessibilityLabel={`Read by ${voice.name}. Voices`} onPress={() => router.push('/voice')} style={[styles.pill, { backgroundColor: c.fill }]}>
          <Txt v="label" numberOfLines={1} maxFontSizeMultiplier={cap.chrome}>
            {voice.name}
          </Txt>
          <Txt v="ref" maxFontSizeMultiplier={cap.chrome}>
            {voice.translation}
          </Txt>
        </Press>
        {kept ? null : <RoundButton icon="download" label="Download the whole Bible, with its audio" onPress={() => router.push('/whole-bible')} />}
        <RoundButton
          icon="bible"
          label="Show this on the page"
          onPress={() => {
            const verse = listening.get()?.verse ?? 0;
            openAt(makeVerseId(book, chapter, Math.max(1, verse)));
          }}
        />
      </View>
      <View style={[{ flex: 1 }, wide && { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24 }]}>
        <View style={{ alignItems: 'center', marginTop: 14, marginBottom: wide ? 0 : 6 }}>
          <FanPlace book={book} chapter={chapter} width={fan} />
        </View>
        <View style={[styles.words, wide && { alignSelf: 'stretch' }]}>
          <Lines voice={voice.id} translation={voice.translation} book={book} chapter={chapter} width={Math.min(WORDS, wide ? width - fan - 48 : width)} />
          <TopFade height={34} color={c.bg} />
          <BottomFade height={70} color={c.bg} solid={0.08} />
        </View>
      </View>
      <Field field="night">
        <Controls name={chapterName(book, chapter)} insets={insets.bottom} times={times} />
        <ActionMenuHost />
      </Field>
    </View>
  );
}

function Controls({ name, insets, times }: { name: string; insets: number; times: ReturnType<typeof chapterTimes> }) {
  const { c } = useTheme();
  const speed = useSettings((s) => s.speed);
  const failed = useStore(listening, (l) => l?.status === 'failed');
  const sleep = useStore(listening, (l) => l?.sleep ?? null);
  // counts down in whole minutes
  const left = useStore(listening, (l) => (l?.sleep?.kind === 'at' ? Math.max(1, Math.ceil((l.sleep.at - Date.now()) / 60_000)) : 0));
  const speeds = () =>
    showMenu({ title: 'Speed', items: SPEEDS.map((v) => ({ label: v === 1 ? 'Normal' : `${v}×`, selected: v === speed, onPress: () => setSpeed(v) })) });
  const naps = () =>
    showMenu({
      title: 'Stop listening',
      message: 'The voice fades out by itself, for falling asleep to.',
      items: [
        { label: 'At the end of this chapter', selected: sleep?.kind === 'chapter', onPress: () => setSleep('chapter') },
        ...NAPS.map((m) => ({ label: `In ${m} minutes`, onPress: () => setSleep(m) })),
        ...(sleep ? [{ label: 'Keep playing', onPress: () => setSleep(null) }] : []),
      ],
    });
  return (
    <View style={[styles.panel, { backgroundColor: c.bg }, android ? { marginBottom: insets + 10, paddingBottom: 18 } : { paddingBottom: Math.max(insets, 14) + 6 }]}>
      <View style={styles.inside}>
        <View style={styles.title}>
          <Txt v="h1" heading numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ flex: 1 }}>
            {name}
          </Txt>
          <RoundButton icon="left" label="Previous chapter" onPress={() => turnChapter(-1)} />
          <RoundButton icon="right" label="Next chapter" onPress={() => turnChapter(1)} />
        </View>
        {failed ? (
          <Txt v="small" soft accessibilityLiveRegion="polite" style={{ minHeight: 62, paddingTop: 8 }}>
            The recording didn’t come through. Check your connection and press play. With the whole Bible downloaded, you don’t need one.
          </Txt>
        ) : (
          <Scrubber times={times} />
        )}
        <View style={styles.keys}>
          <Key label={`Speed, ${speed} times`} onPress={speeds} on={speed !== 1}>
            <Txt v="ref" color={speed !== 1 ? c.onGold : c.text} maxFontSizeMultiplier={1.2} style={{ fontSize: String(speed).length > 3 ? 13 : 16, lineHeight: 20 }}>
              {speed}×
            </Txt>
          </Key>
          <Key icon="back" size={28} label="Back a verse" onPress={() => skip(-1)} />
          <PlayButton size={74} />
          <Key icon="next" size={28} label="Forward a verse" onPress={() => skip(1)} />
          <Key label={sleep ? `Sleep timer, ${sleep.kind === 'chapter' ? 'stops after this chapter' : `${left} minutes left`}` : 'Sleep timer'} onPress={naps} on={!!sleep} icon={left ? undefined : 'moon'}>
            {left ? (
              <Txt v="ref" color={c.onGold} maxFontSizeMultiplier={1.2} style={{ fontSize: 16, lineHeight: 20 }}>
                {left}m
              </Txt>
            ) : undefined}
          </Key>
        </View>
      </View>
    </View>
  );
}

function Key({ icon, size = 25, label, onPress, on, children }: { icon?: IconName; size?: number; label: string; onPress: () => void; on?: boolean; children?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <Press
      dip={0.9}
      accessibilityLabel={label}
      onPress={() => {
        haptic.pick();
        onPress();
      }}
      style={[styles.key, on && { backgroundColor: c.gold }]}
    >
      {children ?? (icon ? <Icon name={icon} size={size} color={on ? c.onGold : c.text} /> : null)}
    </Press>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  pill: { minHeight: 40, borderRadius: 20, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  words: { flex: 1, width: '100%', maxWidth: WORDS, alignSelf: 'center' },
  panel: { marginHorizontal: 8, marginBottom: 8, borderRadius: radius.sheet, borderBottomLeftRadius: 44, borderBottomRightRadius: 44, borderCurve: 'continuous', paddingTop: 16, paddingHorizontal: 22 },
  inside: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { flexDirection: 'row', alignItems: 'center', marginRight: -6 },
  keys: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  key: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
});
