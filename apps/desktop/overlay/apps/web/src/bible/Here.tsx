/**
 * Your notes, in the text. Each leaves a mark at the end of the last verse it's
 * about. Click it and the page parts right there. The phone does the same
 * (reader/NotesHere.tsx).
 */
import type { Note } from '@bible-cli/api-schema';
import { anotherOn, NOTE_LABEL, unmarked } from '@bible-cli/study/noteWords';
import { passageName } from '@bible-cli/scripture/names';
import { type CSSProperties, type MouseEvent, useEffect, useRef, useState } from 'react';
import { ago, AppIcon, Btn, Icon, IconBtn, Md } from './art';
import { useAsk } from '~/bible/ask';
import { SpokenMark } from './Spoken';
import { lay } from './state';

const writer = (n: Note) => (n.source.kind === 'agent' ? n.source.display_name : null);
/** "a note", "a note from Claude", "3 notes" */
const said = (notes: readonly Note[]): string => {
  const by = notes.length === 1 ? writer(notes[0]!) : null;
  return notes.length > 1 ? `${notes.length} notes` : by ? `a note from ${by}` : 'a note';
};
/** The page takes a click for the verse under it, and these aren't verses. */
const mine = (act?: () => void) => (e: MouseEvent) => {
  e.stopPropagation();
  act?.();
};

function Whose({ note, size }: { note: Note; size: number }) {
  const by = writer(note);
  if (by) return <AppIcon name={by} size={size} />;
  return (
    <span className="b-app b-mine" style={{ width: size, height: size, borderRadius: size * 0.3 }}>
      <Icon name="note" size={Math.round(size * 0.68)} weight={2.2} />
    </span>
  );
}

/** One more note where these are. */
const another = (notes: readonly Note[], verse: number) => lay({ note: anotherOn(notes, verse) });

/** While its notes are open there's a plus beside it, so a new one is never at the far end of the others. */
export function NoteMark({ notes, verse, open, act }: { notes: readonly Note[]; /** the one it's on */ verse: number; open: boolean; act: () => void }) {
  const says = `${open ? 'Close' : 'Open'} ${said(notes)}`;
  return (
    // one box for the two of them: the plus never goes to the next line by itself
    <span className="b-marks">
      <button type="button" className="b-noted" aria-expanded={open} aria-label={says} title={says} onClick={mine(act)}>
        <Whose note={notes[0]!} size={18} />
        {notes.length > 1 ? <span>{notes.length}</span> : null}
      </button>
      {open ? (
        <button type="button" className="b-noted b-another" aria-label="Add another note here" title="Add another note here" onClick={mine(() => another(notes, verse))}>
          <Icon name="plus" size={14} weight={2.4} />
        </button>
      ) : null}
    </span>
  );
}

/** How the note starts, for anyone who'd rather see that than a mark. It stays on top of its notes while they're open, with the plus. */
export function NoteLine({ notes, verse, open, act }: { notes: readonly Note[]; verse: number; open: boolean; act: () => void }) {
  const n = notes[0]!;
  const several = notes.length > 1;
  const words = n.title || unmarked(n.body_md).replace(/\s+/g, ' ').trim() || (n.spoken ? 'Recording' : 'Note');
  return (
    <div className="b b-noteline" data-open={open ? '' : undefined}>
      <button type="button" aria-expanded={open} aria-label={open ? (several ? 'Close the notes' : 'Close the note') : `${said(notes)}. ${words}`} onClick={mine(act)}>
        <Whose note={n} size={22} />
        {/* the words are right below once it's open */}
        <span>{!open ? words : several ? `${notes.length} notes` : '1 note'}</span>
        {several && !open ? <span className="b-ref">{notes.length}</span> : null}
        <Icon name="down" size={15} />
      </button>
      {open ? (
        <button type="button" aria-label="Add another note here" title="Add another note here" onClick={mine(() => another(notes, verse))}>
          <Icon name="plus" size={16} weight={2.2} />
        </button>
      ) : null}
    </div>
  );
}

/** Longer than this and it shows how it starts, so a sermon doesn't push the chapter off the page. */
const WHOLE = 900;

/** What's open under a verse. It grows out of the line above, and folds back into it before it's gone. */
export function NotesHere({ notes, verse, open, close, gone }: { notes: readonly Note[]; /** the one they're under */ verse: number; open: boolean; close: () => void; gone: () => void }) {
  const [grown, setGrown] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // one frame closed, so there's something for it to grow from
    const f = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(f);
  }, []);
  // one that opens under the edge of the window comes up into sight, as far as the words it's about can stay in it too
  useEffect(() => {
    if (!grown) return;
    const t = setTimeout(() => {
      const el = box.current;
      const page = el?.closest('.b-scroll');
      if (!el || !page) return;
      const seen = page.getBoundingClientRect();
      const under = el.getBoundingClientRect().bottom - seen.bottom;
      const spare = (el.previousElementSibling ?? el).getBoundingClientRect().bottom - seen.top - 140;
      const by = Math.min(under, spare);
      if (by > 0) page.scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, 240);
    return () => clearTimeout(t);
  }, [grown]);
  const up = open && grown;
  return (
    <div ref={box} className="b b-unfold" data-open={up ? '' : undefined} onClick={mine()} onMouseUp={(e) => e.stopPropagation()} onTransitionEnd={(e) => e.target === e.currentTarget && !open && gone()}>
      <div>
        <div className="b-card">
          {notes.map((n) => (
            <One key={n.id} note={n} />
          ))}
          <footer className="b-line b-here-foot">
            <button type="button" className="b-plain b-line" onClick={() => another(notes, verse)}>
              <Icon name="plus" size={16} weight={2.2} /> Add another note
            </button>
            <IconBtn icon="down" says={notes.length > 1 ? 'Close the notes' : 'Close the note'} className="b-icon b-over-turned" onClick={close} />
          </footer>
        </div>
      </div>
    </div>
  );
}

function One({ note: n }: { note: Note }) {
  const ask = useAsk();
  const by = writer(n);
  const long = n.body_md.length > WHOLE;
  const about = n.anchors.map((a) => passageName(a.start, a.end)).join(', ');
  const words = n.title || unmarked(n.body_md).replace(/\s+/g, ' ').trim();
  return (
    <article>
      <header className="b-line" style={{ gap: 9 }}>
        <Whose note={n} size={24} />
        <h3>{by ? `From ${by}` : n.type === 'journal' ? 'Your note' : `Your ${NOTE_LABEL[n.type].toLowerCase()}`}</h3>
        <span className="b-note b-soft" style={{ flex: 1 }}>{n.folder ? `in ${n.folder.name}` : ''}</span>
        <span className="b-note b-soft">{ago(n.written_at ?? n.updated_at)}</span>
      </header>
      {n.title ? <h2>{n.title}</h2> : null}
      {long ? (
        <p className="b-clamp" style={{ '--lines': 7, whiteSpace: 'pre-line' } as CSSProperties}>
          {unmarked(n.body_md)}
        </p>
      ) : n.body_md.trim() ? (
        <Md text={n.body_md} />
      ) : null}
      {n.spoken ? <SpokenMark note={n.id} /> : null}
      <footer className="b-line" style={{ gap: 8 }}>
        <Btn small onClick={() => lay({ note: { id: n.id } })}>
          {long ? 'Read it all' : 'Edit'}
        </Btn>
        <Btn small onClick={() => void ask({ fresh: true, prompt: `About ${by ? `the note ${by} left` : 'my note'} on ${about}, “${words.length > 200 ? `${words.slice(0, 199)}…` : words}”: ` })}>
          Ask an agent
        </Btn>
      </footer>
      {n.anchors.length > 1 ? <p className="b-note b-soft">Also on {about}</p> : null}
    </article>
  );
}
