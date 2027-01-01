/** Lets another phone, tablet or computer into this account, by the code it's showing. */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { LinkRequest } from '@bible-cli/api-schema';
import { among, tidyCode } from '@bible-cli/study';
import { Pairing } from '@/components/agents';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Button, Group, ModalHeader, pageWidth, Press, Row, TextField, Toggle } from '@/components/ui';
import { deviceIs } from '@/lib/agentWords';
import { haptic } from '@/lib/haptics';
import { letIn, studySync, whoIsAsking } from '@/sync/devices';
import { GatewayError, trouble } from '@/sync/gateway';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, radius } from '@/theme/tokens';

type Stage = { at: 'code'; problem?: string } | { at: 'looking' } | { at: 'ask'; code: string; who: LinkRequest; byLink: boolean } | { at: 'done'; who: LinkRequest; study: boolean };

const problemOf = (e: unknown) => {
  if (!(e instanceof GatewayError)) return trouble(e);
  if (e.status === 404) return 'Nothing is showing that code. Codes last ten minutes, so check it or get a new one.';
  if (e.code === 'other_key') return 'This phone doesn’t have the key your other devices use for your study, so add it from one of them.';
  return trouble(e);
};

export default function AddDevice() {
  const { c } = useTheme();
  const given = tidyCode(useLocalSearchParams<{ code?: string }>().code ?? '');
  const [stage, setStage] = useState<Stage>(given.length === 9 ? { at: 'looking' } : { at: 'code' });
  const look = async (code: string, byLink = false) => {
    setStage({ at: 'looking' });
    try {
      setStage({ at: 'ask', code, who: await whoIsAsking(code), byLink });
    } catch (e) {
      setStage({ at: 'code', problem: problemOf(e) });
    }
  };
  useEffect(() => {
    if (given.length === 9) void look(given, true);
  }, [given]);

  return (
    <View style={{ flex: 1, backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader title={stage.at === 'code' ? 'Add a device' : ''} />
      {stage.at === 'looking' ? (
        <View style={styles.center}>
          <ActivityIndicator color={c.text} accessibilityLabel="Loading" />
        </View>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[pageWidth, styles.page]}>
          {stage.at === 'code' ? (
            <Enter problem={stage.problem} onCode={(code) => void look(code)} />
          ) : stage.at === 'ask' ? (
            <Ask code={stage.code} who={stage.who} byLink={stage.byLink} onDone={(study) => setStage({ at: 'done', who: stage.who, study })} onGone={(problem) => setStage({ at: 'code', problem })} />
          ) : (
            <>
              <Pairing name={stage.who.device_label} icon={deviceIs(stage.who.kind, stage.who.device_label).icon} joined />
              <Txt v="title" heading accessibilityLiveRegion="assertive" style={styles.big}>
                {stage.who.device_label} is in
              </Txt>
              <Txt soft style={styles.says}>
                {stage.study ? 'Your study is on its way to it. From now on, what changes on one shows up on the other.' : 'It has your agents now, and what they save shows up there too.'}
              </Txt>
              <Button title="Done" onPress={() => (router.canDismiss() ? router.dismiss() : router.replace('/devices'))} />
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function Enter({ problem, onCode }: { problem?: string; onCode: (code: string) => void }) {
  const { c } = useTheme();
  const [text, setText] = useState('');
  return (
    <>
      <Txt soft>Get a code on the new one, then enter it here.</Txt>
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
        accessibilityLabel="Code from the other device"
        maxFontSizeMultiplier={1.3}
        box={{ borderRadius: radius.l, minHeight: 76 }}
        style={{ fontFamily: fonts.plot, fontSize: 32, letterSpacing: 2, textAlign: 'center' }}
      />
      {problem ? (
        <Txt v="small" color={c.danger} accessibilityLiveRegion="assertive">
          {problem}
        </Txt>
      ) : null}
      <View style={{ gap: 10 }}>
        <Txt v="small">On a phone, a computer or in a browser: choose Log in, then “Use another device instead”.</Txt>
        <Txt v="small">In a terminal: type “bible login device”.</Txt>
      </View>
    </>
  );
}

function Ask({ code, who, byLink, onDone, onGone }: { code: string; who: LinkRequest; byLink: boolean; onDone: (study: boolean) => void; onGone: (problem: string) => void }) {
  const { c } = useTheme();
  const can = !!who.public_key;
  const [codes] = useState(() => (byLink ? among(code) : null));
  const [study, setStudy] = useState(can);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const add = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await letIn(code, who, study);
      haptic.done();
      onDone(study);
    } catch (e) {
      setBusy(false);
      if (e instanceof GatewayError && e.status === 404) onGone(problemOf(e));
      else setProblem(problemOf(e));
    }
  };
  return (
    <>
      <Pairing name={who.device_label} icon={deviceIs(who.kind, who.device_label).icon} />
      <View>
        <Txt v="h1" heading style={[styles.big, { marginTop: 0 }]}>
          Let {who.device_label} in?
        </Txt>
        <Txt soft style={[styles.says, { marginTop: 6 }]}>
          {deviceIs(who.kind, who.device_label).on}
          {codes ? '' : `, showing ${code}`}
        </Txt>
      </View>
      <Group style={{ marginHorizontal: 0 }}>
        <Row
          title="Put my study on it"
          subtitle={
            can
              ? `Highlights, notes, questions, plans, reports and history${studySync.get().on ? '' : ', on this phone and that one'}. Hidden notes and prayers too, because it’s yours.`
              : 'It needs a newer Bible CLI for that.'
          }
          icon="inStep"
          right={<Toggle value={study} onValueChange={setStudy} disabled={!can || busy} label="Put my study on it" />}
          last
        />
      </Group>
      <Txt v="small" soft>
        Only do this for a device of your own that’s in front of you. It gets what your agents save, and it can add or remove agents and devices.{study ? ' Your study is locked before it leaves this phone.' : ''}
      </Txt>
      {problem ? (
        <Txt v="small" color={c.danger} accessibilityLiveRegion="assertive">
          {problem}
        </Txt>
      ) : null}
      <View style={{ gap: 10 }}>
        {codes ? (
          <>
            <Txt v="h3" heading style={{ textAlign: 'center' }}>
              Which code is it showing?
            </Txt>
            {codes.map((x) => (
              <Press
                key={x}
                accessibilityLabel={x.split('').join(' ')}
                disabled={busy}
                onPress={() => (x === code ? void add() : onGone('That wasn’t the code on its screen, so nothing was added. If you didn’t start this, you can ignore it.'))}
                style={[styles.choice, { backgroundColor: c.primary, opacity: busy && x !== code ? 0.35 : 1 }]}
              >
                <Txt v="ref" color={c.onPrimary} maxFontSizeMultiplier={1.3} style={{ fontSize: 22, lineHeight: 28, letterSpacing: 1 }}>
                  {x}
                </Txt>
              </Press>
            ))}
          </>
        ) : (
          <Button title={busy ? 'Letting it in' : 'Let it in'} onPress={() => void add()} disabled={busy} />
        )}
        <Button variant="outline" title="Not now" onPress={() => (router.canDismiss() ? router.dismiss() : router.replace('/devices'))} disabled={busy} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 24, paddingTop: 4, paddingBottom: 40, gap: 18 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 90 },
  big: { textAlign: 'center', marginTop: 8 },
  says: { textAlign: 'center' },
  choice: { minHeight: 58, borderRadius: radius.l, alignItems: 'center', justifyContent: 'center' },
});
