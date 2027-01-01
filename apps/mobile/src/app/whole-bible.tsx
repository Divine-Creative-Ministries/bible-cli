/** All of the Bible on this phone, with its audio: getting it, how far it is, and that it's here. */
import React, { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { KeptFan } from '@/components/listen/KeptFan';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Button, LinkText, NightGrip, useBottomPad } from '@/components/ui';
import { allHere, audioMB, CHAPTERS_IN_ALL, chaptersHere, dropBible, keepBible, leftMB, onTheLine, packsLeft, stopBible, whole } from '@/data/keepAudio';
import type { Now } from '@/data/line';
import { voiceById, voiceFor, VOICES } from '@/data/narration';
import { PACKS, packStates } from '@/data/packs';
import { useSettings } from '@/data/settings';
import { fineSize, paceOf, sizeOf, timeLeft } from '@/lib/coming';
import { haptic } from '@/lib/haptics';
import { chapterName } from '@/lib/names';
import { useStore } from '@/lib/store';
import { listening } from '@/listen/player';
import { Field, useTheme } from '@/theme/ThemeProvider';

const ios = Platform.OS === 'ios';

export default function WholeBible() {
  return (
    <Field field="night">
      <NavButtons sheet />
      <Page />
      <NightGrip />
    </Field>
  );
}

/** What's on the line, a few times a second, for as long as something is coming and this page is open. */
function useOnTheLine(on: boolean): (Now & { pace: number | null; moving: boolean }) | null {
  const [now, setNow] = useState<(Now & { pace: number | null; moving: boolean }) | null>(null);
  useEffect(() => {
    if (!on) return setNow(null);
    const pace = paceOf();
    const look = () => {
      const line = onTheLine();
      setNow({ ...line, ...pace(Date.now(), line.all) });
    };
    look();
    const t = setInterval(look, 250);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

function Page() {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const paddingBottom = useBottomPad(32);
  const chosen = useSettings((s) => s.voice);
  const translation = useSettings((s) => s.translation);
  const voice = voiceById(useStore(listening, (l) => (l?.resting ? undefined : l?.voice)) ?? voiceFor(chosen, translation).id);
  const all = useStore(whole);
  const w = all[voice.id];
  const states = useStore(packStates);
  const now = useOnTheLine(w.coming);
  const packs = packsLeft(voice.id);
  const done = chaptersHere(w);
  const total = audioMB(voice.id);
  const ones = now?.ones.filter((o) => o.voice === voice.id && o.got > 0) ?? [];
  const coming = new Map<number, number>();
  for (const o of ones) {
    const book = Number(o.name.split('-')[0]);
    coming.set(book, (coming.get(book) ?? 0) + (o.of > 0 ? o.got / o.of : 0));
  }
  // never more than there is, since how large it all is goes by its length
  const here = Math.min(total, (w.here + ones.reduce((a, o) => a + o.got, 0)) / 1e6);
  const share = allHere(w) ? 1 : here / total;
  const complete = allHere(w) && !packs.length;
  // the recordings are here, and what's under the words is still on its way
  const packing = allHere(w) && packs.some((id) => states[id].status === 'downloading');
  const fan = Math.min(300, width - 120);
  const other = VOICES.find((v) => v.id !== voice.id && chaptersHere(all[v.id]) > 0);
  const first = ones[0]?.name.split('-').map(Number) as [number, number] | undefined;

  const title = !w.coming
    ? complete
      ? 'The whole Bible is here'
      : packing
        ? 'Nearly there'
        : 'Download the whole Bible'
    : now?.waiting
      ? 'Waiting for Wi-Fi'
      : first
        ? `Getting ${chapterName(...first)}`
        : 'It’s on its way';
  const left = now?.moving && now.pace ? timeLeft(total - here, now.pace) : ' ';

  const takeOff = (id = voice.id) =>
    Alert.alert('Take the audio off this phone?', `It gives back ${sizeOf(all[id].here / 1e6)}. You can still listen with a connection, and download it again.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Take it off', style: 'destructive', onPress: () => dropBible(id) },
    ]);

  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ backgroundColor: c.raised }} contentContainerStyle={[styles.page, { paddingBottom }]}>
      <KeptFan books={w.books} coming={coming} moving={now?.moving} width={fan} />
      <Txt v="h1" heading style={{ marginTop: 22, textAlign: 'center' }}>
        {title}
      </Txt>
      {w.coming ? (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`${done.toLocaleString()} of ${CHAPTERS_IN_ALL.toLocaleString()} chapters. ${left.trim()}`}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }}
          style={{ alignSelf: 'stretch', marginTop: 16 }}
        >
          <Bar share={share} moving={!!now?.moving} />
          <View style={styles.ends}>
            <Txt v="ref">
              {fineSize(here)} of {sizeOf(total)}
            </Txt>
            <Txt v="ref">{(share * 100).toFixed(share < 0.1 ? 1 : 0)}%</Txt>
          </View>
          <Txt soft style={{ textAlign: 'center', marginTop: 12 }}>
            {done.toLocaleString()} of {CHAPTERS_IN_ALL.toLocaleString()} chapters{'\n'}
            {left}
          </Txt>
        </View>
      ) : (
        <Txt soft style={{ marginTop: 8, textAlign: 'center' }}>
          {packing
            ? 'All of the audio is here. The Greek and Hebrew are on their way.'
            : complete
            ? `Read by ${voice.name}, with the Greek and Hebrew and the cross-references. None of it needs a connection.`
            : done
              ? `${done.toLocaleString()} of ${CHAPTERS_IN_ALL.toLocaleString()} chapters are here. The rest comes with the Greek and Hebrew and the cross-references.`
              : `Every chapter, read by ${voice.name} (${voice.translation}), with the Greek and Hebrew and the cross-references. Then none of it needs a connection.`}
        </Txt>
      )}
      {w.trouble && !(w.coming && now?.moving) ? (
        <Txt v="note" color={c.gold} accessibilityLiveRegion="polite" style={{ marginTop: 12, textAlign: 'center' }}>
          {w.trouble === 'room' ? `There isn’t room. It needs ${sizeOf(leftMB(voice.id, w))}, and some left over.` : w.trouble === 'full' ? 'This phone is full. What came is still here.' : 'Some of it didn’t come. It keeps trying by itself.'}
        </Txt>
      ) : null}
      {w.coming ? (
        <>
          <Button variant="outline" title="Stop" label="Stop downloading. What has come stays." onPress={() => stopBible(voice.id)} style={styles.button} />
          <Txt v="note" soft style={{ textAlign: 'center', marginTop: 14 }}>
            {ios ? 'You can leave the app. It goes on by itself, over Wi-Fi.' : 'It goes on while Bible CLI is open or reading aloud, over Wi-Fi.'}
          </Txt>
        </>
      ) : complete || packing ? (
        <Button title="Done" onPress={() => router.back()} style={styles.button} />
      ) : (
        <>
          <Button
            variant="gold"
            icon="download"
            title={done ? 'Download the rest' : 'Download'}
            label={`${done ? 'Download the rest' : 'Download the whole Bible with its audio'}, ${sizeOf(leftMB(voice.id, w))}, over Wi-Fi`}
            onPress={() => {
              haptic.pick();
              keepBible(voice.id);
            }}
            style={styles.button}
          />
          <Txt v="note" soft style={{ textAlign: 'center', marginTop: 10 }}>
            {sizeOf(leftMB(voice.id, w))}, over Wi-Fi
          </Txt>
        </>
      )}
      {!w.coming && done ? (
        <LinkText label={`Take the audio off this phone, ${sizeOf(w.here / 1e6)}`} onPress={() => takeOff()} style={styles.link}>
          Take the audio off
        </LinkText>
      ) : null}
      {!w.coming && other ? (
        <LinkText label={`Take off what ${other.name} reads, ${sizeOf(all[other.id].here / 1e6)}`} onPress={() => takeOff(other.id)} style={styles.link}>
          {`${other.name} (${PACKS[other.translation].id}) is here too, ${sizeOf(all[other.id].here / 1e6)}`}
        </LinkText>
      ) : null}
    </ScrollView>
  );
}

/** How far it is. A light goes along it for as long as more is coming. */
function Bar({ share, moving }: { share: number; moving: boolean }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const [wide, setWide] = useState(0);
  const at = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(at);
    at.value = 0;
    if (moving && !still) at.value = withRepeat(withTiming(1, { duration: 1700, easing: Easing.linear }), -1);
    return () => cancelAnimation(at);
  }, [moving, still, at]);
  const light = useAnimatedStyle(() => ({ opacity: moving && !still ? 1 : 0, transform: [{ translateX: wide * (1.3 * at.value - 0.3) }] }));
  return (
    <View onLayout={(e) => setWide(e.nativeEvent.layout.width)} style={[styles.bar, { backgroundColor: c.fillStrong }]}>
      <View style={{ width: Math.max(share > 0 ? 8 : 0, wide * share), height: 8, borderRadius: 4, backgroundColor: c.gold }} />
      <Animated.View style={[{ position: 'absolute', width: wide * 0.3, height: 8, backgroundImage: 'linear-gradient(to right, rgba(243,236,221,0), rgba(243,236,221,0.75), rgba(243,236,221,0))' }, light]} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', paddingHorizontal: 28, paddingTop: 44 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  ends: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, justifyContent: 'space-between', marginTop: 8 },
  button: { alignSelf: 'stretch', marginTop: 24 },
  link: { alignSelf: 'center', marginTop: 16 },
});
