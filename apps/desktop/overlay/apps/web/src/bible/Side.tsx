/** What's beside the page: who and where it names, where it leads, its Greek or Hebrew, other translations, and your own notes. */
import { kindOf } from '@bible-cli/api-schema';
import { cursorBox, cuts, fanPath, pages, R, wedge } from '@bible-cli/open-light/fan';
import { frameFor, threadAt, threadFoot, threadsPath, threadTo } from '@bible-cli/open-light/threads';
import { chapterName, passageName } from '@bible-cli/scripture/names';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { type CSSProperties, type PointerEvent, type ReactNode, useEffect, useMemo, useState } from 'react';
import { Btn, Empty, Fan, IconBtn, many, Orig, Seg, Swatch, Trouble } from './art';
import { useAsk } from '~/bible/ask';
import { CLICK } from '~/bible/place';
import { useLegend } from './Colors';
import { desk, useDesk, type CrossRef } from './desk';
import { NoteCard } from './Journal';
import { late } from './late';
import { NAMES } from './Reader';
import { idOf, lay, openAt, pickedName, showSide, useRoom, type SideTab } from './state';
import { Words } from './Words';

// the maps, the names and the photos are only fetched once they're asked for
const Around = late(async () => (await import('./around/Around')).AroundSide);
const TABS: ReadonlyArray<{ value: SideTab; label: string }> = [
  { value: 'around', label: 'Around' },
  { value: 'links', label: 'Links' },
  { value: 'words', label: 'Words' },
  { value: 'compare', label: 'Compare' },
  { value: 'notes', label: 'Notes' },
];

export function Side() {
  const side = useRoom((s) => s.side)!;
  return (
    <aside className="b-side" aria-label="Beside the page" data-tab={side}>
      <div className="b-side-top">
        <Seg says="What to show beside the page" of={TABS} is={side} pick={showSide} />
        <IconBtn icon="close" says="Close" keys="Esc" onClick={() => showSide(null)} />
      </div>
      {side === 'around' ? (
        <div className="b-side-around">
          <Around />
        </div>
      ) : (
        <div className="b-scroll b-side-body">{side === 'links' ? <Links /> : side === 'words' ? <Words /> : side === 'compare' ? <Compare /> : <Notes />}</div>
      )}
    </aside>
  );
}

/** The picked verses, or the whole chapter when nothing is picked. */
function useAbout() {
  const spot = useRoom((s) => s.spot);
  const picked = useRoom((s) => s.picked);
  const translation = useRoom((s) => s.translation);
  return { spot, picked, translation, chapter: chapterName(spot.book, spot.chapter), lo: idOf(spot.book, spot.chapter, 0) };
}

/** Passages, each with its words. Click one to read it where it is. */
export function Passages({ of, lines = 3, open = openAt }: { of: ReadonlyArray<{ start: number; end: number }>; lines?: number; open?: (start: number, end: number) => void }) {
  const translation = useRoom((s) => s.translation);
  const key = of.map((a) => `${a.start}-${a.end}`).join();
  const { now, trouble } = useDesk(() => desk.quotes(translation, of.map(({ start, end }) => ({ start, end }))), [key, translation]);
  return (
    <div className="b-stack">
      <Trouble says={trouble} />
      {of.map((a, i) => (
        <button key={`${a.start}-${a.end}`} type="button" className="b-card b-pass" onClick={() => open(a.start, a.end)}>
          <span className="b-ref">{passageName(a.start, a.end)}</span>
          <span className="b-quote b-clamp" style={{ '--lines': lines } as CSSProperties}>
            {now?.[i]?.start === a.start ? now[i]!.text : ' '}
          </span>
        </button>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------- links

const FIRST = 12;
const MOST = 240;

function Links() {
  const { spot, picked, chapter, lo } = useAbout();
  /** the passages you followed threads to, one after another */
  const [followed, setFollowed] = useState<Array<{ start: number; end: number }>>([]);
  const [all, setAll] = useState(false);
  const here = `${lo} ${picked.join()}`;
  useEffect(() => {
    setFollowed([]);
    setAll(false);
  }, [here]);
  const stop = followed.at(-1);
  const place = stop ? passageName(stop.start, stop.end) : picked.length ? pickedName(picked) : chapter;
  const from = stop?.start ?? picked[0] ?? lo + 1;
  const { now, trouble } = useDesk(async () => {
    const verses = stop ? Array.from({ length: Math.min(60, stop.end - stop.start + 1) }, (_, i) => stop.start + i) : picked.length ? picked : (await desk.chapter('BSB', spot.book, spot.chapter)).verses.map((v) => v.verse_id);
    return { place, refs: await desk.links(verses) };
  }, [place]);
  if (trouble) return <Trouble says={trouble} />;
  if (!now) return null;
  const { refs } = now;
  return (
    <>
      {stop ? (
        <Btn small icon="return" style={{ marginBottom: 10 }} onClick={() => setFollowed(followed.slice(0, -1))}>
          Back to {followed.length > 1 ? passageName(followed.at(-2)!.start, followed.at(-2)!.end) : picked.length ? pickedName(picked) : chapter}
        </Btn>
      ) : null}
      <Threads key={now.place} place={now.place} from={from} refs={refs} follow={(r) => setFollowed([...followed, { start: r.start, end: r.end }])} />
      {refs.length ? (
        <>
          <p className="b-note b-soft" style={{ margin: '0 2px 10px' }}>
            Strongest first, by votes at OpenBible.info (CC BY)
          </p>
          <Passages of={all ? refs : refs.slice(0, FIRST)} />
          {refs.length > FIRST && !all ? (
            <Btn style={{ margin: '12px auto 0', display: 'flex' }} onClick={() => setAll(true)}>
              Show all {refs.length.toLocaleString()}
            </Btn>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function Threads({ place, from, refs, follow }: { place: string; from: number; refs: CrossRef[]; follow: (r: CrossRef) => void }) {
  const translation = useRoom((s) => s.translation);
  const threads = useMemo(() => refs.slice(0, MOST).map((r) => threadTo(from, r)), [refs, from]);
  const f = useMemo(() => frameFor(threads), [threads]);
  const [on, setOn] = useState<number | null>(null);
  const [kept, setKept] = useState<number | null>(null);
  const at = on ?? kept;
  const one = at === null ? undefined : threads[at];
  const books = new Set(threads.map((t) => t.book));
  const reached = pages.full.filter((p) => books.has(p.book)).map((p) => wedge(p, cuts.full.hole)).join('');
  const { now: words } = useDesk(async () => (one ? { start: one.start, text: await desk.quote(translation, one.start, Math.min(one.end, one.start + 2)) } : null), [one?.start]);
  const find = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const k = Math.max(f.width / r.width, f.height / r.height);
    return threadAt(threads, f.x + f.width / 2 + (e.clientX - r.left - r.width / 2) * k, f.y + f.height / 2 + (e.clientY - r.top - r.height / 2) * k, 16 * k);
  };
  const step = (by: number) => setKept(((kept ?? (by > 0 ? -1 : 0)) + by + threads.length) % threads.length);
  const book = pages.full[Math.floor(from / 1e6) - 1]!;
  const foot = one && threadFoot(one);
  const count = many(refs.length, 'cross-reference');
  return (
    <div className="b-night b-threads">
      {threads.length ? (
        <svg
          viewBox={`${f.x} ${f.y} ${f.width} ${f.height}`}
          role="slider"
          tabIndex={0}
          aria-label={`${place} has ${count} in ${many(books.size, 'book')}`}
          aria-valuemin={1}
          aria-valuemax={threads.length}
          aria-valuenow={(at ?? 0) + 1}
          aria-valuetext={one ? passageName(one.start, one.end) : undefined}
          onPointerMove={(e) => setOn(find(e))}
          onPointerLeave={() => setOn(null)}
          onPointerDown={(e) => setKept(find(e))}
          onKeyDown={(e) => {
            const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
            if (!by) return;
            e.preventDefault();
            step(by);
          }}
        >
          <g style={{ opacity: one ? 0.4 : 1, transition: 'opacity 0.16s' }}>
            <path className="all" d={threadsPath(threads.slice(Math.ceil(threads.length * 0.35)), 1)} />
            <path className="all" style={{ strokeWidth: 1.2, opacity: 0.8 }} d={threadsPath(threads.slice(0, Math.ceil(threads.length * 0.35)), 1)} />
          </g>
          <path className="dim" d={fanPath.full} />
          <path className="lit" d={reached} />
          <rect className="cur" opacity={0.45} {...cursorBox('full')} />
          {one && foot ? (
            <>
              <path className="one" d={threadsPath([one], 1)} />
              <path className="here" d={wedge({ angle: pages.full[one.book - 1]!.angle, wide: pages.full[one.book - 1]!.wide * 1.35 }, cuts.full.hole - 4, R + 3)} />
              <circle className="cur" cx={foot.x} cy={foot.y} r={4} />
            </>
          ) : null}
          <path className="cur" d={wedge({ angle: book.angle, wide: book.wide * 1.35 }, cuts.full.hole - 4, R + 6)} />
        </svg>
      ) : null}
      <div style={{ minHeight: threads.length ? 128 : 0, padding: '12px 6px 0' }}>
        {one ? (
          <>
            <div className="b-line" style={{ flexWrap: 'nowrap' }}>
              <h2 style={{ flex: 1 }}>{passageName(one.start, one.end)}</h2>
              <span className="b-ref b-soft">
                {at! + 1} / {threads.length}
              </span>
            </div>
            <p className="b-quote b-clamp" style={{ fontSize: 14.5, minHeight: 46 }}>
              {words?.start === one.start ? words.text : ''}
            </p>
            <div className="b-line" style={{ marginTop: 8 }}>
              <Btn kind="gold" small icon="refs" onClick={() => follow(refs[at!]!)}>
                Follow
              </Btn>
              <Btn small icon="bible" onClick={() => openAt(one.start, one.end)}>
                Read it
              </Btn>
            </div>
          </>
        ) : (
          <>
            <h2>{refs.length ? `${count} from ${place}` : `No cross-references from ${place}`}</h2>
            <p className="b-soft b-note">
              {refs.length ? `In ${many(books.size, 'book')}. Move across the threads to see where each one goes, and ${CLICK.toLowerCase()} to keep one.` : 'Not every verse has one. Try the whole chapter.'}
              {refs.length > MOST ? ` The ${MOST} strongest are drawn.` : ''}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------- compare

function Compare() {
  const { picked, translation } = useAbout();
  const { now, trouble } = useDesk(async () => (picked.length ? desk.compare(picked[0]!, picked.at(-1)!) : []), [picked.join()]);
  if (!picked.length) return <Empty title="Side by side">Pick a verse to read it in every translation you have.</Empty>;
  return (
    <div className="b-stack">
      <p className="b-ref b-soft">{pickedName(picked)}</p>
      <Trouble says={trouble} />
      {now?.map((r) => (
        <div key={r.translation} className="b-card">
          <p className="b-line" style={{ marginBottom: 6 }}>
            <span className="b-ref">{r.translation}</span>
            <span className="b-note b-soft">
              {NAMES[r.translation]}
              {r.translation === translation ? ' · reading now' : ''}
            </span>
          </p>
          <p className="b-quote">
            {r.verses
              .filter((v) => picked.includes(v.verse_id))
              .map((v) => (
                <span key={v.verse_id}>
                  {picked.length > 1 ? <span className="b-num">{v.verse}</span> : null}
                  {v.text}{' '}
                </span>
              ))}
          </p>
        </div>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------- notes

function Notes() {
  const { spot, picked, chapter, lo } = useAbout();
  const [from, to] = picked.length ? [picked[0]!, picked.at(-1)!] : [lo, lo + 999];
  const { now: notes, trouble } = useDesk(() => desk.notesIn(from, to), [from, to], ['notes']);
  const { now: marks } = useDesk(() => desk.highlights(from, to), [from, to], ['highlights']);
  const legend = useLegend();
  const { now: board } = useDesk(() => desk.questions(), [], ['questions']);
  const asked = board ? [...board.researching, ...board.inbox, ...board.answered].filter((q) => q.anchors.some((a) => a.start <= to && a.end >= from)) : [];
  const about = picked.length ? { start: picked[0]!, end: picked.at(-1)! } : { start: lo + 1, end: lo + 1 };
  return (
    <>
      <p className="b-ref b-soft" style={{ marginBottom: 8 }}>
        {picked.length ? pickedName(picked) : chapter}
      </p>
      <div className="b-line" style={{ marginBottom: 14 }}>
        <Btn small kind="main" icon="pen" onClick={() => lay({ note: picked.length ? about : {} })}>
          Write a note
        </Btn>
        <Btn small icon="questions" onClick={() => lay({ question: picked.length ? { verses: picked } : {} })}>
          Keep a question
        </Btn>
      </div>
      <Trouble says={trouble} />
      <div className="b-stack">
        {notes?.map((n) => <NoteCard key={n.id} note={n} />)}
        {asked.map((q) => (
          <button key={q.id} type="button" className="b-q" onClick={() => useRoom.setState((s) => ({ where: { room: 'questions', id: q.id }, past: [...s.past, { where: s.where, spot, verse: s.verse }] }))}>
            <b>{q.text}</b>
            <span className="b-note b-soft">{q.status === 'answered' ? 'Answered' : q.status === 'researching' ? 'Being researched' : 'In your inbox'}</span>
          </button>
        ))}
      </div>
      {notes && !notes.length && !asked.length ? <p className="b-soft">Nothing here yet. What you write and ask about {picked.length ? pickedName(picked) : chapter} is kept beside it.</p> : null}
      {marks?.length ? (
        <>
          <h3 className="b-section">Highlights</h3>
          <div className="b-stack" style={{ gap: 6 }}>
            {marks.map((h) => (
              <button key={h.id} type="button" className="b-chip" style={{ font: 'inherit', padding: '6px 12px 6px 6px', alignSelf: 'flex-start' }} onClick={() => openAt(h.verse_start, h.verse_end)}>
                <Swatch kind={kindOf(legend, h.color_key)} size={22} />
                <span className="b-ref">{passageName(h.verse_start, h.verse_end)}</span>
                <span className="b-note b-soft">{kindOf(legend, h.color_key).label}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}
