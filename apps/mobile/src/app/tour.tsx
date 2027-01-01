/**
 * What an agent can do, for whoever is about to connect one (`to`) or wants to
 * see it again. The welcome shows the same tour as one of its steps.
 */
import React, { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { providerById, providerNamed } from '@bible-cli/study/providers';
import { Tour, TOUR_LENGTH } from '@/components/tour/Tour';
import { BackButton, Button, pageWidth } from '@/components/ui';
import { updateSettings, useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { agentsStore } from '@/sync/agents';
import { useTheme } from '@/theme/ThemeProvider';

export default function TourScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { to } = useLocalSearchParams<{ to?: string }>();
  const agent = useStore(agentsStore, (s) => s.agents?.[0] ?? null);
  const mine = useSettings((s) => s.myAIs[0]);
  const joining = providerById(to);
  const [at, setAt] = useState(0);
  useEffect(() => updateSettings({ tourSeen: true }), []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!at) return false;
      setAt(at - 1);
      return true;
    });
    return () => sub.remove();
  }, [at]);

  const on = () => {
    if (joining) router.replace({ pathname: '/connect/[id]', params: { id: joining.id } });
    else if (agent) router.replace({ pathname: '/try/[id]', params: { id: agent.id } });
    else router.replace('/connect');
  };
  // with nobody in particular in mind it's "your agent", drawn as the likeliest one
  const who = joining
    ? { name: joining.name, provider: joining }
    : agent
      ? { name: agent.name, provider: providerNamed(agent.name) }
      : { name: 'your agent', provider: providerById(mine) ?? providerById('claude') };
  const last = at === TOUR_LENGTH - 1;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Tour
        at={at}
        who={who}
        top={insets.top + 58}
        actions={
          <Button
            title={last ? (joining ? `Connect ${joining.name}` : agent ? `Try it with ${agent.name}` : 'Choose your AI') : 'Next'}
            onPress={() => {
              haptic.pick();
              if (last) on();
              else setAt(at + 1);
            }}
          />
        }
      />
      <View style={{ position: 'absolute', top: insets.top + 6, left: 0, right: 0 }} pointerEvents="box-none">
        <View style={[pageWidth, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18 }]} pointerEvents="box-none">
          <BackButton onPress={() => (at ? setAt(at - 1) : router.back())} />
          {last ? null : <Button small variant="secondary" title="Skip" label="Skip the tour" onPress={joining ? on : () => router.back()} />}
        </View>
      </View>
    </View>
  );
}
