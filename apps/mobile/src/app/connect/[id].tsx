/**
 * One app's steps. The phone gets its private account when you take the first
 * one, and the screen notices by itself when the app has joined.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Linking, ScrollView, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ConnectedAgent } from '@bible-cli/api-schema';
import { Pairing } from '@/components/agents';
import { Cursor } from '@/components/brand';
import { Txt } from '@/components/Txt';
import { Button, Group, pageWidth, PushedHeader, Row } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { providerById, providerNamed, type Step } from '@bible-cli/study/providers';
import { useStore } from '@/lib/store';
import { agentsStore, loadAgents } from '@/sync/agents';
import { ensureAccount, MCP_URL, trouble } from '@/sync/gateway';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const LOOK_EVERY_MS = 4000;

/** The newest agent that calls itself this and wasn't here when the screen opened. */
function useJoined(providerId: string | undefined): ConnectedAgent | null {
  const agents = useStore(agentsStore, (s) => s.agents);
  const [opened] = useState(() => Date.now());
  const before = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!before.current && agents) before.current = new Set(agents.filter((a) => a.created_at < opened - 60_000).map((a) => a.id));
  }, [agents, opened]);
  useEffect(() => {
    const look = () => {
      if (AppState.currentState === 'active') void loadAgents().catch(() => undefined);
    };
    look();
    const t = setInterval(look, LOOK_EVERY_MS);
    return () => clearInterval(t);
  }, []);
  return agents?.find((a) => providerNamed(a.name)?.id === providerId && a.created_at >= opened - 60_000) ?? null;
}

export default function ConnectGuide() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = providerById(id);
  const joined = useJoined(p?.id);
  const already = useStore(agentsStore, (s) => s.agents?.find((a) => providerNamed(a.name)?.id === p?.id)) ?? null;
  const [problem, setProblem] = useState<string | null>(null);
  const [began, setBegan] = useState(false);
  useEffect(() => {
    if (joined) haptic.done();
  }, [joined]);
  if (!p) return <View style={{ flex: 1, backgroundColor: c.bg }} />;

  /** The app will need something to connect to, so that comes first. */
  const begin = async (then: () => Promise<unknown>) => {
    setProblem(null);
    setBegan(true);
    try {
      await ensureAccount();
    } catch (e) {
      return setProblem(trouble(e));
    }
    await then();
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
        <View style={{ paddingTop: 6, paddingBottom: 22 }}>
          <Pairing name={p.name} joined={!!joined} />
        </View>
        <Txt v="title" heading accessibilityLiveRegion="polite" style={styles.title}>
          {joined ? `${p.name} is connected` : `Connect ${p.name}`}
        </Txt>
        {joined ? (
          <View style={styles.body}>
            <Txt soft style={{ textAlign: 'center', paddingHorizontal: 12, marginBottom: 8 }}>
              Give it something to do, and watch it work from here.
            </Txt>
            <Button title="Try it out" onPress={() => router.replace({ pathname: '/try/[id]', params: { id: joined.id } })} />
            <Button variant="outline" title="Choose what it can read" onPress={() => router.replace({ pathname: '/agent/[id]', params: { id: joined.id } })} />
            <Button variant="plain" title="Done" onPress={() => router.dismissTo('/agents')} />
          </View>
        ) : (
          <>
            <View style={styles.steps}>
              {p.steps(MCP_URL).map((s, i, all) => (
                <StepCard key={s.text} n={i + 1} step={s} last={i === all.length - 1} begin={begin} computer={p.setUp === 'computer'} />
              ))}
            </View>
            {problem ? (
              <Txt v="small" color={c.danger} accessibilityLiveRegion="assertive" style={styles.problem}>
                {problem}
              </Txt>
            ) : began ? (
              <View style={styles.waiting}>
                <Txt soft>Waiting for {p.name}</Txt>
                <Cursor height={17} />
              </View>
            ) : null}
            <Group style={{ marginTop: 18 }}>
              <Row title="Enter the code from the page" subtitle="If it can’t open this app by itself" icon="keypad" onPress={() => router.push('/approve')} chevron last={!already} />
              {already ? <Row title={`${already.name} is already connected`} subtitle="See or change what it can do" icon="check" onPress={() => router.push({ pathname: '/agent/[id]', params: { id: already.id } })} chevron last /> : null}
            </Group>
            {p.note ? (
              <Txt v="note" soft style={styles.note}>
                {p.note}
              </Txt>
            ) : null}
            <Txt v="note" soft style={styles.note}>
              Connecting uses this phone’s private account, or makes one. There’s nothing to sign up for, and nothing you’ve written is shared unless you say so.
            </Txt>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function StepCard({ n, step, last, begin, computer }: { n: number; step: Step; last: boolean; begin: (then: () => Promise<unknown>) => Promise<void>; computer: boolean }) {
  const { c } = useTheme();
  const [copied, setCopied] = useState(false);
  const { copy, open } = step;
  return (
    <View style={styles.step}>
      <View style={styles.gutter}>
        <View style={[styles.number, { backgroundColor: c.fill }]}>
          <Txt v="ref" maxFontSizeMultiplier={1.2} style={{ fontSize: 16, lineHeight: 20 }}>
            {n}
          </Txt>
        </View>
        {last ? null : <View style={[styles.line, { backgroundColor: c.line }]} />}
      </View>
      <View style={styles.stepBody}>
        <Txt style={{ paddingTop: 5 }}>{step.text}</Txt>
        {copy && computer ? (
          <View style={[styles.code, { backgroundColor: c.card }]}>
            <Txt v="code" selectable>
              {copy.value}
            </Txt>
          </View>
        ) : null}
        {copy ? (
          <View style={styles.actions}>
            {/* a command has to get to the computer it's for */}
            {computer ? <Button small icon="share" title="Send to my computer" onPress={() => void begin(() => Share.share({ message: copy.value }))} /> : null}
            <Button
              small
              variant={computer ? 'secondary' : 'primary'}
              icon={copied ? 'check' : 'copy'}
              title={copied ? 'Copied' : computer ? 'Copy' : copy.label}
              onPress={() =>
                void begin(async () => {
                  await Clipboard.setStringAsync(copy.value);
                  haptic.pick();
                  setCopied(true);
                })
              }
            />
          </View>
        ) : null}
        {open ? (
          <View style={styles.actions}>
            <Button small icon="external" title={open.label} onPress={() => void begin(() => Linking.openURL(open.url).catch(() => undefined))} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { textAlign: 'center', paddingHorizontal: 24 },
  body: { paddingHorizontal: 24, paddingTop: 10, gap: 12 },
  steps: { paddingHorizontal: 22, paddingTop: 22 },
  step: { flexDirection: 'row', gap: 14 },
  gutter: { alignItems: 'center', width: 34 },
  number: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  line: { flex: 1, width: 2, marginVertical: 5, borderRadius: 1 },
  stepBody: { flex: 1, paddingBottom: 22, gap: 11 },
  code: { borderRadius: radius.m, padding: 14 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  problem: { paddingHorizontal: 26, textAlign: 'center' },
  waiting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  note: { marginHorizontal: 26, marginTop: 14 },
});
