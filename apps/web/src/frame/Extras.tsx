/** What a browser brings to the shared pages: reading aloud, what's kept offline, and the credit that's owed. */
import { PACKS, type PackId } from '@bible-cli/scripture/packs';
import { type ReactNode, useEffect, useState } from 'react';
import { Head } from '~/bible/Account';
import { Btn, Cursor, Icon, IconBtn } from '~/bible/art';
import { desk, onNews, says, useDesk } from '~/bible/desk';
import { ListenButton } from '~/bible/Listening';
import { go, lay } from '~/bible/state';
import licenses from '../data/licenses.json';
import { GIVE } from './place.ts';

export const ENGINE = '';
/** Agents run in their own apps here. */
export const Here = (): null => null;
export const EngineCredit = () => (
  <p style={{ marginTop: 8 }}>
    Gifts keep it free for everyone.{' '}
    <a className="b-link" href={GIVE} target="_blank" rel="noopener">
      Support Bible CLI
    </a>
  </p>
);

/** A page in a browser is always the newest. */
export const Updates = (): null => null;

/** At the top of the page: listen to it, and on a phone, search. */
export const PageExtras = () => (
  <>
    <IconBtn icon="search" says="Search" className="b-icon web-phone" onClick={() => lay('go')} />
    <ListenButton />
  </>
);

/** A phone has no sidebar, so the way to the rest of the settings is here. */
export const LooksMore = ({ close }: { close: () => void }) => (
  <button type="button" className="b-row web-phone web-more" onClick={() => (close(), go({ room: 'account' }))}>
    <Icon name="settings" size={20} />
    <h3 style={{ flex: 1 }}>All settings</h3>
    <Icon name="right" size={16} />
  </button>
);

const ALL = Object.keys(PACKS) as PackId[];
const mb = (ids: readonly PackId[]) => Math.ceil(ids.reduce((n, id) => n + PACKS[id].sizeMB, 0));

/** What's on its way, by name. Null when nothing is. */
export function useComing(): ReadonlyMap<PackId, number> {
  const [coming, set] = useState<ReadonlyMap<PackId, number>>(new Map());
  useEffect(
    () =>
      onNews((n) => {
        if (n.kind !== 'pack') return;
        set((was) => {
          const next = new Map(was);
          if (n.done === null) next.delete(n.id);
          else next.set(n.id, n.done);
          return next;
        });
      }),
    [],
  );
  return coming;
}

/** In Settings: everything here, so it opens without a connection. */
export function EngineRows() {
  const { now, again } = useDesk(() => desk.keeping(), []);
  const [getting, setGetting] = useState<{ all: readonly PackId[]; at: number } | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const coming = useComing();
  const missing = now ? ALL.filter((id) => !now.packs.includes(id)) : [];
  const get = async () => {
    setTrouble(null);
    try {
      for (const [at, id] of missing.entries()) {
        setGetting({ all: missing, at });
        await desk.getPack(id);
      }
    } catch (e) {
      setTrouble(says(e));
    }
    setGetting(null);
    again();
  };
  // by how much there is of each, so it moves evenly
  const part = getting ? (mb(getting.all.slice(0, getting.at)) + PACKS[getting.all[getting.at]!].sizeMB * (coming.get(getting.all[getting.at]!) ?? 0)) / mb(getting.all) : 0;
  let side: ReactNode = null;
  if (getting)
    side = (
      <span className="b-ref" role="status">
        {Math.round(part * 100)}%
      </span>
    );
  else if (missing.length)
    side = (
      <Btn small icon="download" onClick={() => void get()}>
        Get it all
      </Btn>
    );
  else if (now) side = <Icon name="check" size={20} />;
  return (
    <section>
      <Head>In this browser</Head>
      <div className="b-rows">
        <div className="b-row">
          <Icon name="download" size={20} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3>Read without a connection</h3>
            <p className="b-soft b-note">
              {!now
                ? ' '
                : now.onlyForNow
                  ? 'This window can’t keep anything, so it needs a connection.'
                  : getting
                    ? `Getting ${PACKS[getting.all[getting.at]!].title}`
                    : missing.length
                      ? `Four Bibles, search, and the Greek and Hebrew. Each part comes when you first open it, or get the other ${mb(missing)} MB now.`
                      : 'Everything is here. Only listening needs a connection.'}
            </p>
            {getting ? (
              <div className="b-meter" style={{ marginTop: 9 }}>
                <i style={{ width: `${part * 100}%` }} />
              </div>
            ) : null}
            {trouble ? (
              <p className="b-error b-note" role="alert">
                {trouble}
              </p>
            ) : null}
          </div>
          {now?.onlyForNow ? null : side}
        </div>
      </div>
    </section>
  );
}

/** Everything it's built with, and on what terms. They ask for that to go wherever the code does. */
export function EngineLicense(_: { close: () => void }) {
  return (
    <>
      {(licenses as ReadonlyArray<{ names: string[]; license: string; text: string }>).map((l) => (
        <details key={l.names[0]} className="web-license">
          <summary>
            <h3>{l.names.join(', ')}</h3>
            <p className="b-note">{l.license}</p>
          </summary>
          <p className="b-note b-soft">{l.text}</p>
        </details>
      ))}
    </>
  );
}

/** Something that was asked for is still coming down. It says so once that has taken a moment. */
export function Getting({ opening }: { opening: boolean }) {
  const coming = useComing();
  const [id, done] = [...coming].sort((a, b) => a[1] - b[1])[0] ?? [];
  const some = id !== undefined;
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!some) return setLong(false);
    const t = setTimeout(() => setLong(true), 350);
    return () => clearTimeout(t);
  }, [some]);
  return (
    <div role="status" className="web-getting" data-opening={opening ? '' : undefined}>
      {id && long ? (
        <div className="b b-night">
          <Cursor blink />
          <span>Getting {PACKS[id].title}</span>
          <b className="b-ref">{Math.round((done ?? 0) * 100)}%</b>
        </div>
      ) : null}
    </div>
  );
}
