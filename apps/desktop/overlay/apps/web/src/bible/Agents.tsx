/** The AI you already use: the ones on this computer, the apps that connect from elsewhere, and what each may see and save. */
import { type ActivityEvent, type ConnectedAgent, didWhat, type PendingItem, type StepIcon } from '@bible-cli/api-schema';
import { type ACCESS, doesOf, KIND, modeOf, MODES, readsOf, since } from '@bible-cli/study/agentWords';
import { CONSENT_CHANGED, CONSENT_FOOT, CONSENT_LEAD, CONSENT_TEXT_VERSION, CONSENT_NO, CONSENT_YES, consentPoints } from '@bible-cli/study/consent';
import { providerById, providerNamed, PROVIDERS, type Provider, type Step } from '@bible-cli/study/providers';
import { useEffect, useState } from 'react';
import { Here } from '~/bible/Extras';
import { AGENTS_RUN_HERE, HERE } from '~/bible/place';
import { AppIcon, Btn, Cursor, Empty, Icon, many, Md, Over, Seg, Sure, SwitchRow, Trouble } from './art';
import { useAsk } from '~/bible/ask';
import { Changed } from './Changes';
import { Private } from './Codes';
import { desk, says, useDesk } from './desk';
import { Drawn, DrawnWidget } from './Report';
import { Top } from '~/bible/Room';
import { go, lay, tell, useRoom } from './state';

export function AgentsRoom() {
  const where = useRoom((s) => s.where);
  if (where.room !== 'agents') return null;
  if (where.connect !== undefined) return <Connect key={where.connect} to={providerById(where.connect)} />;
  return where.id ? <One key={where.id} id={where.id} /> : <All />;
}
const useAgents = () => useDesk(async () => ((await desk.account()).signedIn ? desk.agents() : []), [], ['account', 'research', 'notes', 'questions', 'plans', 'widgets']);

function All() {
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const { now: agents, trouble } = useAgents();
  const { now: visible, again } = useDesk(async () => (await desk.setting('notesVisible')) !== false, []);
  const [starting, setStarting] = useState<string | boolean>(false);
  const ask = useAsk();
  const own = agents?.find((a) => a.id === acct?.ownAgents);
  const others = agents?.filter((a) => a !== own) ?? [];
  return (
    <>
      <Top title="Agents">
        <Btn kind="main" small icon="plus" onClick={() => go({ room: 'agents', connect: '' })}>
          Connect an app
        </Btn>
      </Top>
      <div className="b-page b-scroll">
        <div className="b-inner">
          <Waiting />
          <h1 style={{ marginTop: 8 }}>Study with the AI you already use</h1>
          <p style={{ marginTop: 10, fontSize: 16 }}>It looks up the actual text, Greek and Hebrew included, and saves what it finds back here with its name on it. If you agree, it sees the passage you’re on too.</p>

          {AGENTS_RUN_HERE ? (
            <>
              <div className="b-section">
                <h2>On {HERE}</h2>
                <Btn small onClick={() => void ask({ fresh: true })}>
                  Ask something
                </Btn>
              </div>
              <Here />
              {own ? (
                <div className="b-rows" style={{ marginTop: 12 }}>
                  <Connected agent={own} here />
                </div>
              ) : null}
              {acct && !acct.signedIn ? (
                <div className="b-card" style={{ marginTop: 12 }}>
                  <h3>Let them save what they find</h3>
                  <p className="b-soft b-note" style={{ margin: '4px 0 12px' }}>For now they can look things up, and nothing else. Saving makes a private account for {HERE}, with no name and no email on it. Nothing you’ve written is shared unless you say so.</p>
                  <Btn
                    kind="main"
                    small
                    disabled={starting === true}
                    onClick={() => {
                      setStarting(true);
                      desk.start().then(
                        () => setStarting(false),
                        (e) => setStarting(says(e)),
                      );
                    }}
                  >
                    Let them save
                  </Btn>
                  <Trouble says={typeof starting === 'string' ? starting : null} />
                </div>
              ) : null}
            </>
          ) : null}

          <div className="b-section">
            <h2>{AGENTS_RUN_HERE ? 'In other apps' : 'Connected apps'}</h2>
          </div>
          <Trouble says={trouble} />
          {others.length ? (
            <div className="b-rows">
              {others.map((a) => (
                <Connected key={a.id} agent={a} />
              ))}
            </div>
          ) : (
            <button type="button" className="b-card b-line" style={{ width: '100%', gap: 14 }} onClick={() => go({ room: 'agents', connect: '' })}>
              <span className="b-line" style={{ gap: 0 }}>
                {PROVIDERS.slice(0, 4).map((p, i) => (
                  <span key={p.id} style={{ marginLeft: i ? -9 : 0 }}>
                    <AppIcon name={p.name} size={36} />
                  </span>
                ))}
              </span>
              <span style={{ flex: '1 1 260px' }}>Claude, ChatGPT and others can use the same Bible, and save to the same journal, on the web and on your phone.</span>
              <Icon name="right" size={16} />
            </button>
          )}

          {acct?.signedIn ? (
            <>
              <div className="b-section">
                <h2>What they can see</h2>
              </div>
              <div className="b-rows">
                <Sharing granted={!!acct.consent} mine={!!acct.owner} changed={acct.newWording} />
                <SwitchRow
                  title={visible ? 'New notes start visible' : 'New notes start hidden'}
                  says={acct.prayersHidden ? 'Prayers start hidden. You can change any note.' : visible === false ? 'You can change any note.' : 'Prayers too. You can hide any note.'}
                  on={visible ?? true}
                  set={(on) => void desk.keepSetting('notesVisible', on).then(again)}
                />
                {acct.keepReports === null ? null : (
                  <SwitchRow
                    title="Keep every report"
                    says="A report an agent makes in a chat goes into your Journal by itself. Off, it’s kept only when you ask."
                    on={acct.keepReports}
                    set={(on) => void desk.keepReports(on).catch((e) => tell(says(e)))}
                  />
                )}
              </div>
              <Changed />
              <Did agents={agents ?? []} />
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}

function Connected({ agent: a, here }: { agent: ConnectedAgent; here?: boolean }) {
  return (
    <button type="button" className="b-row" onClick={() => go({ room: 'agents', id: a.id })}>
      {here ? <Icon name="shieldCheck" size={20} /> : <AppIcon name={a.name} />}
      <div style={{ flex: 1, minWidth: 0 }}>
        <h3>{here ? 'What they can see and save' : a.name}</h3>
        <p className="b-soft b-note">
          {modeOf(a.mode).label} · {a.last_used_at ? `used ${since(a.last_used_at)}` : 'not used yet'}
        </p>
      </div>
      {a.pending ? <span className="b-count">{a.pending}</span> : null}
      <Icon name="right" size={16} />
    </button>
  );
}

function Sharing({ granted, mine, changed }: { granted: boolean; mine: boolean; changed: boolean }) {
  const [taking, setTaking] = useState(false);
  return (
    <div className="b-row">
      <Icon name={granted ? 'shieldCheck' : 'shieldOff'} size={20} />
      <div style={{ flex: 1 }}>
        <h3>{granted ? 'Agents may read my study' : 'Agents can’t read my study'}</h3>
        <p className="b-soft b-note">{changed ? 'What you agreed to has changed' : granted ? 'The ones you connect, and only what’s switched on for each' : 'Notes, highlights, questions, plans and history stay here'}</p>
      </div>
      {mine && changed ? (
        <Btn small onClick={() => lay('consent')}>
          Read what’s new
        </Btn>
      ) : null}
      {mine ? (
        <Btn small onClick={() => (granted ? setTaking(true) : lay('consent'))}>
          {granted ? 'Withdraw' : 'Read about it'}
        </Btn>
      ) : (
        <span className="b-soft b-note" style={{ maxWidth: 170 }}>
          Decided on the device that opened this account
        </span>
      )}
      {taking ? (
        <Sure title="Withdraw consent?" yes="Withdraw" close={() => setTaking(false)} act={() => desk.consent(false)}>
          Agents will no longer be able to read your notes or study data, and the copy Bible CLI keeps for them is erased. They stay connected until you disconnect them.
        </Sure>
      ) : null}
    </div>
  );
}
/**
 * The words are the same everywhere, the two answers weigh the same, and neither
 * is chosen for you. Someone who agreed before the wording changed is asked about
 * the new one, and "Not now" leaves what they agreed to as it was.
 */
export function ConsentOver() {
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const changed = !!acct?.newWording;
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const answer = async (yes: boolean) => {
    setBusy(true);
    try {
      if ((yes || !changed) && (await desk.consent(yes))) tell('The study that was here is put away until its account logs in again', { room: 'account' });
      lay(null);
    } catch (e) {
      setTrouble(says(e));
      setBusy(false);
    }
  };
  return (
    <Over says="Your study and AI agents" close={() => lay(null)} width={600}>
      <div className="b-scroll" style={{ padding: '26px 30px 8px' }}>
        <h1>Your study and AI agents</h1>
        <p style={{ marginTop: 10 }}>{changed ? CONSENT_CHANGED : CONSENT_LEAD}</p>
        {consentPoints('Agents, under What they can see', changed ? (acct.agreedTo ?? 'an earlier one') : null).map((p) => (
          <div key={p.key} style={{ marginTop: 16 }}>
            <h3>
              {p.title}
              {p.fresh ? <span className="b-count b-fresh">New</span> : null}
            </h3>
            <p>{p.says}</p>
          </div>
        ))}
        <p className="b-note b-soft" style={{ marginTop: 18 }}>
          {CONSENT_FOOT}
        </p>
      </div>
      <div className="b-stack" style={{ padding: '16px 30px 24px', borderTop: '1px solid var(--b-line)' }}>
        <Trouble says={trouble} />
        <Btn kind="main" tall disabled={busy || !acct} onClick={() => void answer(true)}>
          {CONSENT_YES}
        </Btn>
        <Btn kind="main" tall disabled={busy || !acct} onClick={() => void answer(false)}>
          {CONSENT_NO}
        </Btn>
      </div>
    </Over>
  );
}

/** Asked once for each new wording, of whoever agreed to the one before and has agents it's about. After that it's under What they can see. */
export function AskAgain({ clear }: { clear: boolean }) {
  const { now: ask } = useDesk(
    async () => {
      const acct = await desk.account();
      if (!acct.signedIn || !acct.owner || !acct.newWording || (await desk.setting('wordingAsked')) === CONSENT_TEXT_VERSION) return false;
      return (await desk.agents()).length > 0;
    },
    [],
    ['account'],
  );
  useEffect(() => {
    if (!ask || !clear) return;
    const t = setTimeout(() => void desk.keepSetting('wordingAsked', CONSENT_TEXT_VERSION).then(() => lay('consent')), 1500);
    return () => clearTimeout(t);
  }, [ask, clear]);
  return null;
}

// --------------------------------------------- saves and changes waiting for a yes

function Waiting() {
  const { now: items, again } = useDesk(async () => ((await desk.account()).signedIn ? desk.pending() : []), [], ['account', 'research', 'notes', 'questions', 'plans', 'widgets', 'edits']);
  const [trouble, setTrouble] = useState<string | null>(null);
  // an agent somewhere else may be asking while you look
  useEffect(() => {
    const t = setInterval(again, 20_000);
    return () => clearInterval(t);
  }, [again]);
  if (!items?.length) return <Trouble says={trouble} />;
  return (
    <section style={{ marginBottom: 28 }}>
      <div className="b-section">
        <h2>{many(items.length, items.every((i) => i.kind === 'edit') ? 'change' : items.some((i) => i.kind === 'edit') ? 'thing' : 'save')} waiting for your OK</h2>
      </div>
      <Trouble says={trouble} />
      <div className="b-stack">
        {items.map((it) => (
          <Item
            key={it.id}
            it={it}
            decide={async (yes) => {
              setTrouble(null);
              await desk.act(it.id, yes ? 'approve' : 'reject').catch((e) => setTrouble(says(e)));
              again();
            }}
          />
        ))}
      </div>
    </section>
  );
}
function Item({ it, decide }: { it: PendingItem; decide: (yes: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const { now: passages } = useDesk(async () => (it.blocks ? desk.passagesFor(it.blocks) : null), [it.id]);
  const translation = useRoom((s) => s.translation);
  const { now: face } = useDesk(async () => (it.widget ? desk.widgetFace(translation, it.widget) : null), [it.id, translation]);
  const long = (it.body?.length ?? 0) > 420;
  const choose = async (yes: boolean) => {
    setBusy(true);
    await decide(yes);
    setBusy(false);
  };
  return (
    <article className="b-card">
      <div className="b-line" style={{ gap: 11 }}>
        <AppIcon name={it.agent_name} />
        <div>
          <h3>{it.agent_name}</h3>
          <p className="b-note b-soft">
            {it.blocks ? 'Report' : KIND[it.kind]} · {since(it.created_at)}
            {it.reason === 'daily_limit' ? ' · over today’s limit' : ''}
          </p>
        </div>
      </div>
      {/* something saved without a title is titled with its own first words */}
      {it.blocks || (it.kind !== 'edit' && it.body?.startsWith(it.title.replace(/…$/, ''))) ? null : (
        <h3 style={{ marginTop: 14, fontSize: 18 }}>{it.title}</h3>
      )}
      {/* a change has its verses in its name */}
      {it.refs.length && !it.blocks && it.kind !== 'edit' ? (
        <p className="b-ref b-soft" style={{ marginTop: 6 }}>
          {it.refs.join(' · ')}
        </p>
      ) : null}
      {it.folder ? (
        <p className="b-line b-note b-soft" style={{ gap: 6, marginTop: 6 }}>
          <Icon name="folder" size={15} /> Goes in {it.folder}
        </p>
      ) : null}
      {face ? (
        <div style={{ marginTop: 14 }}>
          <DrawnWidget face={face} />
        </div>
      ) : null}
      {it.blocks ? (
        passages && (
          <div style={{ marginTop: 14 }}>
            <Drawn card report={{ title: it.title, anchors: [], refs: it.refs, tags: [], sources: [], blocks: it.blocks, summary: null }} passages={passages} />
          </div>
        )
      ) : it.body ? (
        <div className={it.kind === 'edit' ? 'b-would' : undefined} style={{ marginTop: 10 }}>
          <Md text={long && !open ? `${it.body.slice(0, 420).trimEnd()}…` : it.body} />
          {long ? (
            <button type="button" className="b-link" style={{ marginTop: 6 }} onClick={() => setOpen(!open)}>
              {open ? 'Show less' : 'Read all of it'}
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="b-line" style={{ marginTop: 16 }}>
        <Btn kind="main" icon="check" disabled={busy} onClick={() => void choose(true)}>
          {it.kind === 'edit' ? 'Do it' : 'Keep it'}
        </Btn>
        <Btn disabled={busy} onClick={() => void choose(false)}>
          Turn down
        </Btn>
      </div>
    </article>
  );
}

// ------------------------------------------------------------- what they've done

function Did({ agents, only }: { agents: readonly ConnectedAgent[]; only?: string }) {
  const { now: all, trouble } = useDesk(() => desk.activity(), [], ['account', 'research', 'notes', 'questions', 'plans', 'widgets']);
  const [more, setMore] = useState(false);
  const mine = (all ?? []).filter((e) => !only || e.agent_id === only);
  return (
    <>
      <div className="b-section">
        <h2>{only ? 'What it did' : 'What they did'}</h2>
      </div>
      <Trouble says={trouble} />
      {all && !mine.length ? (
        <p className="b-soft" style={{ padding: '0 4px' }}>
          Nothing yet. Every command an agent runs is listed here.
        </p>
      ) : null}
      {mine.length ? (
        <div className="b-rows">
          {mine.slice(0, more ? 200 : 12).map((e) => (
            <Did1 key={e.seq} e={e} by={only ? null : (agents.find((a) => a.id === e.agent_id)?.name ?? 'An agent')} />
          ))}
          {mine.length > 12 && !more ? (
            <button type="button" className="b-row" onClick={() => setMore(true)}>
              Show more
            </button>
          ) : null}
        </div>
      ) : null}
      <p className="b-note b-soft" style={{ margin: '10px 4px 0' }}>
        The list keeps the command, never what was asked or answered.
      </p>
    </>
  );
}
function Did1({ e, by }: { e: ActivityEvent; by: string | null }) {
  const { says: what, icon, more, stopped } = didWhat(e);
  return (
    <div className="b-row" style={{ minHeight: 44, paddingBlock: 8 }}>
      <Icon name={icon satisfies StepIcon} size={18} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <span>{what}</span>
        {by || more ? <span className={`b-note ${stopped ? 'b-error' : 'b-soft'}`}> {[by, more].filter(Boolean).join(' · ')}</span> : null}
      </div>
      <span className="b-ref b-soft">{e.tool}</span>
      <span className="b-note b-soft" style={{ minWidth: 74, textAlign: 'right' }}>
        {since(e.ts)}
      </span>
    </div>
  );
}

// ------------------------------------------------------------------- one of them

function One({ id }: { id: string }) {
  const { now: agents, trouble, again } = useAgents();
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const [wrong, setWrong] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const a = agents?.find((x) => x.id === id);
  const home = () => go({ room: 'agents' });
  if (!a)
    return (
      <>
        <Top title="Agents" />
        <Trouble says={trouble} />
        {agents ? <Empty title="It isn’t connected any more" act={<Btn onClick={home}>All agents</Btn>} /> : null}
      </>
    );
  const patch = (p: Parameters<typeof desk.patchAgent>[1]) => {
    setWrong(null);
    void desk.patchAgent(id, p).then(again, (e) => (setWrong(says(e)), again()));
  };
  const rows = (of: typeof ACCESS) =>
    of.map((x) => <SwitchRow key={x.key} title={x.label} says={x.says} on={a.data_access[x.key]} set={(on) => patch({ data_access: { [x.key]: on } })} />);
  const does = doesOf(a.mode, !!acct?.consent);
  return (
    <>
      <Top title="Agents" />
      <div className="b-page b-scroll">
        <div className="b-inner">
          <div className="b-line" style={{ gap: 16, margin: '8px 0 6px' }}>
            <AppIcon name={a.name} size={60} />
            <div>
              <h1>{a.name}</h1>
              <p className="b-soft">
                {a.domain ? `${a.domain} · ` : ''}Connected {new Date(a.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {a.last_used_at ? `used ${since(a.last_used_at)}` : 'not used yet'}
              </p>
            </div>
          </div>
          <Trouble says={wrong} />
          <div className="b-section">
            <h2>What it can do</h2>
          </div>
          <Seg says="What it can do" of={MODES} is={a.mode} pick={(mode) => patch({ mode })} />
          <p className="b-soft b-note" style={{ margin: '9px 4px 0' }}>
            {modeOf(a.mode).says}
            {a.mode === 'full' && a.daily_limit ? ` After ${a.daily_limit} in a day, the rest wait for you.` : ''}
          </p>
          {does.length ? <div className="b-rows" style={{ marginTop: 14 }}>{rows(does)}</div> : null}
          <div className="b-section">
            <h2>What it can read</h2>
          </div>
          <div className="b-rows" style={{ marginBottom: 10 }}>
            {rows(readsOf(false))}
          </div>
          {acct?.consent ? <div className="b-rows">{rows(readsOf(true))}</div> : <Private {...(acct?.owner ? { act: () => lay('consent') } : null)} />}
          <Changed only={id} />
          <Did agents={agents!} only={id} />
          <Btn kind="danger" style={{ marginTop: 28 }} onClick={() => setEnding(true)}>
            Disconnect
          </Btn>
        </div>
      </div>
      {ending ? (
        <Sure title={`Disconnect ${a.name}?`} yes="Disconnect" close={() => setEnding(false)} act={async () => (await desk.disconnectAgent(id), home())}>
          It’s signed out right away and can’t read or save anything. What it already saved stays in your journal.
        </Sure>
      ) : null}
    </>
  );
}

// ----------------------------------------------------------------- one more of them

function Connect({ to }: { to: Provider | null }) {
  const { now: address } = useDesk(() => desk.connectAddress(), []);
  const { now: agents } = useAgents();
  const has = (p: Provider) => agents?.find((a) => providerNamed(a.name)?.id === p.id);
  if (!to)
    return (
      <>
        <Top title="Connect an app" />
        <div className="b-page b-scroll">
          <div className="b-inner">
            <p style={{ marginTop: 8 }}>Pick the one you use. It gets the Bible’s tools, and only the parts of your study you allow.</p>
            <div className="b-apps" style={{ marginTop: 16 }}>
              {PROVIDERS.map((p) => (
                <button key={p.id} type="button" className="b-card" title={p.line} onClick={() => go({ room: 'agents', connect: p.id })}>
                  <AppIcon name={p.name} size={52} />
                  <b>{p.name}</b>
                  {has(p) ? (
                    <span className="b-tick" title="Connected">
                      <Icon name="check" size={13} weight={3} />
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
            <div className="b-section">
              <h2>Something else</h2>
            </div>
            <div className="b-rows">
              <button type="button" className="b-row" onClick={() => lay({ code: 'agent' })}>
                <Icon name="keypad" size={20} />
                <div style={{ flex: 1 }}>
                  <h3>Enter a code</h3>
                  <p className="b-soft b-note">When a page is showing you one</p>
                </div>
                <Icon name="right" size={16} />
              </button>
              <button type="button" className="b-row" onClick={() => address && void navigator.clipboard.writeText(address).then(() => tell('Address copied'))}>
                <Icon name="copy" size={20} />
                <div style={{ flex: 1 }}>
                  <h3>Copy the address</h3>
                  <p className="b-soft b-note">For any app that takes a remote MCP server with OAuth</p>
                </div>
              </button>
            </div>
            <p className="b-note b-soft" style={{ margin: '14px 4px 0' }}>
              Names and icons belong to their owners. None of them made or endorse Bible CLI.
            </p>
          </div>
        </div>
      </>
    );
  const on = has(to);
  return (
    <>
      <Top title="Connect an app" />
      <div className="b-page b-scroll">
        <div className="b-inner">
          <div className="b-line" style={{ gap: 16, margin: '8px 0 20px' }}>
            <AppIcon name={to.name} size={60} />
            <h1>{on ? `${to.name} is connected` : `Connect ${to.name}`}</h1>
          </div>
          {on ? (
            <>
              <p>Ask it anything about the passage you’re on. What it runs and saves shows up under Agents.</p>
              <div className="b-line" style={{ marginTop: 16 }}>
                <Btn kind="main" onClick={() => go({ room: 'agents', id: on.id })}>
                  Choose what it can read
                </Btn>
                <Btn onClick={() => go({ room: 'agents' })}>Done</Btn>
              </div>
            </>
          ) : address ? (
            <>
              <ol className="b-steps">
                {to.steps(address).map((s) => (
                  <Step1 key={s.text} s={s} />
                ))}
              </ol>
              <div className="b-line" style={{ marginTop: 18, justifyContent: 'space-between' }}>
                <span className="b-soft">
                  Waiting for {to.name} <Cursor blink />
                </span>
                <Btn icon="keypad" onClick={() => lay({ code: 'agent' })}>
                  Enter the code from the page
                </Btn>
              </div>
              {to.note ? (
                <p className="b-note b-soft" style={{ marginTop: 20 }}>
                  {to.note}
                </p>
              ) : null}
              <p className="b-note b-soft" style={{ marginTop: 10 }}>
                Connecting makes a private account for {HERE}, if it isn’t on one. It has no name and no email. Nothing you’ve written is shared unless you say so.
              </p>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}
function Step1({ s: { text, copy, open } }: { s: Step }) {
  const [copied, setCopied] = useState(false);
  return (
    <li>
      <p>{text}</p>
      {copy ? (
        <div className="b-line" style={{ marginTop: 8 }}>
          <code className="b-codeline">{copy.value}</code>
          <Btn small icon={copied ? 'check' : 'copy'} onClick={() => void navigator.clipboard.writeText(copy.value).then(() => setCopied(true))}>
            {copied ? 'Copied' : copy.label}
          </Btn>
        </div>
      ) : null}
      {open ? (
        <Btn small kind="main" icon="external" style={{ marginTop: 8 }} onClick={() => void desk.open(open.url)}>
          {open.label}
        </Btn>
      ) : null}
    </li>
  );
}
