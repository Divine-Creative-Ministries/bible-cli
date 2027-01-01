/** Where to read: type a place, or go around the fan. */
import { bookAt, dialPagePath, dialPath, DIAL_PAD, R } from '@bible-cli/open-light/fan';
import { notThere } from '@bible-cli/api-schema';
import { chapterName } from '@bible-cli/scripture/names';
import { BOOKS, byBookNum, lookupBook, parseRef } from '@divine-creative-ministries/bible-core';
import { type PointerEvent, useMemo, useState } from 'react';
import { Btn, Icon, IconBtn, Over } from './art';
import { desk, useDesk } from './desk';
import { lay, openAt, openChapter, useRoom } from './state';

/** `wrong` is why it can't be opened: "John 3 has 36 verses." */
export type Spot = { start: number; end: number; chapter: boolean; wrong: string | null };
/** "john 3", "ps 23:4", "1 cor". Null when it isn't a place. */
export function placeIn(text: string): Spot | null {
  const t = text.trim();
  if (!t) return null;
  try {
    const r = parseRef(t);
    return { start: r.start, end: r.end, chapter: !/[:.]\s*\d/.test(t), wrong: notThere(r) };
  } catch {
    const b = lookupBook(t);
    return b ? { start: b.bookNum * 1e6 + 1001, end: b.bookNum * 1e6 + 1999, chapter: true, wrong: null } : null;
  }
}
export const openPlace = (p: Spot): void => (p.chapter || p.wrong ? openChapter(Math.floor(p.start / 1e6), Math.floor(p.start / 1e3) % 1000) : openAt(p.start, p.end));

const box = { x: -DIAL_PAD - 2, y: -DIAL_PAD - 2, w: 2 * R + 2 * DIAL_PAD + 4, h: R + DIAL_PAD + 4 };

export function Picker() {
  const spot = useRoom((s) => s.spot);
  const [book, setBook] = useState(spot.book);
  const [over, setOver] = useState<number | null>(null);
  const [list, setList] = useState(false);
  const [q, setQ] = useState('');
  const { now: read } = useDesk(() => desk.chaptersRead(), [], ['history']);
  const info = byBookNum.get(book)!;
  const place = placeIn(q);
  const matching = useMemo(() => {
    const f = q.replace(/[\d:.\s–-]+$/, '').trim().toLowerCase();
    return f ? BOOKS.filter((b) => b.name.toLowerCase().includes(f) || lookupBook(f)?.bookNum === b.bookNum) : BOOKS;
  }, [q]);
  const at = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return bookAt(box.x + ((e.clientX - r.left) / r.width) * box.w, box.y + ((e.clientY - r.top) / r.height) * box.h);
  };
  const step = (by: number) => setBook((b) => Math.min(66, Math.max(1, b + by)));
  const books = list || !!q;
  const shown = byBookNum.get(over ?? book)!;
  return (
    <Over says="Choose a book and chapter" close={() => lay(null)} gold>
      <div className="b-line" style={{ padding: '16px 16px 4px 26px', flexWrap: 'nowrap' }}>
        <input
          className="b-go"
          style={{ padding: '6px 0' }}
          data-first=""
          autoFocus
          value={q}
          placeholder="Open to…"
          aria-label="A book, a chapter or a verse"
          onChange={(e) => {
            setQ(e.target.value);
            const p = placeIn(e.target.value);
            if (p) setBook(Math.floor(p.start / 1e6));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') place ? place.wrong || openPlace(place) : q ? matching[0] && openChapter(matching[0].bookNum, 1) : openChapter(book, book === spot.book ? spot.chapter : 1);
            else if (!q && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) step(e.key === 'ArrowLeft' ? -1 : 1);
            else return;
            e.preventDefault();
          }}
        />
        <IconBtn icon={list ? 'bible' : 'list'} says={list ? 'Show the fan of books' : 'Show books as a list'} onClick={() => setList(!list)} />
        <IconBtn icon="close" says="Close" onClick={() => lay(null)} />
      </div>
      <div className="b-scroll" style={{ padding: '6px 26px 26px' }}>
        {place?.wrong ? <p role="status" style={{ marginBottom: 12 }}>{place.wrong}</p> : null}
        {books ? (
          (['OT', 'NT'] as const).map((t) => {
            const some = matching.filter((b) => b.testament === t);
            return some.length ? (
              <section key={t}>
                <h3 className="b-section" style={{ marginBottom: 6 }}>
                  {t === 'OT' ? 'Old Testament' : 'New Testament'}
                </h3>
                <div className="b-books">
                  {some.map((b) => (
                    <button key={b.bookNum} type="button" aria-pressed={b.bookNum === book} onClick={() => setBook(b.bookNum)} onDoubleClick={() => openChapter(b.bookNum, 1)}>
                      {b.name}
                    </button>
                  ))}
                </div>
              </section>
            ) : null;
          })
        ) : (
          <>
            <svg
              className="b-dial"
              viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
              role="slider"
              tabIndex={0}
              aria-label="Books, Genesis to Revelation"
              aria-valuemin={1}
              aria-valuemax={66}
              aria-valuenow={book}
              aria-valuetext={info.name}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setBook(at(e));
              }}
              onPointerMove={(e) => (e.buttons ? (setBook(at(e)), setOver(null)) : setOver(at(e)))}
              onPointerLeave={() => setOver(null)}
              onKeyDown={(e) => {
                const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
                if (!by) return;
                e.preventDefault();
                step(by);
              }}
            >
              <path fill="currentColor" opacity={0.9} d={dialPath(over ?? book)} />
              <path fill={over && over !== book ? 'currentColor' : 'var(--b-linen)'} d={dialPagePath(over ?? book)} />
            </svg>
            <div className="b-line b-ref" style={{ justifyContent: 'space-between', maxWidth: 560, margin: '6px auto 0' }} aria-hidden="true">
              <span>Genesis</span>
              <span>Revelation</span>
            </div>
          </>
        )}
        <div className="b-line" style={{ margin: '14px 0 12px', flexWrap: 'nowrap' }}>
          <h2 style={{ fontSize: 34, lineHeight: 1.1, flex: 1, minWidth: 0, letterSpacing: '-0.02em' }} aria-live="polite">
            {shown.name}
          </h2>
          <IconBtn icon="left" says="The book before" disabled={book === 1} onClick={() => step(-1)} />
          <span className="b-ref">
            {shown.bookNum} of 66
          </span>
          <IconBtn icon="right" says="The next book" disabled={book === 66} onClick={() => step(1)} />
        </div>
        {place && !place.chapter ? (
          <Btn kind="main" tall style={{ width: '100%', marginBottom: 12 }} onClick={() => openPlace(place)}>
            Open {q.trim()}
          </Btn>
        ) : null}
        <div className="b-chapters">
          {Array.from({ length: info.chapters }, (_, i) => i + 1).map((ch) => {
            const been = !!read?.get(book)?.has(ch);
            const here = book === spot.book && ch === spot.chapter;
            return (
              <button key={ch} type="button" data-read={been ? '' : undefined} aria-current={here ? 'page' : undefined} aria-label={`${chapterName(book, ch)}${here ? ', where you are' : ''}${been ? ', read' : ''}`} onClick={() => openChapter(book, ch)}>
                {ch}
              </button>
            );
          })}
        </div>
        {read?.get(book)?.size ? (
          <p className="b-note b-soft b-line" style={{ marginTop: 10, gap: 6 }}>
            <Icon name="check" size={14} /> The darker ones are chapters you’ve read.
          </p>
        ) : null}
      </div>
    </Over>
  );
}
