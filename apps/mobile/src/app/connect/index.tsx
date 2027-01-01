/** Pick the AI you already use. Every tile is its app's own icon. */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/Icon';
import { ProviderIcon } from '@/components/ProviderIcon';
import { Txt } from '@/components/Txt';
import { Group, pageWidth, PushedHeader, Row, SectionLabel } from '@/components/ui';
import { useSettings } from '@/data/settings';
import { startConnecting } from '@/lib/connecting';
import { haptic } from '@/lib/haptics';
import { providerNamed, PROVIDERS, type Provider } from '@bible-cli/study/providers';
import { useStore } from '@/lib/store';
import { agentsStore } from '@/sync/agents';
import { MCP_URL } from '@/sync/gateway';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, measure, radius } from '@/theme/tokens';

const GAP = 10;

export default function ConnectList() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const agents = useStore(agentsStore, (s) => s.agents);
  const [copied, setCopied] = React.useState(false);
  const mine = useSettings((s) => s.myAIs);
  const yours = PROVIDERS.filter((p) => mine.includes(p.id));
  const rest = PROVIDERS.filter((p) => !mine.includes(p.id));
  const connected = new Set(agents?.map((a) => providerNamed(a.name)?.id));
  const page = Math.min(width, measure.page) - 28;
  const across = fontScale >= 1.4 ? 2 : page > 520 ? 4 : 3;
  const tile = Math.floor((page - GAP * (across - 1)) / across);
  const tiles = (list: readonly Provider[]) => (
    <View style={styles.grid}>
      {list.map((p) => {
        const on = connected.has(p.id);
        return (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={on ? `${p.name}, connected` : p.name}
            accessibilityHint={p.line}
            onPress={() => {
              haptic.pick();
              startConnecting(p.id);
            }}
            style={({ pressed }) => [styles.tile, { width: tile, backgroundColor: c.card }, pressed && { transform: [{ scale: 0.96 }], opacity: 0.8 }]}
          >
            <ProviderIcon art={p.art} size={56} />
            <Txt v="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={cap.chrome} style={{ textAlign: 'center' }}>
              {p.name}
            </Txt>
            {on ? (
              <View style={[styles.check, { backgroundColor: c.gold }]}>
                <Icon name="check" size={13} color={c.onGold} weight={3} />
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader title="Bring your own AI" />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
        <Txt soft style={{ paddingHorizontal: 24 }}>
          Pick the one you use. It gets the Bible’s tools, and only the parts of your study you allow.
        </Txt>
        {yours.length ? (
          <>
            <SectionLabel>Yours</SectionLabel>
            {tiles(yours)}
          </>
        ) : null}
        <SectionLabel>Set up from this phone</SectionLabel>
        {tiles(rest.filter((p) => p.setUp === 'phone'))}
        <SectionLabel>Set up on a computer</SectionLabel>
        {tiles(rest.filter((p) => p.setUp === 'computer'))}
        <SectionLabel>Something else</SectionLabel>
        <Group>
          <Row title="Enter a code" subtitle="When a page is showing you one" icon="keypad" onPress={() => router.push('/approve')} chevron />
          <Row
            title={copied ? 'Address copied' : 'Copy the address'}
            subtitle="For any app that takes a remote MCP server with OAuth"
            icon={copied ? 'check' : 'copy'}
            onPress={async () => {
              await Clipboard.setStringAsync(MCP_URL);
              haptic.done();
              setCopied(true);
            }}
            last
          />
        </Group>
        <Txt v="note" soft style={styles.foot}>
          Names and icons belong to their owners. None of them made or endorse Bible CLI.
        </Txt>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, paddingHorizontal: 14 },
  tile: { alignItems: 'center', gap: 11, paddingTop: 20, paddingBottom: 15, paddingHorizontal: 6, borderRadius: radius.l },
  check: { position: 'absolute', top: 9, right: 9, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  foot: { marginHorizontal: 26, marginTop: 16 },
});
