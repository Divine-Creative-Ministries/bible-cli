/** The first minute: open it, say whether you're already here, set up your agents, and start reading. And what someone who was here before hears about once. */
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Here } from '~/bible/Extras';
import { HERE, THIS } from '~/bible/place';
import { Btn, OpeningMark, Over, SwitchRow } from './art';
import { Joining } from './Codes';
import { desk, useDesk } from './desk';
import { LogIn, useWays, type Frame } from './Login';
import { lay, openChapter, startAgain, tell } from './state';

const PLACES: ReadonlyArray<{ name: string; says: string; go: () => void }> = [
  { name: 'John 1', says: 'In the beginning was the Word', go: () => openChapter(43, 1) },
  { name: 'Genesis 1', says: 'In the beginning God created', go: () => openChapter(1, 1) },
  { name: 'Psalm 23', says: 'The LORD is my shepherd', go: () => openChapter(19, 23) },
  { name: 'Mark 1', says: 'The quickest way through Jesus’ life', go: () => openChapter(41, 1) },
];

export function Welcome() {
  const { now: been } = useDesk(async () => (await desk.setting('welcomed')) === true, []);
  const [done, setDone] = useState(false);
  if (been !== false || done) return null;
  return (
    <Steps
      end={() => {
        void desk.keepSetting('welcomed', true);
        setDone(true);
      }}
    />
  );
}

const SAVE = 'Save my study to my account';

/** Someone from before saving was the default hears about it here first. It starts when this is closed, unless the switch is off by then. */
export function NowSaved() {
  const { now: been } = useDesk(async () => (await desk.setting('welcomed')) === true, []);
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const [on, setOn] = useState(true);
  if (!been || acct?.saving !== 'untold') return null;
  const done = () => void desk.saveFromNow(on);
  return (
    <Over says="Your study can go where you go" close={done} width={520}>
      <div className="b-stack" style={{ padding: '26px 28px 24px', gap: 14 }}>
        <h1>Your study can go where you go</h1>
        <p>From now on, the app saves your highlights, notes, recordings, questions, plans, reports and history to a private account. Add your phone or another computer, and it’s all there.</p>
        <p className="b-soft">Everything is locked on {HERE} first, and only your devices have the key. The account has no name or email on it. If you add a login, we keep the key too, so that logging in is all it takes to open your study.</p>
        <div className="b-rows">
          <SwitchRow title={SAVE} on={on} set={setOn} />
        </div>
        <div className="b-line" style={{ justifyContent: 'flex-end' }}>
          <Btn kind="main" data-first="" onClick={done}>
            Done
          </Btn>
        </div>
      </div>
    </Over>
  );
}

const onPage: Frame = (title, body) => (
  <div key={title} className="b-stack" style={{ gap: 14, maxWidth: 440, margin: '0 auto' }}>
    <h1 style={{ fontSize: 34 }}>{title}</h1>
    {body}
  </div>
);
function Steps({ end: leave }: { end: () => void }) {
  const [at, setAt] = useState<'hello' | 'back' | 'join' | 'agents' | 'begin'>('hello');
  const ways = useWays();
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const { now: last } = useDesk(() => desk.lastPlace(), [], ['history', 'places', 'account']);
  const [save, setSave] = useState(true);
  /** there's no account yet, so whether there will be one is asked on the last page, with yes already chosen */
  const asks = !!acct && !acct.signedIn;
  const end = () => {
    if (asks) void desk.saveFromNow(save);
    leave();
  };
  const saves = asks ? (
    <div className="b-rows" style={{ marginTop: 18 }}>
      <SwitchRow title={SAVE} says={`So it’s on every device you add. It’s locked on ${HERE} first.`} on={save} set={setSave} />
    </div>
  ) : null;
  const box = useRef<HTMLDivElement>(null);
  // the window behind can't be reached until this is over
  useLayoutEffect(() => {
    const root = document.getElementById('root');
    if (!root) return;
    root.inert = true;
    return () => void (root.inert = false);
  }, []);
  useEffect(() => void box.current?.focus({ preventScroll: true }), [at]);
  const pages: Record<typeof at, ReactNode> = {
    hello: (
      <div style={{ textAlign: 'center' }}>
        <OpeningMark width={250} />
        <h1 style={{ marginTop: 26 }}>Bible CLI</h1>
        <p style={{ margin: '14px auto 30px', fontSize: 17, maxWidth: 430 }}>
          {acct?.signedIn ? `Your study is already on ${HERE}, from the terminal. It’s the same one here.` : 'Read the Bible, and study it with the AI you already use, side by side.'}
        </p>
        <div className="b-line" style={{ justifyContent: 'center' }}>
          <Btn kind="main" tall style={{ minWidth: 170 }} onClick={() => setAt('agents')}>
            {acct?.signedIn ? 'Go on' : 'Start'}
          </Btn>
          {acct && !acct.signedIn ? (
            <Btn tall onClick={() => setAt(ways?.length ? 'back' : 'join')}>
              Log in
            </Btn>
          ) : null}
        </div>
      </div>
    ),
    back: <LogIn why="in" frame={onPage} ways={ways ?? []} other={() => setAt('join')} stop={() => setAt('hello')} done={() => setAt('agents')} />,
    join: (
      <div>
        <h1 style={{ fontSize: 34, marginBottom: 14 }}>Bring your study here</h1>
        <Joining
          stop={() => setAt('hello')}
          joined={() => {
            tell(`${THIS} is in, and your study is here`);
            setAt('agents');
          }}
        />
      </div>
    ),
    agents: (
      <div>
        <h1 style={{ fontSize: 34, marginBottom: 10 }}>Which AI do you use?</h1>
        <p style={{ marginBottom: 20 }}>It runs here with your own plan, next to the page. It looks up the actual text, Greek and Hebrew included.</p>
        <Here />
        {last ? saves : null}
        <div className="b-line" style={{ marginTop: 24, justifyContent: 'space-between' }}>
          <span className="b-soft b-note">You can change this any time, under Agents.</span>
          <Btn kind="main" tall style={{ minWidth: 130 }} onClick={() => (last ? void startAgain().then(end) : setAt('begin'))}>
            {last ? 'Done' : 'Next'}
          </Btn>
        </div>
      </div>
    ),
    begin: (
      <div>
        <h1 style={{ fontSize: 34, marginBottom: 18 }}>Where would you like to begin?</h1>
        <div className="b-begin">
          {PLACES.map((p) => (
            <button
              key={p.name}
              type="button"
              className="b-card"
              onClick={() => {
                p.go();
                end();
              }}
            >
              <h2>{p.name}</h2>
              <span className="b-soft">{p.says}</span>
            </button>
          ))}
        </div>
        <p style={{ marginTop: 16 }}>
          <button
            type="button"
            className="b-link"
            data-elsewhere=""
            onClick={() => {
              end();
              lay('books');
            }}
          >
            Somewhere else
          </button>
        </p>
        {saves}
      </div>
    ),
  };
  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Welcome to Bible CLI" className="b b-welcome">
      <div className="b-welcome-top" />
      {pages[at]}
    </div>,
    document.body,
  );
}
