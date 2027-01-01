/** Sharing something of yours by link: what goes, what stays, and who can open it, said before it's sent. */
import type { SharedKind } from '@bible-cli/api-schema';
import { type ReactNode, useEffect, useState } from 'react';
import { HERE } from '~/bible/place';
import { Btn, Cursor, Icon, IconBtn, type IconName, Over, Sure, Trouble } from './art';
import { canSend, copySoon, sendWhat } from './clip';
import { desk, says, useDesk } from './desk';
import { tell, useRoom } from './state';

const KIND: Record<SharedKind, { is: string; name: string; icon: IconName; /** what the copy leaves out, which copyToShare() sees to */ stays: string }> = {
  note: { is: 'note', name: 'Note', icon: 'note', stays: 'Recordings stay with you, and so does anything you change later.' },
  report: { is: 'report', name: 'Report', icon: 'journal', stays: 'Your highlights and notes on it stay with you.' },
  plan: { is: 'plan', name: 'Plan', icon: 'plans', stays: 'Your place in it, and anything you’ve written, stay with you.' },
  question: { is: 'question', name: 'Question', icon: 'questions', stays: 'If it has an answer, that goes too. Your notes on it stay with you.' },
};

function Stop({ link, close }: { link: string; close: () => void }) {
  return (
    <Sure title="Stop sharing it?" yes="Stop sharing" close={close} act={() => desk.stopSharing(link)}>
      The link stops working for everyone who has it. A copy somebody saved stays theirs.
    </Sure>
  );
}
const Point = ({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) => (
  <li>
    <Icon name={icon} size={20} />
    <div>
      <h3>{title}</h3>
      <p className="b-soft b-note">{children}</p>
    </div>
  </li>
);

/** Another of your devices may have shared something since, or stopped. Without a connection it goes by what's known here. */
export const useAskedForLinks = (): void => useEffect(() => void desk.askForLinks().catch(() => undefined), []);

export function ShareLink({ kind, id, close }: { kind: SharedKind; id: string; close: () => void }) {
  const { is, stays } = KIND[kind];
  const { now: link } = useDesk(() => desk.linkTo(kind, id), [kind, id], ['links']);
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  useAskedForLinks();
  if (link === undefined || !acct) return null;

  const during = async (work: () => Promise<boolean | void>) => {
    setBusy(true);
    setTrouble(null);
    try {
      if ((await work()) !== false) return close();
    } catch (e) {
      setTrouble(says(e));
    }
    setBusy(false);
  };
  const share = () => desk.share(useRoom.getState().translation, kind, id);
  const copy = () => during(async () => (await copySoon(share()), tell('Link copied. Anyone who has it can read this.')));
  const send = () => during(async () => sendWhat({ url: await share() }));
  const title = link ? `You’re sharing this ${is}` : `Share this ${is}`;
  return (
    <Over says={title} close={close} width={460}>
      <div className="b-lend">
        <div className="b-line">
          <h2 style={{ flex: 1 }}>{title}</h2>
          <IconBtn icon="close" says="Close" onClick={close} />
        </div>
        <ul>
          <Point icon="people" title="Anyone with the link can read it">
            It opens in Bible CLI, or on the web for somebody without the app.
          </Point>
          <Point icon="copy" title={link ? 'Share it again to send your changes' : 'They get a copy of it as it is now'}>
            {link ? 'The link stays the same, and whoever has it sees the new copy.' : stays}
          </Point>
          <Point icon="lock" title="The key goes in the link">
            It’s locked before it leaves {HERE}, and whoever opens the link brings the key with them.{acct.signedIn ? '' : ' Sharing makes a private account to hold it, which says nothing about who you are.'}
          </Point>
        </ul>
        <Trouble says={trouble} />
        <div className="b-line b-lend-do">
          {link ? (
            <Btn disabled={busy} onClick={() => setStopping(true)}>
              Stop sharing
            </Btn>
          ) : null}
          {canSend() ? (
            <>
              <Btn disabled={busy} onClick={() => void copy()}>
                Copy link
              </Btn>
              <Btn kind="main" data-first="" icon="share" disabled={busy} onClick={() => void send()}>
                Share the link
              </Btn>
            </>
          ) : (
            <Btn kind="main" data-first="" icon="copy" disabled={busy} onClick={() => void copy()}>
              Copy link
            </Btn>
          )}
        </div>
        {link ? null : <p className="b-soft b-note">You can stop sharing it any time, here or in Settings.</p>}
      </div>
      {stopping && link ? <Stop link={link.id} close={() => setStopping(false)} /> : null}
    </Over>
  );
}

/** What a question about deleting it adds when it's shared, since the link goes with it. */
export function LinkGoesToo({ kind, id }: { kind: SharedKind; id: string }) {
  const { now: link } = useDesk(() => desk.linkTo(kind, id), [kind, id], ['links']);
  useAskedForLinks();
  return link ? <> You’re sharing it by link, and the link stops working.</> : null;
}

const on = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** The way to all of them, in Settings. */
export function LinksRow() {
  const [open, setOpen] = useState(false);
  return (
    <div className="b-rows" style={{ marginTop: 10 }}>
      <button type="button" className="b-row" onClick={() => setOpen(true)}>
        <Icon name="share" size={20} />
        <div style={{ flex: 1 }}>
          <h3>Links you’ve shared</h3>
          <p className="b-soft b-note">See them all, and stop any of them</p>
        </div>
        <Icon name="right" size={16} />
      </button>
      {open ? <Links close={() => setOpen(false)} /> : null}
    </div>
  );
}
function Links({ close }: { close: () => void }) {
  const { now } = useDesk(() => desk.sharedLinks(), [], ['links']);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [stopping, setStopping] = useState<string | null>(null);
  const load = () => {
    setTrouble(null);
    void desk.askForLinks().catch((e) => setTrouble(says(e)));
  };
  useEffect(load, []);
  const all = now?.all;
  return (
    <Over says="Links you’ve shared" close={close} width={560}>
      <div className="b-line" style={{ padding: '18px 18px 10px 24px' }}>
        <h2 style={{ flex: 1 }}>Links you’ve shared</h2>
        <IconBtn icon="close" says="Close" onClick={close} />
      </div>
      <div className="b-scroll b-lent">
        {all?.length ? (
          <>
            <p className="b-soft">Anyone with one of these links can read what’s behind it. Bible CLI can’t.</p>
            <div className="b-rows">
              {all.map(({ id, at, own, url }) => (
                <div key={id} className="b-row">
                  <Icon name={own ? KIND[own.kind].icon : 'share'} size={20} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h3 className="b-clamp">{own?.title || (own ? `A ${own.kind}` : 'Something you shared')}</h3>
                    <p className="b-soft b-note">
                      {own ? `${KIND[own.kind].name} · ` : ''}
                      {on(at)}
                    </p>
                  </div>
                  {url ? <IconBtn icon="copy" says="Copy link" onClick={() => void copySoon(Promise.resolve(url)).then(() => tell('Link copied'), (e) => setTrouble(says(e)))} /> : null}
                  <Btn small aria-label="Stop sharing" onClick={() => setStopping(id)}>
                    Stop
                  </Btn>
                </div>
              ))}
            </div>
          </>
        ) : all && !trouble ? (
          <p className="b-soft">Nothing is shared. Open a note, a report, a plan or a question, and share it. Whoever gets the link can read it, in the app or on the web.</p>
        ) : trouble ? null : (
          <Cursor blink />
        )}
        <Trouble says={trouble} />
        {trouble ? (
          <Btn small onClick={load}>
            Try again
          </Btn>
        ) : null}
      </div>
      {stopping ? <Stop link={stopping} close={() => setStopping(null)} /> : null}
    </Over>
  );
}
