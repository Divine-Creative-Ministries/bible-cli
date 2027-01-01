/** The first time somebody's here: what this is, in a card over the page, so what they came to read is already there behind it. */
import { useEffect, useState } from 'react';
import { Btn, OpeningMark, SwitchRow } from '~/bible/art';
import { desk, useDesk } from '~/bible/desk';
import { lay } from '~/bible/state';

export function Hello({ clear }: { clear: boolean }) {
  const { now: been } = useDesk(async () => (await desk.setting('welcomed')) === true, []);
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const { now: kept } = useDesk(() => desk.keeping(), []);
  const [save, setSave] = useState(true);
  const [done, setDone] = useState(false);
  // logging in from the corner answers everything here
  const known = !!acct?.signedIn && !!acct.logins;
  useEffect(() => {
    if (known && been === false) void desk.keepSetting('welcomed', true);
  }, [known, been]);
  if (been !== false || done || known || !acct || !kept || !clear) return null;
  /** the switch is an answer whichever way they go on. Nothing is sent before there's something to keep, or a login */
  const end = () => {
    setDone(true);
    void desk.keepSetting('welcomed', true);
    if (!acct.signedIn) void desk.saveFromNow(save);
  };
  return (
    <section className="b web-hello" aria-label="Welcome to Bible CLI">
      <OpeningMark width={112} />
      <h2>Welcome to Bible CLI</h2>
      <p>Read the Bible, hear it, and study it from its own words. It’s free, and you don’t need an account.</p>
      <div className="b-rows">
        <SwitchRow title="Save my study" says="Kept for you once you highlight or write something. It’s locked in this browser first." on={save} set={setSave} />
      </div>
      {kept.onlyForNow ? <p className="b-soft b-note web-hello-now">This looks like a private window. What you write here goes when you close it, unless you log in.</p> : null}
      <div className="web-hello-foot">
        <Btn kind="main" tall onClick={() => end()}>
          Start reading
        </Btn>
        <button
          type="button"
          className="b-link"
          onClick={() => {
            end();
            lay({ login: 'in' });
          }}
        >
          Log in
        </button>
      </div>
    </section>
  );
}
