/**
 * Logging in, and opening the study where that takes more than a login. The same
 * pages the phone has (apps/mobile/src/app/sign-in.tsx, open-study.tsx,
 * recovery-code.tsx, one-step.tsx).
 *
 * They're shown in a panel over the window and on the welcome page, so each one
 * hands its title and what's under it to a `Frame`.
 */
import type { Login, LoginWay } from '@bible-cli/api-schema';
import { otherDevices } from '@bible-cli/study/agentWords';
import { APPLE, GOOGLE } from '@bible-cli/study/loginArt';
import { CODE_STILL_GOOD, codeAsTyped, digitsOf, isAddress, KEY_OFF, KEY_SWITCH, loginLine, nextCode, NOW_OPENS, opensByLogin, WAY, weAsk, weKeep, whyLocked } from '@bible-cli/study/loginWords';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { HERE, IF_LOST, LOGIN_PAGE, THIS } from '~/bible/place';
import { Btn, Cursor, Icon, Over, Sure, SwitchRow, Trouble } from './art';
import { Joining, Panel } from './Codes';
import { desk, onNews, says, Trouble as Failed, useDesk, type Acct } from './desk';
import { PutAway } from './PutAway';
import { lay, type LoginPanel, type LoginWhy } from './state';

export type Frame = (title: string, body: ReactNode) => ReactNode;
type LoggedIn = Awaited<ReturnType<typeof desk.logInWith>>;
type Question = Extract<NonNullable<LoggedIn>, { is: 'elsewhere' | 'unknown' }>;
type Finished = Exclude<NonNullable<LoggedIn>, Question>;
type Way = Awaited<ReturnType<typeof desk.loginWays>>[number];

/** The ways that are ready. Undefined until it's known, and none when it can't be. */
export const useWays = (): Way[] | undefined => useDesk(() => desk.loginWays().catch(() => []), []).now;

function WayMark({ way, size = 19 }: { way: LoginWay; size?: number }) {
  if (way === 'apple')
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none' }}>
        <path fill="currentColor" d={APPLE} />
      </svg>
    );
  if (way === 'google')
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" style={{ flex: 'none' }}>
        {GOOGLE.map(([fill, d]) => (
          <path key={fill} fill={fill} d={d} />
        ))}
      </svg>
    );
  return <Icon name={way === 'email' ? 'mail' : 'key'} size={size} />;
}

// ---------------------------------------------------------------- logging in

const LEAD: Record<LoginWhy, { title: string; says: string }> = {
  in: { title: 'Log in or sign up', says: 'One account for your phone, your computers and the browser. What you write, and the place you stopped, are on all of them.' },
  save: { title: 'Keep what you write.', says: `Log in, and you can get your study back ${IF_LOST}. You don’t have to.` },
  back: { title: 'Welcome back.', says: 'Log in the way you did before.' },
  add: { title: 'A way back in.', says: `With a login, you can get your study back ${IF_LOST}.` },
};
type At =
  | { at: 'ways'; problem?: string }
  | { at: 'browser'; way: 'apple' | 'google' }
  | { at: 'email'; problem?: string }
  | { at: 'code'; address: string; password: boolean; sentAt: number }
  | { at: 'ask'; about: Question; problem?: string }
  | { at: 'done'; how: Finished }
  | { at: 'locked' }
  | { at: 'recovery' };

/** `other` offers another device instead. `done` is after the last page. */
export function LogIn({ why, frame, ways, done, stop, other }: { why: LoginWhy; frame: Frame; ways: readonly Way[]; done: () => void; stop: () => void; other?: () => void }) {
  const [now, setNow] = useState<At>({ at: 'ways' });
  const [address, setAddress] = useState('');
  // however it goes away
  useEffect(() => () => void desk.stopLogin(), []);
  const came = (r: LoggedIn) => {
    if (!r) setNow({ at: 'ways' });
    // a login nobody has used is only a surprise to someone who said they had an account
    else if (r.is === 'unknown' && why !== 'back' && why !== 'in') desk.logInAnyway().then(came, (e) => setNow({ at: 'ways', problem: says(e) }));
    // the account this made for itself has nothing anyone would miss, and what's written here goes along
    else if (r.is === 'elsewhere' && r.loses.last && !r.loses.agents && !r.loses.links) desk.logInAnyway().then(came, (e) => setNow({ at: 'ways', problem: says(e) }));
    else if (r.is === 'in') setNow(r.locked ? { at: 'locked' } : { at: 'done', how: r });
    else if (r.is === 'added') setNow({ at: 'done', how: r });
    else setNow({ at: 'ask', about: r });
  };
  const start = (way: Way) => {
    if (way === 'email') return setNow({ at: 'email' });
    setNow({ at: 'browser', way });
    desk.logInWith(way).then(came, (e) => setNow({ at: 'ways', problem: says(e) }));
  };
  const send = async (to: string) => {
    const kind = await desk.emailCode(to);
    setNow({ at: 'code', address: to, password: kind === 'password', sentAt: Date.now() });
  };

  switch (now.at) {
    case 'ways':
      return frame(
        LEAD[why].title,
        <>
          <p className="b-soft">{LEAD[why].says}</p>
          <Trouble says={now.problem ?? null} />
          <div className="b-ways">
            {ways.map((w) => (
              <button key={w} type="button" className="b-way" data-way={w} onClick={() => start(w)}>
                <WayMark way={w} />
                {{ apple: 'Continue with Apple', google: 'Continue with Google', email: 'Continue with email' }[w]}
              </button>
            ))}
          </div>
          <div className="b-line" style={{ justifyContent: 'center' }}>
            {other ? <Btn onClick={other}>Use another device instead</Btn> : null}
            <Btn onClick={stop}>{why === 'save' ? 'Not now' : 'Cancel'}</Btn>
          </div>
          <p className="b-note b-soft b-key-kept">{weAsk()}</p>
        </>,
      );
    case 'browser':
      return frame(
        LOGIN_PAGE.title,
        <>
          <p className="b-soft">{WAY[now.way]} opened {LOGIN_PAGE.where}. This goes on by itself once you’ve logged in there.</p>
          <div className="b-line" style={{ justifyContent: 'space-between' }}>
            <span>
              Waiting for it <Cursor blink />
            </span>
            <Btn onClick={() => (void desk.stopLogin(), setNow({ at: 'ways' }))}>Cancel</Btn>
          </div>
        </>,
      );
    case 'email':
      return frame('Your email address', <Email was={address} keep={setAddress} send={send} back={() => setNow({ at: 'ways' })} />);
    case 'code':
      return frame(now.password ? 'Your password' : 'Check your email', <Digits key={now.sentAt} {...now} came={came} again={() => send(now.address)} back={() => setNow({ at: 'email' })} />);
    case 'ask':
      return frame(now.about.is !== 'unknown' ? 'That one has its own account.' : why === 'in' ? 'You’re new here.' : 'There’s no account with that.', <Ask about={now.about} fresh={why === 'in'} came={came} no={() => (void desk.stopLogin(), setNow({ at: 'ways' }))} />);
    case 'locked':
      return <Unlock frame={frame} done={done} />;
    case 'recovery':
      return <RecoveryCode frame={frame} done={done} />;
    case 'done':
      return <Done how={now.how} why={why} frame={frame} done={done} code={() => setNow({ at: 'recovery' })} />;
  }
}

function Email({ was, keep, send, back }: { was: string; keep: (address: string) => void; send: (address: string) => Promise<void>; back: () => void }) {
  const [text, setText] = useState(was);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const ok = isAddress(text) && !busy;
  return (
    <form
      className="b-stack"
      style={{ gap: 14 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        keep(text.trim());
        setBusy(true);
        setTrouble(null);
        send(text.trim()).catch((x) => (setTrouble(says(x)), setBusy(false)));
      }}
    >
      <p className="b-soft">We’ll send you a six-digit code. There’s no password to make up or remember.</p>
      <p className="b-note b-soft">{weKeep()}</p>
      <input className="b-field" type="email" autoFocus value={text} placeholder="you@example.com" aria-label="Your email address" autoComplete="email" spellCheck={false} style={{ fontSize: 17, padding: '13px 16px' }} onChange={(e) => setText(e.target.value)} />
      <Trouble says={trouble} />
      <Btn kind="main" tall type="submit" disabled={!ok}>
        {busy ? 'Sending it' : 'Email me a code'}
      </Btn>
      <Btn onClick={back}>Back</Btn>
    </form>
  );
}

const AGAIN_AFTER_S = 30;
function Digits({ address, password, sentAt, came, again, back }: { address: string; password: boolean; sentAt: number; came: (r: LoggedIn) => void; again: () => Promise<void>; back: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  /** it couldn't be looked at, so nothing's wrong with it */
  const [unread, setUnread] = useState(false);
  const [now, setNow] = useState(sentAt);
  const field = useRef<HTMLInputElement>(null);
  const wait = Math.max(0, AGAIN_AFTER_S - Math.floor((now - sentAt) / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const check = async (secret: string) => {
    setBusy(true);
    setTrouble(null);
    setUnread(false);
    try {
      came(await desk.logInWithCode(secret));
    } catch (e) {
      const offline = e instanceof Failed && e.code === 'offline';
      setTrouble(offline && !password ? CODE_STILL_GOOD : says(e));
      setUnread(offline);
      // six wrong digits are quicker to type again than to put right; a password isn't
      if (!password && !offline) setText('');
      setBusy(false);
    }
  };
  return (
    <form
      className="b-stack"
      style={{ gap: 14 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (password && text && !busy) void check(text);
      }}
    >
      <p>
        <span className="b-soft">{password ? 'Type the password for ' : 'We sent six digits to '}</span>
        <b>{address}</b>
        <span className="b-soft">{password ? '.' : '. They work for ten minutes.'}</span>
      </p>
      {password ? (
        <input className="b-field" type="password" autoFocus value={text} aria-label="Password" autoComplete="current-password" style={{ fontSize: 17, padding: '13px 16px' }} onChange={(e) => setText(e.target.value)} />
      ) : (
        <input
          ref={field}
          className="b-field b-code"
          autoFocus
          value={text}
          readOnly={busy}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          aria-label="The six digits"
          onChange={(e) => {
            const digits = digitsOf(e.target.value);
            setText(digits);
            if (digits.length === 6 && digits !== text) void check(digits);
          }}
        />
      )}
      {busy ? (
        <p className="b-soft" role="status">
          Checking <Cursor blink />
        </p>
      ) : (
        <Trouble says={trouble} />
      )}
      {password ? (
        <Btn kind="main" tall type="submit" disabled={!text || busy}>
          Log in
        </Btn>
      ) : unread && text.length === 6 ? (
        <Btn kind="main" tall disabled={busy} onClick={() => void check(text)}>
          Try again
        </Btn>
      ) : null}
      <div className="b-line b-note" style={{ justifyContent: 'space-between' }}>
        {password ? (
          <span />
        ) : wait ? (
          <span className="b-soft">{nextCode(wait)}</span>
        ) : (
          <button type="button" className="b-link" onClick={() => (field.current?.focus(), void again().catch((e) => setTrouble(says(e))))}>
            Send a new one
          </button>
        )}
        <button type="button" className="b-link" onClick={back}>
          Use a different address
        </button>
      </div>
    </form>
  );
}

/** `fresh`: they may well be new, so starting an account is the first thing offered. Whoever said they'd been here is asked to look again. */
function Ask({ about, fresh, came, no }: { about: Question; fresh: boolean; came: (r: LoggedIn) => void; no: () => void }) {
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const unknown = about.is === 'unknown';
  const again = unknown && !fresh;
  const yes = (
    <Btn
      key="yes"
      kind={again ? undefined : 'main'}
      tall
      disabled={busy}
      onClick={() => {
        setBusy(true);
        setTrouble(null);
        desk.logInAnyway().then(came, (e) => (setTrouble(says(e)), setBusy(false)));
      }}
    >
      {again ? 'Start a new account with it' : unknown ? (busy ? 'Making it' : 'Create my account') : busy ? 'Moving over' : 'Use that account'}
    </Btn>
  );
  const not = (
    <Btn key="no" kind={again ? 'main' : undefined} tall disabled={busy} onClick={no}>
      {unknown ? 'Use another login' : 'Stay on this one'}
    </Btn>
  );
  return (
    <>
      <p className="b-soft">
        {about.is === 'unknown'
          ? `Nobody has logged in with ${about.name ?? 'that login'} before. If you ${fresh ? 'already use Bible CLI with another login, use that instead, and your study comes along' : 'used another one last time, try that'}.`
          : `${about.name ?? 'That login'} already opens a different Bible CLI account. ${about.loses.last ? `If you use it on ${HERE}, what you’ve written here goes along.` : `If you use it, your study from this account is put away on ${HERE} until you log in to this one again.`}${about.loses.agents ? ' An app that’s connected to the account you leave will need connecting again, unless it’s on that one too.' : ''}${about.loses.links ? ' Links you’ve shared from here stop working.' : ''}`}
      </p>
      <Trouble says={trouble} />
      {again ? [not, yes] : [yes, not]}
    </>
  );
}

function Done({ how, why, frame, done, code }: { how: Finished; why: LoginWhy; frame: Frame; done: () => void; code: () => void }) {
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const back = how.is === 'in' && !how.made;
  /** `NowOpens` asks about the key as soon as this is put away, and a yes to that does what a recovery code is for */
  const asks = acct?.keyCopy === 'ask';
  const offer = !back && !!acct?.inStep && !acct.recoveryAt && !asks && !opensByLogin(acct.keyCopy);
  return frame(
    back ? 'You’re in.' : how.is === 'added' && how.opened ? 'Your study is open.' : how.is === 'added' && why !== 'in' ? 'That login is added.' : 'You’re logged in.',
    <>
      <p className="b-soft">
        {!acct
          ? ' '
          : !acct.inStep
            ? acct.saving === 'waiting'
              ? 'Your study isn’t saved to your account yet, because Bible CLI couldn’t be reached. It’s tried again every few minutes.'
              : `Your study isn’t being saved to your account, so there’s nothing ${back ? `there to bring to ${HERE}` : 'yet for a login to bring back'}. You can turn that on in Settings.`
            : back || asks || (how.is === 'added' && how.opened)
              ? `Your study is on ${HERE}. From now on, what changes here shows up on your other devices too.`
              : opensByLogin(acct.keyCopy)
                ? 'Your study is saved to your account. Log in on a phone, a computer or in a browser, and it’s all there.'
              : acct.recoveryAt
                ? 'Your study is locked with a key. Your recovery code opens it on any phone or computer, so keep it somewhere safe.'
                : 'Your study is locked with a key that’s only on your devices. Make a recovery code, so you can still open it if they’re gone.'}
      </p>
      {how.is === 'in' ? <PutAway /> : null}
      {offer ? (
        <Btn kind="main" tall onClick={code}>
          Make a recovery code
        </Btn>
      ) : null}
      <Btn kind={offer ? undefined : 'main'} tall onClick={done}>
        {offer ? 'Later' : 'Done'}
      </Btn>
    </>,
  );
}

// ------------------------------------------------------------ a locked study

/** Another device can make a recovery code while the page is up, or erase the study. */
const ASK_EVERY_MS = 20_000;
/** This computer is in, and the study saved in the account is still locked. Here are the places its key can come from. */
export function Unlock({ frame, done }: { frame: Frame; done: () => void }) {
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  useEffect(() => {
    const ask = () => void desk.refresh().catch(() => undefined);
    ask();
    const t = setInterval(ask, ASK_EVERY_MS);
    return () => clearInterval(t);
  }, []);
  // signed out from another device: there's no account here to open anything on
  const out = acct?.signedIn === false;
  useEffect(() => {
    if (out) done();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out]);
  const [at, setAt] = useState<'choose' | 'device' | 'code' | 'open' | 'fresh' | 'waiting'>('choose');
  const [erasing, setErasing] = useState(false);
  const end = (title: string, about: string) =>
    frame(
      title,
      <>
        <p className="b-soft">{about}</p>
        <Btn kind="main" tall onClick={done}>
          Done
        </Btn>
      </>,
    );
  /** opened in a terminal, or erased from another device, while this page was up */
  const over = at === 'choose' && !!acct?.signedIn && acct.logins !== null && !acct.locked;
  /** the key came some other way while the code was up, such as a yes on the phone */
  const came = at === 'device' && !!acct?.signedIn && acct.logins !== null && !acct.locked && acct.inStep;
  if (at === 'open' || came || (over && acct.inStep)) return end('Your study is open.', `It’s on ${HERE} now. From now on, what changes on one of your devices shows up on the others.`);
  if (at === 'fresh') return end('You’ve started again.', `The locked study is erased. What’s on ${HERE} is saved to your account from now on.`);
  if (at === 'waiting') return end('You’ve started again.', `The locked study is erased. What’s on ${HERE} isn’t saved to your account yet, because Bible CLI couldn’t be reached. It’s tried again every few minutes.`);
  if (over) return end('Nothing is locked any more.', `The study in your account was erased on another device. What’s on ${HERE} stays, and isn’t being saved to your account. You can turn that on in Settings.`);
  if (at === 'device') return frame('Get it from another device', <Joining forKey stop={() => setAt('choose')} joined={() => setAt('open')} />);
  if (at === 'code') return frame('Your recovery code', <WithCode back={() => setAt('choose')} opened={() => setAt('open')} />);
  return frame(
    'Your study is still locked.',
    <>
      <p className="b-soft">{acct ? whyLocked(acct.keyCopy, HERE) : ' '}</p>
      {acct?.others || acct?.recoveryAt || acct?.keyCopy === 'login' ? (
        <div className="b-rows">
          {acct.keyCopy === 'login' ? <Where icon="signIn" title="Log in" says="With a login of this account" act={() => lay({ login: 'back' })} /> : null}
          {acct.others ? <Where icon="phone" title="Get it from another device" says={`Your account is on ${otherDevices(acct.others)}`} act={() => setAt('device')} /> : null}
          {acct.recoveryAt ? <Where icon="key" title="Use your recovery code" says="The one you wrote down" act={() => setAt('code')} /> : null}
        </div>
      ) : acct ? (
        <p>There’s no recovery code for it, and no other device to ask. If a phone or tablet of yours has it, log in there and it can let {HERE} in.</p>
      ) : null}
      <Btn tall onClick={done}>
        Later
      </Btn>
      <p className="b-note b-soft">
        You can go on using the app meanwhile. What you write is kept on {HERE}, and joins the rest once your study is open.{' '}
        <button type="button" className="b-link" onClick={() => setErasing(true)}>
          I can’t get the key
        </button>
      </p>
      {erasing ? (
        <Sure title="Erase the locked study?" yes="Erase and start again" close={() => setErasing(false)} act={async () => setAt((await desk.startAgain()) ? 'fresh' : 'waiting')}>
          Nobody can open it without its key, so it’s erased for good{acct?.others ? ', and your other devices stop until you add them again' : ''}. What’s on {HERE} stays, and is saved to your account from now on.
        </Sure>
      ) : null}
    </>,
  );
}
const Where = ({ icon, title, says: about, act }: { icon: 'phone' | 'key' | 'signIn'; title: string; says: string; act: () => void }) => (
  <button type="button" className="b-row" onClick={act}>
    <Icon name={icon} size={20} />
    <div style={{ flex: 1 }}>
      <h3>{title}</h3>
      <p className="b-soft b-note">{about}</p>
    </div>
    <Icon name="right" size={16} />
  </button>
);

/** What they typed stays where it is when it's wrong: one letter is easier to put right than twenty. */
function WithCode({ back, opened }: { back: () => void; opened: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const whole = text.length === 23;
  return (
    <form
      className="b-stack"
      style={{ gap: 14 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!whole || busy) return;
        setBusy(true);
        setTrouble(null);
        desk.openWithRecovery(text).then(
          (yes) => (yes ? opened() : (setTrouble('That isn’t your recovery code. Check it letter by letter. If you made a newer one, only that one works.'), setBusy(false))),
          (x) => (setTrouble(says(x)), setBusy(false)),
        );
      }}
    >
      <p className="b-soft">Twenty letters and numbers, in fives. It has no 0, 1, O, I or L.</p>
      <input className="b-field b-code" autoFocus value={text} placeholder="K7QFM-2M9XT-…" aria-label="Your recovery code" autoComplete="off" spellCheck={false} data-long="" onChange={(e) => setText(codeAsTyped(e.target.value))} />
      <Trouble says={trouble} />
      <Btn kind="main" tall type="submit" disabled={!whole || busy}>
        {busy ? 'Opening it' : 'Open my study'}
      </Btn>
      <Btn onClick={back}>Back</Btn>
    </form>
  );
}

/** A code to write down that opens your study when every device is gone. It counts once you say you've kept it, so closing this changes nothing. */
export function RecoveryCode({ frame, done }: { frame: Frame; done: () => void }) {
  const [had] = useState(() => desk.account().then((a) => a.recoveryAt));
  const { now: before } = useDesk(() => had, []);
  const { now: code, trouble } = useDesk(() => desk.recoveryCode(), []);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const fives = code?.split('-');
  return frame(
    'Your recovery code',
    <>
      <p className="b-soft">If you lose your devices, log in on a new one and type this. It opens your study. Write it down, or keep it in a password manager.</p>
      <p className="b-showcode" data-long="" aria-label={code ? code.split('').join(' ') : 'Making a code'}>
        {fives ? `${fives.slice(0, 2).join('-')}-\n${fives.slice(2).join('-')}` : ' \n '}
      </p>
      <Trouble says={trouble ?? problem} />
      <div className="b-line">
        <Btn icon={copied ? 'check' : 'copy'} disabled={!code} onClick={() => void navigator.clipboard.writeText(code!).then(() => setCopied(true))}>
          {copied ? 'Copied' : 'Copy'}
        </Btn>
        <Btn
          kind="main"
          disabled={!code || busy}
          onClick={() => {
            setBusy(true);
            setProblem(null);
            desk.keepRecoveryCode().then(done, (e) => (setProblem(says(e)), setBusy(false)));
          }}
        >
          I’ve kept it
        </Btn>
      </div>
      <p className="b-note b-soft">
        {before ? `This takes the place of the one you made on ${new Date(before).toLocaleDateString(undefined, { dateStyle: 'long' })}. ` : ''}We don’t have it, so we can’t show it again or look it up. It only works together with one of your logins.
      </p>
    </>,
  );
}

// ---------------------------------------------------------------- in Settings

const inPanel =
  (close: () => void): Frame =>
  (title, body) => (
    <Panel key={title} says={title} close={close}>
      {body}
    </Panel>
  );
/** One of these pages, over the window. */
export function LoginOver({ at, ways, close, other }: { at: LoginPanel; ways: readonly Way[]; close: () => void; other?: () => void }) {
  const frame = inPanel(close);
  if (at === 'locked') return <Unlock frame={frame} done={close} />;
  if (at === 'recovery') return <RecoveryCode frame={frame} done={close} />;
  return <LogIn why={at} frame={frame} ways={ways} done={close} stop={close} {...(other ? { other } : null)} />;
}

/** The same, wherever it was asked for: it looks up the ways itself. `other` is by a code, from another of your devices. */
export function LogInOver({ at, close, other }: { at: LoginPanel; close: () => void; other: () => void }) {
  const { now: ways, again } = useDesk(() => desk.loginWays().catch(() => []), []);
  if (at === 'locked' || at === 'recovery') return <LoginOver at={at} ways={[]} close={close} />;
  if (ways?.length) return <LoginOver at={at} ways={ways} close={close} {...(at === 'in' || at === 'back' ? { other } : null)} />;
  return inPanel(close)(
    LEAD[at].title,
    ways ? (
      <>
        <Trouble says="Bible CLI can’t be reached just now. What you write is kept here meanwhile." />
        <Btn kind="main" tall onClick={again}>
          Try again
        </Btn>
      </>
    ) : (
      <p>
        <Cursor blink />
      </p>
    ),
  );
}

/** The ways back into your account, and what opens your study once you're there. */
/** `quiet`: why they can't be read is on the page already. */
export function Logins({ acct, open, quiet }: { acct: Acct; open: (at: LoginPanel) => void; quiet: boolean }) {
  const kept = opensByLogin(acct.keyCopy);
  const { now: all, trouble, again } = useDesk(async () => (acct.signedIn ? await desk.logins() : []), [acct.signedIn, acct.logins], ['account']);
  const [ending, setEnding] = useState<Login | null>(null);
  const some = !!all?.length;
  return (
    <>
      <p className="b-soft" style={{ margin: '0 4px 12px' }}>
        {some || acct.logins ? `Any of these opens your ${kept ? 'study' : 'account'} on a new phone or computer.` : `With a login, you can get your study back ${IF_LOST}. You don’t need one to use the app.`}
      </p>
      <Trouble says={quiet ? null : trouble} />
      {some || acct.logins ? (
        <div className="b-rows">
          {all?.map((l) => (
            <div key={l.id} className="b-row">
              <WayMark way={l.way} size={20} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3>{WAY[l.way]}</h3>
                <p className="b-soft b-note">{loginLine(l)}</p>
              </div>
              <Btn small aria-label={`Remove ${WAY[l.way]}. ${loginLine(l)}`} onClick={() => setEnding(l)}>
                Remove
              </Btn>
            </div>
          ))}
          {acct.logins && acct.inStep && acct.keyCopy ? <KeySwitch on={kept} /> : null}
          {acct.logins && acct.inStep && !kept ? (
            <button type="button" className="b-row" onClick={() => open('recovery')}>
              <Icon name="key" size={20} />
              <div style={{ flex: 1 }}>
                <h3>{acct.recoveryAt ? 'Make a new recovery code' : 'Make a recovery code'}</h3>
                <p className="b-soft b-note">{acct.recoveryAt ? `Yours is from ${new Date(acct.recoveryAt).toLocaleDateString(undefined, { dateStyle: 'long' })}` : 'To write down, for when every device is gone. Without one, a login alone can’t open your study.'}</p>
              </div>
              <Icon name="right" size={16} />
            </button>
          ) : null}
        </div>
      ) : null}
      <p className="b-note b-soft" style={{ margin: '10px 16px 0' }}>
        The only thing we ask for is the email address a login comes with.
      </p>
      {ending ? (
        <Sure title={`Remove ${ending.way === 'email' ? 'this address' : ending.way === 'passkey' ? 'this passkey' : WAY[ending.way]}?`} yes="Remove" close={() => setEnding(null)} act={async () => (await desk.removeLogin(ending.id), again())}>
          It stops opening your account.{all?.length === 1 && !acct.others ? ` It’s your only login, so ${IF_LOST}, there’s no way back in.` : ''}
        </Sure>
      ) : null}
    </>
  );
}

/** Whether logging in is all it takes. Turned off, it says what that means first: our copy of the key is gone the moment it's off. */
function KeySwitch({ on }: { on: boolean }) {
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const turnOn = async () => {
    setBusy(true);
    setTrouble(null);
    await desk.openByLogin(true).catch((e) => setTrouble(says(e)));
    setBusy(false);
  };
  return (
    <>
      <SwitchRow title={KEY_SWITCH.title} says={trouble ?? (on ? KEY_SWITCH.on : KEY_SWITCH.off)} on={on} disabled={busy} set={(yes) => (yes ? void turnOn() : setEnding(true))} />
      {ending ? (
        <Sure title={KEY_OFF.title} yes={KEY_OFF.yes} close={() => setEnding(false)} act={() => desk.openByLogin(false)}>
          {KEY_OFF.says}
        </Sure>
      ) : null}
    </>
  );
}

/** For whoever had a login when that opened only the account. Nothing of theirs has changed until they answer, and once it's been on the screen here it doesn't come back: the switch is in Settings. */
export function NowOpens({ clear }: { clear: boolean }) {
  const { now: asked } = useDesk(async () => (await desk.setting('keyAsked')) === true, []);
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  if (asked !== false || over || !acct?.logins || acct.keyCopy !== 'ask' || !acct.inStep || !clear) return null;
  const end = () => {
    setOver(true);
    void desk.keepSetting('keyAsked', true);
  };
  const answer = (yes: boolean) => {
    setBusy(true);
    setTrouble(null);
    desk.openByLogin(yes).then(end, (e) => (setTrouble(says(e)), setBusy(false)));
  };
  return (
    <Over says={NOW_OPENS.title} close={end} width={500}>
      <div className="b-stack" style={{ padding: '26px 28px 24px', gap: 14 }}>
        <h1>{NOW_OPENS.title}</h1>
        {NOW_OPENS.says.map((p) => (
          <p key={p}>{p}</p>
        ))}
        <Trouble says={trouble} />
        <div className="b-stack" style={{ gap: 10, marginTop: 4 }}>
          <Btn tall disabled={busy} onClick={() => answer(true)}>
            {NOW_OPENS.yes}
          </Btn>
          <Btn tall disabled={busy} onClick={() => answer(false)}>
            {NOW_OPENS.no}
          </Btn>
        </div>
        <p className="b-note b-soft">{NOW_OPENS.foot}</p>
      </div>
    </Over>
  );
}

/** After the first note you save here, once ever, when whatever you were writing in has been put away. */
export function OfferLogin({ clear }: { clear: boolean }) {
  const [asked, setAsked] = useState(false);
  const ways = useWays();
  useEffect(() => onNews((n) => void (n.kind === 'offerLogin' && setAsked(true))), []);
  return asked && clear && ways?.length ? <LoginOver at="save" ways={ways} close={() => setAsked(false)} /> : null;
}
