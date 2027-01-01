/** Settings: who you are, the devices your study is on, how it looks, what it remembers, and who made it. */
import { ABOUT_NOTES, BUILT_IN } from '@bible-cli/scripture/credits';
import { deviceWords, otherDevices, since } from '@bible-cli/study/agentWords';
import { opensByLogin, whoCanOpen } from '@bible-cli/study/loginWords';
import { staysHere } from '@bible-cli/study/tooLong';
import { type ReactNode, useEffect, useState } from 'react';
import { ENGINE, EngineCredit, EngineLicense, EngineRows, Updates } from '~/bible/Extras';
import { HERE, THIS } from '~/bible/place';
import { setAppearanceMode, setTheme, useTheme } from '~/hooks/useTheme';
import { Btn, Cursor, Icon, IconBtn, Mark, Over, Seg, Sure, SwitchRow, Trouble } from './art';
import { desk, says, Trouble as Failed, useDesk, type Acct } from './desk';
import { Logins, useWays } from './Login';
import { Person, useMe } from './Me';
import { PutAway } from './PutAway';
import { Top } from '~/bible/Room';
import { LinksRow, useAskedForLinks } from './Share';
import { go, lay, type LoginPanel, tell } from './state';

const ICON = { phone: 'phone', terminal: 'agents', desktop: 'computer' } as const;
const KEPT = 'Highlights, notes, questions, plans, reports and history';

export function AccountRoom() {
  const me = useMe();
  const { trouble } = useDesk(() => desk.account(), []);
  const ways = useWays();
  const acct = me?.acct;
  const open = (at: LoginPanel) => lay({ login: at });
  useEffect(() => void desk.refresh().catch(() => undefined), []);
  return (
    <>
      <Top title="Settings" />
      <div className="b-page b-scroll">
        <div className="b-inner">
          <Trouble says={trouble} />
          {me ? <Person me={me} /> : null}
          {acct?.signedIn ? <Devices acct={acct} open={open} /> : null}
          {acct && !acct.signedIn ? <Alone acct={acct} /> : null}
          <PutAway />
          {me?.known ? (
            <section>
              <Head
                beside={
                  ways?.length ? (
                    <Btn small icon="plus" onClick={() => open('add')}>
                      Add a login
                    </Btn>
                  ) : null
                }
              >
                Logins
              </Head>
              <Logins acct={me.acct} open={open} quiet={saysOffline(me.acct)} />
            </section>
          ) : null}
          <Looks />
          <Remembered />
          <EngineRows />
          <About />
        </div>
      </div>
    </>
  );
}
export const Head = ({ children, beside }: { children: ReactNode; beside?: ReactNode }) => (
  <div className="b-section">
    <h2>{children}</h2>
    {beside}
  </div>
);

/** The switch for saving says it when Bible CLI can't be reached, and what that means for what you write. So nothing else on the page has to. */
export const saysOffline = (acct: Acct) => acct.inStep && !acct.reached && !acct.locked;

/** "Save my study to my account": on unless you've turned it off. */
export function SaveRow({ acct }: { acct: Acct }) {
  const [stopping, setStopping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const on = acct.inStep || acct.saving === 'waiting';
  const turn = async (yes: boolean) => {
    if (!yes && acct.inStep) return setStopping(true);
    setBusy(true);
    setTrouble(null);
    await desk.save(yes).catch((e) => setTrouble(says(e)));
    setBusy(false);
  };
  return (
    <>
      <div className="b-rows" style={{ marginTop: 10 }}>
        <SwitchRow
          title="Save my study to my account"
          says={!on ? KEPT : !acct.inStep ? (acct.nothingYet ? 'Starts with the first thing you save' : 'Starts when Bible CLI can be reached') : acct.reached ? 'Saved, and on every device you add' : 'Can’t reach Bible CLI. It catches up when you’re back online.'}
          on={on}
          disabled={busy}
          set={(yes) => void turn(yes)}
        />
      </div>
      {acct.inStep && acct.tooLong.length ? (
        <p className="b-note" role="status" style={{ margin: '10px 16px 0' }}>
          {staysHere(acct.tooLong)}
        </p>
      ) : null}
      <Trouble says={trouble} />
      {stopping ? (
        <Sure title="Stop saving your study?" yes="Stop" close={() => setStopping(false)} act={() => desk.save(false)}>
          This stops on all of your devices, and the locked copy in your account is erased. Each device keeps what it has.
        </Sure>
      ) : null}
    </>
  );
}

/** On no account: this computer has your study to itself. */
const Alone = ({ acct }: { acct: Acct }) => (
  <section>
    <Head
      beside={
        <Btn small icon="plus" onClick={() => lay({ code: 'device' })}>
          Add a device
        </Btn>
      }
    >
      Your study
    </Head>
    <SaveRow acct={acct} />
  </section>
);

function Devices({ acct, open }: { acct: Acct; open: (at: LoginPanel) => void }) {
  const { now: all, trouble, again } = useDesk(() => desk.devices(), [], ['account']);
  const [ending, setEnding] = useState<{ id: string; label: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  return (
    <section>
      <Head
        beside={
          <Btn small icon="plus" onClick={() => lay({ code: 'device' })}>
            Add a device
          </Btn>
        }
      >
        Your devices
      </Head>
      <Trouble says={saysOffline(acct) ? null : trouble} />
      <div className="b-rows">
        {all?.map((d) => (
          <div key={d.device_id} className="b-row">
            <Icon name={ICON[deviceWords(d.kind, d.label).looks]} size={20} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3>{d.label}</h3>
              <p className="b-soft b-note">{d.this_one ? THIS : [deviceWords(d.kind, d.label).is, d.last_seen_at ? since(d.last_seen_at) : ''].filter(Boolean).join(' · ')}</p>
            </div>
            {d.this_one ? null : (
              <Btn small onClick={() => setEnding({ id: d.device_id, label: d.label })}>
                Sign out
              </Btn>
            )}
          </div>
        ))}
        {!all && !trouble ? (
          <div className="b-row">
            <Cursor blink />
          </div>
        ) : null}
      </div>
      {acct.locked ? (
        <div className="b-rows" style={{ marginTop: 10 }}>
          <button type="button" className="b-row" onClick={() => open('locked')}>
            <Icon name="lock" size={20} />
            <div style={{ flex: 1 }}>
              <h3>Your study is locked</h3>
              <p className="b-soft b-note">{THIS} needs its key</p>
            </div>
            <Icon name="right" size={16} />
          </button>
        </div>
      ) : (
        <SaveRow acct={acct} />
      )}
      <LinksRow />
      <p className="b-note b-soft" style={{ margin: '10px 16px 0' }}>
        {whoCanOpen(acct.logins ? acct.keyCopy : null)}
        {acct.logins && opensByLogin(acct.keyCopy) ? '' : acct.logins && acct.recoveryAt ? ' If you lose every one of them, your recovery code still opens it.' : acct.logins || !acct.keyCopy ? ' If you lose every one of them, it takes a login and a recovery code to open it.' : ' If you lose every one of them, nobody can open it. A login fixes that.'} What agents can read is separate, and you choose it under Agents.
      </p>
      <p className="b-note b-soft" style={{ margin: '10px 16px 0' }}>
        {acct.name ? <>This is {acct.name}. </> : null}
        {acct.logins ? null : 'It has no name or email on it. '}
        <button type="button" className="b-link" onClick={() => setLeaving(true)}>
          {acct.onlyWayIn || (acct.logins && acct.owner) ? 'Delete this account' : acct.owner ? 'Leave or delete this account' : 'Leave this account'}
        </button>
      </p>
      {ending ? (
        <Sure title={`Sign out “${ending.label}”?`} yes="Sign out" close={() => setEnding(null)} act={async () => (await desk.signOutDevice(ending.id), again())}>
          It stops getting your study and what your agents save. What’s already on it stays there.
        </Sure>
      ) : null}
      {leaving ? <Leave acct={acct} close={() => setLeaving(false)} /> : null}
    </section>
  );
}
function Leave({ acct, close }: { acct: Acct; close: () => void }) {
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  /** some of it couldn't come down first. Deleting it now would lose that, so it's asked again */
  const [short, setShort] = useState(false);
  const { now: shared } = useDesk(() => desk.sharedLinks(), [], ['links']);
  useAskedForLinks();
  // a device or a login may have gone since this page was opened, and then leaving is another question
  useEffect(() => void desk.refresh().catch(() => undefined), []);
  if (!acct.owner)
    return (
      <Sure title="Leave this account?" yes="Leave" close={close} act={() => desk.leave()}>
        {THIS} stops sharing and won’t get what your agents save. The account and its agents stay.
      </Sure>
    );
  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    setTrouble(null);
    try {
      await work();
      close();
    } catch (e) {
      setTrouble(says(e));
      setShort(e instanceof Failed && e.code === 'not_here_yet');
      setBusy(false);
    }
  };
  const alone = acct.onlyWayIn;
  /** getting off it is at the top of the page, under Log out */
  const only = alone || !!acct.logins;
  const title = only ? 'Delete your account?' : 'Leave it, or delete it?';
  // locked, the study in the account isn't here, and only what was written on this computer stays
  const stays = acct.locked ? `what you’ve written on ${HERE} stays. The study saved in the account is still locked, so it isn’t here yet.` : `your notes, highlights and the rest stay on ${HERE}.`;
  const everything = `Every agent is signed out, ${shared?.any ? 'links you’ve shared stop working, ' : ''}and everything Bible CLI keeps for you is erased${acct.logins ? ', logins included' : ''}.`;
  const links = shared?.any ? ' Links you’ve shared keep working until you delete it.' : '';
  return (
    <Over says={title} close={close} width={460}>
      <div style={{ padding: '24px 26px 22px' }}>
        <h2>{title}</h2>
        <p className="b-soft" style={{ margin: '8px 0 18px' }}>
          {alone || (only && !acct.others)
            ? `${everything} ${stays[0]!.toUpperCase()}${stays.slice(1)}`
            : only
              ? `It’s on ${otherDevices(acct.others)} too, and every one of them is signed out. ${everything} What’s on each device stays there.`
              : `This account is on ${otherDevices(acct.others)} too. Leaving takes only ${HERE} off it.${links} Deleting signs out every device. ${everything} Either way, what’s on each device stays there.`}
        </p>
        <Trouble says={trouble} />
        <div className="b-line" style={{ justifyContent: 'flex-end', marginTop: trouble ? 16 : 0 }}>
          <Btn data-first="" onClick={close}>
            Cancel
          </Btn>
          {only ? null : (
            <Btn disabled={busy} onClick={() => void act(() => desk.leave())}>
              Leave it
            </Btn>
          )}
          <Btn kind="danger" disabled={busy} onClick={() => void act(() => desk.deleteAccount(short))}>
            {short ? 'Delete anyway' : 'Delete the account'}
          </Btn>
        </div>
      </div>
    </Over>
  );
}

const LIGHTS = [
  { value: 'system', label: 'Same as my device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;
function Looks() {
  const { appearanceMode } = useTheme();
  return (
    <section>
      <Head>Light</Head>
      <Seg
        says="Light"
        of={LIGHTS}
        is={appearanceMode}
        pick={(m) => {
          setTheme(m);
          setAppearanceMode(m);
        }}
      />
      <p className="b-note b-soft" style={{ margin: '10px 4px 0' }}>
        The size and spacing of the text are at the top of the Bible.
      </p>
    </section>
  );
}

function Remembered() {
  const { now: paused, again } = useDesk(async () => (await desk.setting('pauseHistory')) === true, []);
  const [clearing, setClearing] = useState(false);
  return (
    <section>
      <Head>Reading history</Head>
      <div className="b-rows">
        <SwitchRow title="Pause reading history" says="Chapters you read, and the time you spend in each book, aren’t kept while it’s paused." on={!!paused} set={(on) => void desk.keepSetting('pauseHistory', on).then(again)} />
        <button type="button" className="b-row" onClick={() => setClearing(true)}>
          <h3 style={{ color: 'var(--b-danger)' }}>Clear reading history</h3>
        </button>
      </div>
      {clearing ? (
        <Sure title="Clear your reading history?" yes="Clear" close={() => setClearing(false)} act={async () => (await desk.clearHistory(), tell('Reading history cleared'))}>
          The chapters you’ve read and the time you’ve spent in each book are erased, on every device that’s in step. Your notes, highlights and plans stay.
        </Sure>
      ) : null}
    </section>
  );
}

function About() {
  const [credits, setCredits] = useState(false);
  const { now: version } = useDesk(() => desk.version(), []);
  return (
    <section>
      <Head>About</Head>
      <div className="b-card" style={{ padding: 22 }}>
        <Mark width={92} />
        <h2 style={{ marginTop: 12 }}>Bible CLI</h2>
        <p className="b-ref b-soft">{version ? `${[version, ENGINE].filter(Boolean).join(' · ')}` : ' '}</p>
        <p style={{ marginTop: 8 }}>A free, offline Bible with Greek and Hebrew behind every word, made by Divine Creative Ministries. Every text in it is public domain or openly licensed.</p>
        <EngineCredit />
        <div className="b-line" style={{ marginTop: 16 }}>
          <Btn onClick={() => setCredits(true)}>Sources & licenses</Btn>
          <Btn onClick={() => void desk.open('https://biblecli.org')}>biblecli.org</Btn>
        </div>
      </div>
      <Updates />
      {credits ? <Credits close={() => setCredits(false)} /> : null}
    </section>
  );
}
/** Attribution comes from the data itself: every pack carries its sources table. What's part of the app has its own list. */
function Credits({ close }: { close: () => void }) {
  const { now: all, trouble } = useDesk(() => desk.sources(), []);
  return (
    <Over says="Sources & licenses" close={close} width={620}>
      <div className="b-line" style={{ padding: '18px 18px 10px 24px', justifyContent: 'space-between' }}>
        <h2>Sources & licenses</h2>
        <IconBtn icon="close" says="Close" onClick={close} />
      </div>
      <div className="b-scroll" style={{ padding: '0 24px 24px' }}>
        <Trouble says={trouble} />
        <div className="b-rows">
          {(all ? [...all, ...BUILT_IN] : []).map((s) => (
            <div key={s.source_id} style={{ padding: '13px 16px' }}>
              <h3>{s.title}</h3>
              <p className="b-note">{s.license}</p>
              <p className="b-note b-soft">{s.attribution}</p>
              <button type="button" className="b-link b-note" onClick={() => void desk.open(s.url)}>
                {s.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
              </button>
            </div>
          ))}
          <div style={{ padding: '13px 16px' }}>
            <h3>Study notes & dictionary</h3>
            {ABOUT_NOTES.map((words) => (
              <p key={words} className="b-note b-soft">
                {words}
              </p>
            ))}
          </div>
          <div style={{ padding: '13px 16px' }}>
            <h3>Typefaces & icons</h3>
            <p className="b-note b-soft">Compass Sans, Plot Mono and the icons were drawn for Bible CLI by Divine Creative Ministries. Literata, Figtree and Noto Serif Hebrew are under the SIL Open Font License 1.1.</p>
          </div>
          <EngineLicense close={close} />
        </div>
      </div>
    </Over>
  );
}
