/** A place to write inside a plan, or to say it instead. */
import type { Note, Plan } from '@bible-cli/api-schema';
import type { Written } from '@bible-cli/study/plans';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Btn, Switch } from './art';
import { desk, says, useDesk } from './desk';
import { canRecord, type Recorded } from './mic';
import { Live, useRecorder } from './Recorder';
import { Recordings, useVoices } from './Spoken';
import { lay, tell } from './state';

/** Long enough to finish a word, short enough that closing the window never costs you one. */
const PAUSE_MS = 700;

interface Page {
  plan: Plan;
  ask: Written;
  /** null is the same on every day */
  day: number | null;
  note: Note | null;
  /** what's there before you've written anything, like names an agent began a list with */
  start?: string;
  label: string;
  placeholder: string;
  rows?: number;
  /** a list of names, say, isn't something to record */
  silent?: boolean;
}
/**
 * A place to write inside a plan. There's no Save: it's kept as you go, as a
 * note of your own in your journal, and it says who can read it while you write.
 * What you said here is above it, and stays when the words go.
 */
export function Writing({ plan, ask, day, note, start = '', label, placeholder, rows = 3, silent }: Page) {
  const { now: usual } = useDesk(() => desk.setting('notesVisible'), []);
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const voices = useVoices(note?.id);
  const [text, setText] = useState(note?.body_md ?? start);
  const [focused, setFocused] = useState(false);
  const [chosen, setChosen] = useState<boolean | null>(null);
  // prayers start hidden for someone who only agreed to wording that said so, whatever the setting
  const visible = chosen ?? note?.agent_visible ?? (ask.type === 'pray' && acct?.prayersHidden ? false : usual !== false);

  // what's on the page and what's kept, for a save that happens after either has moved on
  const now = useRef({ text, visible, plan, ask, day });
  now.current = { text, visible, plan, ask, day };
  const kept = useRef({ id: note?.id ?? null, text: note?.body_md ?? start, visible: note?.agent_visible ?? null });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const line = useRef(Promise.resolve());
  const keep = useCallback((done: boolean) => {
    clearTimeout(timer.current);
    // one at a time, so a second save never starts a second note
    line.current = line.current
      .then(async () => {
        const { text: body, visible: seen, plan: p, ask: a, day: d } = now.current;
        const was = kept.current;
        if (body.trim() === was.text.trim() && (!was.id || was.visible === seen)) return;
        // cleared to start over, maybe: the note goes when you leave it empty
        if (!body.trim() && !done) return;
        const id = await desk.writeForPlan({ id: p.id, pace: p.pace, units: p.units }, a, { id: was.id, day: d, text: body, visible: seen });
        kept.current = { id, text: body.trim(), visible: seen };
      })
      .catch((e) => tell(`That wasn’t kept: ${says(e)}`)); // the next change tries again
  }, []);
  useEffect(() => () => keep(true), [keep]);

  const keepSound = (r: Recorded) => {
    clearTimeout(timer.current);
    const work = line.current.then(async () => {
      const { text: body, visible: seen, plan: p, ask: a, day: d } = now.current;
      const was = kept.current.id;
      const id = (await desk.writeForPlan({ id: p.id, pace: p.pace, units: p.units }, a, { id: was, day: d, text: body, visible: seen, spoken: true }))!;
      kept.current = { id, text: body.trim(), visible: seen };
      try {
        await desk.keepVoice(id, r);
      } catch (e) {
        // no empty note left behind for a recording that isn't there
        if (!was && !body.trim()) {
          await desk.deleteNote(id).catch(() => undefined);
          kept.current = { id: null, text: '', visible: null };
        }
        throw e;
      }
    });
    line.current = work.catch(() => undefined);
    return work;
  };
  const { on: recording, start: record } = useRecorder(keepSound);

  // changed or deleted in the journal, or on another device
  const had = useRef(!!note);
  useEffect(() => {
    if (focused) return;
    if (now.current.text.trim() !== kept.current.text.trim()) return; // yours is on its way
    if (!note && !had.current) return;
    had.current = !!note;
    kept.current = { id: note?.id ?? null, text: note?.body_md ?? '', visible: note?.agent_visible ?? null };
    setText(note?.body_md ?? '');
    setChosen(null);
  }, [note, focused]);

  const speak = silent || recording || !canRecord() ? null : ask.type === 'pray' ? 'Record a prayer' : ask.type === 'question' ? 'Record your answer' : 'Record it';
  // asked for out loud, so that comes first until there's something here
  const first = !!ask.voice && !!speak && !voices.length && !text.trim();
  const button = speak ? (
    <Btn icon="mic" kind={first ? 'main' : undefined} small={!first} style={{ alignSelf: 'flex-start' }} aria-label={`${voices.length ? 'Record more' : speak}. ${ask.text}`} onClick={record}>
      {voices.length ? 'Record more' : speak}
    </Btn>
  ) : null;
  return (
    <div className="b-stack">
      {first ? button : null}
      {recording ? <Live /> : null}
      <Recordings voices={voices} empty={!text.trim()} before={() => (keep(false), line.current)} />
      <textarea
        className="b-field b-grow"
        value={text}
        style={{ minHeight: 20 + rows * 22 }}
        placeholder={first ? 'Or write it' : voices.length ? 'Add to it, if you like…' : placeholder}
        aria-label={label}
        onChange={(e) => {
          setText(e.target.value);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => keep(false), PAUSE_MS);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          keep(true);
        }}
      />
      {first ? null : button}
      {focused || note || text.trim() !== start.trim() ? (
        <div className="b-line b-note b-soft" style={{ minHeight: 28 }}>
          <Switch
            on={visible}
            says="Visible to your agents"
            set={(on) => {
              setChosen(on);
              now.current.visible = on;
              keep(false);
            }}
          />
          <span style={{ flex: 1 }}>{visible ? (voices.length ? 'Your agents can see the words, never the recording' : 'Visible to your agents') : 'Hidden from agents'}</span>
          {note ? (
            <button type="button" className="b-link" aria-label={`${label}, in your journal`} onClick={() => lay({ note: { id: note.id } })}>
              In your journal
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
