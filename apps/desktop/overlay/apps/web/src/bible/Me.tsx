/**
 * Whose study this is: the corner of the sidebar, the top of Settings, your name
 * and picture, and logging out. Somebody who isn't logged in is shown the one
 * thing there is to do about that, and nothing here is in the way of reading.
 */
import { calledBy, initialsOf, keyIsKept } from '@bible-cli/study/loginWords';
import { type ReactNode, useRef, useState } from 'react';
import { HERE, LOG_OUT_CLEARS, THIS } from '~/bible/place';
import { Btn, Cursor, Icon, IconBtn, keys, Mark, Menu, Over, SwitchRow, Trouble } from './art';
import { Joining, Panel } from './Codes';
import { desk, says, useDesk, type Acct, type MyProfile } from './desk';
import { LogInOver } from './Login';
import { go, lay, type MeOverAt, tell, useRoom } from './state';

export interface Me {
  acct: Acct;
  /** there's a login on the account, or another of your devices, so it's more than what this window made for itself */
  known: boolean;
  /** the name you gave, or the address you log in with */
  called: string | null;
  photo: string | null;
}
export function useMe(): Me | null {
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const { now: mine } = useDesk(() => desk.profile(), [], ['profile']);
  if (!acct || !mine) return null;
  // until the account has said, a login shows in what it goes by
  const known = acct.signedIn && (acct.logins === null ? !!acct.name?.includes('@') : acct.logins > 0 || !!acct.others);
  return { acct, known, called: calledBy(mine.name, acct.name), photo: mine.photo };
}
const NO_NAME = 'Your account';

export function Face({ called, photo, size }: { called: string | null; photo: string | null; size: number }) {
  return (
    <span className="b-face" aria-hidden="true" style={{ width: size, height: size, fontSize: size * (initialsOf(called).length > 1 ? 0.36 : 0.44) }}>
      {photo ? <img src={photo} alt="" draggable={false} /> : initialsOf(called) || <Mark width={size * 0.62} ink="currentColor" cursor="currentColor" />}
    </span>
  );
}

/** The foot of the sidebar. `kept` says where your study is, in a few words. */
export function Corner({ kept }: { kept: (a: Acct) => string }) {
  const me = useMe();
  const here = useRoom((s) => s.where.room === 'account');
  const settings = () => go({ room: 'account' });
  if (me?.known) {
    const { acct } = me;
    return (
      <div className="b-nav-foot">
        <Menu
          up
          says={`${me.called ?? NO_NAME}. Your account`}
          face={
            <>
              <Face {...me} size={34} />
              <span>
                <b>{me.called ?? NO_NAME}</b>
                <small data-needs={acct.locked ? '' : undefined}>{acct.locked ? 'Your study is locked' : !acct.inStep ? kept(acct) : !acct.reached ? 'Offline' : acct.others ? `On ${acct.others + 1} devices` : 'Saved'}</small>
              </span>
            </>
          }
          items={[
            acct.locked ? { label: 'Open your study', icon: 'lock', act: () => lay({ login: 'locked' }) } : null,
            { label: 'Your name and picture', icon: 'pen', act: () => lay('profile') },
            { label: 'Add a device', icon: 'phone', act: () => lay({ code: 'device' }) },
            { label: 'Help', icon: 'questions', act: () => void desk.open(HELP) },
            acct.logins === 0 ? { label: 'Add a login', icon: 'key', act: () => lay({ login: 'add' }) } : { label: 'Log out', icon: 'signOut', act: () => lay('logOut') },
          ]}
        />
        <IconBtn icon="settings" says="Settings" keys={keys(',')} aria-current={here ? 'page' : undefined} onClick={settings} />
      </div>
    );
  }
  return (
    <div className="b-nav-foot" data-out="">
      {/* its room is kept while that's looked up, so nothing jumps */}
      <div className="b-out" style={me ? undefined : { visibility: 'hidden' }}>
        <b>{ONE.title}</b>
        <p>{ONE.short}</p>
        <Btn kind="main" onClick={() => lay({ login: 'in' })}>
          Log in
        </Btn>
      </div>
      <button type="button" className="b-me" aria-current={here ? 'page' : undefined} aria-label="Settings" onClick={settings}>
        <Icon name="settings" size={18} />
        <span>
          <b>Settings</b>
          <small>{me ? kept(me.acct) : ' '}</small>
        </span>
      </button>
    </div>
  );
}
const HELP = 'https://biblecli.org/support';
const ONE = {
  title: 'One study, every device',
  short: 'Log in, and your notes and your place go with you.',
  long: 'Log in, and what you write, and the place you stopped, are on your phone, your computers and in the browser. You can read without it.',
};

/** Where there's no sidebar, the way to Settings has your face on it. */
export function MeBtn() {
  const me = useMe();
  if (!me?.known) return <IconBtn icon="settings" says="Settings" className="b-icon web-phone" onClick={() => go({ room: 'account' })} />;
  return (
    <button type="button" className="b-icon web-phone" aria-label={`Settings. ${me.called ?? NO_NAME}`} onClick={() => go({ room: 'account' })}>
      <Face {...me} size={30} />
    </button>
  );
}

/** The top of Settings: who you are, or logging in. */
export function Person({ me }: { me: Me }) {
  if (!me.known)
    return (
      <section>
        <div className="b-card" style={{ padding: 22 }}>
          <h3 style={{ fontSize: 19 }}>{ONE.title}</h3>
          <p style={{ margin: '6px 0 16px' }}>{ONE.long}</p>
          <Btn kind="main" onClick={() => lay({ login: 'in' })}>
            Log in
          </Btn>
        </div>
      </section>
    );
  const { acct, called } = me;
  return (
    <section>
      <div className="b-card b-person">
        <button type="button" className="b-plain" aria-label="Your name and picture" onClick={() => lay('profile')}>
          <Face {...me} size={64} />
        </button>
        <div>
          <h2>{called ?? NO_NAME}</h2>
          <p className="b-soft b-note">{calledBy(null, acct.name) !== called ? calledBy(null, acct.name) : null}</p>
        </div>
        <div className="b-line">
          <Btn small onClick={() => lay('profile')}>
            Edit
          </Btn>
          {acct.logins === 0 ? null : (
            <Btn small onClick={() => lay('logOut')}>
              Log out
            </Btn>
          )}
        </div>
      </div>
    </section>
  );
}

/** Any of these, over the window. */
export const isMeOver = (over: unknown): over is MeOverAt => over === 'profile' || over === 'logOut' || (typeof over === 'object' && over !== null && 'login' in over);
export function MeOver({ at }: { at: MeOverAt }) {
  const close = () => lay(null);
  if (at === 'profile') return <ProfileOver close={close} />;
  if (at === 'logOut') return <LogOutOver close={close} />;
  if (at.login === 'device') return <FromAnother close={close} />;
  return <LogInOver key={at.login} at={at.login} close={close} other={() => lay({ login: 'device' })} />;
}

/** In by a code, from a device that's on the account already. */
function FromAnother({ close }: { close: () => void }) {
  const { now: acct } = useDesk(() => desk.account(), []);
  const [sure, setSure] = useState(false);
  if (!acct) return null;
  // on an account of its own that has something in it, this one says what happens to that first
  if (acct.signedIn && !sure)
    return (
      <Asking title="Use the account from another device?" close={close} yes={() => setSure(true)}>
        Your study here joins the one there. {THIS}’s own account is replaced, so an app that’s connected to it will need connecting again, unless it’s on that account too.
      </Asking>
    );
  return (
    <Panel says="Log in with another device" close={close}>
      <Joining
        stop={close}
        joined={() => {
          close();
          tell(`${THIS} is in, and your study is here`);
        }}
      />
    </Panel>
  );
}
/** Unlike `Sure`, a yes goes on to something in the same place. */
const Asking = ({ title, children, yes, close }: { title: string; children: ReactNode; yes: () => void; close: () => void }) => (
  <Over says={title} close={close} width={420}>
    <div style={{ padding: '24px 26px 22px' }}>
      <h2>{title}</h2>
      <p className="b-soft" style={{ margin: '8px 0 18px' }}>
        {children}
      </p>
      <div className="b-line" style={{ justifyContent: 'flex-end' }}>
        <Btn data-first="" onClick={close}>
          Cancel
        </Btn>
        <Btn kind="main" onClick={yes}>
          Continue
        </Btn>
      </div>
    </div>
  </Over>
);

// ------------------------------------------------------ your name and picture

function ProfileOver({ close }: { close: () => void }) {
  const me = useMe();
  const { now: was } = useDesk(() => desk.profile(), []);
  return me && was ? <ProfileForm me={me} was={was} close={close} /> : null;
}
function ProfileForm({ me, was, close }: { me: Me; was: MyProfile; close: () => void }) {
  const [name, setName] = useState(was.name ?? '');
  const [photo, setPhoto] = useState(was.photo);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const address = calledBy(null, me.acct.name);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setTrouble(null);
    try {
      setPhoto(await smallSquare(f));
    } catch {
      setTrouble('That picture couldn’t be opened. Try a JPEG or a PNG.');
    }
  };
  return (
    <Panel says="Your name and picture" close={close}>
      <form
        className="b-stack"
        style={{ gap: 16 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setTrouble(null);
          desk.keepProfile({ name, photo }).then(close, (x) => (setTrouble(says(x)), setBusy(false)));
        }}
      >
        <div className="b-line" style={{ gap: 16 }}>
          <Face called={name.trim() || address} photo={photo} size={84} />
          <div className="b-line">
            <Btn icon="picture" onClick={() => file.current!.click()}>
              {photo ? 'Change it' : 'Choose a picture'}
            </Btn>
            {photo ? <Btn onClick={() => setPhoto(null)}>Remove it</Btn> : null}
          </div>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => (void pick(e.target.files?.[0]), (e.target.value = ''))} />
        </div>
        <label className="b-stack" style={{ gap: 6 }}>
          <span className="b-note">Your name</span>
          <input className="b-field" value={name} maxLength={60} placeholder={address ?? undefined} autoComplete="name" data-first="" style={{ fontSize: 17, padding: '12px 14px' }} onChange={(e) => setName(e.target.value)} />
        </label>
        <Trouble says={trouble} />
        <Btn kind="main" tall type="submit" disabled={busy}>
          Save
        </Btn>
        <p className="b-note b-soft">Only you see these. They’re kept with your study, so they’re on each of your devices.</p>
      </form>
    </Panel>
  );
}
const SIDE = 256;
/** The middle of a picture, or a little above it in a tall one, where a face usually is. */
async function smallSquare(f: File): Promise<string> {
  const from = await createImageBitmap(f, { imageOrientation: 'from-image' });
  const side = Math.min(from.width, from.height);
  const to = document.createElement('canvas');
  to.width = to.height = SIDE;
  const c = to.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  // one with see-through parts would come out black behind them
  c.fillStyle = '#f3ecdd';
  c.fillRect(0, 0, SIDE, SIDE);
  c.drawImage(from, (from.width - side) / 2, (from.height - side) * 0.38, side, side, 0, 0, SIDE, SIDE);
  from.close();
  return to.toDataURL('image/jpeg', 0.86);
}

// ---------------------------------------------------------------- logging out

function LogOutOver({ close }: { close: () => void }) {
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const [leaves, setLeaves] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  if (!acct) return null;
  /** all of it is in the account, and it could be opened again */
  const byLogin = !!acct.logins && keyIsKept(acct.keyCopy);
  const could = LOG_OUT_CLEARS && acct.inStep && !acct.locked && (byLogin || !!acct.recoveryAt);
  const clears = could && !leaves;
  /** nothing but this one is sure to be able to open what's saved */
  const only = acct.inStep && !acct.locked && !acct.others && !byLogin && !acct.recoveryAt;
  const out = async () => {
    setBusy(true);
    setTrouble(null);
    try {
      await (clears ? desk.leaveNothing() : desk.leave());
      // everything this window remembers was that person's
      if (clears) return location.assign('/');
      close();
      tell('You’re logged out');
    } catch (e) {
      setTrouble(clears ? `${says(e)} You’re still logged in, and nothing was changed. To log out anyway, leave a copy here.` : says(e));
      setBusy(false);
    }
  };
  return (
    <Over says="Log out?" close={close} width={440}>
      <div className="b-stack" style={{ padding: '24px 26px 22px', gap: 14 }}>
        <h2>Log out?</h2>
        <p className="b-soft">
          {clears
            ? `Your study is in your account, and it comes off ${HERE}. ${byLogin ? 'Log in again, and it’s back' : 'To have it back, log in and type your recovery code'}. How long you’ve spent in each book is only kept here, so that goes.`
            : `What you’ve written stays here${acct.inStep ? ', and when you log in again, it’s back in step' : acct.locked ? '' : '. It isn’t being saved to your account'}.`}
        </p>
        {only ? (
          <p className="b-soft">
            You don’t have a recovery code yet, so {HERE} is the only place that can open it.{' '}
            <button type="button" className="b-link" onClick={() => lay({ login: 'recovery' })}>
              Make a recovery code
            </button>
          </p>
        ) : null}
        {could ? (
          <div className="b-rows">
            <SwitchRow title="Leave a copy here" says="When nobody else uses it" on={leaves} set={(on) => (setLeaves(on), setTrouble(null))} />
          </div>
        ) : null}
        <Trouble says={trouble} />
        <div className="b-line" style={{ justifyContent: 'flex-end' }}>
          <Btn data-first="" onClick={close}>
            Cancel
          </Btn>
          <Btn kind="main" disabled={busy} onClick={() => void out()}>
            {busy ? (
              <>
                Logging out <Cursor blink />
              </>
            ) : (
              'Log out'
            )}
          </Btn>
        </div>
      </div>
    </Over>
  );
}
