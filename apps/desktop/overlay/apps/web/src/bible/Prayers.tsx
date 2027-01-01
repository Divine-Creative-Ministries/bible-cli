/** What you're praying for: the days you prayed it, and how it was answered. It says what you marked, and never asks about the days you didn't. */
import { MAX_PRAYER_ANSWER, type Note } from '@bible-cli/api-schema';
import { dayOf } from '@bible-cli/study/days';
import { noteName, unmarked } from '@bible-cli/study/noteWords';
import { answeredLine, prayedLine, prayedMonths, prayersIn } from '@bible-cli/study/prayerWords';
import { useEffect, useState } from 'react';
import { Btn, Empty, Icon, IconBtn, Over, Sure, Trouble } from './art';
import { desk, says, useDesk } from './desk';
import { useKeptAnyway, useWriting } from './drafts';
import { NoteCard } from './Journal';
import { lay, tell } from './state';

const now = () => dayOf(Date.now());
/** Today, by this computer's clock. A window that's open for days keeps up with it. */
export function useToday(): string {
  const [today, setToday] = useState(now);
  useEffect(() => {
    const look = () => setToday(now());
    const each = setInterval(look, 60_000);
    window.addEventListener('focus', look);
    return () => {
      clearInterval(each);
      window.removeEventListener('focus', look);
    };
  }, []);
  return today;
}

/** Under a prayer. `whole` is on its own page, where the days can be opened. */
export function PrayerFoot({ note, whole }: { note: Note; whole?: boolean }) {
  const today = useToday();
  const [open, setOpen] = useState(false);
  const days = note.prayed ?? [];
  const done = !note.answered_on && days.includes(today);
  // the button says it already when today is the only day
  const line = done && days.length === 1 ? null : prayedLine(days, today);
  const answered = () => lay({ answered: note.id });
  return (
    <div className="b-prayer">
      {note.answered_on ? (
        <button type="button" className="b-plain" title="Change the day, or what happened" onClick={answered}>
          <span className="b-line" style={{ gap: 7 }}>
            <span className="b-came">
              <Icon name="check" size={11} weight={3.2} />
            </span>
            <strong>{answeredLine(note.answered_on, today)}</strong>
          </span>
          {note.answer ? <span className="b-answer">{unmarked(note.answer)}</span> : null}
        </button>
      ) : null}
      {line ? (
        whole && days.length > 1 ? (
          <button type="button" className="b-line b-note b-soft b-plain" style={{ gap: 5 }} aria-expanded={open} onClick={() => setOpen(!open)}>
            {line}
            <span className={open ? 'b-over-turned' : undefined} style={{ display: 'inline-flex' }}>
              <Icon name="down" size={13} />
            </span>
          </button>
        ) : (
          <p className="b-note b-soft">{line}</p>
        )
      ) : null}
      {open && whole
        ? prayedMonths(days, today).map((m) => (
            <p key={m.month} className="b-note">
              {m.month} <span className="b-soft">{m.days.join(', ')}</span>
            </p>
          ))
        : null}
      {note.answered_on ? null : (
        <div className="b-line" style={{ gap: 14 }}>
          <Btn small kind={done ? 'gold' : undefined} icon={done ? 'check' : undefined} title={done ? 'Take today’s mark off' : undefined} onClick={() => void desk.prayed(note.id, now(), !done)}>
            {done ? 'Prayed today' : 'I prayed'}
          </Btn>
          <button type="button" className="b-link" onClick={answered}>
            Mark as answered
          </button>
        </div>
      )}
    </div>
  );
}

export function Prayers() {
  const [past, setPast] = useState(false);
  const { now: all, trouble } = useDesk(() => desk.notes('prayer'), [], ['notes']);
  const { now: acct } = useDesk(() => desk.account(), []);
  if (trouble) return <Trouble says={trouble} />;
  if (!all) return null;
  const { open, answered } = prayersIn(all);
  const write = (
    <Btn kind="main" icon="pen" onClick={() => lay({ note: { type: 'prayer' } })}>
      Write one
    </Btn>
  );
  if (!all.length)
    return (
      <Empty title="No prayers yet" act={write}>
        Write down what you’re praying for. Mark the days you pray, and what happened when it’s answered. {acct?.prayersHidden ? 'Prayers start hidden from agents.' : 'Agents you connect can see your prayers unless you hide them.'}
      </Empty>
    );
  const shown = past ? answered : open;
  const yearOf = (n: Note | undefined) => n?.answered_on?.slice(0, 4);
  // one year needs no heading
  const years = past && yearOf(answered[0]) !== yearOf(answered.at(-1));
  return (
    <>
      <div className="b-line" style={{ marginBottom: 14 }}>
        <button type="button" className="b-chip" aria-pressed={!past} data-on={past ? undefined : ''} onClick={() => setPast(false)}>
          Praying for {open.length}
        </button>
        <button type="button" className="b-chip" aria-pressed={past} data-on={past ? '' : undefined} onClick={() => setPast(true)}>
          Answered {answered.length}
        </button>
      </div>
      <div className="b-stack">
        {shown.map((n, i) => (
          <div key={n.id}>
            {years && yearOf(n) !== yearOf(shown[i - 1]) ? <h3 className="b-section" style={{ marginTop: i ? 14 : 0 }}>{yearOf(n)}</h3> : null}
            <NoteCard note={n} plain>
              <PrayerFoot note={n} />
            </NoteCard>
          </div>
        ))}
      </div>
      {shown.length ? null : past ? <Empty title="None answered yet">When one is, mark it here with the day and what happened.</Empty> : <Empty title="Nothing on your list" act={write} />}
    </>
  );
}

/** A prayer that was answered: the day, and what happened. */
export function AnsweredOver({ id }: { id: string }) {
  const { now: note } = useDesk(() => desk.note(id), [id]);
  const [undoing, setUndoing] = useState(false);
  const [day, setDay] = useState(now);
  const [how, setHow] = useState('');
  const [trouble, setTrouble] = useState<string | null>(null);
  const writing = useWriting();
  useEffect(() => {
    // deleted meanwhile
    if (note === null) lay(null);
    if (!note) return;
    if (note.answered_on) setDay(note.answered_on);
    setHow(note.answer ?? '');
  }, [note]);
  // a field with no day in it, or one still to come, is no day it was answered
  const good = !!day && day <= now();
  /** you've said something that isn't kept yet */
  const some = !!note && good && !!how.trim() && how.trim() !== (note.answer ?? '');
  const mark = async (as: { on: string; how: string } | null) => {
    finished.current = true;
    try {
      await desk.answered(id, as);
      writing.drop();
      lay(null);
      tell(as ? 'Marked as answered' : 'Back on your list');
    } catch (e) {
      finished.current = false;
      setTrouble(says(e));
    }
  };
  const finished = useKeptAnyway(() => {
    if (some) void desk.answered(id, { on: day, how }).then(() => (writing.drop(), tell('Marked as answered', { room: 'journal', tab: 'prayers' })), (e) => tell(says(e)));
  });
  useEffect(() => {
    if (finished.current) return;
    if (some) writing.keep({ kind: 'answered', id, on: day, how });
    else writing.drop();
  }, [some, day, how]);
  // the same as a note: closing it doesn't lose what you wrote
  const shut = () => void (some ? mark({ on: day, how }) : lay(null));
  if (!note) return null;
  return (
    <Over says="Answered" close={shut} width={480}>
      <div className="b-folder">
        <div className="b-line">
          <h2 style={{ flex: 1 }}>{noteName(note) || 'A recorded prayer'}</h2>
          <IconBtn icon="close" says="Close" onClick={shut} />
        </div>
        <label className="b-line">
          <span style={{ flex: 1 }}>When it was answered</span>
          <input type="date" className="b-field b-when" value={day} max={now()} onChange={(e) => setDay(e.target.value)} />
        </label>
        <textarea className="b-field" data-first="" rows={4} value={how} maxLength={MAX_PRAYER_ANSWER} placeholder="What happened? (optional)" aria-label="What happened, optional" onChange={(e) => setHow(e.target.value)} />
        <Trouble says={trouble} />
        <div className="b-line">
          {note.answered_on ? (
            <button type="button" className="b-link" onClick={() => (note.answer ? setUndoing(true) : void mark(null))}>
              I’m still praying for this
            </button>
          ) : null}
          <span style={{ flex: 1 }} />
          <Btn kind="main" disabled={!good} onClick={() => void mark({ on: day, how })}>
            Save
          </Btn>
        </div>
      </div>
      {undoing ? (
        <Sure title="Still praying for this?" yes="Still praying" close={() => setUndoing(false)} act={() => mark(null)}>
          What you wrote about how it was answered goes.
        </Sure>
      ) : null}
    </Over>
  );
}
