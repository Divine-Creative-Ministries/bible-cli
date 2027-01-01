/**
 * This phone is on an account, and the study saved there is still locked.
 * Logging in brings the key too, unless they'd rather we didn't keep it, or
 * another device let this phone in without it. Here are the places the key can
 * come from. The page goes on by itself once there's one.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Cursor } from '@/components/brand';
import { Icon } from '@/components/Icon';
import { KeepSwitch } from '@/components/KeepSwitch';
import { LoginFan } from '@/components/logins';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { AboveKeyboard, Button, Card, Group, LinkText, ModalHeader, pageWidth, Row, TextField, useBottomPad } from '@/components/ui';
import { useSettings } from '@/data/settings';
import { otherDevices } from '@/lib/agentWords';
import { haptic } from '@/lib/haptics';
import { codeAsTyped, opensByLogin, whyLocked } from '@/lib/loginWords';
import { useStore } from '@/lib/store';
import { isLocked, keepStudy, openFromDevice, openStudy, openWithRecovery, startAgain, useLocked } from '@/sync/devices';
import { linkState, refreshStatus, trouble } from '@/sync/gateway';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, fonts, radius } from '@/theme/tokens';

const ios = Platform.OS === 'ios';
/** iCloud brings a new iPhone its keys in its own time, usually within minutes. */
const LOOK_EVERY_MS = 5000;
/** Another device can make a recovery code meanwhile, or erase the study, so every fourth look asks the account too. */
const ASK_EVERY = 4;

/** `fresh`: the locked one was erased, and what's here started a new one, or will. */
type Stage = { at: 'choose'; problem?: string } | { at: 'device' } | { at: 'code' } | { at: 'busy' } | { at: 'open' } | { at: 'fresh'; saved: boolean };

export default function OpenStudy() {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(30);
  const link = useStore(linkState);
  const locked = useLocked();
  const [stage, setStage] = useState<Stage>({ at: 'choose' });
  const saving = useSettings((s) => !!s.keepCopy);
  // Straight after being let in again nothing is known about the account, and that isn't the same as open.
  const heard = link.status === 'linked' && link.logins !== null;
  const there = link.status === 'linked' && link.studyKey !== null;
  const looking = stage.at === 'choose' || stage.at === 'device' || stage.at === 'code';
  /** How it ended, and it stays that way. `gone`: it was erased from another device, unless one of them has started another since. */
  const ended = useRef<'open' | 'gone' | null>(null);
  if (ended.current === 'gone' && locked) ended.current = null;
  if (stage.at === 'open') ended.current = 'open';
  else if (looking && heard && !locked) ended.current ??= there ? 'open' : 'gone';
  const open = ended.current === 'open';
  const gone = ended.current === 'gone';
  /** the switch is there when it was off, and doesn't go away under your finger */
  const offered = useRef(false);
  if (gone && !saving) offered.current = true;
  useEffect(() => {
    const ask = () => void refreshStatus().catch(() => undefined);
    let looks = 0;
    ask();
    const t = setInterval(() => {
      if (++looks % ASK_EVERY === 0) ask();
      void openStudy().catch(() => undefined);
    }, LOOK_EVERY_MS);
    return () => clearInterval(t);
  }, []);
  const good = open || stage.at === 'fresh';
  useEffect(() => {
    if (good) haptic.done();
  }, [good]);
  useEffect(() => {
    if (gone) void keepStudy();
  }, [gone]);

  const others = (link.status === 'linked' && link.others) || 0;
  const code = link.status === 'linked' && !!link.recoveryAt;
  const keyCopy = link.status === 'linked' ? link.keyCopy : null;
  const byLogin = keyCopy === 'login';
  /** the phone's own backup only gets the key when a login doesn't bring it. openStudy() looks there either way */
  const cloud = !opensByLogin(keyCopy);
  const leave = () => (router.canDismiss() ? router.dismiss() : router.replace('/'));
  // signed out from another device: there's no account here to open anything on
  const out = link.status === 'unlinked';
  useEffect(() => {
    if (out) leave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out]);
  const again = () =>
    Alert.alert('Erase the locked study?', `Nobody can open it without its key, so it’s erased for good${others ? ', and your other devices stop until you add them again' : ''}. What’s on this phone stays, and is saved to your account from now on.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Erase and start again',
        style: 'destructive',
        onPress: async () => {
          setStage({ at: 'busy' });
          try {
            setStage({ at: 'fresh', saved: await startAgain() });
          } catch (e) {
            setStage({ at: 'choose', problem: trouble(e) });
          }
        },
      },
    ]);

  const page = open ? (
    <End title="Your study is open." says="It’s on its way to this phone. From now on, what changes on one of your devices shows up on the others." onDone={leave} />
  ) : stage.at === 'fresh' ? (
    <End title="You’ve started again." says={`The locked study is erased. ${stage.saved ? 'What’s on this phone is saved to your account from now on.' : 'What’s on this phone isn’t saved to your account yet, because Bible CLI couldn’t be reached. It’s tried again each time you open the app.'}`} onDone={leave} />
  ) : gone ? (
    <End title="Nothing is locked any more." says={`The study in your account was erased on another device. What’s on this phone stays, and ${saving ? 'is saved to your account from now on' : 'isn’t being saved to your account'}.`} onDone={leave}>
      {!offered.current ? null : (
        <Group style={{ marginHorizontal: 0 }}>
          <KeepSwitch last />
        </Group>
      )}
    </End>
  ) : stage.at === 'device' ? (
    <FromDevice onOpen={() => setStage({ at: 'open' })} onStop={(problem) => setStage({ at: 'choose', problem })} />
  ) : stage.at === 'code' ? (
    <WithCode onStop={() => setStage({ at: 'choose' })} />
  ) : (
    <>
      <View style={[styles.lock, { backgroundColor: c.agent.bg }]}>
        <Icon name="lock" size={34} color={c.agent.ink} />
      </View>
      <View style={{ gap: 10 }}>
        <Txt v="title" heading style={styles.mid}>
          You’re in. Your study is still locked.
        </Txt>
        <Txt soft maxFontSizeMultiplier={cap.tile} style={styles.mid}>
          {whyLocked(keyCopy, 'this phone')}
        </Txt>
      </View>
      {stage.at === 'choose' && stage.problem ? (
        <Txt v="small" maxFontSizeMultiplier={cap.tile} color={c.danger} accessibilityLiveRegion="assertive" style={styles.mid}>
          {stage.problem}
        </Txt>
      ) : null}
      <Group style={{ marginHorizontal: 0 }}>
        {byLogin ? <Row title="Log in" subtitle="With a login of this account" icon="signIn" onPress={() => router.replace({ pathname: '/sign-in', params: { why: 'back' } })} chevron last={!others && !code} /> : null}
        {cloud ? (
          <Row
            title={ios ? 'Looking in your iCloud Keychain' : 'Looking in this phone’s Google backup'}
            subtitle={ios ? 'On a new iPhone it can take a few minutes. This page opens your study as soon as it’s there.' : 'It’s there if you set this phone up from your old one’s backup.'}
            left={<Cursor height={20} />}
            last={!others && !code}
          />
        ) : byLogin ? null : (
          <Row title="Waiting for the key" subtitle="This page opens your study as soon as it’s here." left={<Cursor height={20} />} last={!others && !code} />
        )}
        {others ? <Row title="Get it from another device" subtitle={`Your account is on ${otherDevices(others)}`} icon="phone" onPress={() => setStage({ at: 'device' })} chevron last={!code} /> : null}
        {code ? <Row title="Use your recovery code" subtitle="The one you wrote down" icon="key" onPress={() => setStage({ at: 'code' })} chevron last /> : null}
      </Group>
      <View style={{ gap: 10 }}>
        <Button variant="secondary" title="Later" onPress={leave} />
        <Button variant="plain" title="I can’t get the key" onPress={again} />
      </View>
      <Txt v="note" maxFontSizeMultiplier={cap.tile} soft style={styles.mid}>
        You can go on using the app meanwhile. What you write is kept on this phone, and joins the rest once your study is open.
      </Txt>
    </>
  );

  return (
    <AboveKeyboard style={{ backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader title={open || gone ? '' : stage.at === 'code' ? 'Your recovery code' : stage.at === 'device' ? 'From another device' : ''} />
      {stage.at === 'busy' && !open ? (
        <View style={styles.center}>
          <ActivityIndicator color={c.text} accessibilityLabel="Loading" />
        </View>
      ) : (
        <ScrollView key={stage.at} keyboardShouldPersistTaps="handled" contentContainerStyle={[pageWidth, styles.page, { paddingBottom }]}>
          {page}
        </ScrollView>
      )}
    </AboveKeyboard>
  );
}

/** How it ended, and the way out. */
function End({ title, says, onDone, children }: { title: string; says: string; onDone: () => void; children?: React.ReactNode }) {
  return (
    <>
      <LoginFan opening />
      <View style={{ gap: 10 }}>
        <Txt v="title" heading accessibilityLiveRegion="polite" style={styles.mid}>
          {title}
        </Txt>
        <Txt soft maxFontSizeMultiplier={cap.tile} style={styles.mid}>
          {says}
        </Txt>
      </View>
      {children}
      <Button title="Done" onPress={onDone} />
    </>
  );
}

/** The code another device lets this one in with. It's on the account already; what it's after is the key. */
function FromDevice({ onOpen, onStop }: { onOpen: () => void; onStop: (problem?: string) => void }) {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    const asked = openFromDevice();
    let gone = false;
    const stop = (problem?: string) => (gone ? undefined : onStop(problem));
    asked.code.then((x) => gone || setCode(x), (e) => stop(trouble(e)));
    asked.answer.then(
      (a) => {
        if (!a || gone) return;
        if (a.is === 'in' && a.study && !isLocked()) onOpen();
        else stop(a.is === 'over' ? a.why : 'That device let this phone in without your study. Do it again, with “Put my study on it” turned on.');
      },
      () => undefined,
    );
    return () => {
      gone = true;
      asked.stop();
    };
    // one code for as long as this is on the screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <Txt soft maxFontSizeMultiplier={cap.tile}>On a device that has your study, open Settings, then Your devices, tap Add a device, and enter this. On a computer, type “bible devices add” and then the code.</Txt>
      <Card style={{ alignItems: 'center' }}>
        {code ? (
          <Txt v="ref" accessibilityLabel={code.split('').join(' ')} numberOfLines={1} adjustsFontSizeToFit style={styles.shown}>
            {code}
          </Txt>
        ) : (
          <ActivityIndicator accessibilityLabel="Loading" style={{ height: 48, marginVertical: 12 }} />
        )}
        <View style={styles.waiting}>
          <Txt soft maxFontSizeMultiplier={cap.tile}>Waiting for it</Txt>
          <Cursor height={17} />
        </View>
      </Card>
      <Button variant="outline" title="Back" onPress={() => onStop()} />
    </>
  );
}

/** What they typed stays where it is when it's wrong: one letter is easier to put right than twenty. */
function WithCode({ onStop }: { onStop: () => void }) {
  const { c } = useTheme();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const whole = text.length === 23;
  const go = async () => {
    if (!whole || busy) return;
    setBusy(true);
    setProblem('');
    try {
      if (!(await openWithRecovery(text))) setProblem('That isn’t your recovery code. Check it letter by letter. If you made a newer one, only that one works.');
    } catch (e) {
      setProblem(trouble(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Txt soft maxFontSizeMultiplier={cap.tile}>Twenty letters and numbers, in fives. It has no 0, 1, O, I or L.</Txt>
      <TextField
        value={text}
        onChangeText={(t) => setText(codeAsTyped(t))}
        autoFocus
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        returnKeyType="go"
        onSubmitEditing={() => void go()}
        submitBehavior="submit"
        placeholder="K7QFM-2M9XT-…"
        accessibilityLabel="Your recovery code"
        maxFontSizeMultiplier={1.1}
        box={{ borderRadius: radius.l, minHeight: 66 }}
        style={{ fontFamily: fonts.plot, fontSize: 18, textAlign: 'center' }}
      />
      {problem ? (
        <Txt v="small" maxFontSizeMultiplier={cap.tile} color={c.danger} accessibilityLiveRegion="assertive">
          {problem}
        </Txt>
      ) : null}
      <Button title={busy ? 'Opening…' : 'Open my study'} onPress={() => void go()} disabled={!whole || busy} />
      <LinkText onPress={onStop} style={{ alignSelf: 'center' }}>
        Back
      </LinkText>
    </>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 4, gap: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 90 },
  mid: { textAlign: 'center' },
  lock: { alignSelf: 'center', width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  shown: { fontSize: 38, lineHeight: 48, letterSpacing: 1, marginVertical: 12 },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
