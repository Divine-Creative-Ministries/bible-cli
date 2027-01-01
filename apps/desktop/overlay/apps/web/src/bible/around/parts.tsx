/** What the pages around a passage are made of. */
import type { Named, Person } from '@bible-cli/facts';
import { lettersIn, VERSIONS, type Footnote, type Version } from '@bible-cli/footnotes';
import type { Here } from '@bible-cli/scripture/here';
import { passageName } from '@bible-cli/scripture/names';
import type { Essay, VerseNote } from '@bible-cli/study-notes';
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { Top } from '~/bible/Room';
import { Icon, IconBtn, Seg, Trouble } from '../art';
import { Passages } from '../Side';
import { useRoom } from '../state';
import { saysOf, upper } from './says';
import { useTitle, useWaited, useWay } from './way';
import { Marked } from './Words';

/** `ready` is false until what the page can't do without has been read. */
export function Page({ title, said, top, credit, trouble, ready, children }: { title: string | undefined; /** the page beside it says so already */ said?: boolean; /** under the title */ top?: ReactNode; credit?: string | undefined; trouble?: string | null; ready: boolean; children: ReactNode }) {
  const { where, back } = useWay();
  // the address and the way back say what it's called too
  useTitle(title, () => useRoom.setState({}));
  const slow = useWaited(500);
  const body = (
    <>
      <Trouble says={ready ? null : (trouble ?? null)} />
      {ready ? (
        <>
          {top}
          {children}
          {credit ? <p className="b-credit">{credit}</p> : null}
        </>
      ) : trouble ? null : (
        <p className="b-soft b-waits" role="status">
          {slow ? 'Opening it…' : ''}
        </p>
      )}
    </>
  );
  if (where === 'room')
    return (
      <>
        <Top title={title ?? ' '} />
        <div className="b-page b-scroll">
          <div className="b-inner b-pg">{body}</div>
        </div>
      </>
    );
  return (
    <>
      <header className="b-pg-top" data-said={said && !back ? '' : undefined}>
        {back ? <IconBtn icon="return" says="Back" onClick={back} /> : null}
        <h2 className={said && !back ? 'b-hide' : undefined}>{title ?? ' '}</h2>
      </header>
      <div className="b-page b-scroll">
        <div className="b-pg">{body}</div>
      </div>
    </>
  );
}

/** Something to press that leads on, with a line about it. */
export function Row({ title, says, label, left, right, act, href, turn }: { title: ReactNode; says?: ReactNode; label?: string; left?: ReactNode; right?: ReactNode; act?: () => void; /** a page somewhere else */ href?: string; /** it opens here, and which way it will go */ turn?: 'up' | 'down' }) {
  const body = (
    <>
      {left}
      <span className="b-tells">
        <b>{title}</b>
        {says ? <span className="b-note b-soft">{says}</span> : null}
      </span>
      {right ? <span className="b-ref b-soft">{right}</span> : null}
      <Icon name={href ? 'external' : (turn ?? 'right')} size={15} />
    </>
  );
  if (href)
    return (
      <a className="b-row b-to" href={href} target="_blank" rel="noopener noreferrer">
        {body}
      </a>
    );
  return (
    <button type="button" className="b-row b-to" aria-label={label} aria-expanded={turn ? turn === 'up' : undefined} onClick={act}>
      {body}
    </button>
  );
}

/** The first few of a list, and the rest when they're asked for. `under` is for what the ones on show need said about them. */
export function Few<T>({ all, few, row, under }: { all: readonly T[]; few: number; row: (one: T, i: number) => ReactNode; under?: (shown: readonly T[]) => ReactNode }) {
  const [every, setEvery] = useState(false);
  // a button for one more would take the room the one needs
  const shown = every || all.length <= few + 1 ? all : all.slice(0, few);
  return (
    <>
      <div className="b-rows">
        {shown.map(row)}
        {shown.length < all.length ? (
          <button type="button" className="b-row b-to" onClick={() => setEvery(true)}>
            <span className="b-tells">
              <b>Show all {all.length}</b>
            </span>
            <span className="b-ref b-soft">+{all.length - shown.length}</span>
          </button>
        ) : null}
      </div>
      {under?.(shown)}
    </>
  );
}
/** A long list, a stretch at a time: the next one is drawn when you're nearly there. */
export function Endless<T>({ all, by, draw }: { all: readonly T[]; by: number; draw: (some: readonly T[], at: number) => ReactNode }) {
  const [many, setMany] = useState(1);
  const end = useRef<HTMLDivElement>(null);
  const more = many * by < all.length;
  useEffect(() => setMany(1), [all]);
  useEffect(() => {
    if (!more) return;
    const near = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setMany((n) => n + 1), { root: end.current!.closest('.b-page'), rootMargin: '900px' });
    near.observe(end.current!);
    return () => near.disconnect();
  }, [more, many]);
  return (
    <>
      {Array.from({ length: Math.min(many, Math.ceil(all.length / by)) }, (_, i) => (
        <Fragment key={i}>{draw(all.slice(i * by, (i + 1) * by), i * by)}</Fragment>
      ))}
      {more ? <div ref={end} style={{ height: 1 }} /> : null}
    </>
  );
}
/** Verses to read, each with its words. */
export function Verses({ of }: { of: ReadonlyArray<{ start: number; end: number }> }) {
  const { read } = useWay();
  return <Passages of={of} open={read} />;
}
/** The parts a page is in, by name. */
export const Tabs = <K extends string>({ of, is, pick, says }: { of: ReadonlyArray<{ value: K; label: string }>; is: K; pick: (v: K) => void; says: string }) => (
  <div className="b-parts">
    <Seg says={says} of={of} is={is} pick={pick} />
  </div>
);
export const Label = ({ children }: { children: ReactNode }) => <h3 className="b-section">{children}</h3>;

/** "4:5", in a book you know you're in. */
export const short = (verse: number) => `${Math.floor(verse / 1000) % 1000}:${verse % 1000}`;

export function NamedRow({ here: { it, verses }, all }: { here: Here<Named>; all: readonly Person[] }) {
  const { go } = useWay();
  const says = saysOf(it, all);
  const first = verses[0]!;
  return <Row title={it.name} says={says} right={short(first)} label={`${it.name}. ${says ? `${says}. ` : ''}${passageName(first)}`} act={() => go({ at: 'named', id: it.id, from: first })} />;
}
export function EssayRow({ essay }: { essay: Essay }) {
  const { go } = useWay();
  return <Row title={essay.title} says={`A short essay at ${passageName(essay.start, essay.end)}`} act={() => go({ at: 'essay', id: essay.id })} />;
}

/** What the study notes say about a verse or a passage. */
export function NoteCard({ note }: { note: VerseNote }) {
  const { see } = useWay();
  return (
    <article className="b-card b-says">
      <button type="button" className="b-link b-ref" aria-label={`${passageName(note.start, note.end)}. Shows what it says`} onClick={() => see(note)}>
        {note.on}
      </button>
      {note.points.length > 1 ? (
        <ul>
          {note.points.map((words, i) => (
            <li key={i}>
              <Marked words={words} />
            </li>
          ))}
        </ul>
      ) : (
        <p>
          <Marked words={note.points[0] ?? ''} />
        </p>
      )}
    </article>
  );
}

/** What the translators of the version that's open put under their page: the words each is on, what it says, and what its letters stand for. */
export function Footnotes({ all, open, few, verse }: { all: readonly Footnote[]; open: Version; few: number; /** the one the page is about, so its number needn't be said again */ verse?: number | undefined }) {
  return (
    <Few
      all={all}
      few={few}
      row={(n, i) => (
        <div key={i} className="b-under-page">
          {n.verse !== verse || n.on ? (
            <span className="b-soft">
              {n.verse !== verse ? <span className="b-ref">{short(n.verse)}</span> : null}
              {n.on ? <i className="b-on">{n.on}</i> : null}
            </span>
          ) : null}
          <p>
            <Marked words={n.words} />
          </p>
          {n.version === open ? null : <span className="b-note b-soft">From the {VERSIONS[n.version]}</span>}
        </div>
      )}
      under={(shown) => {
        const letters = lettersIn(shown).join(' ');
        return letters ? <p className="b-note b-soft b-letters">{letters}</p> : null;
      }}
    />
  );
}

/** A name to press. Somebody no verse names has no page, so theirs is only words. */
export function Name({ name, maybe, after, act }: { name: string; maybe?: boolean | undefined; /** their age */ after?: string | undefined; act?: (() => void) | undefined }) {
  const words = (
    <>
      {maybe ? <span className="b-note b-soft">perhaps </span> : null}
      {name}
      {after ? <span className="b-ref b-soft">{after}</span> : null}
    </>
  );
  return act ? (
    <button type="button" className="b-named" aria-label={`${maybe ? 'perhaps ' : ''}${name}${after ? `, ${after}` : ''}`} onClick={act}>
      {words}
    </button>
  ) : (
    <span className="b-named">{words}</span>
  );
}
/** Several, each a way to their own page, or to wherever `pick` leads. */
export function Names({ all, pick }: { all: ReadonlyArray<{ x: Named; from: number; maybe?: boolean }>; pick?: (x: Named) => void }) {
  const { go } = useWay();
  return (
    <div className="b-names">
      {all.map(({ x, from, maybe }) => (
        <Name key={x.id} name={x.name} maybe={maybe} act={() => (pick ? pick(x) : go({ at: 'named', id: x.id, from }))} />
      ))}
    </div>
  );
}

/** Things to know, each under its name. */
export function Known({ rows }: { rows: ReadonlyArray<readonly [name: string, value: ReactNode]> }) {
  const has = rows.filter(([, value]) => value);
  if (!has.length) return null;
  return (
    <dl className="b-card b-known">
      {has.map(([name, value]) => (
        <Fragment key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
/** One of a few to choose. */
export function Choices<K extends string>({ all, on, pick, says }: { all: ReadonlyArray<{ key: K; name: string }>; on: K; pick: (key: K) => void; says: string }) {
  return (
    <div className="b-choose" role="group" aria-label={says}>
      {all.map(({ key, name }) => (
        <button key={key} type="button" className="b-chip" aria-pressed={key === on} data-on={key === on ? '' : undefined} onClick={() => pick(key)}>
          {name}
        </button>
      ))}
    </div>
  );
}
