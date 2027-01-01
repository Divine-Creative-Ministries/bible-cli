/** The sidebar: the rooms of your study, your talks, and which devices it's on. */
import type { EnvironmentThreadShell } from '@t3tools/client-runtime/state/shell';
import { scopeThreadRef } from '@t3tools/client-runtime/environment';
import { isThreadWorking } from '@t3tools/client-runtime/state/thread-inbox';
import type { ThreadId } from '@t3tools/contracts';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useShownThreadRouteTarget } from '~/hooks/useShownThreadRouteTarget';
import { useThreadActions } from '~/hooks/useThreadActions';
import { useVisibleThreadShells } from '~/state/entities';
import { usePrimaryEnvironmentId } from '~/state/environments';
import { threadEnvironment } from '~/state/threads';
import { useOrchestrationCommand } from '~/state/use-orchestration-command';
import { buildThreadRouteParams } from '~/threadRoutes';
import { ago, Btn, Cursor, Icon, IconBtn, keys, Mark, Menu, Sure, type IconName } from './art';
import { useAsk } from './ask';
import { desk, useDesk, type Acct } from './desk';
import { Small } from './Listening';
import { Corner } from './Me';
import { Newer } from './Newer';
import { go, lay, tell, useRoom, type Where } from './state';
import { useAgentNames } from './Talk';

const ROOMS: ReadonlyArray<{ to: Where; label: string; icon: IconName }> = [
  { to: { room: 'bible' }, label: 'Bible', icon: 'bible' },
  { to: { room: 'journal' }, label: 'Journal', icon: 'journal' },
  { to: { room: 'questions' }, label: 'Questions', icon: 'questions' },
  { to: { room: 'plans' }, label: 'Plans', icon: 'plans' },
  { to: { room: 'agents' }, label: 'Agents', icon: 'agents' },
];

/** The talks a person has, the newest first. What an agent hands to a helper isn't one. */
export function useTalks(): readonly EnvironmentThreadShell[] {
  // somebody else's, whose study is put away here
  const { now: away } = useDesk(() => desk.talksPutAway(), [], ['account', 'questions']);
  return useVisibleThreadShells()
    .filter((t) => away && !away.includes(t.id) && t.lineage.relationshipToParent !== 'subagent' && !t.workflowRun && !t.delegatedFrom && t.latestUserMessageAt)
    .toSorted((a, b) => (b.latestUserMessageAt! > a.latestUserMessageAt! ? 1 : -1));
}
/** Puts them in the list a terminal on this computer goes by, so they can be gone on with there. */
export function useTellTalks(): void {
  const talks = useTalks();
  const names = useAgentNames(usePrimaryEnvironmentId());
  const list = JSON.stringify(talks.map((t) => ({ id: t.id, title: t.title, agent: names(t.modelSelection.instanceId, ''), at: Date.parse(t.latestUserMessageAt!) })));
  useEffect(() => {
    const t = setTimeout(() => void desk.keepTalks(JSON.parse(list)).catch(() => undefined), 600);
    return () => clearTimeout(t);
  }, [list]);
}
export function useOpenTalk(): (t: Pick<EnvironmentThreadShell, 'environmentId' | 'id'>) => void {
  const navigate = useNavigate();
  return (t) => void navigate({ to: '/$environmentId/$threadId', params: buildThreadRouteParams(scopeThreadRef(t.environmentId, t.id)) });
}

export function Nav() {
  const where = useRoom((s) => s.where);
  const ask = useAsk();
  const { now: waiting } = useDesk(async () => ((await desk.account()).signedIn ? (await desk.pending()).length : 0), [], ['account', 'research', 'notes', 'questions', 'plans', 'widgets']);
  return (
    <div className="b b-night b-nav">
      <div className="b-nav-top" />
      <div className="b-brand">
        <Mark width={42} />
        Bible CLI
      </div>
      <div className="b-nav-main">
        <div className="b-line" style={{ flexWrap: 'nowrap', padding: '0 2px 10px' }}>
          <Btn kind="gold" icon="message" style={{ flex: 1 }} title={`Ask an agent something new (${keys('N')})`} onClick={() => void ask({ fresh: true })}>
            Ask
          </Btn>
          <IconBtn icon="search" says="Go to a passage, a note or a talk" keys={keys('K')} onClick={() => lay('go')} style={{ background: 'var(--b-fill)', width: 34, height: 34 }} />
        </div>
        {ROOMS.map((r, i) => {
          const here = where.room === r.to.room || (where.room === 'report' && r.to.room === 'journal') || (where.room === 'browse' && r.to.room === 'bible');
          return (
            <button key={r.label} type="button" className="b-nav-item" aria-current={here ? 'page' : undefined} onClick={() => go(r.to)}>
              <Icon name={r.icon} size={18} />
              {r.label}
              {r.to.room === 'agents' && waiting ? (
                <span className="b-count" aria-label={`${waiting} waiting for your OK`}>
                  {waiting}
                </span>
              ) : (
                <span className="b-keys" aria-hidden="true">
                  {keys(String(i + 1))}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <Talks />
      <Small />
      <Newer />
      <Corner kept={kept} />
    </div>
  );
}

function Talks() {
  const talks = useTalks();
  const { shownTarget } = useShownThreadRouteTarget();
  const open = useOpenTalk();
  const names = useAgentNames(usePrimaryEnvironmentId());
  const { deleteThread } = useThreadActions();
  const navigate = useNavigate();
  const rename = useOrchestrationCommand(threadEnvironment.updateMetadata, { reportFailure: false });
  const [naming, setNaming] = useState<ThreadId | null>(null);
  const [ending, setEnding] = useState<EnvironmentThreadShell | null>(null);
  const [most, setMost] = useState(40);
  if (!talks.length) return <div className="b-talks" />;
  const shown = (t: EnvironmentThreadShell) => shownTarget?.kind === 'server' && shownTarget.threadRef.threadId === t.id;
  const named = async (t: EnvironmentThreadShell, title: string) => {
    setNaming(null);
    if (!title.trim() || title.trim() === t.title) return;
    const r = await rename({ environmentId: t.environmentId, input: { threadId: t.id, title: title.trim() } });
    if (r._tag === 'Failure') tell('That name wasn’t kept. Try again.');
  };
  return (
    <>
      <div className="b-talks-head">Talks</div>
      <div className="b-talks b-scroll">
        {talks.slice(0, most).map((t) => {
          const needs = t.hasPendingApprovals || t.hasPendingUserInput || t.pendingSubagentRequest != null;
          if (naming === t.id)
            return (
              <input
                key={t.id}
                className="b-field"
                autoFocus
                aria-label="Name of this talk"
                defaultValue={t.title}
                onFocus={(e) => e.target.select()}
                onBlur={(e) => void named(t, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') setNaming(null);
                }}
              />
            );
          return (
            <div key={t.id} className="b-talk-row">
              <button type="button" className="b-talk" aria-current={shown(t) ? 'page' : undefined} onClick={() => open(t)}>
                <b>{t.title}</b>
                <small data-needs={needs ? '' : undefined}>
                  {names(t.modelSelection.instanceId)} · {needs ? 'waiting for you' : isThreadWorking(t) ? 'working' : ago(Date.parse(t.latestUserMessageAt!))}
                  {isThreadWorking(t) ? <Cursor blink /> : null}
                </small>
              </button>
              <Menu
                says={`More about ${t.title}`}
                items={[
                  { label: 'Rename', icon: 'pen', act: () => setNaming(t.id) },
                  { label: 'Delete', icon: 'trash', danger: true, act: () => setEnding(t) },
                ]}
              />
            </div>
          );
        })}
        {talks.length > most ? (
          <button type="button" className="b-talk b-soft" onClick={() => setMost(most + 100)}>
            Older talks
          </button>
        ) : null}
      </div>
      {ending ? (
        <Sure
          title="Delete this talk?"
          yes="Delete"
          close={() => setEnding(null)}
          act={async () => {
            // put away first, or the engine opens the next one in its place
            if (shown(ending)) await navigate({ to: '/' });
            const r = await deleteThread(scopeThreadRef(ending.environmentId, ending.id));
            if (r._tag === 'Failure') throw new Error('It couldn’t be deleted. Try again in a moment.');
            await desk.forgetTalk(ending.id);
          }}
        >
          {ending.title}. Answers you kept and reports you saved stay in your study.
        </Sure>
      ) : null}
    </>
  );
}

const kept = (a: Acct): string => (a.saving === 'waiting' && !a.inStep ? 'Saves once it’s connected' : a.inStep && !a.reached ? 'Offline. It catches up' : 'Your study is only here');
