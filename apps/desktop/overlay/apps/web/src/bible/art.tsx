/** The drawings and the small parts every room is made of. */
import { agentInitials, isPlain, plainKey, type ColorLegendEntry, type Source } from '@bible-cli/api-schema';
import { bookAt, cursorBox, dialPagePath, fanPath, litPath, openingPath, type Cut } from '@bible-cli/open-light/fan';
import { colorOn, leanOf, notchPath, rayGlyph, smallWheel, type Hue } from '@bible-cli/open-light/hues';
import { icons, LOGO_BOX, type IconName } from '@bible-cli/open-light/icons';
import { noteWords } from '@bible-cli/report-view/html';
import { artOf, tileOf } from '@bible-cli/study/providerArt';
import { providerNamed } from '@bible-cli/study/providers';
import { keyIsOurs } from '~/bible/place';
import { type ButtonHTMLAttributes, type ReactNode, type Ref, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type { IconName };

/** Decoration for something that has words, so screen readers skip it. */
export function Icon({ name, size = 18, weight = 2 }: { name: IconName; size?: number; weight?: number }) {
  if (name === 'bible') {
    return (
      <svg width={size} height={size} viewBox={LOGO_BOX} aria-hidden="true" style={{ flex: 'none' }}>
        <path d={icons.bible} fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flex: 'none' }}>
      <path d={icons[name]} stroke="currentColor" strokeWidth={name === 'more' ? weight * 1.5 : weight} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The mark. Under 96 wide it's the ten-ray cut, as the brand asks. */
export function Mark({ width, ink = 'var(--b-fan)', cursor = 'var(--b-cursor)' }: { width: number; ink?: string; cursor?: string }) {
  const cut: Cut = width < 96 ? 'small' : 'full';
  return (
    <svg width={width} height={width / 2} viewBox="0 0 300 150" aria-hidden="true" style={{ flex: 'none' }}>
      <path fill={ink} d={fanPath[cut]} />
      <rect fill={cursor} {...cursorBox(cut)} />
    </svg>
  );
}
/** The mark, opening page by page from behind the cursor. */
export function OpeningMark({ width }: { width: number }) {
  const [t, setT] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0));
  useEffect(() => {
    if (t === 1) return;
    const from = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const at = Math.min(1, (now - from) / 900);
      setT(at);
      if (at < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
    // plays once
  }, []);
  return (
    <svg width={width} height={width / 2} viewBox="0 0 300 150" aria-hidden="true">
      <path fill="var(--b-fan)" d={openingPath(t, 'full')} />
      <rect fill="var(--b-cursor)" {...cursorBox('full')} />
    </svg>
  );
}
/** One page per book. The longer its light, the bigger the number. */
export function Fan({ values, max, width, says, onBook, kept, keep }: { values: readonly number[]; max?: number; width: number | string; says: string; onBook?: (book: number | null) => void; /** a book that's been chosen, and choosing one */ kept?: number | null; keep?: (book: number) => void }) {
  const under = (e: { currentTarget: SVGSVGElement; clientX: number; clientY: number }) => {
    const r = e.currentTarget.getBoundingClientRect();
    return bookAt(((e.clientX - r.left) / r.width) * 300, ((e.clientY - r.top) / r.height) * 150);
  };
  return (
    <svg className="b-fan" width={width} viewBox="0 0 300 150" role="img" aria-label={says} data-kept={kept ? '' : undefined} style={keep ? { cursor: 'pointer' } : undefined} onPointerMove={(e) => onBook?.(under(e))} onPointerLeave={() => onBook?.(null)} onClick={(e) => keep?.(under(e))}>
      <path className="dim" d={fanPath.full} />
      <path className="lit" d={litPath(values, max)} />
      {kept ? <path className="kept" d={dialPagePath(kept)} /> : null}
      <rect className="cur" {...cursorBox('full')} />
    </svg>
  );
}
/** The text cursor. It blinks only while something is waiting or working. */
export const Cursor = ({ blink }: { blink?: boolean | undefined }) => <span className="b-cursor" aria-hidden="true" data-blink={blink ? '' : undefined} />;

/** The icon for whatever an agent calls itself: its app's own when we know it, its initials on night when we don't. */
export function AppIcon({ name, size = 34 }: { name: string; size?: number }) {
  const id = useId();
  const art = providerNamed(name)?.art;
  const box = { width: size, height: size, borderRadius: size * 0.26 };
  if (!art)
    return (
      <span className="b-app" style={{ ...box, background: 'var(--b-agent)', color: 'var(--b-gold)', fontSize: size * 0.38 }} aria-hidden="true">
        {agentInitials(name)}
      </span>
    );
  const { paths, gradients } = artOf(art);
  const { paper, ink, fill } = tileOf(art);
  return (
    <span className="b-app" style={{ ...box, background: paper }} aria-hidden="true">
      <svg width={size * fill} height={size * fill} viewBox="0 0 24 24">
        {gradients?.map((g) => (
          <linearGradient key={g.id} id={`${id}${g.id}`} gradientUnits="userSpaceOnUse" x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>
            {g.stops.map((s) => (
              <stop key={s.at} offset={s.at} stopColor={s.color} stopOpacity={s.opacity ?? 1} />
            ))}
          </linearGradient>
        ))}
        {paths.map((p, i) => (
          <path key={i} d={p.d} fill={p.fill?.replace('url(#', `url(#${id}`) ?? ink} fillRule={p.evenOdd ? 'evenodd' : 'nonzero'} />
        ))}
      </svg>
    </span>
  );
}

// ------------------------------------------------------------------ controls

type Plain = ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> };
export function Btn({ kind, small, tall, icon, children, ...more }: Plain & { kind?: 'main' | 'gold' | 'danger' | undefined; small?: boolean; tall?: boolean; icon?: IconName | undefined }) {
  return (
    <button type="button" className="b-btn" data-kind={kind} data-small={small ? '' : undefined} data-tall={tall ? '' : undefined} {...more}>
      {icon ? <Icon name={icon} size={small ? 15 : 17} /> : null}
      {children}
    </button>
  );
}
/** Just a drawing, so it has to say what it does. */
export function IconBtn({ icon, says, keys, on, size, ...more }: Plain & { icon: IconName; says: string; keys?: string; on?: boolean; size?: number }) {
  return (
    <button type="button" className="b-icon" aria-label={says} title={keys ? `${says} (${keys})` : says} data-on={on ? '' : undefined} {...more}>
      <Icon name={icon} size={size ?? 18} />
    </button>
  );
}
export function Seg<T extends string>({ of, is, pick, says }: { of: ReadonlyArray<{ value: T; label: string }>; is: T; pick: (v: T) => void; says: string }) {
  return (
    <div className="b-seg" role="radiogroup" aria-label={says}>
      {of.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === is}
          tabIndex={o.value === is ? 0 : -1}
          onClick={() => pick(o.value)}
          onKeyDown={(e) => {
            const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
            if (!by) return;
            e.preventDefault();
            e.stopPropagation();
            const at = (of.findIndex((x) => x.value === is) + by + of.length) % of.length;
            pick(of[at]!.value);
            (e.currentTarget.parentElement!.children[at] as HTMLElement).focus();
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
export const Switch = ({ on, set, says, disabled }: { on: boolean; set: (on: boolean) => void; says: string; disabled?: boolean | undefined }) => (
  <button type="button" role="switch" className="b-switch" aria-checked={on} aria-label={says} disabled={disabled} onClick={() => set(!on)} />
);
/** A row that turns something on or off, with what it means under it. */
export function SwitchRow({ title, says, on, set, disabled }: { title: string; says?: ReactNode; on: boolean; set: (on: boolean) => void; disabled?: boolean }) {
  return (
    <div className="b-row">
      <div style={{ flex: 1, minWidth: 0 }}>
        <h3>{title}</h3>
        {says ? <p className="b-soft b-note">{says}</p> : null}
      </div>
      <Switch on={on} set={set} says={title} disabled={disabled} />
    </div>
  );
}

/** What a highlight looks like: one of the five the way the app has it, or a color from the fan. */
export type Kind = Pick<ColorLegendEntry, 'key' | 'page' | 'shade'>;
/** Its notch by a verse number, because color alone isn't enough: a ray of the fan, where its color is on it. It's a letter of Plot Mono. */
export const glyphOf = (k: Kind): string => rayGlyph(leanOf(k));
/** By itself, as a dot or a bar. */
export const inkOf = (k: Kind): string => (isPlain(k) ? `var(--b-s-${plainKey(k.key)})` : colorOn('swatch', k));
/** A color from the fan behind words. --b-dark is how much of it is the one for after dark: all or none. */
export const hueBehind = (hue: Hue): string => `color-mix(in srgb, ${colorOn('dark', hue)} var(--b-dark), ${colorOn('light', hue)})`;
export const inkBehind = (k: Kind): string => (isPlain(k) ? `var(--b-${plainKey(k.key)})` : hueBehind(k));
export const Swatch = ({ kind, size, on }: { kind: Kind; size?: number; on?: boolean }) => (
  <span className="b-swatch" aria-hidden="true" data-on={on ? '' : undefined} style={{ background: inkOf(kind), ...(size ? { width: size, height: size } : null) }}>
    <svg viewBox="0 0 20 20">
      <path d={notchPath(leanOf(kind))} fill="currentColor" />
    </svg>
  </span>
);
/** The fan in its colors, small: the way to a new color, or to all of yours. */
export const HueFan = ({ width }: { width: number }) => (
  <svg width={width} height={width / 2} viewBox="0 0 300 150" aria-hidden="true" style={{ flex: 'none' }}>
    {smallWheel.map((p) => (
      <path key={p.d} d={p.d} fill={p.fill} />
    ))}
  </svg>
);

/** Who made this, when an agent did: gold on night, with a cursor. */
export function Made({ by, words, working }: { by: Source | null | undefined; words?: string; working?: boolean }) {
  if (by?.kind !== 'agent') return null;
  return (
    <span className="b-agent">
      <Cursor blink={working} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {words ? `${words} ` : ''}
        {by.display_name}
      </span>
    </span>
  );
}

/** What somebody or something wrote. Everything in it is escaped before it's marked up. */
export function Md({ text }: { text: string }) {
  const html = useMemo(() => noteWords(text), [text]);
  return <div className="b-prose" dangerouslySetInnerHTML={{ __html: html }} />;
}

const HEBREW = /([\u0590-\u05ff\ufb1d-\ufb4f][\u0590-\u05ff\ufb1d-\ufb4f\s]*)/;
const GREEK = /([\u0370-\u03ff\u1f00-\u1fff][\u0370-\u03ff\u1f00-\u1fff\u0300-\u036f’'\s]*)/;
/** A Greek or Hebrew word in its own face, read the right way. */
export const Orig = ({ text, className = 'b-orig' }: { text: string; className?: string }) => (
  <span className={className} lang={HEBREW.test(text) ? 'he' : GREEK.test(text) ? 'grc' : undefined} dir={HEBREW.test(text) ? 'rtl' : undefined}>
    {text}
  </span>
);

export function Empty({ title, children, act }: { title: string; children?: ReactNode; act?: ReactNode }) {
  return (
    <div className="b-empty">
      <h2>{title}</h2>
      {children ? <p className="b-soft">{children}</p> : null}
      {act ? <div style={{ marginTop: 18 }}>{act}</div> : null}
    </div>
  );
}
/** What went wrong. It comes into view by itself, because in a low window it can be a long way under the button that was pressed. */
export function Trouble({ says }: { says: string | null }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => void line.current?.scrollIntoView({ block: 'nearest' }), [says]);
  return says ? (
    <p ref={line} className="b-error" role="alert">
      {says}
    </p>
  ) : null;
}

// -------------------------------------------------------------------- panels

/** One can ask something over another, and then the keys are for the one on top. */
const laid: HTMLElement[] = [];
/** Something laid over the window. Escape, or a click beside it, puts it away, and focus goes back to where it was. */
export function Over({ says, close, children, gold, night, width }: { says: string; close: () => void; children: ReactNode; gold?: boolean; night?: boolean; width?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const shut = useRef(close);
  shut.current = close;
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current!;
    laid.push(el);
    if (!el.contains(document.activeElement)) (el.querySelector<HTMLElement>('[data-first]') ?? el).focus({ preventScroll: true });
    // caught before anything else in the window hears it
    const key = (e: KeyboardEvent) => {
      if (laid.at(-1) !== el) return;
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        e.stopImmediatePropagation();
        shut.current();
      } else if (e.key === 'Tab') {
        const all = [...el.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea, a[href], [tabindex="0"]')].filter((x) => x.tabIndex >= 0 && x.offsetParent);
        const [first, last] = [all[0], all.at(-1)];
        if (e.shiftKey ? document.activeElement === first || document.activeElement === el : document.activeElement === last) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
      }
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      laid.splice(laid.indexOf(el), 1);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <div className="b b-over" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={says} tabIndex={-1} className={`b-panel${night ? ' b-night' : ''}`} data-gold={gold ? '' : undefined} style={{ outline: 'none', ...(width ? { maxWidth: width } : null) }}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
/** Asks before something that can't be taken back. The safe answer is the one Return gives. */
export function Sure({ title, children, yes, act, close, kind = 'danger' }: { title: string; children: ReactNode; yes: string; act: () => Promise<unknown> | void; close: () => void; kind?: 'danger' | 'main' }) {
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  return (
    <Over says={title} close={close} width={420}>
      <div style={{ padding: '24px 26px 22px' }}>
        <h2>{title}</h2>
        <p className="b-soft" style={{ margin: '8px 0 18px' }}>
          {children}
        </p>
        <Trouble says={trouble} />
        <div className="b-line" style={{ justifyContent: 'flex-end' }}>
          <Btn data-first="" onClick={close}>
            Cancel
          </Btn>
          <Btn
            kind={kind}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await act();
                close();
              } catch (e) {
                setTrouble(e instanceof Error ? e.message : String(e));
                setBusy(false);
              }
            }}
          >
            {yes}
          </Btn>
        </div>
      </div>
    </Over>
  );
}
/** A small list that opens under a button, or over it. */
export function Menu({ says, icon = 'more', words, face, up, items }: { says: string; icon?: IconName; words?: string; /** what the button shows, when it's the row of somebody's name */ face?: ReactNode; up?: boolean; items: ReadonlyArray<{ label: string; icon?: IconName; act: () => void; danger?: boolean; on?: boolean } | null> }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [open]);
  return (
    <div
      ref={box}
      style={{ position: 'relative', ...(face ? { flex: 1, minWidth: 0 } : null) }}
      onKeyDown={(e) => {
        if (!open) return;
        const all = [...box.current!.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
        const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (e.key === 'Escape') {
          e.stopPropagation();
          setOpen(false);
          box.current!.querySelector<HTMLElement>('button')?.focus();
        } else if (by) {
          e.preventDefault();
          e.stopPropagation();
          all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]?.focus();
        }
      }}
    >
      {face ? (
        <button type="button" className="b-me" aria-label={says} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {face}
        </button>
      ) : words ? (
        <button type="button" className="b-icon b-pick" aria-label={says} title={says} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <span className="b-ref">{words}</span>
          <Icon name={icon} size={16} />
        </button>
      ) : (
        <IconBtn icon={icon} says={says} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} />
      )}
      {open ? (
        <div id={id} role="menu" className="b-rows b-menu" data-up={up ? '' : undefined}>
          {items.map((i) =>
            i ? (
              <button
                key={i.label}
                type="button"
                role={i.on === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={i.on}
                className="b-row"
                style={{ minHeight: 38, padding: '7px 14px', color: i.danger ? 'var(--b-danger)' : undefined }}
                onClick={() => {
                  setOpen(false);
                  i.act();
                }}
              >
                {i.on ? <Icon name="check" size={16} /> : i.icon ? <Icon name={i.icon} size={16} /> : i.on === false ? <span style={{ width: 16 }} /> : null}
                <span style={{ whiteSpace: 'nowrap' }}>{i.label}</span>
              </button>
            ) : null,
          )}
        </div>
      ) : null}
    </div>
  );
}

export const many = (n: number, one: string, more = `${one}s`): string => `${n.toLocaleString()} ${n === 1 ? one : more}`;
export const MAC = /Mac/.test(navigator.platform);
/** Empty where that key isn't ours to use. */
export const keys = (k: string): string => (!keyIsOurs(k) ? '' : MAC ? `⌘${k}` : `Ctrl+${k}`);
/** What a button does, and its key if it has one. */
export const withKeys = (says: string, k: string): string => (keyIsOurs(k) ? `${says} (${keys(k)})` : says);
/** A day the way the study keeps it, by the clock on the wall. */
export function dayOf(ts = Date.now()): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** "Today", "Yesterday", "Tuesday", "Dec 3" */
export function ago(ts: number): string {
  const d = new Date(ts);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 86_400_000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, days < 7 ? { weekday: 'long' } : { month: 'short', day: 'numeric' });
}
