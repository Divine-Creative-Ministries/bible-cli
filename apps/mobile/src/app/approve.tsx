/**
 * Letting an agent in. The page it opened shows a number, and tapping that
 * number here is the yes: a request somebody else started shows its number on
 * their screen, not yours. One wrong tap closes the request.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { DEFAULT_DATA_ACCESS, type AccessKey, type AgentMode, type ConnectRequest } from '@bible-cli/api-schema';
import { Pairing } from '@/components/agents';
import { Icon, type IconName } from '@/components/Icon';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Button, Group, LinkText, ModalHeader, pageWidth, Press, Row, SectionLabel, Segmented, TextField, Toggle, useBottomPad } from '@/components/ui';
import { type ACCESS, doesOf, modeOf, MODES, readsOf } from '@/lib/agentWords';
import { haptic } from '@/lib/haptics';
import { awaitAgent, decide, loadRequest, tidyCode } from '@/sync/agents';
import { useAgreed } from '@/sync/devices';
import { ensureAccount, GatewayError, trouble } from '@/sync/gateway';
import { pushStudy } from '@/sync/study';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, fonts, radius } from '@/theme/tokens';

type Stage = { at: 'enter'; problem?: string } | { at: 'loading' } | { at: 'ask'; req: ConnectRequest } | { at: 'done'; name: string } | { at: 'closed'; title: string; body: string };

const AGAIN = 'Go back to the app you’re connecting and start again.';
const CLOSED: Record<Exclude<ConnectRequest['status'], 'pending'>, Extract<Stage, { at: 'closed' }>> = {
  approved: { at: 'closed', title: 'Already approved', body: 'Go back to your browser to finish.' },
  finished: { at: 'closed', title: 'Already connected', body: 'You’ll find it under Agents.' },
  denied: { at: 'closed', title: 'This request was turned down', body: AGAIN },
};

export default function Approve() {
  const { c } = useTheme();
  const { code: given } = useLocalSearchParams<{ code?: string }>();
  const [stage, setStage] = useState<Stage>(given ? { at: 'loading' } : { at: 'enter' });

  const look = useCallback(async (code: string) => {
    try {
      await ensureAccount();
      const req = await loadRequest(code);
      setStage(req.status === 'pending' ? { at: 'ask', req } : CLOSED[req.status]);
    } catch (e) {
      const gone = e instanceof GatewayError && e.status === 404;
      setStage({ at: 'enter', problem: gone ? 'That code isn’t waiting for anything. Codes last ten minutes, so it may have run out.' : trouble(e) });
    }
  }, []);
  useEffect(() => {
    if (given) void look(tidyCode(given));
  }, [given, look]);

  const title = { enter: 'Enter the code', loading: ' ', ask: ' ', done: ' ', closed: ' ' }[stage.at];
  return (
    <View style={{ flex: 1, backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader title={title} />
      {stage.at === 'enter' ? (
        <Enter
          problem={stage.problem}
          onCode={(code) => {
            setStage({ at: 'loading' });
            void look(code);
          }}
        />
      ) : stage.at === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator color={c.text} accessibilityLabel="Loading" />
        </View>
      ) : stage.at === 'ask' ? (
        <Ask req={stage.req} onStage={setStage} />
      ) : stage.at === 'done' ? (
        <View style={styles.center}>
          <Pairing name={stage.name} joined />
          <Txt v="title" heading accessibilityLiveRegion="assertive" style={styles.big}>
            {stage.name} is in
          </Txt>
          <Txt soft style={styles.says}>
            Go back to your browser to finish. After that, just ask it about the Bible.
          </Txt>
          <Button title="Done" onPress={() => (router.canDismiss() ? router.dismiss() : router.replace('/agents'))} style={styles.wide} />
        </View>
      ) : (
        <View style={styles.center}>
          <Txt v="title" heading accessibilityLiveRegion="assertive" style={styles.big}>
            {stage.title}
          </Txt>
          <Txt soft style={styles.says}>
            {stage.body}
          </Txt>
          <Button title="OK" onPress={() => (router.canDismiss() ? router.dismiss() : router.replace('/agents'))} style={styles.wide} />
        </View>
      )}
    </View>
  );
}

function Enter({ problem, onCode }: { problem?: string; onCode: (code: string) => void }) {
  const { c } = useTheme();
  const [text, setText] = useState('');
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[pageWidth, styles.enter]}>
      <Txt soft>It’s on the Bible CLI page your app opened: eight letters and numbers, with a dash in the middle.</Txt>
      <TextField
        value={text}
        onChangeText={(t) => {
          const code = tidyCode(t);
          setText(code);
          if (code.length === 9 && code !== text) onCode(code);
        }}
        autoFocus
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        placeholder="K7QF-2M9X"
        accessibilityLabel="Code from the page"
        maxFontSizeMultiplier={1.3}
        box={{ borderRadius: radius.l, minHeight: 76 }}
        style={{ fontFamily: fonts.plot, fontSize: 32, letterSpacing: 2, textAlign: 'center' }}
      />
      {problem ? (
        <Txt v="small" color={c.danger} accessibilityLiveRegion="assertive">
          {problem}
        </Txt>
      ) : null}
      <Txt v="small" soft>
        Or point your phone’s camera at the square code on that page.
      </Txt>
    </ScrollView>
  );
}

function Fact({ icon, children }: { icon: IconName; children: string }) {
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={19} />
      <Txt v="small" style={{ flex: 1 }}>
        {children}
      </Txt>
    </View>
  );
}

function Ask({ req, onStage }: { req: ConnectRequest; onStage: (s: Stage) => void }) {
  const { c } = useTheme();
  const bottom = useBottomPad(22);
  const consent = useAgreed();
  const [mode, setMode] = useState<AgentMode>('full');
  const [reads, setReads] = useState<Record<AccessKey, boolean>>(() => {
    const { history_window_days: _, ...on } = DEFAULT_DATA_ACCESS;
    return on;
  });
  const [busy, setBusy] = useState<number | 'no' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const name = req.client_name;

  const answer = async (number: number | null) => {
    if (busy !== null) return;
    setBusy(number ?? 'no');
    setProblem(null);
    try {
      if (number === null) {
        await decide({ code: req.code, decision: 'deny' });
        haptic.pick();
        return onStage({ at: 'closed', title: 'Turned away', body: `${name} wasn’t given anything. If you didn’t start this, there’s nothing else you need to do.` });
      }
      await decide({ code: req.code, decision: 'approve', number, mode, data_access: reads });
      haptic.done();
      onStage({ at: 'done', name });
      // so what it's allowed to read is there when it first asks
      void pushStudy({ first: true });
      void awaitAgent();
    } catch (e) {
      if (e instanceof GatewayError && e.code === 'wrong_number') return onStage({ at: 'closed', title: 'That wasn’t the number', body: `To be safe, the request was closed and ${name} wasn’t given anything. ${AGAIN}` });
      if (e instanceof GatewayError && (e.status === 404 || e.status === 409)) return onStage({ at: 'closed', title: 'This request has ended', body: AGAIN });
      setProblem(trouble(e));
      setBusy(null);
    }
  };

  const row = (a: (typeof ACCESS)[number], last: boolean) => (
    <Row key={a.key} title={a.label} subtitle={a.says} last={last} right={<Toggle value={reads[a.key]} onValueChange={(v) => setReads((r) => ({ ...r, [a.key]: v }))} label={a.label} />} />
  );
  const rows = (of: typeof ACCESS) => of.map((a, i) => row(a, i === of.length - 1));
  const does = doesOf(mode, consent);

  return (
    <>
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom: 28 }]}>
        <Pairing name={name} size={64} />
        <Txt v="h1" heading style={[styles.big, { marginTop: 16 }]}>
          Let {name} in?
        </Txt>
        <View style={styles.facts}>
          {req.started_from ? <Fact icon="computer">{`Asked from ${req.started_from}`}</Fact> : null}
          <Fact icon="external">{req.loopback ? 'Access goes to a program on that computer' : `Access goes to ${req.redirect_host}`}</Fact>
          {req.client_domain ? <Fact icon="shieldCheck">{`It proved it’s ${req.client_domain}`}</Fact> : <Fact icon="info">It chose this name itself, so only go on if you started this</Fact>}
        </View>

        <SectionLabel>What it can read</SectionLabel>
        <Group>{rows(readsOf(false))}</Group>
        {consent ? (
          <Group style={{ marginTop: 10 }}>{rows(readsOf(true))}</Group>
        ) : (
          <Group style={{ marginTop: 10 }}>
            <Row title="Your study stays private" subtitle="The page you’re on, your notes, highlights, questions, plans and history can’t be read until you agree to it." icon="lock" last />
            <LinkText onPress={() => router.push('/consent')} style={{ marginLeft: 57, marginBottom: 14, marginTop: -6 }}>
              Read about sharing it
            </LinkText>
          </Group>
        )}

        <SectionLabel>What it can do</SectionLabel>
        <View style={{ paddingHorizontal: 14 }}>
          <Segmented options={MODES.map(({ value, label }) => ({ value, label }))} value={mode} onChange={setMode} />
          <Txt v="small" soft style={{ marginTop: 10, paddingHorizontal: 12 }}>
            {modeOf(mode).says}
          </Txt>
        </View>
        {does.length ? <Group style={{ marginTop: 14 }}>{rows(does)}</Group> : null}
      </ScrollView>

      <View style={[styles.dock, { backgroundColor: c.raised, borderTopColor: c.line, paddingBottom: bottom }]}>
        <View style={pageWidth}>
          <Txt v="h3" heading style={{ textAlign: 'center', paddingHorizontal: 24 }}>
            To allow it, tap the number on your browser’s page
          </Txt>
          <View style={styles.numbers}>
            {req.numbers.map((n) => (
              <Press
                key={n}
                accessibilityLabel={String(n)}
                accessibilityHint={`Lets ${name} in, if this is the number on the page`}
                disabled={busy !== null}
                onPress={() => void answer(n)}
                dip={0.94}
                style={[styles.number, { backgroundColor: c.primary, opacity: busy !== null && busy !== n ? 0.35 : 1 }]}
              >
                <Txt v="hero" color={c.onPrimary} maxFontSizeMultiplier={cap.chrome} style={{ fontFamily: fonts.plot, fontSize: 34, lineHeight: 42, letterSpacing: 0 }}>
                  {n}
                </Txt>
              </Press>
            ))}
          </View>
          {problem ? (
            <Txt v="small" color={c.danger} accessibilityLiveRegion="assertive" style={{ textAlign: 'center', marginBottom: 8 }}>
              {problem}
            </Txt>
          ) : null}
          <Button variant="outline" title="I didn’t start this" onPress={() => void answer(null)} disabled={busy !== null} style={{ marginHorizontal: 18 }} />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingBottom: 90 },
  big: { textAlign: 'center', marginTop: 24, paddingHorizontal: 20 },
  says: { textAlign: 'center', marginTop: 8, maxWidth: 380 },
  wide: { alignSelf: 'stretch', marginTop: 26 },
  enter: { paddingHorizontal: 24, paddingTop: 4, gap: 16 },
  facts: { marginHorizontal: 32, marginTop: 14, gap: 8 },
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
  dock: { borderTopWidth: 1, paddingTop: 16 },
  numbers: { flexDirection: 'row', gap: 10, paddingHorizontal: 18, paddingVertical: 14 },
  number: { flex: 1, minHeight: 74, borderRadius: radius.l, alignItems: 'center', justifyContent: 'center' },
});
