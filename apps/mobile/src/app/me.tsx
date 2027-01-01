/** Your name and picture, which only you see. They're kept with your study, so they're on each of your devices. */
import React, { useEffect, useRef, useState } from 'react';
import { Image, PixelRatio, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { router } from 'expo-router';
import { captureRef } from 'react-native-view-shot';
import { Face, useMe } from '@/components/Face';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { AboveKeyboard, Button, ModalHeader, pageWidth, Press, TextField, useBottomPad } from '@/components/ui';
import { keepProfile, MAX_NAME, PHOTO_SIDE, profile } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { letGo } from '@/lib/scan';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, radius } from '@/theme/tokens';

const ACROSS = 128;
const NOT_OPENED = 'That picture couldn’t be opened. Try another one.';

export default function MyProfile() {
  const { c } = useTheme();
  const me = useMe();
  const paddingBottom = useBottomPad(30);
  const [name, setName] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  /** one just chosen, still as big as it was. It's made small as it's saved, from what's shown here */
  const [chosen, setChosen] = useState<{ uri: string; shown: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    void profile().then((p) => {
      setName(p.name ?? '');
      setPhoto(p.photo);
    });
  }, []);
  const uri = chosen?.uri;
  useEffect(() => () => void (uri && letGo(uri)), [uri]);

  const choose = async () => {
    setProblem(null);
    try {
      // the phone's own page lets them say which part of it
      const { assets } = await launchImageLibraryAsync({ mediaTypes: 'images', allowsEditing: true, aspect: [1, 1], shape: 'oval', quality: 0.9 });
      if (assets?.[0]) setChosen({ uri: assets[0].uri, shown: false });
    } catch {
      setProblem(NOT_OPENED);
    }
  };
  const save = async () => {
    if (busy || name === null) return;
    setBusy(true);
    setProblem(null);
    try {
      // iOS counts in points here, and Android in pixels
      const side = Platform.OS === 'ios' ? PHOTO_SIDE / PixelRatio.get() : PHOTO_SIDE;
      const small = chosen ? `data:image/jpeg;base64,${(await captureRef(box, { format: 'jpg', quality: 0.86, width: side, height: side, result: 'base64' })).replace(/\s/g, '')}` : photo;
      const kept = await keepProfile({ name, photo: small });
      if (small && !kept.photo) throw new Error('not kept');
      haptic.done();
      router.back();
    } catch {
      setProblem(chosen ? 'That picture couldn’t be saved. Try another one.' : 'That couldn’t be saved. Please try again.');
      setBusy(false);
    }
  };
  const has = !!(chosen || photo);

  return (
    <AboveKeyboard style={{ backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader title="Your name and picture" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[pageWidth, styles.page, { paddingBottom }]}>
        {/* the button under it does the same, so a screen reader hears it once */}
        <Press accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onPress={() => void choose()} style={styles.face}>
          {chosen ? (
            // a picture with see-through parts would come out black behind them
            <View ref={box} collapsable={false} style={{ width: ACROSS, height: ACROSS, backgroundColor: '#f3ecdd' }}>
              <Image
                source={{ uri: chosen.uri }}
                resizeMode="cover"
                style={{ width: ACROSS, height: ACROSS }}
                onLoad={() => setChosen((x) => x && { ...x, shown: true })}
                onError={() => {
                  setChosen(null);
                  setProblem(NOT_OPENED);
                }}
              />
            </View>
          ) : (
            <Face called={name?.trim() || me.address} photo={photo} size={ACROSS} />
          )}
        </Press>
        <View style={styles.pair}>
          <Button small variant="secondary" icon="picture" title={has ? 'Change it' : 'Choose a picture'} onPress={() => void choose()} />
          {has ? (
            <Button
              small
              variant="secondary"
              title="Remove it"
              onPress={() => {
                setChosen(null);
                setPhoto(null);
              }}
            />
          ) : null}
        </View>
        <View style={{ gap: 6 }}>
          <Txt v="note">Your name</Txt>
          <TextField value={name ?? ''} onChangeText={setName} maxLength={MAX_NAME} placeholder={me.address ?? undefined} autoCapitalize="words" autoCorrect={false} autoComplete="name" textContentType="name" returnKeyType="done" accessibilityLabel="Your name" box={{ borderRadius: radius.l, minHeight: 56 }} />
        </View>
        {problem ? (
          <Txt v="small" maxFontSizeMultiplier={cap.tile} color={c.danger} accessibilityLiveRegion="assertive">
            {problem}
          </Txt>
        ) : null}
        <Button title="Save" onPress={() => void save()} disabled={busy || name === null || (!!chosen && !chosen.shown)} />
        <Txt v="note" soft maxFontSizeMultiplier={cap.tile}>
          Only you see these. They’re kept with your study, so they’re on each of your devices.
        </Txt>
      </ScrollView>
    </AboveKeyboard>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 10, gap: 18 },
  face: { alignSelf: 'center', width: ACROSS, height: ACROSS, borderRadius: ACROSS / 2, overflow: 'hidden' },
  pair: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
});
