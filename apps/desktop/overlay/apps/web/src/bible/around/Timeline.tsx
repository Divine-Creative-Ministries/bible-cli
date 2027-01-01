/**
 * Time, going down: who ruled, who spoke and who lived side by side. The line
 * stands at the year of the chapter, or in the middle of somebody's life, and
 * the card under it says who it crosses. Drag its year, or press the picture,
 * and it goes to another. Where everything stands and every date come from
 * packages/facts.
 */
import { nameWide } from '@bible-cli/facts/letters';
import { ABOUT_DATES, handleWords, isIn, lineAt, lineParts, lineWords, nextChange, pictureOf, restOf, startFor, stageOf, stepFrom, SURE, whenWords, whoIn, yearAt, yOf, type Bar, type Chart, type Group, type Picture, type Seen, type When, type Words } from '@bible-cli/facts/time';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { Fragment, memo, useMemo, useRef, useState } from 'react';
import { CLICK } from '~/bible/place';
import { Btn } from '../art';
import { Name } from './parts';
import { useWay, useWide } from './way';

/** Over the picture, for the names of its columns. */
const TOP = 26;
type Lined = Exclude<Chart, 'exodus'>;

function Said({ t, soft, plot }: { t: Words; soft?: boolean; plot?: boolean }) {
  const where = t.turned ? { transform: `translate(${t.x + t.size * 0.36} ${t.y}) rotate(-90)` } : { x: t.x, y: t.y + t.size * 0.36 };
  return (
    <text {...where} fontSize={t.size} className={plot ? 'plot' : undefined} fillOpacity={soft ? 0.78 : undefined}>
      {t.text}
    </text>
  );
}
function Block({ b }: { b: Bar }) {
  const edge = b.look === 'empire' || b.look === 'loose' || b.look === 'thing' || b.look === 'prophet';
  const round = Math.min(8, b.h / 2.4);
  return (
    <>
      {b.tail?.map((t, i) => <rect key={i} x={t.x} y={t.y} width={t.w} height={t.h} rx={i ? 0 : 4} />)}
      <rect className="body" x={b.x + (edge ? 0.7 : 0)} y={b.y} width={b.w - (edge ? 1.4 : 0)} height={b.h} rx={round} />
      {/* whose page this is. Inside its edge, which can be the edge of the picture */}
      {b.here ? <rect className="own" x={b.x + 1} y={b.y + 1} width={b.w - 2} height={Math.max(b.h - 2, 1)} rx={Math.max(round - 1, 1)} /> : null}
    </>
  );
}

/** Everything that stays where it is while the line moves. The line makes way for a name, so it never strikes one out. */
const Drawing = memo(function Drawing({ p, w, year, start }: { p: Picture; w: When; year: number; start: number }) {
  const line = w.chart === 'exodus' ? null : lineAt(w.chart, start, year);
  const lit = (b: Bar) => ((w.chart === 'exodus' ? !!b.here : isIn(b, year)) ? '' : undefined);
  // the years this chapter covers, beside the numbers, when they're more than one. Whole lives say it themselves
  const range = !w.era && (w.chart === 'kings' || w.chart === 'church') && w.to > w.from ? [Math.max(yOf(w.chart, start, w.from), 0), Math.min(yOf(w.chart, start, w.to + (w.chart === 'church' ? 1 : 0)), p.high)] : null;
  return (
    <svg width={p.wide} height={p.high + TOP + 8} aria-hidden="true">
      <g transform={`translate(0 ${TOP})`}>
        {p.ticks.map((t) => (
          <Fragment key={t.text}>
            <path className="tick" d={`M${p.left} ${t.y}H${p.wide}`} />
            {line !== null && Math.abs(t.y - line) < 17 ? null : (
              <text className="year plot" x={0} y={t.y + 4} fontSize={11}>
                {t.text}
              </text>
            )}
          </Fragment>
        ))}
        {p.columns.map((col) => (
          <text key={col.title} className="column" x={col.x + col.w / 2} y={-10} fontSize={13.5}>
            {col.title}
          </text>
        ))}
        {range && range[1]! > range[0]! ? <rect className="range" x={p.left - 6} y={range[0]} width={4} height={Math.max(range[1]! - range[0]!, 4)} rx={2} /> : null}
        {p.bars.map((b) => (
          <g key={b.key} className={`bar ${b.look}`} data-lit={lit(b)}>
            <Block b={b} />
          </g>
        ))}
        {line !== null ? lineParts(p, line).map(([from, to]) => <path key={from} className="line" d={`M${from} ${line}H${to}`} />) : null}
        {p.bars.map((b) => (
          <g key={b.key} className={`called ${b.look}`} data-lit={lit(b)} data-out={b.name && (b.name.y > b.y + b.h || b.name.y < b.y) ? '' : undefined}>
            {b.name ? <Said t={b.name} /> : null}
            {b.under ? <Said t={b.under} plot={b.look !== 'empire'} soft /> : null}
          </g>
        ))}
        {p.dots.map((d) => (
          <g key={d.key} className="dot" data-lit={d.year === year ? '' : undefined}>
            <circle cx={d.x} cy={d.y} r={4.5} />
            <text {...(d.words.turned ? { transform: `translate(${d.x + 4} ${d.y + 9}) rotate(-90)`, textAnchor: 'end' } : { x: d.x + 9, y: d.y - 3.5, textAnchor: 'start' })} fontSize={d.words.size}>
              {d.words.text}
            </text>
          </g>
        ))}
        {p.turns.map((t) => {
          const [wide, high] = [Math.max(...t.lines.map((l) => nameWide(l, t.size))) + 14, t.lines.length * 14 + 5];
          return (
            <g key={t.key} className="turn">
              <rect x={t.x - wide / 2} y={t.y - high / 2} width={wide} height={high} rx={9} />
              {t.lines.map((l, i) => (
                <text key={l} x={t.x} y={t.y - high / 2 + 13 + i * 14} fontSize={t.size}>
                  {l}
                </text>
              ))}
            </g>
          );
        })}
      </g>
    </svg>
  );
});

/** Everybody the line crosses, to be read out. */
const aloud = (groups: readonly Group[]) => groups.map((g) => `${g.title}: ${g.all.map((o) => `${o.maybe ? 'perhaps ' : ''}${o.book ? byBookNum.get(o.book)?.name : o.name}${o.age === undefined ? '' : `, ${o.age}`}`).join(', ')}`).join('. ');

export function Timeline({ w, of, about = null, named, beyond }: {
  w: When;
  /** what it's the time of: "Isaiah 7", or somebody's name */
  of: string;
  /** whose page it's on, by their id */
  about?: string | null;
  /** who the chapter names. A prophet nobody can date is still in his own */
  named?: ReadonlySet<string> | undefined;
  /** among all of time: the picture before this one and the one after, for where this one ends. Null at the first and the last */
  beyond?: { up: (() => void) | null; down: (() => void) | null };
}) {
  const { chart } = w;
  const rest = restOf(w);
  const { ref, wide } = useWide<HTMLDivElement>();
  const [{ year, start }, setAt] = useState(() => ({ year: rest, start: startFor(chart, rest) }));
  const p = useMemo(() => (wide ? pictureOf(w, wide, start, about) : null), [w, wide, start, about]);
  const who = useMemo(() => whoIn(chart, year), [chart, year]);
  const held = useRef<{ from: number; y: number } | null>(null);
  const to = (year: number) => setAt((was) => (was.year === year ? was : { ...was, year }));
  const step = (by: -1 | 1) => {
    if (p && (by < 0 ? p.ends.up : p.ends.down)) return beyond?.[by < 0 ? 'up' : 'down']?.();
    if (chart === 'exodus') return;
    const from = stepFrom(chart, start, by);
    // the line stays where it is, and the years go by under it
    setAt({ year: yearAt(chart, from, lineAt(chart, start, year)), start: from });
  };
  /** with the keys: on to whoever comes next, and the picture goes along */
  const next = (by: -1 | 1) => {
    const year_ = nextChange(chart, year, by);
    setAt({ year: year_, start: p && (year_ < p.from || year_ > p.to) ? startFor(chart, year_) : start });
  };
  const lined: Lined | null = chart === 'exodus' ? null : chart;
  return (
    <>
      <div className="b-card b-time">
        <div ref={ref} className="b-drawn" style={{ minHeight: 200 }} role={lined ? undefined : 'img'} aria-label={lined ? undefined : `Timeline of ${of}, with an early and a late date for the Exodus`} onClick={(e) => lined && !(e.target as Element).closest('.hold') && to(yearAt(lined, start, e.clientY - e.currentTarget.getBoundingClientRect().top - TOP))}>
          {p ? <Drawing p={p} w={w} year={year} start={start} /> : null}
          {p && lined ? (
            <div
              className="hold"
              role="slider"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label={`Timeline of ${of}`}
              aria-valuemin={p.from}
              aria-valuemax={p.to}
              aria-valuenow={year}
              aria-valuetext={`${lineWords(chart, year)}. ${aloud(who)}`}
              style={{ top: TOP + lineAt(lined, start, year) - 22, width: p.left + 6 }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                held.current = { from: e.clientY, y: lineAt(lined, start, year) };
              }}
              onPointerMove={(e) => held.current && to(yearAt(lined, start, held.current.y + e.clientY - held.current.from))}
              onPointerUp={() => (held.current = null)}
              onPointerCancel={() => (held.current = null)}
              onKeyDown={(e) => {
                const by = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
                if (!by) return;
                e.preventDefault();
                e.stopPropagation();
                next(by);
              }}
            >
              <i>{handleWords(chart, year)}</i>
            </div>
          ) : null}
        </div>
        {p && (beyond || !(p.ends.up && p.ends.down)) ? (
          <div className="b-half">
            <Btn small icon="up" disabled={p.ends.up && !beyond?.up} onClick={() => step(-1)}>
              Earlier
            </Btn>
            <Btn small icon="down" disabled={p.ends.down && !beyond?.down} onClick={() => step(1)}>
              Later
            </Btn>
          </div>
        ) : null}
      </div>
      <div className="b-card b-there">
        {lined ? <Who w={w} of={of} year={year} who={who} named={named} back={w.era || year === rest ? null : () => setAt({ year: rest, start: startFor(chart, rest) })} /> : <Both w={w} />}
        <Sure w={w} />
      </div>
      {lined ? <p className="b-hide">{CLICK} the picture or drag its year to go to another.</p> : null}
    </>
  );
}

/** Who was there in the year the line is at, each a way to their own page. */
function Who({ w, of, year, who, named, back }: { w: When; of: string; year: number; who: readonly Group[]; named: ReadonlySet<string> | undefined; back: (() => void) | null }) {
  const { go } = useWay();
  const said = whenWords(w);
  const now = !back && (w.from === w.to || w.or) && said ? said : lineWords(w.chart, year);
  return (
    <>
      <div className="b-there-top">
        <div>
          <h3>{now}</h3>
          {said && now !== said ? <p className="b-note b-soft">{`${of}: ${said[0]!.toLowerCase()}${said.slice(1)}`}</p> : null}
        </div>
        {back ? (
          <Btn small icon="back" aria-label={`Back to ${of}`} onClick={back}>
            Back
          </Btn>
        ) : null}
      </div>
      {who.map((g) => (
        <div key={g.title} className="b-lane">
          <span className="b-note b-soft">{g.title}</span>
          <div className="b-names">
            {g.all.map((o) => (
              <Fragment key={o.id ?? `${o.name}${o.book}`}>
                {o.after ? <span className="b-note b-soft">{o.after}</span> : null}
                <Name
                  name={o.book ? byBookNum.get(o.book)!.name : o.name}
                  // nobody has to wonder whether Joel was there on his own page
                  maybe={o.maybe && !(o.id && named?.has(o.id))}
                  after={o.age === undefined ? undefined : String(o.age)}
                  act={o.book ? () => go({ at: 'book', book: o.book! }) : o.id ? () => go({ at: 'named', id: o.id! }) : undefined}
                />
              </Fragment>
            ))}
          </div>
        </div>
      ))}
      {!back && w.more ? <p>{w.more}</p> : null}
    </>
  );
}
/** From Egypt to the judges, with each of the two dates scholars give. */
function Both({ w }: { w: When }) {
  const stage = stageOf(w);
  if (!stage) return null;
  return (
    <>
      <h3>{stage.name}</h3>
      {(['early', 'late'] as const).map((which) => (
        <p key={which}>
          <span className="b-note b-soft">{which === 'early' ? 'If the Exodus was early' : 'If it was late'}</span>
          <br />
          {stage[which]}
        </p>
      ))}
    </>
  );
}
/** How sure the years are, and where they were read. */
function Sure({ w }: { w: When }) {
  const { go, see } = useWay();
  const [first] = w.seen;
  const read = (first: Seen) => {
    if ('note' in first) return go({ at: 'verses', verses: { start: first.note, end: first.note } });
    if ('verse' in first) return see({ start: first.verse, end: first.verse });
    const [kind, id] = String(first.page).split(' ') as [string, string];
    return kind === 'book' ? go({ at: 'book', book: Number(id) }) : go({ at: 'article', id });
  };
  return (
    <div className="b-sure">
      <p className="b-note b-soft">{SURE[w.chart]}</p>
      <div className="b-links b-note">
        {first ? (
          <button type="button" className="b-link" onClick={() => read(first)}>
            {'verse' in first ? 'The verse it’s counted from' : 'Where this date is from'}
          </button>
        ) : null}
        <button type="button" className="b-link" onClick={() => go({ at: 'article', id: ABOUT_DATES[w.chart] })}>
          How Bible dates are worked out
        </button>
      </div>
    </div>
  );
}
