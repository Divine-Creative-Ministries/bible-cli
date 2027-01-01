/** Eight letters and numbers that let something in: another of your devices, or an agent. */
import type { AccessKey, AgentMode, ConnectRequest, LinkRequest } from '@bible-cli/api-schema';
import { ACCESS, among, deviceWords, doesOf, modeOf, MODES, readsOf, tidyCode } from '@bible-cli/study/agentWords';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { HERE } from '~/bible/place';
import { AppIcon, Btn, Cursor, Icon, IconBtn, Mark, Over, Seg, SwitchRow, Trouble, type IconName } from './art';
import { desk, onNews, says, Trouble as Failed, useDesk } from './desk';
import { lay } from './state';

/** Goes on by itself once all eight are in. */
function CodeField({ says: label, trouble, onCode }: { says: string; trouble?: string | undefined; onCode: (code: string) => void }) {
  const [text, setText] = useState('');
  return (
    <>
      <input
        className="b-field b-code"
        data-first=""
        autoFocus
        value={text}
        placeholder="K7QF-2M9X"
        aria-label={label}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => {
          const code = tidyCode(e.target.value);
          setText(code);
          if (code.length === 9 && code !== text) onCode(code);
        }}
      />
      <Trouble says={trouble ?? null} />
    </>
  );
}
export function Panel({ says: label, close, children }: { says: string; close: () => void; children: ReactNode }) {
  return (
    <Over says={label} close={close} width={480}>
      <div className="b-scroll b-stack" style={{ padding: '20px 24px 24px', gap: 14 }}>
        <div className="b-line" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <h2>{label}</h2>
          <IconBtn icon="close" says="Close" onClick={close} />
        </div>
        {children}
      </div>
    </Over>
  );
}
const Fact = ({ icon, children }: { icon: IconName; children: ReactNode }) => (
  <p className="b-line b-note" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
    <Icon name={icon} size={17} />
    <span>{children}</span>
  </p>
);

export function CodeOver({ code: kind, given }: { code: 'device' | 'agent'; given?: string }) {
  // however it goes away: closed, or something else opened over it
  useEffect(() => () => void desk.neverMind(), []);
  const close = () => lay(null);
  return kind === 'device' ? <AddDevice given={given} close={close} /> : <Allow given={given} close={close} />;
}

// -------------------------------------------------------- another of your devices

const ICON = { phone: 'phone', terminal: 'agents', desktop: 'computer' } as const;
type Adding = { at: 'code'; trouble?: string } | { at: 'looking' } | { at: 'ask'; code: string; who: LinkRequest; choices: string[] | null } | { at: 'done'; who: LinkRequest; study: boolean };

function AddDevice({ given, close }: { given?: string | undefined; close: () => void }) {
  const [now, setNow] = useState<Adding>(given ? { at: 'looking' } : { at: 'code' });
  const [study, setStudy] = useState(true);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const look = async (code: string, byLink = false) => {
    setNow({ at: 'looking' });
    try {
      const who = await desk.whoIsAsking(code);
      setStudy(!!who.public_key);
      setNow({ at: 'ask', code, who, choices: byLink ? among(code) : null });
    } catch (e) {
      setNow({ at: 'code', trouble: says(e) });
    }
  };
  useEffect(() => {
    if (given) void look(tidyCode(given), true);
  }, [given]);
  if (now.at === 'done')
    return (
      <Panel says={`${now.who.device_label} is in`} close={() => lay(null)}>
        <p className="b-soft">{now.study ? 'Your study is on its way to it. From now on, what changes on one shows up on the other.' : 'It has your agents now, and what they save shows up there too.'}</p>
        <Btn kind="main" tall onClick={() => lay(null)}>
          Done
        </Btn>
      </Panel>
    );
  if (now.at !== 'ask')
    return (
      <Panel says="Add a device" close={close}>
        {now.at === 'looking' ? (
          <p>
            Looking for it <Cursor blink />
          </p>
        ) : (
          <>
            <p className="b-soft">Get a code on the new one, then enter it here.</p>
            <CodeField says="Code from the other device" trouble={now.trouble} onCode={(c) => void look(c)} />
            <div className="b-stack b-note" style={{ gap: 6 }}>
              <Fact icon="phone">On a phone, a computer or in a browser: choose Log in, then “Use another device instead”.</Fact>
              <Fact icon="agents">In a terminal: type “bible login device”.</Fact>
            </div>
          </>
        )}
      </Panel>
    );
  const { who, code, choices } = now;
  const can = !!who.public_key;
  const device = deviceWords(who.kind, who.device_label);
  const add = async () => {
    setBusy(true);
    setTrouble(null);
    try {
      await desk.letIn(code, who, study);
      setNow({ at: 'done', who, study });
    } catch (e) {
      setTrouble(says(e));
    }
    setBusy(false);
  };
  return (
    <Panel says={`Let ${who.device_label} in?`} close={close}>
      <Fact icon={ICON[device.looks]}>
        {device.on}
        {choices ? '' : `, showing ${code}`}
      </Fact>
      <div className="b-rows">
        <SwitchRow title="Put my study on it" says={can ? 'Highlights, notes, questions, plans, reports and history. Hidden notes and prayers too, because it’s yours.' : 'It needs a newer Bible CLI for that.'} on={study} set={setStudy} disabled={!can || busy} />
      </div>
      <p className="b-note b-soft">
        Only do this for a device of your own that’s in front of you. It gets what your agents save, and it can add or remove agents and devices.
        {study ? ` Your study is locked before it leaves ${HERE}.` : ''}
      </p>
      <Trouble says={trouble} />
      {choices ? (
        <>
          <h3 style={{ textAlign: 'center' }}>Which code is it showing?</h3>
          <div className="b-pickone">
            {choices.map((c) => (
              <button
                key={c}
                type="button"
                disabled={busy}
                onClick={() => {
                  if (c === code) return void add();
                  void desk.neverMind();
                  setNow({ at: 'code', trouble: 'That wasn’t the code on its screen, so nothing was added. If you didn’t start this, you can ignore it.' });
                }}
              >
                {c}
              </button>
            ))}
          </div>
        </>
      ) : (
        <Btn kind="main" tall disabled={busy} onClick={() => void add()}>
          {busy ? 'Letting it in' : 'Let it in'}
        </Btn>
      )}
      <Btn tall disabled={busy} onClick={close}>
        Not now
      </Btn>
    </Panel>
  );
}

/** A square code. Always dark on light: some cameras can't read the other way round. */
const Square = ({ of }: { of: boolean[][] }) => (
  <svg viewBox={`0 0 ${of.length} ${of.length}`} role="img" aria-label="The same code, for a phone’s camera" shapeRendering="crispEdges">
    <path fill="currentColor" d={of.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join('')} />
  </svg>
);

const NO_STUDY = `That device let ${HERE} in without your study. Do it again, with “Put my study on it” turned on.`;
/** This computer is the new one: it shows a code, and a device that's already in types it. `forKey` when it has logged in already, and only wants the key to the study. */
export function Joining({ stop, joined, forKey }: { stop: () => void; joined?: () => void; forKey?: boolean }) {
  const [at, setAt] = useState<{ code: string; square: boolean[][] } | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const done = useRef(joined);
  done.current = joined;
  useEffect(() => {
    let live = true;
    setAt(null);
    setTrouble(null);
    (forKey ? desk.askForKey() : desk.join()).then(
      (a) => live && setAt(a),
      (e) => live && setTrouble(says(e)),
    );
    const quiet = onNews((n) => {
      if (n.kind !== 'asked' || !live) return;
      if (n.how === 'in') {
        if (!forKey) return done.current?.();
        void desk.account().then((a) => live && (a.locked ? setTrouble(NO_STUDY) : done.current?.()));
      } else setTrouble(n.how === 'expired' ? 'That code ran out.' : 'The other device said no, so nothing was changed.');
    });
    return () => {
      live = false;
      quiet();
      void desk.stopJoining();
    };
  }, [turn, forKey]);
  return (
    <div className="b-stack" style={{ gap: 16 }}>
      {trouble ? (
        <>
          <Trouble says={trouble} />
          <div className="b-line">
            <Btn kind="main" onClick={() => setTurn(turn + 1)}>
              Get a new code
            </Btn>
            <Btn onClick={stop}>Cancel</Btn>
          </div>
        </>
      ) : (
        <>
          <p className="b-soft">{forKey ? 'On a device that has your study' : 'On the device you already use'}, open Your devices, choose Add a device, and enter this. On a phone you can point the camera at the square instead. In a terminal, type “bible devices add” and then the code.</p>
          <div className="b-showing">
            <p className="b-showcode" aria-live="polite" aria-label={at ? at.code.split('').join(' ') : 'Getting a code'}>
              {at?.code ?? '        '}
            </p>
            <div className="b-square">{at ? <Square of={at.square} /> : null}</div>
          </div>
          <div className="b-line" style={{ justifyContent: 'space-between' }}>
            <span>
              Waiting for it <Cursor blink />
            </span>
            <Btn onClick={stop}>Cancel</Btn>
          </div>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------- an agent

const AGAIN = 'Go back to the app you’re connecting and start again.';
type Asking = { at: 'code'; trouble?: string } | { at: 'looking' } | { at: 'ask'; req: ConnectRequest } | { at: 'end'; title: string; body: string };
const ENDED: Record<Exclude<ConnectRequest['status'], 'pending'>, Extract<Asking, { at: 'end' }>> = {
  approved: { at: 'end', title: 'Already approved', body: 'Go back to your browser to finish.' },
  finished: { at: 'end', title: 'Already connected', body: 'You’ll find it under Agents.' },
  denied: { at: 'end', title: 'This request was turned down', body: AGAIN },
};
/** Everything's on until it's turned off, the same as on the phone. */
const ALL = Object.fromEntries(ACCESS.map((a) => [a.key, true])) as Record<AccessKey, boolean>;

/**
 * The page the agent opened shows a number, and choosing that number here is the
 * yes: a request somebody else started shows its number on their screen, not yours.
 */
function Allow({ given, close }: { given?: string | undefined; close: () => void }) {
  const [now, setNow] = useState<Asking>(given ? { at: 'looking' } : { at: 'code' });
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const [mode, setMode] = useState<AgentMode>('full');
  const [reads, setReads] = useState(ALL);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const look = async (code: string) => {
    setNow({ at: 'looking' });
    try {
      const req = await desk.asksToConnect(code);
      setNow(req.status === 'pending' ? { at: 'ask', req } : ENDED[req.status]);
    } catch (e) {
      setNow({ at: 'code', trouble: says(e) });
    }
  };
  useEffect(() => {
    if (given) void look(tidyCode(given));
  }, [given]);
  if (now.at === 'end')
    return (
      <Panel says={now.title} close={close}>
        <p className="b-soft">{now.body}</p>
        <Btn kind="main" tall onClick={close}>
          OK
        </Btn>
      </Panel>
    );
  if (now.at !== 'ask')
    return (
      <Panel says="Enter the code" close={close}>
        {now.at === 'looking' ? (
          <p>
            Looking for it <Cursor blink />
          </p>
        ) : (
          <>
            <p className="b-soft">It’s on the Bible CLI page your app opened: eight letters and numbers, with a dash in the middle.</p>
            <CodeField says="Code from the page" trouble={now.trouble} onCode={(c) => void look(c)} />
          </>
        )}
      </Panel>
    );
  const { req } = now;
  const name = req.client_name;
  const answer = async (number: number | null) => {
    setBusy(true);
    setTrouble(null);
    try {
      if (number === null) {
        await desk.decide({ code: req.code, decision: 'deny' });
        setNow({ at: 'end', title: 'Turned away', body: `${name} wasn’t given anything. If you didn’t start this, there’s nothing else you need to do.` });
      } else {
        await desk.decide({ code: req.code, decision: 'approve', number, mode, data_access: reads });
        setNow({ at: 'end', title: `${name} is in`, body: 'Go back to your browser to finish. After that, just ask it about the Bible.' });
      }
    } catch (e) {
      if (e instanceof Failed && e.code === 'wrong_number') setNow({ at: 'end', title: 'That wasn’t the number', body: `To be safe, the request was closed and ${name} wasn’t given anything. ${AGAIN}` });
      else setTrouble(says(e));
    }
    setBusy(false);
  };
  const rows = (of: typeof ACCESS) =>
    of.map((a) => <SwitchRow key={a.key} title={a.label} says={a.says} on={reads[a.key]} set={(on) => setReads({ ...reads, [a.key]: on })} />);
  const does = doesOf(mode, !!acct?.consent);
  return (
    <Panel says={`Let ${name} in?`} close={close}>
      <div className="b-line" style={{ gap: 14 }} aria-hidden="true">
        <AppIcon name={name} size={48} />
        <Cursor blink />
        <Mark width={64} />
      </div>
      <div className="b-stack" style={{ gap: 6 }}>
        {req.started_from ? <Fact icon="computer">Asked from {req.started_from}</Fact> : null}
        <Fact icon="external">{req.loopback ? 'Access goes to a program on that computer' : `Access goes to ${req.redirect_host}`}</Fact>
        {req.client_domain ? <Fact icon="shieldCheck">It proved it’s {req.client_domain}</Fact> : <Fact icon="info">It chose this name itself, so only go on if you started this</Fact>}
      </div>
      <h3>What it can read</h3>
      <div className="b-rows">{rows(readsOf(false))}</div>
      {acct?.consent ? <div className="b-rows">{rows(readsOf(true))}</div> : <Private />}
      <h3>What it can do</h3>
      <Seg says="What it can do" of={MODES} is={mode} pick={setMode} />
      <p className="b-note b-soft">{modeOf(mode).says}</p>
      {does.length ? <div className="b-rows">{rows(does)}</div> : null}
      <h3 style={{ textAlign: 'center', marginTop: 8 }}>To allow it, choose the number on your browser’s page</h3>
      <div className="b-pickone">
        {req.numbers.map((n) => (
          <button key={n} type="button" disabled={busy} aria-label={`${n}. Lets ${name} in, if this is the number on the page`} onClick={() => void answer(n)}>
            {n}
          </button>
        ))}
      </div>
      <Trouble says={trouble} />
      <Btn tall disabled={busy} onClick={() => void answer(null)}>
        I didn’t start this
      </Btn>
    </Panel>
  );
}
/** What an agent can't have until you've agreed to share it. */
export const Private = ({ act }: { act?: () => void }) => (
  <div className="b-rows">
    <div className="b-row">
      <Icon name="lock" size={19} />
      <div style={{ flex: 1 }}>
        <h3>Your study stays private</h3>
        <p className="b-soft b-note">The page you’re on, your notes, highlights, questions, plans and history can’t be read until you agree to it.</p>
        {act ? (
          <button type="button" className="b-link b-note" style={{ marginTop: 5 }} onClick={act}>
            Read about sharing it
          </button>
        ) : null}
      </div>
    </div>
  </div>
);
