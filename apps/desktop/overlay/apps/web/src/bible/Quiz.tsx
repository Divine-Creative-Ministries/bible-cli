/**
 * A few questions about what you read, one at a time. You're told right away
 * whether it was right, why, and where the Bible says so. One with nothing to
 * choose from you answer in your own words, and then see what a good answer has
 * in it. What you missed can be asked again as often as you like.
 */
import type { Ask, QuizQuestion } from '@bible-cli/api-schema';
import { answerTo } from '@bible-cli/study/guides';
import { inOwnWords, mixOptions, writtenFor } from '@bible-cli/study/plans';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import { Btn, Icon, Switch } from './art';
import { desk, says, useDesk, type OpenPlan } from './desk';
import { Passages } from './Side';
import { openAt, tell } from './state';
import { Writing } from './Writing';

export function Quiz({ open: { plan, notes, answers }, ask, day }: { open: OpenPlan; ask: Extract<Ask, { type: 'quiz' }>; day: number }) {
  const noteFor = (q: QuizQuestion) => {
    const own = inOwnWords(q);
    return own && writtenFor(notes, own, day);
  };
  const done = (q: QuizQuestion) => (q.options ? !!answerTo(answers, day, q) : !!noteFor(q));
  // the ones still to answer; where you left off, if you've been here before
  const [round, setRound] = useState(() => ({ n: 0, list: ask.questions.filter((q) => !done(q)) }));
  const [at, setAt] = useState(0);
  const box = useRef<HTMLElement>(null);
  /** The button that was pressed goes away, so the keyboard starts from the top of what took its place. */
  const show = (to: number) => {
    setAt(to);
    requestAnimationFrame(() => box.current?.focus({ preventScroll: true }));
  };
  const again = (list: QuizQuestion[]) => {
    setRound({ n: round.n + 1, list });
    show(0);
  };
  const { now: usual } = useDesk(() => desk.setting('notesVisible'), []);
  const mine = ask.questions.flatMap((q) => (q.options ? (answerTo(answers, day, q) ?? []) : []));
  const [chosen, setChosen] = useState<boolean | null>(null);
  const visible = chosen ?? mine[0]?.agent_visible ?? usual !== false;

  const q = round.list[at];
  const own = q && inOwnWords(q);
  return (
    <section ref={box} className="b-quiz" tabIndex={-1} aria-label={ask.title ?? 'Quiz'}>
      <header className="b-line">
        <Icon name="quiz" size={20} />
        <h3 style={{ flex: 1 }}>{ask.title ?? 'What stayed with you?'}</h3>
        {q ? (
          <span className="b-ref b-soft" role="img" aria-label={`Question ${at + 1} of ${round.list.length}`}>
            {at + 1} / {round.list.length}
          </span>
        ) : null}
      </header>
      {q ? (
        <One key={`${round.n} ${at}`} q={q} seed={round.n} last={at === round.list.length - 1} onPick={(picked) => desk.saveAnswer(plan.id, day, q, picked, visible)} onNext={() => show(at + 1)}>
          {own ? <Writing plan={plan} ask={own} day={day} note={noteFor(q)} label={`Your answer. ${q.text}`} placeholder="Your answer" /> : null}
        </One>
      ) : (
        <>
          <Result questions={ask.questions} right={(x) => !!answerTo(answers, day, x)?.correct} said={(x) => !!noteFor(x)} onAgain={again} />
          {mine.length ? (
            <div className="b-line b-note b-soft">
              <Switch
                on={visible}
                says="Agents can see how you did"
                set={(on) => {
                  setChosen(on);
                  void desk.showAnswers(plan.id, day, on).catch((e) => tell(says(e)));
                }}
              />
              {visible ? 'Your agents can see how you did' : 'Hidden from agents'}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

const LETTERS = 'ABCDEF';

function One({ q, seed, last, onPick, onNext, children }: { q: QuizQuestion; seed: number; last: boolean; onPick: (picked: string) => Promise<unknown>; onNext: () => void; children: ReactNode }) {
  const options = useMemo(() => mixOptions(q, seed), [q, seed]);
  const [picked, setPicked] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const next = useRef<HTMLButtonElement>(null);
  const answered = q.options ? picked !== null : shown;
  const right = picked === q.right;
  const pick = (o: string) => {
    if (answered) return;
    setPicked(o);
    void onPick(o).catch((e) => tell(`That wasn’t kept: ${says(e)}`));
    // the options can't be pressed any more, so the keyboard goes on to what can
    requestAnimationFrame(() => next.current?.focus({ preventScroll: true }));
  };
  const more = !!q.explain || !!q.at;
  return (
    <div className="b-stack" style={{ gap: 12 }}>
      <p className="b-asked">{q.text}</p>
      {q.options ? (
        <div className="b-stack" style={{ gap: 7 }} role="group" aria-label={q.text}>
          {options.map((o, i) => {
            const is = !answered ? undefined : o === q.right ? 'right' : o === picked ? 'wrong' : 'other';
            return (
              <button key={o} type="button" className="b-option" data-is={is} disabled={answered} onClick={() => pick(o)}>
                <span className="b-letter" aria-hidden="true">
                  {is === 'right' ? <Icon name="check" size={14} weight={2.8} /> : is === 'wrong' ? <Icon name="close" size={14} weight={2.8} /> : LETTERS[i]}
                </span>
                {o}
                {is === 'right' ? <span className="b-hide">. The right answer</span> : is === 'wrong' ? <span className="b-hide">. Your answer, not quite right</span> : null}
              </button>
            );
          })}
        </div>
      ) : (
        children
      )}
      <div className="b-stack" aria-live="polite">
        {answered ? (
          <>
            {q.options ? <h3>{right ? 'Right.' : 'Not quite.'}</h3> : q.explain ? <h3>What a good answer has in it</h3> : null}
            {q.explain ? <p>{q.explain}</p> : null}
            {q.at ? <Passages of={[q.at]} /> : null}
          </>
        ) : null}
      </div>
      {answered || (!q.options && !more) ? (
        <Btn ref={next} kind="main" style={{ alignSelf: 'flex-start' }} onClick={onNext}>
          {last ? 'See how you did' : 'Next question'}
        </Btn>
      ) : q.options ? null : (
        // it stays where it is under the pointer: leaving the field would put away the line above it
        <Btn style={{ alignSelf: 'flex-start' }} onMouseDown={(e) => e.preventDefault()} onClick={() => setShown(true)}>
          Compare your answer
        </Btn>
      )}
    </div>
  );
}

function Result({ questions, right, said, onAgain }: { questions: QuizQuestion[]; right: (q: QuizQuestion) => boolean; said: (q: QuizQuestion) => boolean; onAgain: (list: QuizQuestion[]) => void }) {
  const choice = questions.filter((q) => q.options);
  const missed = choice.filter((q) => !right(q));
  const own = questions.filter((q) => !q.options);
  const left = own.filter((q) => !said(q));
  const got = choice.length - missed.length;
  const words = [
    choice.length ? (missed.length ? `${got} of ${choice.length} right` : ['You got it right', 'Both right'][choice.length - 1] ?? `All ${choice.length} right`) : '',
    own.length ? (left.length ? `${left.length} still to answer in your own words` : choice.length ? `${own.length === 1 ? 'one' : own.length} answered in your own words` : 'Answered in your own words') : '',
  ].filter(Boolean);
  return (
    <div className="b-stack" style={{ gap: 14 }}>
      <p className="b-line b-asked">
        {missed.length || left.length ? null : (
          <span className="b-disc" data-done="" style={{ width: 26 }}>
            <Icon name="check" size={16} weight={2.6} />
          </span>
        )}
        {words.join(', and ')}.
      </p>
      {missed.length ? (
        <>
          <p className="b-note b-soft">To look at again</p>
          {missed.map((q) => {
            const { at } = q;
            return (
              <div key={q.text} className="b-missed">
                <p className="b-note b-soft">{q.text}</p>
                <p>{q.right}</p>
                {at ? (
                  <button type="button" className="b-link b-ref" aria-label={`Read ${at.ref}`} onClick={() => openAt(at.start, at.end)}>
                    {at.ref}
                  </button>
                ) : null}
              </div>
            );
          })}
        </>
      ) : null}
      <div className="b-line">
        {missed.length ? (
          <Btn kind="main" onClick={() => onAgain(missed)}>
            {missed.length === 1 ? 'Try that one again' : `Try those ${missed.length} again`}
          </Btn>
        ) : null}
        {left.length ? (
          <Btn {...(missed.length ? null : { kind: 'main' as const })} onClick={() => onAgain(left)}>
            Answer in your own words
          </Btn>
        ) : null}
        <Btn onClick={() => onAgain(questions)}>Take it again from the start</Btn>
      </div>
    </div>
  );
}
