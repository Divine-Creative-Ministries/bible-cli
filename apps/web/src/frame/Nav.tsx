/** Getting around: a sidebar where there's room for one, and tabs along the bottom on a phone. */
import { Btn, Icon, keys, Mark, type IconName } from '~/bible/art';
import { desk, useDesk, type Acct } from '~/bible/desk';
import { Small } from '~/bible/Listening';
import { Corner } from '~/bible/Me';
import { go, lay, useRoom, type Where } from '~/bible/state';
import { GIVE } from './place.ts';

export const ROOMS: ReadonlyArray<{ to: Where; label: string; icon: IconName }> = [
  { to: { room: 'bible' }, label: 'Bible', icon: 'bible' },
  { to: { room: 'journal' }, label: 'Journal', icon: 'journal' },
  { to: { room: 'questions' }, label: 'Questions', icon: 'questions' },
  { to: { room: 'plans' }, label: 'Plans', icon: 'plans' },
  { to: { room: 'agents' }, label: 'Agents', icon: 'agents' },
];

/** Agents answer in their own apps here, so there are no talks to list. */
export const useTalks = (): readonly { id: string; title: string }[] => [];
export const useOpenTalk = (): ((t: { id: string }) => void) => () => undefined;

const useHere = () => {
  const { room } = useRoom((s) => s.where);
  return (to: Where) => room === to.room || (room === 'report' && to.room === 'journal') || (room === 'browse' && to.room === 'bible');
};
/** what agents saved that waits for your OK */
const useWaiting = () => useDesk(async () => ((await desk.account()).signedIn ? (await desk.pending()).length : 0), [], ['account', 'research', 'notes', 'questions', 'plans', 'widgets']).now;

export function Nav() {
  const here = useHere();
  const waiting = useWaiting();
  return (
    <nav className="b b-night b-nav web-side" aria-label="Bible CLI">
      <div className="b-brand">
        <Mark width={42} />
        Bible CLI
      </div>
      <div className="b-nav-main">
        <Btn icon="search" className="b-btn web-find" title={keys('K')} onClick={() => lay('go')}>
          Search
          <span className="b-keys" aria-hidden="true">
            {keys('K')}
          </span>
        </Btn>
        {ROOMS.map((r) => (
          <button key={r.label} type="button" className="b-nav-item" aria-current={here(r.to) ? 'page' : undefined} onClick={() => go(r.to)}>
            <Icon name={r.icon} size={18} />
            {r.label}
            {r.to.room === 'agents' && waiting ? (
              <span className="b-count" aria-label={`${waiting} waiting for your OK`}>
                {waiting}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <span className="b-space" style={{ flex: 1 }} />
      <Small />
      <div className="b-nav-main" style={{ paddingBottom: 8 }}>
        <a className="b-nav-item" href={GIVE} target="_blank" rel="noopener">
          <Icon name="heart" size={18} />
          Support Bible CLI
        </a>
      </div>
      <Foot />
    </nav>
  );
}

/** Whose study this is, and where it's kept. */
function Foot() {
  const { now: here } = useDesk(() => desk.keeping(), []);
  // nobody else has the key, so what's saved can't be opened again either
  const goes = (a: Acct) => here?.onlyForNow && !a.logins && !a.others;
  return <Corner kept={(a) => (goes(a) ? 'Gone when you close this' : a.inStep && !a.reached ? 'Offline. It catches up' : 'Your study is only here')} />;
}

/** The same five along the bottom, the way the phone app has them. */
export function Tabs() {
  const here = useHere();
  const waiting = useWaiting();
  return (
    <nav className="b web-tabs" aria-label="Bible CLI">
      {ROOMS.map((r) => (
        <button key={r.label} type="button" aria-current={here(r.to) ? 'page' : undefined} onClick={() => go(r.to)}>
          <span>
            <Icon name={r.icon} size={22} />
            {r.to.room === 'agents' && waiting ? <i aria-label={`${waiting} waiting for your OK`} /> : null}
          </span>
          {r.label}
        </button>
      ))}
    </nav>
  );
}
