/**
 * Your kinds of highlights: the row of colors that marks what you've picked, the
 * fan as a color wheel, and the place they're named, put in order and put away.
 * The phone has the same ones.
 */
import { DEFAULT_LEGEND, IN_FRONT, isPlain, isYours, kindOf, kindsShown, MAX_KIND_LABEL, sameName, type ColorLegendEntry, type HighlightKey, type KindChange } from '@bible-cli/api-schema';
import { angleOf, atRest, between, bookIn, chosenIn, cursorIn, DIAL_PAD, hueIn, openPages, outAt, pages, R, shadeIn, shadesShow, spread, type Spread } from '@bible-cli/open-light/fan';
import { colorOn, freeSpot, hueName, PLAIN, shadeAt, SHADES, type Hue } from '@bible-cli/open-light/hues';
import { Fragment, type KeyboardEvent, type PointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CLICK } from '~/bible/place';
import { Btn, glyphOf, hueBehind, HueFan, IconBtn, inkBehind, Over, Swatch, type Kind } from './art';
import { desk, useDesk } from './desk';
import { lay } from './state';

const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** what it was the last time it was read, so what opens with highlights on it has their colors at once */
let known: ColorLegendEntry[] = [];
export function useLegend(): ColorLegendEntry[] {
  const { now } = useDesk(() => desk.legend(), [], ['legend']);
  if (now) known = now;
  return now ?? known;
}

// ------------------------------------------------------------- the color wheel

const box = { x: -DIAL_PAD, y: -DIAL_PAD, w: 2 * (R + DIAL_PAD), h: R + DIAL_PAD };
const colorAt = (page: number, shade = PLAIN) => colorOn('swatch', { page, shade });
const shades = Array.from({ length: SHADES }, (_, i) => i);
/** How long the pointer rests on a page before the ones around it open, in milliseconds, and how far it can waver. */
const REST = 170;
const WAVER = 3;

/** The pages on their way to standing open around one, or closed again. */
function useSpread(around: number | null): { now: Spread; to: Spread } {
  const to = useMemo(() => (around ? spread(around) : atRest), [around]);
  const here = useRef(atRest);
  const [now, setNow] = useState(atRest);
  useEffect(() => {
    // from wherever they are, which can be part way
    const from = here.current;
    if (from === to) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(t) {
      const k = isStill() ? 1 : Math.min(1, Math.max(0, (t - start) / 240));
      here.current = between(from, to, 1 - (1 - k) ** 3);
      setNow(here.current);
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return { now, to };
}

/**
 * The fan with a color on every page. Rest the pointer on one and the pages around
 * it open into their shades, lighter at the rim and deeper toward the middle.
 */
export function HueDial({ hue, onHue, width }: { hue: Hue; onHue: (hue: Hue) => void; width: number }) {
  const [around, setAround] = useState<number | null>(null);
  const { now, to } = useSpread(around);
  /** what's under the pointer, before it's chosen */
  const [over, setOver] = useState<Hue | null>(null);
  const rest = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  useEffect(() => () => clearTimeout(rest.current?.timer), []);
  // the shades stay on the pages that had them until those have closed
  const [last, setLast] = useState(around);
  if (around && around !== last) setLast(around);
  const open = useMemo(() => (last ? openPages(last) : []), [last]);

  const point = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: box.x + ((e.clientX - r.left) / r.width) * box.w, y: box.y + ((e.clientY - r.top) / r.height) * box.h };
  };
  const under = ({ x, y }: { x: number; y: number }, s: Spread, near: number | null): Hue => {
    const page = bookIn(s, angleOf(x, y));
    // only the pages that are open have shades to tell apart
    return { page, shade: near && Math.abs(page - near) < 4 ? shadeAt(outAt(x, y)) : PLAIN };
  };
  const say = (next: Hue) => {
    if (next.page !== hue.page || next.shade !== hue.shade) onHue(next);
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const p = point(e);
    const at = under(p, to, around);
    if (e.buttons) {
      clearTimeout(rest.current?.timer);
      rest.current = null;
      setOver(null);
      return say(at);
    }
    if (over?.page !== at.page || over.shade !== at.shade) setOver(at);
    if (rest.current && Math.hypot(e.clientX - rest.current.x, e.clientY - rest.current.y) < WAVER) return;
    clearTimeout(rest.current?.timer);
    const timer = setTimeout(() => {
      // the pages open around it already have room
      if (around && Math.abs(at.page - around) < 3) return;
      setAround(at.page);
      // they move, and the pointer doesn't
      setOver(under(p, spread(at.page), at.page));
    }, REST);
    rest.current = { x: e.clientX, y: e.clientY, timer };
  };
  const leave = () => {
    clearTimeout(rest.current?.timer);
    rest.current = null;
    setOver(null);
    setAround(null);
  };
  const key = (e: KeyboardEvent) => {
    const [round, down] = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key] ?? [0, 0];
    if (!round && !down) return;
    e.preventDefault();
    say({ page: Math.min(66, Math.max(1, hue.page + round!)), shade: Math.min(SHADES - 1, Math.max(0, hue.shade + down!)) });
  };
  const line = (h: Hue) => (shadesShow(now, h.page) ? shadeIn(now, h.page, hue.page, h.shade, SHADES) : hueIn(now, h.page, hue.page));
  return (
    <div className="b-wheel" style={{ width }}>
      <svg
        className="b-dial"
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        role="slider"
        tabIndex={0}
        aria-label="Color"
        aria-description="Left and right change the color. Up is lighter and down is deeper."
        aria-valuemin={1}
        aria-valuemax={66}
        aria-valuenow={hue.page}
        aria-valuetext={hueName(hue)}
        // the name you're typing keeps the keyboard
        onMouseDown={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          say(under(point(e), to, around));
        }}
        onPointerMove={move}
        onPointerLeave={leave}
        onKeyDown={key}
      >
        {pages.full.map(({ book }) => (book === hue.page ? null : <path key={book} fill={colorAt(book)} d={hueIn(now, book, hue.page)} />))}
        <path fill={colorAt(hue.page, hue.shade)} d={chosenIn(now, hue.page)} />
        {open.map((page) => {
          const seen = shadesShow(now, page);
          return seen ? (
            <g key={page} opacity={seen}>
              {shades.map((shade) => (
                <path key={shade} fill={colorAt(page, shade)} d={shadeIn(now, page, hue.page, shade, SHADES)} />
              ))}
            </g>
          ) : null;
        })}
        <path fill="currentColor" d={cursorIn(now, 3.5)} />
        {over ? <path fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" opacity={0.7} d={line(over)} /> : null}
        {shadesShow(now, hue.page) ? <path fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinejoin="round" d={line(hue)} /> : null}
      </svg>
      <span style={{ background: colorOn('swatch', over ?? hue) }} />
    </div>
  );
}

// ------------------------------------------------------------------- its name

/** What it's called: not nothing, and not what another one is called. */
function useKindForm({ legend, label: was, but }: { legend: readonly ColorLegendEntry[]; label: string; but?: HighlightKey }) {
  const [label, setLabel] = useState(was);
  const [asked, setAsked] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const taken = label.trim() ? sameName(legend, label, but) : undefined;
  const making = useRef(false);
  return {
    field,
    label,
    setLabel,
    problem: taken ? `You have one called ${taken.label}` : asked && !label.trim() ? 'Give it a name first' : null,
    /** Makes it when the name is good to go, and once, however often it's pressed. Otherwise the field says what's missing. */
    make: (save: (label: string) => Promise<void>): void => {
      if (making.current) return;
      if (!label.trim() || taken) {
        setAsked(true);
        return field.current?.focus();
      }
      making.current = true;
      // only when it couldn't be saved is there anything to press again for
      void save(label.trim()).catch(() => (making.current = false));
    },
  };
}
function KindName({ form, onEnter }: { form: ReturnType<typeof useKindForm>; onEnter?: () => void }) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <input
        ref={form.field}
        className="b-field"
        data-first=""
        aria-label="What is it for?"
        aria-invalid={form.problem ? true : undefined}
        placeholder="What is it for?"
        value={form.label}
        maxLength={MAX_KIND_LABEL}
        onChange={(e) => form.setLabel(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && onEnter?.()}
      />
      {form.problem ? (
        <p className="b-error b-note" role="alert" style={{ padding: '4px 12px 0' }}>
          {form.problem}
        </p>
      ) : null}
    </div>
  );
}

// ------------------------------------------------- marking what you've picked

/**
 * The first five, and the way to the rest. `on` is the color it all has already,
 * and picking that one again takes it off. `room` is told how high what opens
 * over the bar reaches, so the page can move up from under it.
 */
export function Colors({ on, onPick, room }: { on: HighlightKey | null | undefined; onPick: (key: HighlightKey | null) => void; room: (top: number) => void }) {
  const legend = useLegend();
  const [view, setView] = useState<'all' | 'new' | null>(null);
  const pop = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const shown = kindsShown(legend);
  const front = shown.slice(0, IN_FRONT);
  // the color it has is always there to see, even when it isn't one of the five
  const far = on && !front.some((l) => l.key === on) ? kindOf(legend, on) : null;
  const all = far || shown.length > IN_FRONT;
  const close = useCallback(() => {
    setView(null);
    more.current?.focus({ preventScroll: true });
  }, []);
  const latest = useRef(room);
  latest.current = room;
  useLayoutEffect(() => {
    if (!view) return;
    // where it comes to rest: it's still rising
    const el = pop.current!;
    latest.current(el.offsetParent!.getBoundingClientRect().top + el.offsetTop);
    el.querySelector<HTMLElement>('[data-first], [aria-pressed="true"], [data-kind]')?.focus({ preventScroll: true });
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || document.querySelector('.b-over')) return;
      e.preventDefault();
      close();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [view, close]);
  const pick = (key: HighlightKey) => onPick(on === key ? null : key);
  const says = (l: ColorLegendEntry) => (on === l.key ? `Remove ${l.label}` : `Highlight as ${l.label}`);
  const edit = (l: ColorLegendEntry) => ({
    onContextMenu: (e: { preventDefault: () => void }) => {
      e.preventDefault();
      lay({ kind: l.key });
    },
  });
  if (!legend.length) return null;
  return (
    <>
      {front.map((l) => (
        <button key={l.key} type="button" className="b-icon" style={{ width: 32 }} aria-pressed={on === l.key} aria-label={says(l)} title={l.label} onClick={() => pick(l.key)} {...edit(l)}>
          <Swatch kind={l} on={on === l.key} />
        </button>
      ))}
      <button ref={more} type="button" className="b-icon" style={{ width: 36 }} aria-haspopup="dialog" aria-expanded={!!view} aria-label={far ? `Highlighted ${far.label}. All your highlights` : all ? 'All your highlights' : 'New highlight'} title={far ? far.label : all ? 'All your highlights' : 'New highlight'} onClick={() => setView(view ? null : all ? 'all' : 'new')}>
        {far ? <Swatch kind={far} on /> : <HueFan width={28} />}
      </button>
      {view ? (
        // the bar keeps the words on the page selected while you press its buttons. This has fields to type in
        <div ref={pop} className="b-pop" role="dialog" aria-label={view === 'all' ? 'Your highlights' : 'New highlight'} onMouseDown={(e) => e.stopPropagation()}>
          {view === 'all' ? (
            <>
              <div className="b-line b-pop-top">
                <h2>Your highlights</h2>
                <Btn small onClick={() => lay('highlights')}>
                  Edit
                </Btn>
                <IconBtn icon="close" says="Close" onClick={close} />
              </div>
              <div className="b-kinds b-scroll">
                {shown.map((l) => (
                  <button key={l.key} type="button" data-kind="" aria-pressed={on === l.key} aria-label={says(l)} onClick={() => pick(l.key)} {...edit(l)}>
                    <Swatch kind={l} on={on === l.key} />
                    <span>{l.label}</span>
                  </button>
                ))}
                <button type="button" onClick={() => setView('new')}>
                  <HueFan width={28} />
                  <span>New highlight</span>
                </button>
              </div>
            </>
          ) : (
            <New onMade={onPick} back={all ? () => setView('all') : undefined} close={close} />
          )}
        </div>
      ) : null}
    </>
  );
}

/** A color from the wheel, and what it's for. It's on what you've picked before you've made it. */
function New({ onMade, back, close }: { onMade: (key: HighlightKey) => void; back: (() => void) | undefined; close: () => void }) {
  const legend = useLegend();
  const [hue, setHue] = useState<Hue>(() => freeSpot(kindsShown(legend)));
  const form = useKindForm({ legend, label: '' });
  // every picked verse and sentence reads this, whichever page it's on
  useEffect(() => document.documentElement.style.setProperty('--b-trying', hueBehind(hue)), [hue]);
  useEffect(() => () => void document.documentElement.style.removeProperty('--b-trying'), []);
  const make = () => form.make((name) => desk.addKind({ label: name, ...hue }).then(onMade));
  return (
    <>
      <div className="b-line b-pop-top">
        {back ? <IconBtn icon="left" says="Back" onClick={back} /> : null}
        <h2>New highlight</h2>
        <IconBtn icon="close" says="Close" onClick={close} />
      </div>
      <HueDial hue={hue} onHue={setHue} width={316} />
      <div className="b-line" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', marginTop: 14 }}>
        <KindName form={form} onEnter={make} />
        <Btn kind="gold" style={{ minHeight: 40 }} onClick={make}>
          Highlight
        </Btn>
      </div>
    </>
  );
}

// ------------------------------------------------------- all of them, to edit

/** Your kinds of highlights: what each is called, its color, and in what order they come. Agents receive them with your highlights. */
export function HighlightsOver({ open }: { open?: HighlightKey }) {
  const legend = useLegend();
  const [at, setAt] = useState<HighlightKey | 'new' | null>(open ?? null);
  const kind = legend.find((l) => l.key === at);
  const back = () => (open ? lay(null) : setAt(null));
  return (
    <Over says="Your highlights" close={() => lay(null)} width={460}>
      <div className="b-scroll" style={{ padding: '20px 22px 24px' }}>{at === 'new' || kind ? <Edit key={at} legend={legend} kind={kind} back={back} /> : <All legend={legend} edit={setAt} />}</div>
    </Over>
  );
}

const ROW = 54;
function All({ legend, edit }: { legend: readonly ColorLegendEntry[]; edit: (key: HighlightKey | 'new') => void }) {
  const { now: used } = useDesk(() => desk.kindsUsed(), [], ['highlights', 'research', 'legend']);
  const { now: away } = useDesk(() => desk.putAway(), [], ['highlights', 'research', 'legend']);
  const saved = kindsShown(legend);
  /** the order while one is on its way to another place */
  const [moved, setMoved] = useState<HighlightKey[] | null>(null);
  const shown = moved ? moved.flatMap((k) => saved.find((l) => l.key === k) ?? []) : saved;
  const order = saved.map((l) => l.key).join();
  // once it's saved that way there's nothing to hold on to
  useEffect(() => setMoved(null), [order]);
  /** the one being dragged, and how far. Once it's let go it's in its new place, and has only the last little way to go */
  const [drag, setDrag] = useState<{ key: HighlightKey; from: number; by: number; dropped?: true } | null>(null);
  useEffect(() => {
    if (!drag?.dropped) return;
    const next = requestAnimationFrame(() => setDrag(null));
    return () => cancelAnimationFrame(next);
  }, [drag]);
  const put = (key: HighlightKey, to: number) => {
    const rest = shown.map((l) => l.key).filter((k) => k !== key);
    const at = Math.min(rest.length, Math.max(0, to));
    if (shown[at]?.key === key) return;
    setMoved([...rest.slice(0, at), key, ...rest.slice(at)]);
    void desk.moveKind(key, at);
  };
  // the others make room for it on the way
  const held = drag && !drag.dropped ? shown.findIndex((l) => l.key === drag.key) : -1;
  const over = held + Math.round((drag?.by ?? 0) / ROW);
  const stands = (l: ColorLegendEntry, i: number) => (l.key === drag?.key ? drag.by : held < 0 ? 0 : i > held && i <= over ? -ROW : i < held && i >= over ? ROW : 0);
  return (
    <>
      <div className="b-line" style={{ justifyContent: 'space-between' }}>
        <h2>Your highlights</h2>
        <IconBtn icon="close" says="Close" onClick={() => lay(null)} />
      </div>
      <p className="b-soft" style={{ margin: '2px 0 12px' }}>
        The first five are on the front when you mark something. Agents you connect know them all by name.
      </p>
      <div className="b-order">
        {shown.map((l, i) => (
          <Fragment key={l.key}>
            {i === IN_FRONT ? <hr /> : null}
            <div data-held={drag?.key === l.key ? '' : undefined} style={{ height: ROW, transform: `translateY(${stands(l, i)}px)`, transition: drag?.dropped || l.key === drag?.key ? 'none' : undefined }}>
              <button type="button" aria-label={`Edit ${l.label}${i < IN_FRONT ? ', on the front' : ''}`} onClick={() => edit(l.key)}>
                <Swatch kind={l} size={34} />
                <span>{l.label}</span>
              </button>
              <button
                type="button"
                className="b-grip"
                aria-label={`Move ${l.label}`}
                aria-description="Up and down arrows move it"
                title="Drag to move"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag({ key: l.key, from: e.clientY, by: 0 });
                }}
                onPointerMove={(e) => drag?.key === l.key && !drag.dropped && setDrag({ ...drag, by: Math.min((shown.length - 1 - i) * ROW, Math.max(-i * ROW, e.clientY - drag.from)) })}
                onLostPointerCapture={() => {
                  if (drag?.key !== l.key || drag.dropped) return;
                  const rows = Math.round(drag.by / ROW);
                  setDrag({ ...drag, by: drag.by - rows * ROW, dropped: true });
                  if (rows) put(l.key, i + rows);
                }}
                onKeyDown={(e) => {
                  const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
                  if (!by) return;
                  e.preventDefault();
                  put(l.key, i + by);
                }}
              >
                <i />
                <i />
                <i />
              </button>
            </div>
          </Fragment>
        ))}
        <div style={{ height: ROW }}>
          <button type="button" onClick={() => edit('new')}>
            <HueFan width={34} />
            <span>New highlight</span>
          </button>
        </div>
      </div>
      {away?.length ? (
        <>
          <h3 className="b-section" style={{ marginTop: 14 }}>
            Put away
          </h3>
          <div className="b-order">
            {away.map((l) => {
              const n = used?.get(l.key) ?? 0;
              return (
                <div key={l.key} style={{ height: ROW }}>
                  <span>
                    <Swatch kind={l} size={34} />
                    <span>
                      {l.label}
                      {n ? <small className="b-soft">{`Still on ${n} ${n === 1 ? 'highlight' : 'highlights'}`}</small> : null}
                    </span>
                  </span>
                  <Btn small aria-label={`Bring back ${l.label}`} onClick={() => void desk.changeKind(l.key, { hidden: false })}>
                    Bring back
                  </Btn>
                </div>
              );
            })}
          </div>
        </>
      ) : null}
    </>
  );
}

/** One kind of highlight: its color and what it's for. Without a kind it's a new one. */
function Edit({ legend, kind, back }: { legend: readonly ColorLegendEntry[]; kind: ColorLegendEntry | undefined; back: () => void }) {
  const { now: used } = useDesk(() => desk.kindsUsed(), [], ['highlights', 'research', 'legend']);
  const [hue, setHue] = useState<Hue>(() => kind ?? freeSpot(kindsShown(legend)));
  const form = useKindForm({ legend, label: kind?.label ?? '', ...(kind ? { but: kind.key } : null) });
  const { page, shade } = hue;
  const label = form.problem ? '' : form.label.trim();
  useSaved(kind, { page, shade, label });
  const make = () => form.make((name) => desk.addKind({ label: name, page, shade }).then(back));
  const n = (kind && used?.get(kind.key)) ?? 0;
  const mine = kind && isYours(kind.key);
  const first = kind && DEFAULT_LEGEND.find((d) => d.key === kind.key);
  const alone = kindsShown(legend).length < 2;
  const look: Kind = { key: kind?.key ?? 'amber.new', page, shade };
  return (
    <>
      <div className="b-line" style={{ flexWrap: 'nowrap' }}>
        <IconBtn icon="left" says="Back" onClick={back} />
        <h2 style={{ flex: 1 }}>{kind ? 'Edit highlight' : 'New highlight'}</h2>
        <IconBtn icon="close" says="Close" onClick={() => lay(null)} />
      </div>
      <p className="b-sample">
        <span style={{ background: inkBehind(look) }}>
          <i>{glyphOf(look)}</i> {form.label.trim() || 'What is it for?'}
        </span>
      </p>
      <HueDial hue={hue} onHue={setHue} width={360} />
      <p className="b-note b-soft" style={{ textAlign: 'center', margin: '10px 0 16px' }}>
        {CLICK} a color. Rest on one for lighter and deeper.
      </p>
      <KindName form={form} {...(kind ? null : { onEnter: make })} />
      {kind ? (
        <div className="b-line" style={{ marginTop: 16, gap: 12 }}>
          <p className="b-note b-soft" style={{ flex: 1, minWidth: 180 }}>
            {n ? (n === 1 ? 'It’s on 1 highlight, which changes with it.' : `It’s on ${n} highlights, which change with it.`) : 'Nothing is marked with it yet.'}
            {first && !isPlain(look) ? (
              <button type="button" className="b-link" style={{ display: 'block' }} onClick={() => setHue({ page: first.page, shade: first.shade })}>
                Go back to its first color
              </button>
            ) : null}
          </p>
          {alone ? null : (
            <Btn title={mine && !n ? undefined : n ? 'It won’t be there to pick. What’s marked stays.' : 'You can bring it back any time.'} onClick={() => void desk.changeKind(kind.key, { hidden: true }).then(back)}>
              {mine && !n ? 'Delete' : 'Put away'}
            </Btn>
          )}
        </div>
      ) : (
        <Btn kind="main" tall style={{ width: '100%', marginTop: 14 }} onClick={make}>
          Add highlight
        </Btn>
      )}
    </>
  );
}

/** One you have is changed as you change it. What the pointer runs over on the way isn't worth saving, so it waits for it to rest. */
function useSaved(kind: ColorLegendEntry | undefined, { page, shade, label }: { page: number; shade: number; label: string }): void {
  const save = useRef<() => void>(() => undefined);
  /** as it was last read or saved. Only what's different is sent, so a name an agent just gave it isn't undone by a color you pick */
  const was = useRef({ page, shade, label });
  useEffect(() => {
    save.current = () => {
      if (!kind) return;
      const set: KindChange = { ...(page !== was.current.page || shade !== was.current.shade ? { page, shade } : null), ...(label && label !== was.current.label ? { label } : null) };
      was.current = { ...was.current, ...set };
      if (Object.keys(set).length) void desk.changeKind(kind.key, set);
    };
    const t = setTimeout(save.current, 400);
    return () => clearTimeout(t);
  }, [kind, page, shade, label]);
  useEffect(() => () => save.current(), []);
}
