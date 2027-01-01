/** "What your agents can see" sheet: live reading context status and the on/off switch. */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Cursor } from '@/components/brand';
import { Icon } from '@/components/Icon';
import { NavButtons } from '@/components/NavButtons';
import { selection } from '@/components/reader/selection';
import { Txt } from '@/components/Txt';
import { Button, Card, CloseButton, LinkText, Toggle, useBottomPad } from '@/components/ui';
import { useSettings } from '@/data/settings';
import { chapterName } from '@/lib/names';
import { selectionLabel } from '@/lib/share';
import { useStore } from '@/lib/store';
import { linkState } from '@/sync/gateway';
import { setSharing, shareStatus } from '@/sync/readingContext';
import { useSeen } from '@/sync/seen';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

function ago(ts: number): string {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** Sharing is on, and still no agent can see the page. */
const WAITS = {
  ask: 'The page you’re on isn’t sent anywhere yet. Your agents can see it once you agree to let them read your study.',
  hidden: 'None of your agents can see the page you’re on. “What I’m reading now” is turned off for each of them.',
  none: 'Nobody can see the page you’re on. No agent is connected.',
} as const;

export default function SharingSheet() {
  const paddingBottom = useBottomPad(40);
  const { c } = useTheme();
  const link = useStore(linkState);
  const st = useStore(shareStatus);
  const { seen } = useSeen();
  const share = useSettings((s) => s.shareReading);
  const pos = useSettings((s) => s.position);
  const translation = useSettings((s) => s.translation);
  const sel = useStore(selection, (s) => s.verses);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 10_000);
    return () => clearInterval(t);
  }, []);

  const lo = pos.book * 1e6 + pos.chapter * 1e3;
  const selected = sel.filter((v) => v >= lo && v <= lo + 999);
  const page = chapterName(pos.book, pos.chapter);
  const live = seen === 'live';

  const statusLine =
    st.state === 'synced'
      ? `Shared ${ago(st.at)}`
      : st.state === 'sending'
        ? 'Sharing…'
        : st.state === 'offline'
          ? `Offline since ${ago(st.since)} — will share when you’re back online`
          : st.state === 'error'
            ? `Couldn’t share: ${st.message}`
            : st.state === 'off'
              ? 'Not sharing'
              : 'Starts when you connect an agent';

  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ flex: 1, backgroundColor: c.raised }} contentContainerStyle={[styles.wrap, { paddingBottom }]}>
      <NavButtons sheet />
      <View style={styles.head}>
        <Txt v="h1" heading style={{ flex: 1 }}>
          What your agents can see
        </Txt>
        <CloseButton />
      </View>
      <Txt soft style={{ paddingHorizontal: 6, marginTop: -8 }}>
        So “this verse” means the one in front of you.
      </Txt>

      {link.status === 'linked' ? (
        <>
          <Card style={{ gap: 14 }}>
            <View style={styles.row}>
              <Txt v="h3" style={{ flex: 1 }}>
                Share what I’m reading
              </Txt>
              <Toggle value={share} onValueChange={(v) => void setSharing(v)} label="Share what I’m reading" />
            </View>
            {share && (seen === 'ask' || seen === 'hidden' || seen === 'none') ? (
              <View style={[styles.row, { alignItems: 'flex-start' }]}>
                <Icon name="lock" size={22} />
                <View style={{ flex: 1, gap: 8 }}>
                  <Txt>{WAITS[seen]}</Txt>
                  {seen === 'ask' ? (
                    <LinkText
                      onPress={() => {
                        router.back();
                        router.push('/consent');
                      }}
                    >
                      Read about sharing it
                    </LinkText>
                  ) : null}
                </View>
              </View>
            ) : share ? (
              // exactly what an agent receives, on the agents' own night tile
              <View accessible style={[styles.preview, { backgroundColor: c.agent.bg, borderColor: c.agent.line }]}>
                <View style={styles.row}>
                  <Icon name="live" size={20} color={live ? c.agent.ink : 'rgba(243,236,221,0.6)'} />
                  <Txt v="ref" color={c.agent.ink} style={{ flex: 1, fontSize: 16, lineHeight: 21 }}>
                    {page} · {translation}
                  </Txt>
                </View>
                <Txt v="small" color="#f3ecdd" style={{ marginTop: 6 }}>
                  {selected.length ? `Selected: ${selectionLabel(selected)}` : 'No verses selected'}
                </Txt>
                <View style={[styles.row, { marginTop: 6 }]}>
                  <Txt v="label" color={live ? c.agent.ink : '#f3ecdd'} accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}>
                    {statusLine}
                  </Txt>
                  {st.state === 'sending' ? <Cursor height={15} color="#f3ecdd" /> : null}
                </View>
              </View>
            ) : (
              <View style={[styles.row, { alignItems: 'flex-start' }]}>
                <Icon name="eyeOff" size={22} />
                <Txt style={{ flex: 1 }}>Off: your agents can’t see what you’re reading, and what was shared has been cleared.</Txt>
              </View>
            )}
          </Card>
          <Txt v="note" soft style={{ paddingHorizontal: 6 }}>
            Once you’ve agreed that agents may read your study, and while this is on, the app tells Bible CLI’s server the book, chapter, translation, any verses you select, and whether the app is open. The server keeps only the latest, and gives it to an agent if “What I’m reading now” is on for that agent. Your notes, highlights and the text itself are never part of it.
          </Txt>
        </>
      ) : (
        <Card style={{ gap: 14 }}>
          <Txt>Nothing is shared yet. Once an agent is connected and you’ve agreed to let it read your study, it can see which passage you’re on too. You can turn that off here any time.</Txt>
          <Button
            title="Connect an AI"
            icon="plus"
            onPress={() => {
              router.back();
              router.push('/connect');
            }}
          />
          <Button
            variant="outline"
            title="Use the ones from my other device"
            onPress={() => {
              router.back();
              router.push('/devices');
            }}
          />
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 18, paddingTop: 24, gap: 16, width: '100%', maxWidth: 640, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 6, marginRight: -4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  preview: { borderRadius: radius.m, borderWidth: 1, padding: 16 },
});
