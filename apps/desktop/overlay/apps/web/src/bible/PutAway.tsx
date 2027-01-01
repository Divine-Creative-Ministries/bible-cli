/** A study that was on this device before somebody else logged in. It's nobody's to read here, and there's a way to have it if it was yours too. */
import { useState } from 'react';
import { Btn, Icon, many, Sure } from './art';
import { desk, useDesk } from './desk';
import { tell } from './state';

export function PutAway() {
  const { now: all, again } = useDesk(() => desk.studiesAside(), [], ['account']);
  const [bringing, setBringing] = useState<string | null>(null);
  if (!all?.length) return null;
  return (
    <section className="b-rows" style={{ marginTop: 10 }}>
      {all.map((a) => (
        <div key={a.id} className="b-row">
          <Icon name="journal" size={20} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3>{a.name ? `The study of ${a.name}` : 'A study from before'}</h3>
            <p className="b-soft b-note">
              {[a.notes ? many(a.notes, 'note') : '', a.highlights ? many(a.highlights, 'highlight') : ''].filter(Boolean).join(', ')}
              {a.notes || a.highlights ? '. ' : ''}Put away here until {a.name ? 'that account logs in' : 'its account logs in'} again.
            </p>
          </div>
          <Btn small onClick={() => setBringing(a.id)}>
            Bring it along
          </Btn>
        </div>
      ))}
      {bringing ? (
        <Sure title="Bring it along?" yes="Bring it along" kind="main" close={() => setBringing(null)} act={async () => (await desk.bringAlong(bringing), again(), tell('It’s with the rest of your study now'))}>
          Only if it’s yours. Everything in it joins the study that’s open here, and goes to your account and your other devices.
        </Sure>
      ) : null}
    </section>
  );
}
