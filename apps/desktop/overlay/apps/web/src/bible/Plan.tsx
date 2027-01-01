/**
 * A reading plan, opened up: what it's for, today's reading with whatever comes
 * after it, and every day of it. An agent may have put any of that around the
 * plan, or none. A plan without a guide is just its readings.
 */
import { askKey, asksOn, covered, guideDay, type Ask, type Plan } from '@bible-cli/api-schema';
import { CAN_COME_BACK } from '@bible-cli/study/edits';
import { unmarked } from '@bible-cli/study/noteWords';
import { afterWords, handPicked, inOwnWords, isWholeChapter, paceOf, peopleFor, planDay, planHere, planParts, planWords, portionName, startsWith, unitsOn, writtenFor } from '@bible-cli/study/plans';
import { readyAbout } from '@bible-cli/study/ready';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppIcon, Btn, Empty, Icon, Made, many, Menu, Sure, Trouble } from './art';
import { useAsk } from '~/bible/ask';
import { desk, says, useDesk, type OpenPlan } from './desk';
import { Quiz } from './Quiz';
import { Top } from '~/bible/Room';
import { LinkGoesToo, ShareLink } from './Share';
import { SpokenMark } from './Spoken';
import { go, idOf, lay, openAt, openChapter, tell, useRoom } from './state';
import { Writing } from './Writing';

/** The plan a reading was last opened from. Two plans can share a chapter, and its end belongs to this one. */
let readingBy: string | null = null;
/** A chapter opens at its top, as several do, and part of one at its first verse. */
export function readUnit(u: Plan['units'][number], planId: string): void {
  readingBy = planId;
  if (u.start % 1000 <= 1 && u.end % 1000 === 999) openChapter(Math.floor(u.start / 1e6), Math.floor(u.start / 1e3) % 1000);
  else openAt(u.start, u.end);
}
export function Meter({ plan: p }: { plan: Plan }) {
  return (
    <div className="b-meter" role="progressbar" aria-valuemin={0} aria-valuemax={p.units.length} aria-valuenow={p.cursor} aria-label="How far along">
      <i style={{ width: `${(100 * p.cursor) / Math.max(1, p.units.length)}%` }} />
    </div>
  );
}
const all = () => go({ room: 'plans' });

export function PlanRoom({ id }: { id: string }) {
  const { now: open, trouble } = useDesk(() => desk.plan(id), [id], ['plans', 'notes']);
  return (
    <>
      <Top
        title={
          <button type="button" className="b-plain" style={{ font: 'inherit' }} onClick={all}>
            Plans
          </button>
        }
      >
        {open ? <More open={open} /> : null}
      </Top>
      {open ? (
        <Whole open={open} />
      ) : open === null ? (
        <Empty title="Not here any more" act={<Btn onClick={all}>All plans</Btn>}>
          This plan was deleted, here or on another device. What you wrote is in your journal.
        </Empty>
      ) : (
        <Trouble says={trouble} />
      )}
    </>
  );
}

function More({ open: { plan, guide } }: { open: OpenPlan }) {
  const [sure, setSure] = useState<'guide' | 'plan' | 'share' | null>(null);
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const ask = useAsk();
  const by = guide?.by || 'your agent';
  return (
    <>
      <Menu
        says="More"
        items={[
          // only an agent that's allowed into your study can add to a plan
          acct?.signedIn && acct.consent ? { label: 'Ask an agent to add to it', icon: 'message', act: () => void ask({ fresh: true, prompt: `Please add to my Bible CLI reading plan “${plan.name}”: ` }) } : null,
          { label: 'Share this plan', icon: 'share', act: () => setSure('share') },
          guide ? { label: `Take out what ${by} added`, icon: 'close', act: () => setSure('guide') } : null,
          { label: 'Delete plan', icon: 'trash', danger: true, act: () => setSure('plan') },
        ]}
      />
      {sure === 'guide' ? (
        <Sure title={`Take out what ${by} added?`} yes="Take out" close={() => setSure(null)} act={() => desk.removeGuide(plan.id)}>
          The plan stays, and so does everything you’ve written.
        </Sure>
      ) : null}
      {sure === 'plan' ? (
        <Sure title="Delete this plan?" yes="Delete" close={() => setSure(null)} act={async () => (await desk.deletePlan(plan.id), all())}>
          {plan.name}. The chapters you’ve read stay counted, and what you’ve written stays in your journal. {CAN_COME_BACK}
          <LinkGoesToo kind="plan" id={plan.id} />
        </Sure>
      ) : null}
      {sure === 'share' ? <ShareLink kind="plan" id={plan.id} close={() => setSure(null)} /> : null}
    </>
  );
}

const when = (ts: number) => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function Whole({ open }: { open: OpenPlan }) {
  const { plan, guide } = open;
  const where = useRoom((s) => s.where);
  const pace = paceOf(plan);
  const { day: now, days } = planDay(plan);
  const over = plan.cursor >= plan.units.length;
  // a day you've just read stays up for what comes after it, until you go on
  const came = where.room === 'plans' ? (where.day ?? null) : null;
  const [stay, setStay] = useState(came);
  const staying = stay !== null && stay >= 1 && stay <= days && (over || stay < now);
  const day = staying ? stay : over ? null : now;

  const page = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const after = useRef<HTMLDivElement>(null);
  // by hand: scrollIntoView moves the whole window up too, with the room's name on it
  const show = (by: (page: DOMRect) => number) =>
    requestAnimationFrame(() => page.current?.scrollBy({ top: by(page.current.getBoundingClientRect()), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  const toCard = () => show((p) => (card.current?.getBoundingClientRect().top ?? p.top) - p.top - 12);
  /** What comes after the reading, with as much of the day above it as fits. */
  const toAfter = () =>
    show((p) => {
      const a = after.current?.getBoundingClientRect();
      return a ? Math.max(0, Math.min(a.top - p.top, a.bottom - p.bottom + 84)) : 0;
    });
  // from the end of a chapter, here or with this plan already open
  useEffect(() => {
    if (came === null) return;
    setStay(came);
    toAfter();
  }, [where]);

  const move = (work: Promise<unknown>, then: () => void) => void work.then(then, (e) => tell(says(e)));
  const finish = () => {
    const next = asksOn(guide?.guide, now).length ? now : null;
    // held before the plan moves on, so the next day never shows for a moment
    setStay(next);
    move(desk.advancePlan(plan.id, plan.pace), () => next && toAfter());
  };
  const pickUp = (from: number) =>
    move(desk.planFrom(plan.id, (from - 1) * pace), () => {
      setStay(null);
      toCard();
    });

  const title = day ? guideDay(guide?.guide, day)?.title : undefined;
  const readings = day ? unitsOn(plan, day).length : 0;
  return (
    <div ref={page} className="b-page b-scroll" tabIndex={-1}>
      <div className="b-inner">
        <h1 style={{ marginTop: 8 }}>{plan.name}</h1>
        <p className="b-line b-soft b-note" style={{ marginTop: 10 }}>
          {plan.source.kind === 'agent' ? <Made by={plan.source} words="Made by" /> : 'You started this'} · {when(plan.created_at)}
          {guide?.by && !(plan.source.kind === 'agent' && plan.source.display_name === guide.by) ? (
            <>
              {' '}
              · <Made by={{ kind: 'agent', agent_id: '', display_name: guide.by }} words="More from" />
            </>
          ) : null}
        </p>
        {(guide?.guide.about ?? readyAbout(plan)) ? <p className="b-said" style={{ marginTop: 16 }}>{guide?.guide.about ?? readyAbout(plan)}</p> : null}
        <div style={{ margin: '22px 0 10px' }}>
          <Meter plan={plan} />
        </div>
        <p className="b-line b-soft b-note" style={{ justifyContent: 'space-between' }}>
          <span className="b-ref" style={{ color: 'var(--b-ink)' }}>
            {over ? 'Finished' : `Day ${now} / ${days}`}
          </span>
          {planWords(plan)}
        </p>

        <section ref={card} className="b-card" style={{ marginTop: 22, padding: '20px 22px 22px' }} aria-label={day ? `Day ${day}` : 'Finished'}>
          {day ? (
            <div key={day}>
              {title ? <p className="b-ref">Day {day}</p> : null}
              <h2 style={{ marginBottom: 12 }}>{title ?? `Day ${day}`}</h2>
              <DayNote open={open} day={day} />
              <Readings plan={plan} day={day} />
              {staying ? null : (
                <Btn kind="gold" icon="check" style={{ marginTop: 14 }} onClick={finish}>
                  {readings > 1 ? `Mark all ${readings} read` : 'Mark read'}
                </Btn>
              )}
              <div ref={after}>
                <AfterReading open={open} day={day} />
              </div>
              {staying ? (
                <Btn
                  style={{ marginTop: 20 }}
                  onClick={() => {
                    setStay(null);
                    toCard();
                  }}
                >
                  {over ? 'Done' : `Go on to day ${now}`}
                </Btn>
              ) : null}
            </div>
          ) : (
            <>
              <h2>You’ve read all of it</h2>
              <p className="b-soft" style={{ margin: '4px 0 16px' }}>
                Every day is still here, with what you wrote.
              </p>
              <Btn onClick={() => pickUp(1)}>Read it again from day 1</Btn>
            </>
          )}
        </section>

        <h3 className="b-section">
          The whole plan
          <span className="b-ref b-soft">
            {many(days, 'day')}
            {handPicked(plan) ? '' : ` · ${many(plan.units.length, 'chapter')}`}
          </span>
        </h3>
        <Schedule open={open} up={day} now={over ? null : now} days={days} onUp={toCard} onPickUp={pickUp} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------- one day

function Readings({ plan, day }: { plan: Plan; day: number }) {
  const first = (day - 1) * paceOf(plan);
  return (
    <>
      {unitsOn(plan, day).map((u, i) => {
        const done = first + i < plan.cursor;
        const name = portionName([u]);
        return (
          <div key={first + i} className={`b-unit${done ? ' b-soft' : ''}`}>
            <Icon name={done ? 'check' : 'bible'} size={17} />
            <h3 style={{ flex: 1 }}>
              {name}
              {done ? <span className="b-hide">, read</span> : null}
            </h3>
            <Btn small aria-label={`${done ? 'Open' : 'Read'} ${name}`} onClick={() => readUnit(u, plan.id)}>
              {done ? 'Open' : 'Read'}
            </Btn>
          </div>
        );
      })}
    </>
  );
}
/** What to know before reading, in the agent's words. */
function DayNote({ open: { guide }, day }: { open: OpenPlan; day: number }) {
  const note = guideDay(guide?.guide, day)?.note;
  if (!note) return null;
  return (
    <div className="b-from" title={guide!.by ? `From ${guide!.by}` : undefined}>
      {guide!.by ? <AppIcon name={guide!.by} size={24} /> : null}
      <p className="b-said">
        {guide!.by ? <span className="b-hide">{guide!.by} says: </span> : null}
        {note}
      </p>
    </div>
  );
}

/** What there is after the reading, and anything you wrote for this day that nothing asks for any more. */
function AfterReading({ open, day }: { open: OpenPlan; day: number }) {
  const { plan, guide, notes } = open;
  const asks = asksOn(guide?.guide, day);
  const keys = new Set(asks.flatMap((a) => (a.type === 'quiz' ? a.questions.flatMap((q) => inOwnWords(q) ?? []) : [a])).map(askKey));
  const others = notes.filter((n) => n.plan_day === day && !keys.has(n.plan_ask ?? ''));
  if (!asks.length && !others.length) return null;
  return (
    <div className="b-after">
      <p className="b-note b-soft">After you read</p>
      {asks.map((a) =>
        a.type === 'quiz' ? (
          <Quiz key={`${day}${askKey(a)}`} open={open} ask={a} day={day} />
        ) : a.type === 'verse' ? (
          <Remember key={`${day}${askKey(a)}`} at={a.at} />
        ) : (
          <div key={`${day}${askKey(a)}`} className="b-stack">
            <h3>{a.text}</h3>
            {a.type === 'pray' ? <People open={open} ask={a} /> : null}
            <Writing
              plan={plan}
              ask={a}
              day={day}
              note={writtenFor(notes, a, day)}
              label={a.type === 'question' ? `Your answer. ${a.text}` : a.type === 'pray' ? `Your prayer. ${a.text}` : a.text}
              placeholder={a.type === 'question' ? 'Your answer' : a.type === 'pray' ? 'Write a prayer' : 'Write what comes to mind'}
            />
          </div>
        ),
      )}
      {others.map((n) => (
        <button key={n.id} type="button" className="b-card" style={{ background: 'var(--b-fill)' }} onClick={() => lay({ note: { id: n.id } })}>
          {n.title ? <h3>{n.title}</h3> : null}
          <span className="b-clamp" style={{ whiteSpace: 'pre-line' }}>
            {unmarked(n.body_md)}
          </span>
          {n.spoken ? <SpokenMark note={n.id} /> : null}
        </button>
      ))}
    </div>
  );
}

/** The same list every day. An agent may have begun it; from your first change it's yours. */
function People({ open: { plan, notes, started }, ask }: { open: OpenPlan; ask: Extract<Ask, { type: 'pray' }> }) {
  const names = peopleFor(ask, notes, started);
  return <Writing plan={plan} ask={ask} day={null} note={writtenFor(notes, ask, null)} start={names.join('\n')} label="People to pray for, one on each line" placeholder="Who you’re praying for, one on each line" rows={Math.max(1, names.length)} silent />;
}

/** A verse to say from memory: cover it, try, and look. */
function Remember({ at }: { at: { ref: string; start: number; end: number } }) {
  const translation = useRoom((s) => s.translation);
  const { now: text = '' } = useDesk(() => desk.quote(translation, at.start, at.end), [translation, at.start, at.end]);
  const [hidden, setHidden] = useState(false);
  return (
    <div className="b-verse">
      <h3>A verse to remember</h3>
      <p className="b-quote" aria-hidden={hidden}>
        {hidden ? covered(text) : text}
      </p>
      <div className="b-line" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="b-link" onClick={() => openAt(at.start, at.end)}>
          <span className="b-ref">{at.ref}</span>
        </button>
        <Btn small icon={hidden ? 'eye' : 'eyeOff'} aria-label={`${hidden ? 'Show' : 'Cover'} ${at.ref}`} onClick={() => setHidden(!hidden)}>
          {hidden ? 'Show it' : 'Cover it'}
        </Btn>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------- every day

interface Days {
  open: OpenPlan;
  /** the day in the card above */
  up: number | null;
  now: number | null;
  days: number;
  onUp: () => void;
  onPickUp: (day: number) => void;
}
/** Every day, by its books when there are several. The one you're in starts open. */
function Schedule(p: Days) {
  const { plan } = p.open;
  // the readings never change, only how far you are in them
  const parts = useMemo(() => planParts(plan), [plan.id, plan.pace, plan.units.length]);
  const [shown, setShown] = useState<ReadonlySet<number>>(() => new Set([(parts.find((x) => p.now !== null && x.from <= p.now && p.now <= x.to) ?? parts[0]!).from]));
  if (parts.length === 1)
    return (
      <div className="b-rows">
        <DayRows {...p} from={1} to={p.days} />
      </div>
    );
  return (
    <div className="b-stack">
      {parts.map((x) => {
        const isOpen = shown.has(x.from);
        const done = p.now === null || p.now > x.to;
        const which = x.from === x.to ? `Day ${x.from}` : `Days ${x.from}–${x.to}`;
        return (
          <div key={x.from} className="b-rows">
            <button
              type="button"
              className="b-row"
              aria-expanded={isOpen}
              onClick={() => {
                const next = new Set(shown);
                if (!next.delete(x.from)) next.add(x.from);
                setShown(next);
              }}
            >
              <h3 className={done ? 'b-soft' : undefined} style={{ flex: 1 }}>
                {x.name}
              </h3>
              {x.name === which ? null : <span className="b-ref b-soft">{which}</span>}
              {done ? <Done size={20} /> : null}
              <Icon name={isOpen ? 'down' : 'right'} size={16} />
            </button>
            {isOpen ? <DayRows {...p} from={x.from} to={x.to} /> : null}
          </div>
        );
      })}
    </div>
  );
}
const Done = ({ size }: { size: number }) => (
  <span className="b-disc" data-done="" style={{ width: size, height: size }}>
    <Icon name="check" size={size * 0.62} weight={2.6} />
    <span className="b-hide">read</span>
  </span>
);

function DayRows({ open, up, now, from, to, onUp, onPickUp }: Days & { from: number; to: number }) {
  const { plan, guide, notes } = open;
  const [shown, setShown] = useState<number | null>(null);
  const wrote = new Set(notes.map((n) => n.plan_day));
  return (
    <>
      {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((day) => {
        const done = now === null || day < now;
        const title = guideDay(guide?.guide, day)?.title;
        const opened = shown === day && day !== up;
        return (
          <div key={day}>
            <button type="button" className="b-row" aria-expanded={opened} aria-current={day === now ? 'step' : undefined} onClick={() => (day === up ? onUp() : setShown(opened ? null : day))}>
              {done ? (
                <Done size={26} />
              ) : (
                <span className="b-disc" data-now={day === now ? '' : undefined}>
                  <span className="b-hide">Day </span>
                  {day}
                </span>
              )}
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className={done ? 'b-soft' : undefined}>{portionName(unitsOn(plan, day))}</span>
                {title ? <span className="b-soft b-note"> · {title}</span> : null}
              </span>
              {wrote.has(day) ? (
                <span className="b-soft" title="You wrote here">
                  <Icon name="note" size={16} />
                  <span className="b-hide">You wrote here</span>
                </span>
              ) : null}
            </button>
            {opened ? (
              <div className="b-opened">
                <DayNote open={open} day={day} />
                <Readings plan={plan} day={day} />
                <AfterReading open={open} day={day} />
                {day === now ? null : (
                  <Btn small style={{ marginTop: 16 }} onClick={() => onPickUp(day)}>
                    {done ? 'Go back to this day' : 'Skip ahead to this day'}
                  </Btn>
                )}
              </div>
            ) : null}
          </div>
        );
      })}
    </>
  );
}

// ----------------------------------------------------- the end of the reading

interface Ending {
  plan: Plan;
  day: number;
  days: number;
  asks: Ask[];
  /** this chapter is only one of today's, and the next of them is somewhere else in the Bible */
  to: NonNullable<ReturnType<typeof planHere>>['to'];
}
/**
 * Under the last chapter of a day's reading: mark it read without leaving the
 * page, and go on to whatever your plan has after it. When a day reads from
 * several places, each of them leads on to the next. Any other chapter ends as
 * it always has.
 */
export function PlanFoot({ book, chapter }: { book: number; chapter: number }) {
  const { now: here } = useDesk(
    async (): Promise<Ending | null> => {
      const [plans, guides] = await Promise.all([desk.plans(), desk.guides()]);
      const going = plans.filter((plan) => plan.cursor < plan.units.length).map((plan) => ({ plan, ...planDay(plan) }));
      const its = planHere(going, idOf(book, chapter, 0) / 1000, readingBy);
      return its && { ...its.its, asks: asksOn(guides.get(its.its.plan.id)?.guide, its.its.day), to: its.to };
    },
    [book, chapter],
    ['plans'],
  );
  // once it's read the plan has moved on, and this page still says so
  const [read, setRead] = useState<Ending | null>(null);
  useEffect(() => {
    if (here && !here.to) setRead((r) => (r?.plan.id === here.plan.id ? null : r)); // you went back to this day
  }, [here]);
  const e = read ?? here;
  if (!e) return null;
  const { plan, day, days, asks, to } = e;
  const next = day < days ? unitsOn(plan, day + 1) : [];
  const today = unitsOn(plan, day);
  // another day may read the rest of this chapter
  const part = to || isWholeChapter(today.at(-1)!) ? '' : portionName(today.slice(-1));
  const toDay = () => go({ room: 'plans', id: plan.id, day });
  return (
    <section className="b b-card b-planfoot" aria-label={plan.name}>
      {read ? <Done size={26} /> : null}
      <div style={{ flex: 1, minWidth: 150 }}>
        <h3>{plan.name}</h3>
        <p className="b-ref b-soft" style={{ margin: 0 }}>
          Day {day} / {days}
          {to ? ` · reading ${to.at} / ${to.of}` : ''}
          {part ? ` · ${part}` : ''}
          {read ? ' · read' : ''}
        </p>
      </div>
      {to ? (
        <Btn onClick={() => readUnit(to.next, plan.id)}>Next: {portionName([to.next])}</Btn>
      ) : read ? (
        <>
          {asks.length ? <Btn onClick={toDay}>Now {afterWords(asks)}</Btn> : null}
          {next[0] ? <Btn onClick={() => readUnit(next[0]!, plan.id)}>Next: {startsWith(next)}</Btn> : null}
        </>
      ) : (
        <Btn
          kind="gold"
          icon="check"
          onClick={() => {
            setRead(e);
            desk.advancePlan(plan.id, plan.pace).then(
              () => asks.length && toDay(),
              (x) => (setRead(null), tell(says(x))),
            );
          }}
        >
          {paceOf(plan) > 1 ? `Mark day ${day} read` : 'Mark read'}
        </Btn>
      )}
    </section>
  );
}
