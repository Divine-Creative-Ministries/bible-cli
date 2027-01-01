/** The board: what you want to understand, what's being looked into, and what's been answered. */
import type { Question, QuestionStatus } from '@bible-cli/api-schema';
import { passageName } from '@bible-cli/scripture/names';
import { CAN_COME_BACK } from '@bible-cli/study/edits';
import { unmarked } from '@bible-cli/study/noteWords';
import { useState } from 'react';
import { ago, Btn, Cursor, Empty, Icon, IconBtn, Made, many, Md, Menu, Sure, Trouble } from './art';
import { useAsk } from '~/bible/ask';
import { desk, says, useDesk, type BoardQuestion } from './desk';
import { NoteCard } from './Journal';
import { Top } from '~/bible/Room';
import { LinkGoesToo, ShareLink } from './Share';
import { Passages } from './Side';
import { go, lay, tell, useRoom } from './state';

export const COLUMNS: ReadonlyArray<{ status: QuestionStatus; title: string; none: string }> = [
  { status: 'inbox', title: 'Inbox', none: 'Leave a question here for an agent, or for yourself.' },
  { status: 'researching', title: 'Researching', none: 'When an agent starts on a question, it moves here with the agent’s name.' },
  { status: 'answered', title: 'Answered', none: 'Answers your agents save, or you write, land here with the passages.' },
];

export function Questions() {
  const where = useRoom((s) => s.where);
  return where.room === 'questions' && where.id ? <One key={where.id} id={where.id} /> : <Board />;
}

/** Moves a question. Only an answer makes it answered, so that asks for one. */
function move(q: Pick<Question, 'id' | 'status' | 'answer'>, to: QuestionStatus): void {
  if (to === q.status) return;
  if (to === 'answered' && !q.answer) return lay({ question: { answer: q.id } });
  desk.moveQuestion(q.id, to).catch((e) => tell(says(e)));
}

function Board() {
  const { now: board, trouble } = useDesk(() => desk.questions(), [], ['questions', 'notes']);
  const [held, setHeld] = useState<BoardQuestion | null>(null);
  const [over, setOver] = useState<QuestionStatus | null>(null);
  return (
    <>
      <Top title="Questions">
        <Btn kind="main" small icon="plus" onClick={() => lay({ question: {} })}>
          New question
        </Btn>
      </Top>
      <div className="b-page b-scroll">
        <Trouble says={trouble} />
        <div className="b-board">
          {COLUMNS.map((c) => (
            <section
              key={c.status}
              className="b-col"
              data-over={held && over === c.status && held.status !== c.status ? '' : undefined}
              aria-label={c.title}
              onDragOver={(e) => {
                if (!held) return;
                e.preventDefault();
                setOver(c.status);
              }}
              onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                if (held) move(held, c.status);
                setHeld(null);
                setOver(null);
              }}
            >
              <header>
                <h3>{c.title}</h3>
                <span className="b-ref b-soft">{board?.[c.status].length || ''}</span>
              </header>
              {board?.[c.status].map((q) => (
                <Card key={q.id} q={q} hold={setHeld} />
              ))}
              {board && !board[c.status].length ? (
                <p className="b-soft b-note" style={{ padding: '0 6px' }}>
                  {c.none}
                </p>
              ) : null}
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
const about = (q: Question) => (q.anchors[0] ? passageName(q.anchors[0].start, q.anchors[0].end) + (q.anchors.length > 1 ? ` +${q.anchors.length - 1}` : '') : null);

function Card({ q, hold }: { q: BoardQuestion; hold: (q: BoardQuestion | null) => void }) {
  const by = q.status === 'answered' ? q.answer?.answered_by : q.status === 'researching' ? q.researching_by : q.source;
  const ref = about(q);
  return (
    <button type="button" className="b-q" draggable onDragStart={() => hold(q)} onDragEnd={() => hold(null)} onClick={() => go({ room: 'questions', id: q.id })}>
      <b>{q.text}</b>
      {q.status === 'answered' && q.answer ? <span className="b-soft b-note b-clamp">{unmarked(q.answer.body_md)}</span> : null}
      {ref || q.note_count || by?.kind === 'agent' ? (
        <span className="b-line" style={{ gap: 10 }}>
          {ref ? <span className="b-ref">{ref}</span> : null}
          {q.note_count ? (
            <span className="b-ref b-soft b-line" style={{ gap: 4 }} title={many(q.note_count, 'note')}>
              <Icon name="note" size={14} />
              {q.note_count}
            </span>
          ) : null}
          <Made by={by} working={q.status === 'researching'} />
        </span>
      ) : null}
    </button>
  );
}

export function useResearch(): (q: Question) => Promise<void> {
  const ask = useAsk();
  const translation = useRoom((s) => s.translation);
  return (q) => {
    const verses = q.anchors.length === 1 && q.anchors[0]!.end - q.anchors[0]!.start < 12 ? Array.from({ length: q.anchors[0]!.end - q.anchors[0]!.start + 1 }, (_, i) => q.anchors[0]!.start + i) : undefined;
    return ask({ fresh: true, prompt: q.text, about: { question: q.id, ref: q.anchors.map((a) => passageName(a.start, a.end)).join(', '), translation, ...(verses ? { verses } : null) } });
  };
}

function One({ id }: { id: string }) {
  const { now: q, trouble } = useDesk(() => desk.question(id), [id], ['questions']);
  const { now: notes } = useDesk(() => desk.notesOn(id), [id], ['notes']);
  // an answer of your own that you haven't finished
  const { now: begun } = useDesk(() => desk.setting(`answer:${id}`), [id, useRoom((s) => s.over === null)]);
  const answer = () => lay({ question: { answer: id } });
  const research = useResearch();
  const [removing, setRemoving] = useState(false);
  const [sharing, setSharing] = useState(false);
  if (q === undefined) return <Trouble says={trouble} />;
  const all = () => useRoom.setState({ where: { room: 'questions' } });
  if (q === null)
    return (
      <>
        <Top title="Question" />
        <Empty title="Not here any more" act={<Btn onClick={all}>All questions</Btn>}>
          It was deleted, here or on another device.
        </Empty>
      </>
    );
  const agent = q.status === 'researching' && q.researching_by?.kind === 'agent' ? q.researching_by : null;
  const more = q.answer?.refs.filter((a) => !q.anchors.some((x) => x.start === a.start && x.end === a.end)) ?? [];
  return (
    <>
      <Top
        title={
          <button type="button" className="b-plain" style={{ font: 'inherit' }} onClick={all}>
            Questions
          </button>
        }
      >
        <Menu
          says="More"
          items={[
            { label: 'Edit question', icon: 'pen', act: () => lay({ question: { id } }) },
            { label: begun ? 'Finish my answer' : q.answer ? 'Write a new answer' : 'Write my own answer', icon: 'note', act: answer },
            { label: 'Share this question', icon: 'share', act: () => setSharing(true) },
            { label: 'Delete question', icon: 'trash', danger: true, act: () => setRemoving(true) },
          ]}
        />
      </Top>
      <div className="b-page b-scroll">
        <div className="b-inner">
          <h1 style={{ marginTop: 8 }}>{q.text}</h1>
          <p className="b-line b-soft b-note" style={{ marginTop: 10 }}>
            {q.source.kind === 'agent' ? <Made by={q.source} words="Asked by" /> : 'You asked'} · {ago(q.created_at)}
          </p>
          <div className="b-seg" role="radiogroup" aria-label="Where it stands" style={{ marginTop: 16 }}>
            {COLUMNS.map((c) => (
              <button key={c.status} type="button" role="radio" aria-checked={c.status === q.status} onClick={() => move(q, c.status)}>
                {c.title}
              </button>
            ))}
          </div>
          {agent ? (
            <p style={{ marginTop: 18 }}>
              {agent.display_name} is researching this <Cursor blink />
            </p>
          ) : null}
          {q.answer ? (
            <section style={{ marginTop: 24 }}>
              <p className="b-line b-soft b-note" style={{ marginBottom: 10 }}>
                {q.answer.answered_by.kind === 'agent' ? <Made by={q.answer.answered_by} words="Answered by" /> : 'Your answer'} · {ago(q.answer.answered_at)}
              </p>
              <Md text={q.answer.body_md} />
            </section>
          ) : null}
          <div className="b-line" style={{ marginTop: 20 }}>
            {q.answer ? null : (
              <Btn kind="gold" icon="message" onClick={() => void research(q)}>
                Research this
              </Btn>
            )}
            {begun ? (
              <Btn icon="note" onClick={answer}>
                Finish my answer
              </Btn>
            ) : null}
            {q.answer?.research_id ? (
              <Btn icon="journal" onClick={() => go({ room: 'report', id: q.answer!.research_id! })}>
                Read the full write-up
              </Btn>
            ) : null}
            <Btn icon="pen" onClick={() => lay({ note: { question: id } })}>
              Add a note
            </Btn>
          </div>
          {q.anchors.length || more.length ? (
            <>
              <h3 className="b-section">Passages</h3>
              <Passages of={[...q.anchors, ...more]} />
            </>
          ) : null}
          {q.answer?.sources.length ? (
            <>
              <h3 className="b-section">Sources</h3>
              <p className="b-ref" style={{ whiteSpace: 'pre-line' }}>
                {q.answer.sources.join('\n')}
              </p>
            </>
          ) : null}
          {notes?.length ? (
            <>
              <h3 className="b-section">Notes</h3>
              <div className="b-stack">
                {notes.map((n) => (
                  <NoteCard key={n.id} note={n} />
                ))}
              </div>
            </>
          ) : null}
        </div>
      </div>
      {removing ? (
        <Sure title="Delete this question?" yes="Delete" close={() => setRemoving(false)} act={async () => (await desk.deleteQuestion(id), all())}>
          {q.text} <br />
          {CAN_COME_BACK}
          <LinkGoesToo kind="question" id={id} />
        </Sure>
      ) : null}
      {sharing ? <ShareLink kind="question" id={id} close={() => setSharing(false)} /> : null}
    </>
  );
}

