/**
 * Point the phone at a page of the Bible, in print, and open to it here. Any
 * English translation will do, and so will a reference on a slide or a card.
 *
 * Only what's inside the frame counts, so a verse in the middle of a page can be
 * found by itself. It's all worked out on the phone, and the picture isn't kept.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Image, Linking, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavButtons } from '@/components/NavButtons';
import { openAt } from '@/components/reader/travel';
import { Txt } from '@/components/Txt';
import { Button, CloseButton, Press, RoundButton } from '@/components/ui';
import { verseTexts } from '@/data/bible';
import { findPage, readyToFind, type Spot } from '@/data/find';
import { useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { linesIn, type Frame } from '@/lib/pageText';
import { choosePhotos, letGo, read } from '@/lib/scan';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { cap, radius } from '@/theme/tokens';

/** More verses than this is a page, and a whole page marked says nothing. It opens where the page starts. */
const A_FEW = 8;
const open = ({ start, end }: Spot) => openAt(start % 1000 ? start : start + 1, { end: end - start < A_FEW ? end : undefined });

type State = { is: 'looking' } | { is: 'reading' } | { is: 'which'; spots: Spot[] } | { is: 'nothing'; words: boolean } | { is: 'trouble' };

export default function ScanScreen() {
  return (
    <Field field="night" always>
      <Stack.Screen options={{ statusBarStyle: 'light' }} />
      <StatusBar style="light" />
      <NavButtons />
      <Scan />
    </Field>
  );
}

function Scan() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [allowed, ask] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  const [torch, setTorch] = useState(false);
  const [state, setState] = useState<State>({ is: 'looking' });
  /** the picture that's being read, standing still where the camera was */
  const [picture, setPicture] = useState<{ uri: string; yours: boolean } | null>(null);
  const here = useRef(true);

  useEffect(() => {
    void readyToFind().catch(() => undefined);
    return () => void (here.current = false);
  }, []);
  useEffect(() => {
    // you came here to use it, so there's nothing to explain first
    if (allowed?.status === 'undetermined') void ask();
  }, [allowed?.status, ask]);

  const frame = { x: Math.max(20, (width - 560) / 2), y: insets.top + 118, w: Math.min(width - 40, 560), h: Math.max(190, Math.min(height * 0.42, 460)) };

  const look = async (uri: string, within?: Frame) => {
    setState({ is: 'reading' });
    AccessibilityInfo.announceForAccessibility('Reading the page');
    try {
      const lines = linesIn(await read(uri), within);
      const { spots, sure } = await findPage(lines);
      if (!here.current) return;
      if (sure) {
        haptic.done();
        return open(spots[0]!);
      }
      setState(spots.length ? { is: 'which', spots } : { is: 'nothing', words: lines.length > 0 });
    } catch {
      if (here.current) setState({ is: 'trouble' });
    }
  };

  const take = async () => {
    if (state.is !== 'looking' || !ready) return;
    haptic.pick();
    setState({ is: 'reading' });
    try {
      const shot = await camera.current!.takePictureAsync({ quality: 0.9, shutterSound: false });
      // closed in the moment it took
      if (!here.current) return letGo(shot.uri);
      setPicture({ uri: shot.uri, yours: false });
      setTorch(false);
      // the picture covers the screen the way the camera did, so what hangs over the edges is cut off
      const [w, h] = shot.width > shot.height === width > height ? [shot.width, shot.height] : [shot.height, shot.width];
      const by = Math.max(width / w, height / h);
      const across = w * by;
      const down = h * by;
      await look(shot.uri, { x: (frame.x + (across - width) / 2) / across, y: (frame.y + (down - height) / 2) / down, w: frame.w / across, h: frame.h / down });
    } catch {
      if (here.current) setState({ is: 'trouble' });
    }
  };
  const choose = async () => {
    const [uri] = await choosePhotos().catch(() => []);
    if (!uri) return;
    setPicture({ uri, yours: true });
    await look(uri);
  };
  const again = () => {
    setPicture(null);
    setState({ is: 'looking' });
  };

  const denied = allowed?.status === 'denied';
  const live = allowed?.granted && !broken;
  /** there's no camera to show. Not while the phone is still asking about it */
  const dark = broken || (allowed && !live && allowed.status !== 'undetermined');
  const looking = state.is === 'looking';
  const shade = { backgroundColor: 'rgba(12,13,20,0.62)' };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {live ? <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" mode="picture" enableTorch={torch} animateShutter={false} onCameraReady={() => setReady(true)} onMountError={() => setBroken(true)} /> : null}
      {picture ? <Image source={{ uri: picture.uri }} resizeMode={picture.yours ? 'contain' : 'cover'} accessibilityIgnoresInvertColors style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]} /> : null}

      {live && !picture?.yours ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View style={[shade, { height: frame.y }]} />
          <View style={{ flexDirection: 'row', height: frame.h }}>
            <View style={[shade, { width: frame.x }]} />
            <View style={{ width: frame.w }}>
              <Corners color={c.gold} />
            </View>
            <View style={[shade, { flex: 1 }]} />
          </View>
          <View style={[shade, { flex: 1 }]} />
        </View>
      ) : null}

      <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <View style={{ flex: 1 }}>
          <Txt v="h1" heading maxFontSizeMultiplier={cap.chrome}>
            Find a page
          </Txt>
          <Txt v="small" soft maxFontSizeMultiplier={1.2} style={{ marginTop: 2 }}>
            Any English Bible, or a reference on a slide
          </Txt>
        </View>
        <CloseButton />
      </View>

      <View style={{ flex: 1 }} />
      {looking ? (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 26 }]}>
          {live ? (
            <Txt v="name" maxFontSizeMultiplier={cap.chrome} style={{ textAlign: 'center' }}>
              Fit the verses in the frame
            </Txt>
          ) : dark ? (
            <View style={styles.words}>
              <Txt v="h2" heading style={{ textAlign: 'center' }}>
                {broken ? 'The camera isn’t available' : 'The camera is off for Bible CLI'}
              </Txt>
              <Txt soft style={{ textAlign: 'center' }}>
                {broken ? 'You can still choose a photo of a page.' : 'Turn it on in Settings, or choose a photo of a page. Pictures are read on this phone and never kept.'}
              </Txt>
            </View>
          ) : null}
          {live ? (
            <View style={styles.controls}>
              <RoundButton icon="picture" label="Choose a photo" size={52} onPress={() => void choose()} />
              <Press accessibilityLabel="Take the picture" accessibilityState={{ disabled: !ready }} onPress={() => void take()} dip={0.92} style={[styles.shutter, { borderColor: c.text, opacity: ready ? 1 : 0.5 }]}>
                <View style={[styles.button, { backgroundColor: c.text }]} />
              </Press>
              <RoundButton icon="torch" label="Light" size={52} on={torch} onPress={() => setTorch(!torch)} />
            </View>
          ) : dark ? (
            <View style={{ gap: 8, width: '100%', maxWidth: 560 }}>
              <Button icon="picture" title="Choose a photo" onPress={() => void choose()} />
              {denied ? <Button variant="outline" title="Open Settings" onPress={() => void Linking.openSettings()} /> : null}
            </View>
          ) : null}
        </View>
      ) : (
        <View style={[styles.sheet, { backgroundColor: c.raised, paddingBottom: insets.bottom + 18, maxHeight: height * 0.62 }]}>
          {state.is === 'reading' ? (
            <View accessible accessibilityLiveRegion="polite" style={styles.reading}>
              <ActivityIndicator color={c.gold} />
              <Txt v="name">Finding the page…</Txt>
            </View>
          ) : state.is === 'which' ? (
            <>
              <Txt v="h2" heading>
                {state.spots.length === 1 ? 'Is this it?' : 'Which one?'}
              </Txt>
              <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 8 }}>
                {state.spots.map((s) => (
                  <Choice key={`${s.start}-${s.end}`} spot={s} />
                ))}
              </ScrollView>
              <Button variant="secondary" title="Try again" onPress={again} />
            </>
          ) : (
            <>
              <Txt v="h2" heading accessibilityLiveRegion="polite">
                {state.is === 'trouble' ? 'That picture couldn’t be read' : state.words ? 'No passage found' : 'No words found'}
              </Txt>
              <Txt soft>
                {state.is === 'nothing' && state.words ? 'Get a verse or two inside the frame. Two verses are easier to place than one.' : 'Get closer, with more light and the page flat.'}
              </Txt>
              <View style={{ gap: 8, marginTop: 8 }}>
                <Button title="Try again" onPress={again} />
                <Button variant="outline" icon="search" title="Search for it instead" onPress={() => router.dismissTo('/search')} />
              </View>
            </>
          )}
        </View>
      )}
    </View>
  );
}

function Choice({ spot }: { spot: Spot }) {
  const { c } = useTheme();
  const translation = useSettings((s) => s.translation);
  const [text, setText] = useState('');
  useEffect(() => {
    const first = spot.start % 1000 ? spot.start : spot.start + 1;
    void verseTexts(translation, first, Math.min(spot.end, first + 1)).then((rows) => setText(rows.map((r) => r.text).join(' ')), () => undefined);
  }, [spot, translation]);
  return (
    <Press dip={1} onPress={() => open(spot)} style={[styles.choice, { borderBottomColor: c.line }]}>
      <Txt v="ref" color={c.link}>
        {passageName(spot.start, spot.end)}
      </Txt>
      <Txt v="quote" numberOfLines={2} style={{ marginTop: 4 }}>
        {text}
      </Txt>
    </Press>
  );
}

/** Four corners, so the page shows through and the edge of what counts is still plain. */
function Corners({ color }: { color: string }) {
  const at = [
    { top: -2, left: -2, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: radius.l },
    { top: -2, right: -2, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: radius.l },
    { bottom: -2, left: -2, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: radius.l },
    { bottom: -2, right: -2, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: radius.l },
  ];
  return at.map((s, i) => <View key={i} style={[styles.corner, { borderColor: color }, s]} />);
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 20 },
  bottom: { alignItems: 'center', gap: 22, paddingHorizontal: 20, paddingTop: 16 },
  words: { gap: 8, maxWidth: 420, marginBottom: 6 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', width: '100%', maxWidth: 560 },
  shutter: { width: 78, height: 78, borderRadius: 39, borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  button: { width: 60, height: 60, borderRadius: 30 },
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 22, paddingTop: 22, gap: 8 },
  reading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, minHeight: 64 },
  choice: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth * 2 },
  corner: { position: 'absolute', width: 34, height: 34 },
});
