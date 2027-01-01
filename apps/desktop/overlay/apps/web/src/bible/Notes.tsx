/** Writing: a note, a question, or an answer of your own. */
import { MAX_FOLDER_NAME, NOTE_TYPES, type Anchor, type NoteType, type Source } from '@bible-cli/api-schema';
import { passageName } from '@bible-cli/scripture/names';
import { CAN_COME_BACK } from '@bible-cli/study/edits';
import { didToNote, inWords, NOTE_LABEL } from '@bible-cli/study/noteWords';
import { parseTags } from '@bible-cli/study/questions';
import { TOO_LONG, tooLongToSend } from '@bible-cli/study/tooLong';
import { withWords } from '@bible-cli/study/voices';
import type { NoteFrom } from '@bible-cli/study/shelf';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { AppIcon, Btn, Icon, IconBtn, keys, Made, Over, Sure, Switch, Trouble } from './art';
import { desk, says, useDesk } from './desk';
import { useKeptAnyway, useWriting } from './drafts';
import { useFolders } from './Folders';
import { canRecord, finishRecording, type Recorded, taking } from './mic';
import { PrayerFoot } from './Prayers';
import { Live, useRecorder } from './Recorder';
import { RichNote } from './Rich';
import { LinkGoesToo, ShareLink } from './Share';
import { Recordings, useVoices } from './Spoken';
import { go, lay, pickAll, spans, tell, useRoom } from './state';

/** The passages something is about. They can be taken off, and more typed in. */
function Tags({ of, set, says: label, typed, setTyped }: { of: Anchor[]; set: (a: Anchor[]) => void; says: string; typed: string; setTyped: (t: string) => void }) {
  return (
    <div className="b-line b-tags">
      {of.map((a, i) => (
        <button key={`${a.start}-${a.end}`} type="button" className="b-chip" aria-label={`Remove ${passageName(a.start, a.end)}`} onClick={() => set(of.filter((_, j) => j !== i))}>
          {passageName(a.start, a.end)} <Icon name="close" size={12} />
        </button>
      ))}
      <input
        className="b-bare b-ref"
        value={typed}
        placeholder={of.length ? 'Another passage' : 'A passage, if it has one: John 15:5'}
        aria-label={label}
        spellCheck={false}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ',') return;
          const { anchors, bad } = parseTags(typed);
          if (bad.length || !anchors.length) return;
          e.preventDefault();
          set(together(of, anchors));
          setTyped('');
        }}
      />
    </div>
  );
}
const together = (a: Anchor[], more: Anchor[]) => [...a, ...more.filter((m) => !a.some((x) => x.start === m.start && x.end === m.end))];
/** What was typed, as passages. Throws with the part it couldn't read. */
function withTyped(anchors: Anchor[], typed: string): Anchor[] {
  if (!typed.trim()) return anchors;
  const { anchors: more, bad } = parseTags(typed);
  if (bad.length) throw new Error(`Couldn’t read “${bad.join('”, “')}” as a passage.`);
  return together(anchors, more);
}
/** The same, when there's nobody left to ask what they meant: what can't be read as a passage isn't one. */
function withReadable(anchors: Anchor[], typed: string): Anchor[] {
  return together(anchors, parseTags(typed).anchors);
}
const submits = (save: () => void) => (e: KeyboardEvent) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    save();
  }
};

/** not an id any folder has */
const NEW = 'new';
export function NoteOver({ id, start, end, type: kind, folder: into, question, body: first = '', report, quote: sentences, share }: { id?: string; start?: number; end?: number; type?: NoteType; /** the one a new note starts in */ folder?: string; question?: string; body?: string; report?: string; quote?: string; /** it was just saved so it could be shared */ share?: boolean }) {
  const translation = useRoom((s) => s.translation);
  const [anchors, setAnchors] = useState<Anchor[]>(start ? [{ start, end: end ?? start }] : []);
  const [typed, setTyped] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState(first);
  const [type, setType] = useState<NoteType>(kind ?? (report ? 'observation' : 'journal'));
  const [saved, setSaved] = useState<{ type: NoteType; folder: string | null; visible: boolean; source: Source; question: string | null; about: { id: string; quote: string | null } | null } | null>(null);
  const folders = useFolders();
  const [folder, setFolder] = useState<string | null>(into ?? null);
  /** the name of one that isn't there yet. It's made when the note is saved */
  const [naming, setNaming] = useState<string | null>(null);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [sharing, setSharing] = useState(!!share);
  const [saving, setSaving] = useState(false);
  const [theirs, setTheirs] = useState(false);
  const { now: usual } = useDesk(() => desk.setting('notesVisible'), []);
  const { now: acct } = useDesk(() => desk.account(), []);
  const voices = useVoices(id);
  const dirty = useRef(!!first);
  // prayers start hidden for someone who only agreed to wording that said so, until they've said otherwise
  const prayer = !!acct?.prayersHidden && chosen === null && type === 'prayer' && saved?.type !== 'prayer';
  const visible = chosen ?? (prayer ? false : (saved?.visible ?? usual !== false));
  const { now: stored, again } = useDesk(async () => (id ? desk.note(id) : null), [id], ['notes']);
  /** the words in it when it was last looked at, and when an agent had last changed them */
  const base = useRef('');
  const seen = useRef<number | undefined>(undefined);
  /** how it was when you opened it, or last kept it: what you leave alone stays however it is by then */
  const from = useRef<NoteFrom | null>(null);
  const sending = useRef('');
  /** changed after you'd started writing in it: by this agent, or with no name, by you in another window or on another device */
  const [meanwhile, setMeanwhile] = useState<{ by: string | null } | null>(null);
  useEffect(() => {
    if (!stored) return;
    // the words of a recording can still come in from your phone. They go under what you've written meanwhile
    const more = stored.body_md.startsWith(base.current) ? stored.body_md.slice(base.current.length) : '';
    const other = !more && stored.body_md !== base.current && ![from.current?.body_md, sending.current].includes(stored.body_md.trim());
    base.current = stored.body_md;
    const by = stored.earlier && stored.earlier.at !== seen.current ? stored.earlier.by : null;
    seen.current = stored.earlier?.at;
    if (dirty.current) {
      if (more.trim()) setBody((b) => withWords(b, more));
      else if (by || other) setMeanwhile({ by });
      return;
    }
    setMeanwhile(null);
    setAnchors(stored.anchors);
    setTitle(stored.title ?? '');
    setBody(stored.body_md);
    setType(stored.type);
    setFolder(stored.folder?.id ?? null);
    setNaming(null);
    from.current = { title: stored.title?.trim() || null, body_md: stored.body_md.trim(), type: stored.type, anchors: stored.anchors, agent_visible: stored.agent_visible, folder: stored.folder?.id ?? null };
    setSaved({ type: stored.type, folder: stored.folder?.id ?? null, visible: stored.agent_visible, source: stored.source, question: stored.question_id ?? null, about: stored.research_id ? { id: stored.research_id, quote: stored.quote ?? null } : null });
  }, [stored]);
  useEffect(() => {
    if (!id && question) void desk.question(question).then((q) => q && setAnchors(q.anchors));
  }, [id, question]);
  // the report it's about, and which part of it
  const on = report ? { id: report, quote: sentences || null } : (saved?.about ?? null);
  const { now: named } = useDesk(async () => (on ? ((await desk.report(on.id))?.title ?? null) : null), [on?.id]);
  const about = anchors[0];
  const { now: quote } = useDesk(async () => (about ? desk.quote(translation, about.start, Math.min(about.end, about.start + 3)) : ''), [about?.start, about?.end]);

  /** the note this is. A new one becomes one the first time any of it is kept */
  const made = useRef(id ?? null);
  /** the title of what somebody else had written in it by then, which is a note of its own now */
  const both = useRef<string | null>(null);
  /** one at a time, so what's kept twice in a row never makes a second note */
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const writing = useWriting();
  /** goes up each time it's been kept, as anything written meanwhile isn't */
  const [keeps, setKeeps] = useState(0);
  const note = (about: Anchor[], goes: string | null, spoken = false) => {
    const now: NoteFrom = inWords({ title: title.trim() || null, body_md: body.trim(), type, anchors: about, agent_visible: visible, folder: goes }, spoken || voices.length);
    return { now, all: { ...now, ...(made.current ? { id: made.current } : null), ...(from.current ? { from: from.current } : null), question_id: question ?? saved?.question ?? null, report: on } };
  };
  const keep = (about: Anchor[], spoken = false): Promise<string> => {
    const work = line.current.then(async () => {
      const { now, all } = note(about, naming?.trim() ? await desk.addFolder(naming) : folder, spoken);
      sending.current = now.body_md;
      const { id: is, other } = await desk.saveNote({ ...all, spoken });
      from.current = now;
      if (other) both.current = other;
      made.current = is;
      writing.drop();
      setKeeps((n) => n + 1);
      return is;
    });
    line.current = work.catch(() => undefined);
    return work;
  };
  const some = !!body.trim() || !!title.trim() || voices.length > 0;
  const what = type === 'prayer' ? 'prayer' : 'note';
  const kept = () => tell(both.current ? `Saved. It had been changed somewhere else too, so that’s kept as “${both.current}”` : `${what === 'prayer' ? 'Prayer' : 'Note'} ${id ? 'saved' : 'kept in your journal'}`, { room: 'journal', tab: `${what}s` });
  const finished = useKeptAnyway(() => {
    if (dirty.current && some) void keep(withReadable(anchors, typed)).then(kept, (e) => tell(says(e)));
  });
  const shut = () => ((finished.current = true), writing.drop(), lay(null));
  useEffect(() => {
    if (finished.current) return;
    const { now, all } = note(withReadable(anchors, typed), folder);
    if (dirty.current && some && (naming?.trim() || JSON.stringify(now) !== JSON.stringify(from.current))) writing.keep({ kind: 'note', note: all, naming });
    else writing.drop();
  }, [title, body, type, anchors, typed, folder, naming, visible, some, keeps]);
  /** the page is going, or has gone */
  const leaving = useRef(false);
  useEffect(() => {
    leaving.current = false;
    return () => void (leaving.current = true);
  }, []);
  /** With its note. A new one is kept first, and opened again as the note it now is, unless you're leaving. */
  const keepSound = async (r: Recorded) => {
    if (!id) setSaving(true);
    try {
      await line.current;
      // deleted since, here or on another device: what was said still gets a note
      if (made.current && !(await desk.note(made.current))) made.current = null;
      if (id && made.current === id) return await desk.keepVoice(id, r);
      const to = await keep(withReadable(anchors, typed), true);
      try {
        await desk.keepVoice(to, r);
      } catch (e) {
        // no empty note left behind for a recording that isn't there. What you wrote stays
        if (!body.trim()) {
          await desk.deleteNote(to).catch(() => undefined);
          made.current = null;
        }
        throw e;
      }
      finished.current = true;
      if (leaving.current) return kept();
      pickAll([]);
      lay({ note: { id: to } });
    } finally {
      setSaving(false);
    }
  };
  const { on: recording, start: record } = useRecorder(keepSound);
  /** Ends what's being recorded, before the page is put away. False when there's nothing more to do, or it couldn't be kept and says so. */
  const quiet = async (): Promise<boolean> => {
    if (!recording) return true;
    leaving.current = true;
    // nothing can be written until it's kept: what's saved after it is what's on the page now
    setSaving(true);
    await finishRecording();
    setSaving(false);
    leaving.current = false;
    if (finished.current) (lay(null), pickAll([]));
    return !finished.current && !taking();
  };
  const save = async () => {
    if (!(await quiet())) return;
    if (!some) return shut();
    if (finished.current) return;
    finished.current = true;
    try {
      await keep(withTyped(anchors, typed));
      shut();
      pickAll([]);
      kept();
    } catch (e) {
      finished.current = false;
      setTrouble(says(e));
    }
  };
  const close = async () => {
    if (!(await quiet())) return;
    if (dirty.current && some) await save();
    else shut();
  };
  /** What's on the page is what goes, so it's saved first, and nothing can be changed meanwhile. A new one is opened again as the note it now is. */
  const shareIt = async () => {
    if (finished.current) return;
    finished.current = true;
    setSaving(true);
    setTrouble(null);
    try {
      const kept = !id || dirty.current ? await keep(withTyped(anchors, typed)) : id;
      dirty.current = false;
      setTyped('');
      if (!id) return lay({ note: { id: kept, share: true } });
      setSharing(true);
    } catch (e) {
      setTrouble(says(e));
    }
    finished.current = false;
    setSaving(false);
  };
  const change = <T,>(set: (t: T) => void) => (t: T) => {
    dirty.current = true;
    set(t);
  };
  return (
    // nothing you've written is lost by clicking beside it: that saves
    <Over says={`${id ? 'Edit' : 'New'} ${what}`} close={() => void close()}>
      <div className="b-write" inert={saving} onKeyDown={submits(() => void save())}>
        <div className="b-line">
          {/* a note that's still being read has nothing to change yet */}
          <select className="b-chip" value={type} aria-label="What kind of note" disabled={!!id && !saved} onChange={(e) => change(setType)(e.target.value as NoteType)}>
            {NOTE_TYPES.map((t) => (
              <option key={t} value={t}>
                {NOTE_LABEL[t]}
              </option>
            ))}
          </select>
          <select
            className="b-chip"
            value={naming === null ? (folders?.some((f) => f.id === folder) ? folder! : '') : NEW}
            aria-label="Folder"
            disabled={!!id && !saved}
            onChange={(e) => {
              const to = e.target.value;
              if (to === NEW) return change(setNaming)('');
              setNaming(null);
              change(setFolder)(to || null);
            }}
          >
            <option value="">No folder</option>
            {folders?.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
            <option value={NEW}>New folder…</option>
          </select>
          {naming === null ? null : <input className="b-field b-naming" autoFocus value={naming} maxLength={MAX_FOLDER_NAME} placeholder="What’s it called?" aria-label="Name of the new folder" onChange={(e) => change(setNaming)(e.target.value)} />}
          <Made by={saved?.source} words="Written by" />
          <span className="b-gap" />
          {/* a recording that isn't written down has nothing in it to share */}
          {body.trim() || title.trim() ? <IconBtn icon="share" says={`Share this ${what} by link`} disabled={recording} onClick={() => void shareIt()} /> : null}
          {id ? <IconBtn icon="trash" says="Delete note" disabled={recording} onClick={() => setRemoving(true)} /> : null}
          <IconBtn icon="close" says="Close" onClick={() => void close()} />
        </div>
        <Tags of={anchors} set={change(setAnchors)} typed={typed} setTyped={setTyped} says="Passages it’s about" />
        {quote ? (
          <p className="b-quote b-soft b-clamp" style={{ fontSize: 15 }}>
            {quote}
          </p>
        ) : null}
        {on && named ? (
          <div className="b-about-report">
            <p className="b-note b-soft">{on.quote ? 'About a part of' : 'About the report'}</p>
            <h3>{named}</h3>
            {on.quote ? <p className="b-clamp">“{on.quote.replace(/\n/g, ' ')}”</p> : null}
            {id ? (
              <button type="button" className="b-link b-note" style={{ marginTop: 4 }} onClick={() => void close().then(() => go({ room: 'report', id: on.id }))}>
                Open the report
              </button>
            ) : null}
          </div>
        ) : null}
        {stored?.type === 'prayer' && type === 'prayer' ? <PrayerFoot note={stored} whole /> : null}
        <Recordings voices={voices} empty={!body.trim()} before={async () => dirty.current && body.trim() && (await keep(withReadable(anchors, typed)))} gone={shut} />
        <input className="b-bare b-title" value={title} placeholder="Title, if you like" aria-label="Title, optional" onChange={(e) => change(setTitle)(e.target.value)} />
        {stored?.earlier && body === stored.body_md ? (
          <p className="b-line b-note b-soft" style={{ gap: 8 }}>
            <AppIcon name={stored.earlier.by} size={22} />
            <span style={{ flex: 1 }}>{stored.earlier.by} {didToNote(stored.earlier, stored)}</span>
            <button type="button" className="b-link" onClick={() => ((dirty.current = false), void desk.putBackNote(id!).catch((e) => setTrouble(says(e))))}>
              Put it back how it was
            </button>
          </p>
        ) : null}
        {meanwhile ? (
          <p className="b-line b-note b-soft" role="status" style={{ gap: 8 }}>
            {meanwhile.by ? <AppIcon name={meanwhile.by} size={22} /> : null}
            <span style={{ flex: 1 }}>{meanwhile.by ? `${meanwhile.by} changed this while you were writing.` : 'This was changed somewhere else while you were writing.'} Save keeps both, each as its own note.</span>
            <button type="button" className="b-link" onClick={() => setTheirs(true)}>
              See {meanwhile.by ? 'theirs' : 'that one'}
            </button>
          </p>
        ) : null}
        {id && !stored ? null : <RichNote value={stored && !dirty.current ? stored.body_md : body} onChange={change(setBody)} placeholder={voices.length ? 'Add to it, if you like…' : 'Write what you notice, ask, or pray…'} says="Note" />}
        {recording ? <Live /> : null}
        {acct?.signedIn && tooLongToSend({ title, body_md: body }) ? (
          <p className="b-note" role="status">
            {TOO_LONG}
          </p>
        ) : null}
        <Trouble says={trouble} />
        <div className="b-line b-foot">
          <Switch on={visible} set={change(setChosen)} says="Visible to your agents" />
          <span className="b-note b-soft" style={{ flex: 1, minWidth: 180 }}>
            {visible ? `Visible to your agents${acct?.consent ? '' : ', once you let them read your study'}` : prayer ? 'Hidden from agents. Prayers start hidden.' : 'Hidden from agents'}
            {visible && voices.length ? '. They get the words, never the recording.' : ''}
          </span>
          {canRecord() && !recording ? (
            <Btn icon="mic" aria-label={`Record a ${what}`} onClick={record}>
              {voices.length ? 'Record more' : 'Record'}
            </Btn>
          ) : null}
          <Btn kind="main" disabled={!some && !recording} title={keys('↩')} onClick={() => void save()}>
            Save
          </Btn>
        </div>
      </div>
      {theirs ? (
        <Sure
          title={`Open ${meanwhile?.by ? `${meanwhile.by}’s` : 'the other'} version?`}
          yes="Open it"
          kind="main"
          close={() => setTheirs(false)}
          act={() => {
            dirty.current = false;
            setMeanwhile(null);
            again();
          }}
        >
          What you’ve written since you opened this note goes.
        </Sure>
      ) : null}
      {removing ? (
        <Sure title="Delete this note?" yes="Delete" close={() => setRemoving(false)} act={async () => (await desk.deleteNote(id!), shut())}>
          {title.trim() || body.trim().slice(0, 120)} <br />
          {voices.length ? `${voices.length === 1 ? 'Its recording goes' : 'Its recordings go'} with it. ` : ''}
          {CAN_COME_BACK}
          <LinkGoesToo kind="note" id={id!} />
        </Sure>
      ) : null}
      {sharing && id ? <ShareLink kind="note" id={id} close={() => setSharing(false)} /> : null}
    </Over>
  );
}

/** A new question, one being changed, or your own answer to one. */
export function QuestionOver({ verses, answer, id }: { verses?: number[]; answer?: string; id?: string }) {
  const [anchors, setAnchors] = useState<Anchor[]>(() => spans(verses ?? []));
  const [typed, setTyped] = useState('');
  const [text, setText] = useState('');
  const [asked, setAsked] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const dirty = useRef(false);
  const writing = useWriting();
  // an answer moves its question along the board, so one that isn't finished waits here instead
  const waits = `answer:${answer}`;
  useEffect(() => {
    if (answer)
      void Promise.all([desk.question(answer), desk.setting(waits) as Promise<{ text: string; anchors: Anchor[] } | null | undefined>]).then(([q, was]) => {
        if (q) setAsked(q.text);
        if (dirty.current) return;
        if (was) setText(was.text);
        setAnchors(was?.anchors ?? q?.anchors ?? []);
      });
    if (id) void desk.question(id).then((q) => q && (setText(q.text), setAnchors(q.anchors)));
  }, [answer, id]);
  const keep = async (about: Anchor[]) => {
    if (answer) {
      await desk.answerQuestion(answer, { body_md: text.trim(), refs: about });
      await desk.keepSetting(waits, null);
    } else if (id) await desk.editQuestion(id, { text: text.trim(), anchors: about });
    else tell('Question kept in your inbox', { room: 'questions', id: await desk.ask(text.trim(), about) });
    writing.drop();
  };
  const putBy = async () => {
    if (!dirty.current || !(answer || text.trim())) return;
    try {
      if (!answer) return await keep(withReadable(anchors, typed));
      const some = !!text.trim();
      await desk.keepSetting(waits, some ? { text, anchors: withReadable(anchors, typed) } : null);
      writing.drop();
      if (some) tell('Your unfinished answer is kept with the question', { room: 'questions', id: answer });
    } catch (e) {
      tell(says(e));
    }
  };
  const finished = useKeptAnyway(() => void putBy());
  const shut = () => ((finished.current = true), writing.drop(), lay(null));
  useEffect(() => {
    if (finished.current) return;
    const about = withReadable(anchors, typed);
    if (!dirty.current || !text.trim()) writing.drop();
    else writing.keep(answer ? { kind: 'answer', id: answer, text, anchors: about } : { kind: 'question', id: id ?? null, text: text.trim(), anchors: about });
  }, [text, anchors, typed]);
  const save = async () => {
    if (!text.trim() || finished.current) return;
    finished.current = true;
    try {
      await keep(withTyped(anchors, typed));
      shut();
      if (!answer && !id) pickAll([]);
    } catch (e) {
      finished.current = false;
      setTrouble(says(e));
    }
  };
  // the same as a note: closing it doesn't lose what you wrote
  const close = () => {
    if (finished.current) return;
    if (dirty.current && text.trim() && !answer) return void save();
    finished.current = true;
    void (answer ? putBy() : Promise.resolve()).then(() => lay(null));
  };
  const change = <T,>(set: (t: T) => void) => (t: T) => {
    dirty.current = true;
    set(t);
  };
  const name = answer ? 'Your answer' : id ? 'Edit question' : 'New question';
  return (
    <Over says={name} close={close}>
      <div className="b-write" onKeyDown={submits(() => void save())}>
        <div className="b-line">
          <h3 style={{ flex: 1 }}>{asked ?? name}</h3>
          <IconBtn icon="close" says="Close" onClick={close} />
        </div>
        <textarea className={`b-bare${answer ? '' : ' b-title'}`} data-first="" rows={answer ? 8 : 3} value={text} placeholder={answer ? 'What did you find?' : 'What do you want to understand?'} aria-label={name} onChange={(e) => change(setText)(e.target.value)} />
        <Tags of={anchors} set={change(setAnchors)} typed={typed} setTyped={setTyped} says={answer ? 'Passages your answer cites' : 'Passages it’s about'} />
        <Trouble says={trouble} />
        <div className="b-line b-foot">
          <span className="b-note b-soft" style={{ flex: 1, minWidth: 180 }}>
            {answer ? 'It’s kept with the question.' : 'It waits on your board. An agent can pick it up, or you can answer it yourself.'}
          </span>
          <Btn kind="main" disabled={!text.trim()} title={keys('↩')} onClick={() => void save()}>
            Save
          </Btn>
        </div>
      </div>
    </Over>
  );
}
