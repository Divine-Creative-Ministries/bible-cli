/**
 * The consent question on its own, for whenever it comes up after the welcome.
 * Someone who agreed before the wording changed is asked about the new one;
 * "Not now" leaves what they agreed to as it was. Taking it back is in Settings.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { CONSENT_CHANGED, CONSENT_LEAD } from '@bible-cli/study';
import { ConsentButtons, ConsentText } from '@/components/ConsentText';
import { NavButtons } from '@/components/NavButtons';
import { sayPutAway } from '@/components/PutAway';
import { Txt } from '@/components/Txt';
import { BottomFade, ModalHeader, pageWidth, useBottomPad } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { useAgreedBefore } from '@/sync/devices';
import { declineConsent, giveConsent } from '@/sync/gateway';
import { useTheme } from '@/theme/ThemeProvider';

export default function ConsentScreen() {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(30);
  const before = useAgreedBefore();
  return (
    <View style={{ flex: 1, backgroundColor: c.raised, paddingBottom }}>
      <NavButtons sheet />
      <ModalHeader title="Your notes and AI agents" />
      <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={[pageWidth, { paddingHorizontal: 24, paddingBottom: 24 }]}>
          <Txt soft style={{ marginBottom: 20 }}>
            {before ? CONSENT_CHANGED : CONSENT_LEAD}
          </Txt>
          <ConsentText before={before} />
        </ScrollView>
        <BottomFade height={30} color={c.raised} solid={0} />
      </View>
      <ConsentButtons
        onChoose={(yes) => {
          haptic.pick();
          if (yes) void giveConsent().then(sayPutAway);
          else if (!before) void declineConsent();
          router.back();
        }}
      />
    </View>
  );
}
