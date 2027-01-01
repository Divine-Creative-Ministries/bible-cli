/**
 * Where else a chapter's words are heard: the 66 books in a row, with an arc
 * from this one to each passage, and under them the passages themselves, with
 * the words both verses have picked out. Press an arc or a passage to read it.
 */
import { nameWide } from '@bible-cli/facts/letters';
import { arcAt, arcsOf, namesUnder } from '@bible-cli/scripture/arcs';
import { clearest, type Echoing, type Heard } from '@bible-cli/scripture/heard';
import { chapterName, passageName } from '@bible-cli/scripture/names';
import { type CSSProperties, type MouseEvent, useMemo, useState } from 'react';
import { many } from '../art';
import { short } from './parts';
import { useWay, useWide } from './way';

const NAME = 14.5;
/** How near an arc the pointer has to be. */
const REACH = 44;

/** `on` is the one that's lit, by its place in `all`. */
function Arcs({ all, book, chapter, on, pick, read }: { all: readonly Heard[]; book: number; chapter: number; on: number; pick: (n: number) => void; read: (n: number) => void }) {
  const { ref, wide } = useWide<HTMLDivElement>();
  const p = useMemo(() => (wide ? arcsOf(all, book, wide) : null), [all, book, wide]);
  const lit = all[on]!;
  const there = passageName(lit.there);
  // the page says which chapter this is, so it's the one that's shortened when there's no room for both
  const here = nameWide(passageName(lit.here), NAME) + nameWide(there, NAME) + 12 > wide ? short(lit.here) : passageName(lit.here);
  const arc = p?.arcs.find((a) => a.n === on);
  const names = p && arc ? namesUnder([{ text: here, x: p.from }, { text: there, x: arc.x }], NAME, wide) : [];
  const reached = new Set(all.map((e) => Math.floor(e.there / 1e6)));
  const under = (e: MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return p && arcAt(p, e.clientX - r.left, e.clientY - r.top, REACH);
  };
  return (
    <div
      ref={ref}
      className="b-arcs"
      role="slider"
      tabIndex={0}
      aria-label={`Where else ${chapterName(book, chapter)} is heard, ${many(all.length, 'passage')}`}
      aria-valuemin={1}
      aria-valuemax={all.length}
      aria-valuenow={on + 1}
      aria-valuetext={`${passageName(lit.here)} and ${there}`}
      onPointerMove={(e) => {
        const n = under(e);
        if (n !== null && n !== on) pick(n);
      }}
      onClick={(e) => {
        const n = under(e);
        if (n !== null) read(n);
      }}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!by && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        if (by) pick((on + by + all.length) % all.length);
        else read(on);
      }}
    >
      {p && arc ? (
        <svg width={wide} height={p.base + 52} aria-hidden="true">
          {p.books.map((x, i) => {
            const has = i + 1 === book || reached.has(i + 1);
            return <rect key={i} data-has={has ? '' : undefined} x={x - p.mark / 2} y={p.base + 5} width={p.mark} height={has ? 11 : 6} rx={p.mark / 2} />;
          })}
          {/* drawn from this chapter to the other, one after another */}
          {p.arcs.map((a) => (
            <path key={a.n} d={a.d} pathLength={1} style={{ '--wait': `${Math.round((a.n / all.length) * 340)}ms` } as CSSProperties} />
          ))}
          <path className="lit" d={arc.d} pathLength={1} style={{ '--wait': `${Math.round((on / all.length) * 340)}ms` } as CSSProperties} />
          <circle className="far" cx={arc.x} cy={p.base} r={5} />
          <circle className="here" cx={p.from} cy={p.base} r={6.5} />
          <text className="here" x={names[0]} y={p.base + 31} fontSize={NAME}>
            {here}
          </text>
          <text x={names[1]} y={p.base + 31} fontSize={NAME}>
            {there}
          </text>
          <text className="end" x={0} y={p.base + 49} fontSize={10.5}>
            Genesis
          </text>
          <text className="end last" x={wide} y={p.base + 49} fontSize={10.5}>
            Revelation
          </text>
        </svg>
      ) : null}
    </div>
  );
}

/** Verses of this passage, each over the ones it's heard in, with the words they share on gold. */
function Groups({ groups, on, start, read }: { groups: readonly Echoing[]; on?: Heard | undefined; /** the first verse of a page about one verse, which is there already */ start?: number; read: (e: Heard) => void }) {
  return groups.map((g) => (
    <section key={g.verse} className="b-heard">
      {start === g.verse && groups.length === 1 ? null : (
        <p className="b-quote">
          <span className="b-num">{short(g.verse)}</span>
          {g.words}
        </p>
      )}
      <div className="b-rows">
        {g.heard.map((e) => (
          <button key={e.there} type="button" className="b-row b-hears" data-lit={on === e ? '' : undefined} onClick={() => read(e)}>
            <span className="b-ref">{passageName(e.there)}</span>
            {e.words.length ? <span className="b-quote">{e.words.map((w, i) => (w.both ? <mark key={i}>{w.s}</mark> : w.s))}</span> : null}
          </button>
        ))}
      </div>
    </section>
  ));
}

export function Echoes({ groups, book, chapter }: { groups: readonly Echoing[]; book: number; chapter: number }) {
  const { see } = useWay();
  const all = useMemo(() => groups.flatMap((g) => g.heard), [groups]);
  const [on, setOn] = useState(() => clearest(all));
  const read = (e: Heard) => {
    setOn(all.indexOf(e));
    see(e);
  };
  return (
    <>
      <div className="b-card">
        <Arcs all={all} book={book} chapter={chapter} on={Math.min(on, all.length - 1)} pick={setOn} read={(n) => read(all[n]!)} />
      </div>
      <Groups groups={groups} on={all[on]} read={read} />
    </>
  );
}
/** The same without the arcs, for a verse or two. */
export function EchoRows({ groups, start }: { groups: readonly Echoing[]; start: number }) {
  const { see } = useWay();
  return <Groups groups={groups} start={start} read={see} />;
}
