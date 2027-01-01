/** Reading with a plan, and what your reading adds up to. */
import { asksOn, guideDay, type Plan, type ReadyPlanId } from '@bible-cli/api-schema';
import { chapterName } from '@bible-cli/scripture/names';
import { afterWords, handPicked, paceOf, planDay, planWords, portionName, unitsOn } from '@bible-cli/study/plans';
import { readyDays, readyPlans } from '@bible-cli/study/ready';
import { lengths, spent, spoken, yearOf } from '@bible-cli/study/year';
import { BOOKS, byBookNum, planDays } from '@divine-creative-ministries/bible-core';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ago, Btn, Empty, Fan, Icon, IconBtn, many, Over, Seg, Trouble } from './art';
import { desk, says, useDesk, type PlanGuide } from './desk';
import { Meter, PlanRoom, readUnit } from './Plan';
import { Top } from '~/bible/Room';
import { go, openChapter, tell, useRoom } from './state';

const TABS = [
  { value: 'plans', label: 'Plans' },
  { value: 'history', label: 'History' },
] as const;

export function Plans() {
  const where = useRoom((s) => s.where);
  return where.room === 'plans' && where.id ? <PlanRoom key={where.id} id={where.id} /> : <List />;
}

function List() {
  const [tab, setTab] = useState<'plans' | 'history'>('plans');
  const [making, setMaking] = useState(false);
  const { now, trouble } = useDesk(async () => ({ plans: await desk.plans(), guides: await desk.guides() }), [], ['plans']);
  const plans = now?.plans;
  const reading = plans?.find((p) => p.cursor < p.units.length);
  return (
    <>
      <Top title="Plans">
        <Seg says="What to show" of={TABS} is={tab} pick={setTab} />
        <IconBtn icon="plus" says="New plan" onClick={() => setMaking(true)} />
      </Top>
      <div className="b-page b-scroll" key={tab}>
        <div className="b-inner">
          <Trouble says={trouble} />
          {tab === 'history' ? (
            <History />
          ) : (
            <div className="b-stack" style={{ gap: 14 }}>
              <Reading />
              {plans?.map((p) => (
                <PlanCard key={p.id} plan={p} guide={now?.guides.get(p.id)} today={p.id === reading?.id} />
              ))}
              {plans && !plans.length ? (
                <div className="b-card" style={{ padding: '22px 24px' }}>
                  <h2>Read with a plan</h2>
                  <p className="b-soft" style={{ margin: '4px 0 16px' }}>
                    Start with John, the Psalms or the whole Bible, or choose your own. No streaks: a missed day just waits for you.
                  </p>
                  <Btn kind="main" icon="plus" onClick={() => setMaking(true)}>
                    New plan
                  </Btn>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
      {making ? <NewPlan close={() => setMaking(false)} /> : null}
    </>
  );
}

const ALL = BOOKS.reduce((n, b) => n + b.chapters, 0);

/** A page of the fan per book: the share of its chapters you've read, or the time you've spent there this year. */
function Reading() {
  const [view, setView] = useState<'chapters' | 'time'>('chapters');
  const [on, setOn] = useState<number | null>(null);
  const year = new Date().getFullYear();
  const { now: read } = useDesk(() => desk.chaptersRead(), [], ['history']);
  const { now: seconds } = useDesk(() => desk.timeByBook(year), [year], ['time']);
  const fan = useMemo(() => {
    const got = read ?? new Map<number, Set<number>>();
    if (view === 'chapters') {
      const n = [...got.values()].reduce((sum, s) => sum + s.size, 0);
      return {
        values: BOOKS.map((b) => (got.get(b.bookNum)?.size ?? 0) / b.chapters),
        says: `You’ve read in ${got.size} of 66 books, ${n} of ${ALL} chapters`,
        of: (b: number | null) => ({ label: b ? byBookNum.get(b)!.name : got.size ? 'You’ve read in' : 'Your reading fills this in', value: b ? `${got.get(b)?.size ?? 0} of ${byBookNum.get(b)!.chapters} chapters` : `${got.size} of 66 books`, small: `${n.toLocaleString()} of ${ALL.toLocaleString()} chapters` }),
      };
    }
    const y = yearOf(year, seconds ?? []);
    const books = many(y.books, 'book');
    return {
      values: lengths(y.seconds),
      says: y.top.length ? `This year you’ve spent ${spoken(y.total)} in ${books}` : 'The time you spend in each book this year shows up here.',
      of: (b: number | null) => ({ label: b ? byBookNum.get(b)!.name : y.top.length ? 'Most time in' : 'Your reading fills this in', value: b ? (y.seconds[b - 1] ? spent(y.seconds[b - 1]!) : 'Not yet') : (y.top[0]?.name ?? 'Your year so far'), small: y.top.length ? `${spent(y.total)} in ${books}` : `${year}` }),
    };
  }, [view, read, seconds, year]);
  const { label, value, small } = fan.of(on);
  return (
    <section className="b-panel b-reading" data-gold="">
      <Fan values={fan.values} max={1} width="min(300px, 100%)" says={fan.says} onBook={setOn} />
      <div style={{ flex: 1, minWidth: 200 }}>
        <p>{label}</p>
        <h2 style={{ fontSize: 30, lineHeight: 1.15 }}>{value}</h2>
        <p className="b-ref">{small}</p>
        <div style={{ marginTop: 14 }}>
          <Seg
            says="What the fan shows"
            is={view}
            pick={setView}
            of={[
              { value: 'chapters', label: 'Chapters read' },
              { value: 'time', label: 'Time this year' },
            ]}
          />
        </div>
      </div>
    </section>
  );
}

/** Where a plan stands, in a few lines. The card opens the whole of it. */
function PlanCard({ plan: p, guide, today }: { plan: Plan; guide: PlanGuide | undefined; today: boolean }) {
  const next = p.units.slice(p.cursor, p.cursor + paceOf(p));
  const last = today ? p.units.slice(Math.max(0, p.cursor - 2), p.cursor) : [];
  const done = p.cursor >= p.units.length;
  const { day, days } = planDay(p);
  const title = done ? undefined : guideDay(guide?.guide, day)?.title;
  const asks = asksOn(guide?.guide, day);
  const open = (read?: number) => go({ room: 'plans', id: p.id, ...(read ? { day: read } : null) });
  return (
    <article className="b-card b-opens">
      <header className="b-line" style={{ flexWrap: 'nowrap' }}>
        <h2 style={{ flex: 1, minWidth: 0 }}>
          {/* its edges are the card's, so a click anywhere but on another button opens it */}
          <button type="button" className="b-plain b-whole" title="Open the whole plan" onClick={() => open()}>
            {p.name}
          </button>
        </h2>
        <span className="b-ref">{done ? 'Finished' : `Day ${day} / ${days}`}</span>
        <Icon name="right" size={17} />
      </header>
      <p className="b-soft b-note" style={{ marginBottom: 12 }}>
        {planWords(p)}
        {handPicked(p) ? '' : ` · ${p.cursor} of ${p.units.length} read`}
      </p>
      <Meter plan={p} />
      {today ? (
        <div style={{ marginTop: 12 }}>
          {last.map((u) => (
            <div key={u.start} className="b-unit b-soft">
              <Icon name="check" size={17} />
              <span>{portionName([u])}</span>
            </div>
          ))}
          {title ? <p style={{ margin: '6px 0' }}>{title}</p> : null}
          {next.map((u) => (
            <div key={u.start} className="b-unit">
              <Icon name="bible" size={17} />
              <h3 style={{ flex: 1 }}>{portionName([u])}</h3>
              <Btn small aria-label={`Read ${portionName([u])}`} onClick={() => readUnit(u, p.id)}>
                Read
              </Btn>
            </div>
          ))}
          <div className="b-line" style={{ marginTop: 12, gap: 14 }}>
            <Btn
              kind="gold"
              icon="check"
              onClick={() =>
                desk.advancePlan(p.id, p.pace).then(
                  () => asks.length && open(day),
                  (e) => tell(says(e)),
                )
              }
            >
              {next.length > 1 ? `Mark all ${next.length} read` : 'Mark read'}
            </Btn>
            {asks.length ? <span className="b-soft b-note">Then {afterWords(asks)}</span> : null}
          </div>
        </div>
      ) : next[0] ? (
        <Btn small style={{ marginTop: 14 }} onClick={() => readUnit(next[0]!, p.id)}>
          Read {portionName([next[0]])}
        </Btn>
      ) : null}
    </article>
  );
}

/** A few plans are ready, and pressing one says a little more about it before anything begins. The last is for a stretch and a pace of your own. */
function NewPlan({ close }: { close: () => void }) {
  const [open, setOpen] = useState<ReadyPlanId | 'own' | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  // on to its own page, where the first day's reading is ready to open
  const start = (work: Promise<string>) => work.then((id) => (close(), go({ room: 'plans', id })), (e) => setTrouble(says(e)));
  const row = (id: ReadyPlanId | 'own') => ({ open: open === id, press: () => setOpen(open === id ? null : id) });
  return (
    <Over says="New plan" close={close} width={520}>
      <div className="b-line" style={{ justifyContent: 'space-between', padding: '22px 24px 8px' }}>
        <h2>New plan</h2>
        <IconBtn icon="close" says="Close" onClick={close} />
      </div>
      <div className="b-choices b-scroll">
        {readyPlans.map((p, i) => (
          <Choice key={p.id} name={p.name} line={p.line} days={readyDays(p)} first={i === 0} {...row(p.id)}>
            {p.about ? <p>{p.about}</p> : null}
            <p className="b-soft">Day 1: {portionName(unitsOn({ pace: p.pace, units: p.units() }, 1))}</p>
            <Btn kind="main" aria-label={`Start ${p.name}`} style={{ alignSelf: 'flex-start' }} onClick={() => void start(desk.startReady(p.id))}>
              Start plan
            </Btn>
          </Choice>
        ))}
        <Choice name="Something else" line="Any book or chapters, at your own pace." {...row('own')}>
          <Own start={(p) => void start(desk.makePlan(p))} />
        </Choice>
        <Trouble says={trouble} />
      </div>
    </Over>
  );
}

function Choice({ name, line, days, first, open, press, children }: { name: string; line: string; days?: number; first?: boolean; open: boolean; press: () => void; children: ReactNode }) {
  const row = useRef<HTMLElement>(null);
  // the lower ones open under the edge of the box
  useEffect(() => void (open && row.current?.scrollIntoView({ block: 'nearest' })), [open]);
  return (
    <section ref={row} className="b-choice">
      <button type="button" data-first={first ? '' : undefined} aria-expanded={open} onClick={press}>
        <span style={{ flex: 1 }}>
          <strong>{name}</strong>
          <span className="b-soft">{line}</span>
        </span>
        {days ? <span className="b-ref b-soft">{many(days, 'day')}</span> : null}
        <Icon name={open ? 'down' : 'right'} size={16} />
      </button>
      {open ? <div className="b-stack">{children}</div> : null}
    </section>
  );
}

/** A stretch of the Bible in your own words, and how much of it a day. */
function Own({ start }: { start: (p: { name: string; scope: string; pace: number }) => void }) {
  const [scope, setScope] = useState('');
  const [name, setName] = useState('');
  const [pace, setPace] = useState(1);
  const asked = scope.trim();
  const words = asked.replace(/^gospel of /i, '');
  const { now: n } = useDesk(() => (words ? desk.scope(words) : Promise.resolve(undefined)), [words]);
  return (
    <form
      className="b-stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (n) start({ name: name.trim() || asked, scope: words, pace });
      }}
    >
      <label>
        What to read: a book, chapters or a range
        <input className="b-field" autoFocus value={scope} placeholder="Romans, or Isaiah 40-55" spellCheck={false} style={{ marginTop: 6 }} onChange={(e) => setScope(e.target.value)} />
      </label>
      <label>
        Name, if you like
        <input className="b-field" value={name} style={{ marginTop: 6 }} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="b-line" style={{ justifyContent: 'space-between', margin: '4px 0' }}>
        <span>Chapters a day</span>
        <Seg says="Chapters a day" is={String(pace)} pick={(v) => setPace(Number(v))} of={['1', '2', '3', '4', '5'].map((v) => ({ value: v, label: v }))} />
      </div>
      <p className={words && n === null ? 'b-error' : 'b-ref'} aria-live="polite" style={{ minHeight: 22 }}>
        {!words ? '' : n ? `${many(n, 'chapter')}, ${many(planDays(n, pace), 'day')}` : n === null ? 'That isn’t a passage we recognize yet.' : ''}
      </p>
      <Btn kind="main" type="submit" disabled={!words || !n} style={{ alignSelf: 'flex-start' }}>
        Start plan
      </Btn>
    </form>
  );
}

function History() {
  const { now: all, trouble } = useDesk(() => desk.history(), [], ['history']);
  if (trouble) return <Trouble says={trouble} />;
  if (!all) return null;
  if (!all.length) return <Empty title="No history yet">Chapters you stay with are listed here.</Empty>;
  let day = '';
  return (
    <div>
      {all.slice(0, 400).map((r) => {
        const d = ago(r.read_at);
        const head = d !== day;
        day = d;
        return (
          <div key={r.id}>
            {head ? <h3 className="b-section">{d}</h3> : null}
            <button type="button" className="b-unit b-unit-link" onClick={() => openChapter(r.book, r.chapter)}>
              <h3 style={{ flex: 1 }}>{chapterName(r.book, r.chapter)}</h3>
              <span className="b-ref b-soft">{r.translation}</span>
              <span className="b-ref b-soft" style={{ minWidth: 70, textAlign: 'right' }}>
                {new Date(r.read_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
