/**
 * Logging in, from a button to being done. Params: why ('in', wherever it says
 * Log in; 'save', after a first note; 'back', someone who's used the app before;
 * 'add', one more login), way (start with that one), and late (a browser came
 * back after the app had closed).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { LoginStart, LoginWay } from '@bible-cli/api-schema';
import { agentsLeft, joinAnother, linksLeft, losesNothing } from '@/components/account';
import { KeepSwitch } from '@/components/KeepSwitch';
import { LoginFan, WayButton } from '@/components/logins';
import { NavButtons } from '@/components/NavButtons';
import { PutAway } from '@/components/PutAway';
import { openChapter } from '@/components/reader/travel';
import { Txt } from '@/components/Txt';
import { AboveKeyboard, Button, Group, LinkText, ModalHeader, pageWidth, TextField, useBottomPad } from '@/components/ui';
import { saySaving, settings, updateSettings, useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { CODE_STILL_GOOD, digitsOf, isAddress, keyLine, nextCode, opensByLogin, weAsk, weKeep } from '@/lib/loginWords';
import { useStore } from '@/lib/store';
import { isLocked, keyBackup, onlyWayIn } from '@/sync/devices';
import { GatewayError, isLinked, linkState, OFFLINE, trouble } from '@/sync/gateway';
import { askWays, emailCode, goOn, logins, loginWays, makePasskey, neverLeft, withApple, withCode, withGoogle, withPasskey, type Outcome } from '@/sync/logins';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, fonts, radius } from '@/theme/tokens';

type Why = 'in' | 'save' | 'back' | 'add';
type Question = Extract<Outcome, { yes: unknown }>;
type Stage =
  | { at: 'ways'; problem?: string }
  | { at: 'busy' }
  | { at: 'email'; problem?: string }
  | { at: 'code'; email: string; start: LoginStart; sentAt: number; checking?: boolean; unread?: boolean; problem?: string }
  | { at: 'question'; about: Question }
  | { at: 'passkey'; then: Outcome; problem?: string }
  | { at: 'done'; what: Outcome };

export default function SignIn() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ why?: Why; way?: LoginWay; late?: string }>();
  const why = params.why ?? 'back';
  const [stage, setStage] = useState<Stage>(params.way === 'email' ? { at: 'email' } : { at: 'ways', problem: params.late ? 'That took too long, so it has to start again.' : undefined });
  const ways = useStore(loginWays);
  const [offline, setOffline] = useState(false);
  const look = useCallback(() => {
    setOffline(false);
    askWays().catch(() => setOffline(true));
  }, []);
  useEffect(look, [look]);
  const fresh = useRef(!settings.get().onboarded);
  const open = useRef(true);
  useEffect(() => () => void (open.current = false), []);

  /** What comes of a login, on to the next thing there is to say. */
  const land = async (o: Outcome | null, back: Stage, byCode = false): Promise<void> => {
    if (!open.current) return;
    if (!o) return setStage(back);
    if (o.is === 'unknown' && why !== 'back' && why !== 'in') return land(await o.yes(), back, byCode);
    if (o.is === 'elsewhere' && (await losesNothing())) return land(await o.yes(), back, byCode);
    if (o.is === 'unknown' || o.is === 'elsewhere') return setStage({ at: 'question', about: o });
    haptic.done();
    updateSettings({ loginOffered: true, onboarded: true });
    // never to someone who has one. Which logins there are couldn't always be read, and then it waits for another time
    const have = logins.get();
    if (byCode && ways?.includes('passkey') && have && !have.some((l) => l.way === 'passkey')) return setStage({ at: 'passkey', then: o });
    finish(o);
  };
  const finish = (o: Outcome) => (isLocked() ? router.replace('/open-study') : setStage({ at: 'done', what: o }));
  const attempt = async (work: () => Promise<Outcome | null>, back: Stage, byCode = false) => {
    // the code's page stays where it is, so the keyboard does too
    setStage(back.at === 'code' ? { ...back, checking: true } : { at: 'busy' });
    try {
      await land(await work(), back, byCode);
    } catch (e) {
      if (!open.current) return;
      // a code nobody could look at is still a good one, so it stays where it was typed
      const unread = byCode && e instanceof GatewayError && e.status === null;
      setStage({ ...back, problem: unread && back.at === 'code' && back.start.ask !== 'password' ? CODE_STILL_GOOD : trouble(e), ...(unread ? { unread } : null) } as Stage);
    }
  };
  const go = (way: LoginWay) => {
    if (way === 'email') return setStage({ at: 'email' });
    void attempt({ apple: withApple, google: withGoogle, passkey: withPasskey }[way], { at: 'ways' });
  };
  // asked for by name, on a page that has said which ones there are already
  useEffect(() => {
    if (params.way && params.way !== 'email') go(params.way);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the app was removed and put back, and this phone is still on its account
  const still = useStore(linkState, neverLeft) && fresh.current && (why === 'back' || why === 'in');
  useEffect(() => {
    if (still && stage.at === 'ways') void attempt(goOn, { at: 'ways' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still]);

  /** Out of here: to the page underneath, or into the app for someone who was only just setting it up. */
  const leave = () => {
    if (router.canDismiss() && !fresh.current) return router.dismiss();
    const { position } = settings.get();
    openChapter(position.book, position.chapter);
  };
  const paddingBottom = useBottomPad(30);

  const page =
    stage.at === 'busy' ? null : stage.at === 'ways' ? (
      <Ways why={why} ways={ways} offline={offline} problem={stage.problem} onWay={go} onRetry={look} onLeave={leave} />
    ) : stage.at === 'email' ? (
      <Email
        problem={stage.problem}
        onSend={async (email) => {
          setStage({ at: 'busy' });
          try {
            const start = await emailCode(email);
            setStage({ at: 'code', email, start, sentAt: Date.now() });
          } catch (e) {
            setStage({ at: 'email', problem: trouble(e) });
          }
        }}
      />
    ) : stage.at === 'code' ? (
      <Code key={stage.start.try} {...stage} onSecret={(secret) => void attempt(() => withCode(stage.start, secret), { ...stage, problem: undefined, unread: undefined }, true)} onAgain={() => emailCode(stage.email).then((start) => setStage({ at: 'code', email: stage.email, start, sentAt: Date.now() }))} onOther={() => setStage({ at: 'email' })} />
    ) : stage.at === 'question' ? (
      <Ask about={stage.about} fresh={why === 'in'} onYes={() => void attempt(stage.about.yes, { at: 'ways' })} onNo={() => (stage.about.is === 'unknown' ? setStage({ at: 'ways' }) : leave())} />
    ) : stage.at === 'passkey' ? (
      <OfferPasskey
        problem={stage.problem}
        onMake={async () => {
          const { then } = stage;
          setStage({ at: 'busy' });
          try {
            // closing Apple's sheet comes back to the question
            if (await makePasskey()) finish(then);
            else setStage({ at: 'passkey', then });
          } catch (e) {
            setStage({ at: 'passkey', then, problem: trouble(e) });
          }
        }}
        onNo={() => finish(stage.then)}
      />
    ) : (
      <Done what={stage.what} why={why} onDone={leave} />
    );

  const title = stage.at === 'email' ? 'Your email' : stage.at === 'code' ? (stage.start.ask === 'password' ? 'Your password' : 'Check your email') : '';
  return (
    <AboveKeyboard style={{ backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader title={title} />
      {page ? (
        <ScrollView key={stage.at} keyboardShouldPersistTaps="handled" contentContainerStyle={[pageWidth, styles.page, { paddingBottom }]}>
          {page}
        </ScrollView>
      ) : (
        <View style={styles.center}>
          <ActivityIndicator color={c.text} accessibilityLabel="Loading" />
        </View>
      )}
    </AboveKeyboard>
  );
}

const Problem = ({ children }: { children?: string }) => {
  const { c } = useTheme();
  return children ? (
    <Txt v="small" maxFontSizeMultiplier={cap.tile} color={c.danger} accessibilityLiveRegion="assertive" style={{ textAlign: 'center' }}>
      {children}
    </Txt>
  ) : null;
};

const LEAD: Record<Why, { title: string; says: string }> = {
  in: { title: 'Log in or sign up', says: 'One account for your phone, your computers and the browser. What you write, and the place you stopped, are on all of them.' },
  save: { title: 'Keep what you write.', says: 'Your note is saved. With a login, you can get everything back on a new phone. You don’t need one, and the app works the same without it.' },
  back: { title: 'Welcome back.', says: 'Log in the way you did before, and your study comes to this phone.' },
  add: { title: 'A way back in.', says: 'With a login, you can get your study back on a new phone. Each one opens the same account, so add as many as you like.' },
};

function Ways({ why, ways, offline, problem, onWay, onRetry, onLeave }: { why: Why; ways: LoginWay[] | null; offline: boolean; problem?: string; onWay: (way: LoginWay) => void; onRetry: () => void; onLeave: () => void }) {
  const { c } = useTheme();
  const linked = useStore(linkState, (l) => l.status === 'linked');
  const lead = LEAD[why];
  const comes = why === 'back' || why === 'in';
  // there's nothing on a passkey before it's made, and it's made from the list of logins
  const shown = ways?.filter((w) => w !== 'passkey' || comes || (linked && why === 'add'));
  return (
    <>
      <LoginFan opening />
      <View style={{ gap: 10 }}>
        <Txt v="title" heading style={styles.mid}>
          {lead.title}
        </Txt>
        <Txt soft maxFontSizeMultiplier={cap.tile} style={styles.mid}>
          {lead.says}
        </Txt>
      </View>
      <Problem>{problem}</Problem>
      <View style={styles.ways}>
        {shown?.map((w) => <WayButton key={w} way={w} label={w === 'passkey' && !comes ? 'Make a passkey' : undefined} onPress={() => onWay(w)} />)}
        {!ways && !offline ? <ActivityIndicator color={c.text} accessibilityLabel="Loading" style={{ marginVertical: 40 }} /> : null}
        {offline ? (
          <>
            <Txt soft maxFontSizeMultiplier={cap.tile} style={styles.mid}>
              {OFFLINE}
            </Txt>
            <Button variant="outline" title="Try again" onPress={onRetry} />
          </>
        ) : null}
        {ways && !ways.length ? (
          <Txt soft maxFontSizeMultiplier={cap.tile} style={styles.mid}>
            Logging in isn’t ready yet. Your devices can still let each other in.
          </Txt>
        ) : null}
        {why === 'save' ? <Button variant="plain" title="Not now" onPress={onLeave} /> : null}
        {comes ? (
          <Button
            variant="plain"
            title="Use another device instead"
            onPress={() => {
              const fresh = !settings.get().onboarded;
              joinAnother(() => {
                if (fresh) {
                  saySaving(true);
                  updateSettings({ onboarded: true });
                }
                onLeave();
                router.push('/devices');
              });
            }}
          />
        ) : null}
      </View>
      <Txt v="note" maxFontSizeMultiplier={cap.tile} soft style={styles.mid}>
        {weAsk()}
      </Txt>
    </>
  );
}

function Email({ problem, onSend }: { problem?: string; onSend: (email: string) => void }) {
  const [text, setText] = useState(sent.email);
  const ok = isAddress(text);
  const send = () => {
    if (!ok) return;
    sent.email = text.trim();
    onSend(sent.email);
  };
  return (
    <>
      <Txt soft maxFontSizeMultiplier={cap.tile}>We’ll send you a six-digit code. There’s no password to make up or remember.</Txt>
      <Txt v="note" soft maxFontSizeMultiplier={cap.tile}>
        {weKeep()}
      </Txt>
      <TextField
        value={text}
        onChangeText={setText}
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="email"
        textContentType="emailAddress"
        inputMode="email"
        keyboardType="email-address"
        returnKeyType="send"
        onSubmitEditing={send}
        placeholder="you@example.com"
        accessibilityLabel="Your email address"
        box={{ borderRadius: radius.l, minHeight: 60 }}
      />
      <Problem>{problem}</Problem>
      <Button title="Email me a code" onPress={send} disabled={!ok} />
    </>
  );
}
/** What was typed last, so a wrong address can be put right instead of typed again. */
const sent = { email: '' };

const AGAIN_AFTER_S = 30;
function Code({ email, start, sentAt, checking, unread, problem, onSecret, onAgain, onOther }: { email: string; start: LoginStart; sentAt: number; checking?: boolean; /** it couldn't be looked at, so nothing's wrong with it */ unread?: boolean; problem?: string; onSecret: (secret: string) => void; onAgain: () => Promise<void>; onOther: () => void }) {
  const { c } = useTheme();
  const password = start.ask === 'password';
  const [text, setText] = useState('');
  const [now, setNow] = useState(sentAt);
  const wait = Math.max(0, AGAIN_AFTER_S - Math.floor((now - sentAt) / 1000));
  const [trying, setTrying] = useState<string | undefined>();
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  // six wrong digits are quicker to type again than to put right; a password isn't
  useEffect(() => {
    if (!checking && !password && !unread) setText('');
  }, [checking, password, unread]);
  return (
    <>
      <View style={{ gap: 4 }}>
        <Txt soft maxFontSizeMultiplier={cap.tile}>{password ? 'Type the password for this address.' : 'We sent six digits to this address. They work for ten minutes.'}</Txt>
        <Txt maxFontSizeMultiplier={cap.title} style={{ fontFamily: fonts.bodyBold }}>{email}</Txt>
      </View>
      {password ? (
        <TextField value={text} onChangeText={setText} autoFocus secureTextEntry autoComplete="current-password" textContentType="password" returnKeyType="go" submitBehavior="submit" onSubmitEditing={() => text && !checking && onSecret(text)} accessibilityLabel="Password" box={{ borderRadius: radius.l, minHeight: 60 }} />
      ) : (
        <TextField
          value={text}
          onChangeText={(t) => {
            if (checking) return;
            setTrying(undefined);
            const digits = digitsOf(t);
            setText(digits);
            if (digits.length === 6 && digits !== text) onSecret(digits);
          }}
          autoFocus
          autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
          textContentType="oneTimeCode"
          inputMode="numeric"
          keyboardType="number-pad"
          placeholder="000000"
          placeholderTextColor={c.line}
          accessibilityLabel="The six digits"
          maxFontSizeMultiplier={1.3}
          box={{ borderRadius: radius.l, minHeight: 76 }}
          style={{ fontFamily: fonts.plot, fontSize: 32, letterSpacing: 8, textAlign: 'center' }}
        />
      )}
      {checking ? (
        <Txt v="small" maxFontSizeMultiplier={cap.tile} soft accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
          Checking…
        </Txt>
      ) : (
        <Problem>{trying ?? problem}</Problem>
      )}
      {password ? <Button title="Log in" onPress={() => onSecret(text)} disabled={!text || checking} /> : unread && text.length === 6 ? <Button title="Try again" onPress={() => onSecret(text)} /> : null}
      <View style={{ gap: 14 }}>
        {password ? null : wait ? (
          <Txt v="small" maxFontSizeMultiplier={cap.tile} soft>
            {nextCode(wait)}
          </Txt>
        ) : (
          <LinkText onPress={() => void onAgain().catch((e) => setTrying(trouble(e)))}>Send a new one</LinkText>
        )}
        <LinkText onPress={onOther}>Use a different address</LinkText>
      </View>
    </>
  );
}

/** `fresh`: they may well be new, so starting an account is the first thing offered. Whoever said they'd been here is asked to look again. */
function Ask({ about, fresh, onYes, onNo }: { about: Question; fresh: boolean; onYes: () => void; onNo: () => void }) {
  const whose = about.name ?? 'That login';
  const unknown = about.is === 'unknown';
  const again = unknown && !fresh;
  return (
    <>
      <LoginFan />
      <View style={{ gap: 10 }}>
        <Txt v="title" heading style={styles.mid}>
          {again ? 'There’s no account with that.' : unknown ? 'You’re new here.' : 'That one has its own account.'}
        </Txt>
        <Txt soft maxFontSizeMultiplier={cap.tile} style={styles.mid}>
          {unknown
            ? `Nobody has logged in with ${about.name ?? 'that login'} before. If you ${fresh ? 'already use Bible CLI with another login, use that instead, and your study comes along' : 'used another one last time, try that'}.`
            : `${whose} already opens a different Bible CLI account. ${onlyWayIn(linkState.get()) ? 'If you use it on this phone, what you’ve written here goes along.' : 'If you use it, your study from this account is put away on this phone until you log in to this one again.'} ${[agentsLeft(), linksLeft()].filter(Boolean).join(' ')}`.trim()}
        </Txt>
      </View>
      <View style={styles.ways}>
        <Button title={again ? 'Use another login' : unknown ? 'Create my account' : 'Use that account'} onPress={again ? onNo : onYes} />
        <Button variant="outline" title={again ? 'Start a new account with it' : unknown ? 'Use another login' : 'Stay on this one'} onPress={again ? onYes : onNo} />
      </View>
    </>
  );
}

function OfferPasskey({ problem, onMake, onNo }: { problem?: string; onMake: () => void; onNo: () => void }) {
  return (
    <>
      <LoginFan />
      <View style={{ gap: 10 }}>
        <Txt v="title" heading style={styles.mid}>
          No code next time?
        </Txt>
        <Txt soft maxFontSizeMultiplier={cap.tile} style={styles.mid}>
          A passkey logs you in with your face, your fingerprint or this phone’s passcode. The emailed code still works whenever you need it.
        </Txt>
      </View>
      <Problem>{problem}</Problem>
      <View style={styles.ways}>
        <Button title="Make a passkey" onPress={onMake} />
        <Button variant="outline" title="Not now" onPress={onNo} />
      </View>
    </>
  );
}

function Done({ what, why, onDone }: { what: Outcome; why: Why; onDone: () => void }) {
  const link = useStore(linkState);
  const backup = useStore(keyBackup);
  const saving = useSettings((s) => !!s.keepCopy);
  const code = link.status === 'linked' && !!link.recoveryAt;
  const byLogin = link.status === 'linked' && opensByLogin(link.keyCopy);
  const opened = what.is === 'added' && what.opened;
  const back = (what.is === 'in' && !what.made) || opened;
  const still = what.is === 'in' && what.still && link.status === 'linked' ? `This phone is still on your account, ${link.userDisplay}. ` : '';
  const offerCode = isLinked() && saving && !code && !back && !byLogin;
  const makeCode = () => router.replace('/recovery-code');
  return (
    <>
      <LoginFan opening />
      <View style={{ gap: 10 }}>
        <Txt v="title" heading accessibilityLiveRegion="polite" style={styles.mid}>
          {opened ? 'Your study is open.' : back ? 'Welcome back.' : what.is === 'added' && why !== 'in' ? 'That login is added.' : 'You’re logged in.'}
        </Txt>
        {what.is === 'added' && !opened && why === 'back' ? (
          <Txt soft maxFontSizeMultiplier={cap.tile} style={styles.mid}>
            It had no account of its own, so it’s now a way into the one on this phone.
          </Txt>
        ) : null}
        <Txt soft maxFontSizeMultiplier={cap.tile} style={styles.mid}>
          {back && saving ? `${still}Your study is on its way ${still ? 'here' : 'to this phone'}. From now on, what changes here shows up on your other devices too.` : back ? `${still}Your study isn’t being saved to your account, so there’s nothing there to bring to this phone.` : saving && byLogin ? 'Your study is saved to your account. Log in on a phone, a computer or in a browser, and it’s all there.' : saving ? keyLine(Platform.OS === 'ios', backup, code) : 'Your study isn’t being saved to your account, so there’s nothing yet for a login to bring back.'}
        </Txt>
      </View>
      {what.is === 'in' ? <PutAway flush /> : null}
      {saving ? null : (
        <Group style={{ marginHorizontal: 0 }}>
          <KeepSwitch last />
        </Group>
      )}
      <View style={styles.ways}>
        {/* the one that matters comes first: a code, when nothing else would open the study */}
        {offerCode && backup !== 'away' ? <Button title="Make a recovery code" icon="lock" onPress={makeCode} /> : <Button title="Done" onPress={onDone} />}
        {offerCode && backup !== 'away' ? <Button variant="outline" title="Later" onPress={onDone} /> : offerCode ? <Button variant="outline" title="Make a recovery code" icon="lock" onPress={makeCode} /> : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 4, gap: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 90 },
  mid: { textAlign: 'center' },
  ways: { gap: 10, marginTop: 2 },
});
