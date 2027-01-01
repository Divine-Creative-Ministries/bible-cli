/**
 * Listening: the chapter on a page of its own, each word coming up into the
 * light as it's said, the way the phone and the watch show it. The small one
 * stays in the window while you do something else.
 */
import type { Phrase } from '@bible-cli/scripture/spoken';
import { VOICES } from '@bible-cli/scripture/voices';
import { chapterName } from '@bible-cli/scripture/names';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { FRAMED } from '~/bible/place';
import { IconBtn, Menu } from './art';
import { desk, onNews, says } from './desk';
import './hear.css';
import { another, chapterWords, knowVoice, leaving, length, listen, now, openPage, pickUp, seek, setSpeed, setVoice, skip, SPEEDS, stop, toggle, usePlayer, voiceOf, type ChapterWords } from './player';

/** Leave the page alone this long after someone moves it, in milliseconds. */
const PATIENCE = 4500;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const shut = () => usePlayer.setState({ open: false });

/** Goes along with the sound, a frame at a time while it's on and once when it's still. */
function useFollow(f: (at: number) => void, deps: readonly unknown[]): void {
  const state = usePlayer((s) => s.state);
  const latest = useRef(f);
  latest.current = f;
  useEffect(() => {
    let frame = 0;
    const step = () => {
      latest.current(now());
      frame = requestAnimationFrame(step);
    };
    if (state === 'on') step();
    else latest.current(now());
    // moved while it's still
    const t = state === 'on' ? undefined : setInterval(() => latest.current(now()), 200);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(t);
    };
  }, [state, ...deps]);
}

/** The last word that has begun. -1 before the first. */
export function wordAt(starts: readonly number[], at: number): number {
  let [a, b] = [0, starts.length];
  while (a < b) {
    const m = (a + b) >> 1;
    if (starts[m]! <= at) a = m + 1;
    else b = m;
  }
  return a - 1;
}

const Line = memo(function Line({ line, starts, first }: { line: Phrase; starts: number[]; first: boolean }) {
  const go = () => {
    if (!starts.length) return;
    // the first line starts with the chapter, so whatever's said before it is heard
    seek(first ? 0 : starts[line.from]!);
    if (usePlayer.getState().state === 'still') toggle();
  };
  let at = 0;
  return (
    <button type="button" className="hear-line" data-line={line.id} disabled={!starts.length} onClick={go}>
      {line.ends.map((end, i) => {
        const word = line.text.slice(at, end);
        at = end;
        return (
          <span key={i} data-w={line.from + i}>
            {word}
          </span>
        );
      })}
    </button>
  );
});

function Lines({ words }: { words: ChapterWords }) {
  const box = useRef<HTMLDivElement>(null);
  const { verses, starts } = words;
  const parts = useRef<{ words: HTMLElement[]; lines: HTMLElement[]; of: number[] }>({ words: [], lines: [], of: [] });
  const was = useRef({ word: -2, line: -2 });
  const moved = useRef(0);
  useLayoutEffect(() => {
    const el = box.current!;
    const lines = [...el.querySelectorAll<HTMLElement>('[data-line]')];
    const all = [...el.querySelectorAll<HTMLElement>('[data-w]')];
    parts.current = { words: all, lines, of: all.map((w) => Number(w.parentElement!.dataset.line)) };
    was.current = { word: -2, line: -2 };
    el.scrollTop = 0;
  }, [words]);
  const toLine = useCallback((n: number, soft: boolean) => {
    const el = box.current;
    const line = parts.current.lines[n];
    if (!el || !line) return;
    // from the page and not from the verse it's in, which its own offset is measured from
    const down = line.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    el.scrollTo({ top: down - el.clientHeight * 0.34, behavior: soft && !calm.matches ? 'smooth' : 'auto' });
  }, []);
  useFollow(
    (at) => {
      if (!starts.length) return;
      const { words: all, lines, of } = parts.current;
      // a word comes up over a moment, so it starts a little ahead of being heard
      const word = wordAt(starts, at + 0.08);
      const before = was.current;
      if (word === before.word) return;
      const line = word < 0 ? -1 : of[word]!;
      const [from, to] = before.word === -2 ? [0, all.length - 1] : [Math.min(before.word, word), Math.max(before.word, word)];
      for (let i = Math.max(0, from); i <= to; i++) all[i]!.toggleAttribute('data-lit', i <= word);
      if (line !== before.line) {
        lines.forEach((l, i) => (l.toggleAttribute('data-now', i === line), l.toggleAttribute('data-said', i < line)));
        if (Date.now() - moved.current > PATIENCE) toLine(Math.max(0, line), before.line >= 0);
      }
      was.current = { word, line };
    },
    [words],
  );
  const touched = () => void (moved.current = Date.now());
  return (
    <div ref={box} className="b-scroll hear-lines" lang="en" tabIndex={-1} onWheel={touched} onTouchMove={touched} onKeyDown={touched}>
      {verses.map((v) => (
        <p key={v.verse} data-plain={starts.length ? undefined : ''}>
          <span className="b-ref">{v.verse || ''}</span>
          {v.lines.map((l) => (
            <Line key={l.id} line={l} starts={starts} first={l.from === 0} />
          ))}
        </p>
      ))}
    </div>
  );
}

function Scrubber() {
  const at = usePlayer((s) => s.at);
  const bar = useRef<HTMLDivElement>(null);
  const [t, setT] = useState({ at: 0, of: 0 });
  /** where it's being dragged to */
  const [held, setHeld] = useState<number | null>(null);
  useFollow((s) => setT((was) => (Math.abs(was.at - s) < 0.2 && was.of === length() ? was : { at: s, of: length() })), [at]);
  const shown = held ?? t.at;
  const under = (x: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (x - r.left) / r.width)) * t.of;
  };
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -30, PageUp: 30 }[e.key];
    if (by === undefined && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    e.stopPropagation();
    seek(e.key === 'Home' ? 0 : e.key === 'End' ? Math.max(0, t.of - 1) : t.at + by!);
  };
  return (
    <div className="hear-scrub">
      <div
        ref={bar}
        role="slider"
        tabIndex={0}
        aria-label="Place in the chapter"
        aria-valuemin={0}
        aria-valuemax={Math.round(t.of)}
        aria-valuenow={Math.round(shown)}
        aria-valuetext={`${clock(shown)} of ${clock(t.of)}`}
        onKeyDown={key}
        onPointerDown={(e) => {
          if (!t.of) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setHeld(under(e.clientX));
        }}
        onPointerMove={(e) => held !== null && setHeld(under(e.clientX))}
        onPointerUp={() => {
          if (held !== null) seek(held), setT({ at: held, of: t.of });
          setHeld(null);
        }}
        onPointerCancel={() => setHeld(null)}
      >
        <i style={{ transform: `scaleX(${t.of ? shown / t.of : 0})` }} />
        <b style={{ left: `${t.of ? (shown / t.of) * 100 : 0}%` }} />
      </div>
      <span className="b-ref">
        <span>{clock(shown)}</span>
        <span>{t.of ? `-${clock(t.of - shown)}` : ' '}</span>
      </span>
    </div>
  );
}

function PlayButton({ size }: { size: number }) {
  const state = usePlayer((s) => s.state);
  const on = state === 'on' || state === 'waiting';
  return <IconBtn icon={on ? 'pause' : 'play'} says={on ? 'Pause' : state === 'failed' ? 'Try again' : 'Play'} className="b-icon hear-play" data-waiting={state === 'waiting' ? '' : undefined} size={size} onClick={toggle} />;
}

/** How many letters a line has room for, so none of them has to wrap. */
const most = () => (innerWidth < 760 ? 22 : 36);

export function Listening() {
  const at = usePlayer((s) => s.at);
  const voice = usePlayer((s) => s.voice);
  const speed = usePlayer((s) => s.speed);
  const state = usePlayer((s) => s.state);
  const [words, setWords] = useState<{ key: string; is: ChapterWords } | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const key = at ? `${voice} ${at.book} ${at.chapter}` : '';
  useEffect(() => {
    if (!at) return;
    let on = true;
    setTrouble(null);
    chapterWords(voice, at, most()).then(
      (is) => on && setWords({ key, is }),
      (e) => on && setTrouble(says(e)),
    );
    return () => void (on = false);
  }, [key]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('.hear-play')?.focus({ preventScroll: true });
    return () => before?.isConnected ? before.focus({ preventScroll: true }) : undefined;
  }, []);
  useEffect(() => {
    const keys = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const on = e.target instanceof Element ? e.target : null;
      if (on?.closest('[role="menu"]')) return;
      const run = (f: () => void) => (e.preventDefault(), f());
      if (e.key === 'Escape') run(shut);
      else if (e.key === ' ' && !on?.closest('button')) run(toggle);
      else if (e.key === 'ArrowLeft') run(() => skip(-15));
      else if (e.key === 'ArrowRight') run(() => skip(15));
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, []);
  const v = voiceOf(voice);
  const problem = trouble ?? (state === 'failed' ? (navigator.onLine ? 'The recording couldn’t be played. Press play to try again.' : 'Listening needs a connection.') : null);
  return (
    <div ref={box} className="b b-night hear-page" role="dialog" aria-modal="true" aria-label={at ? `Listening to ${chapterName(at.book, at.chapter)}` : 'Listening'}>
      <header data-framed={FRAMED ? '' : undefined}>
        <IconBtn icon="down" says="Back to the page. It keeps playing" onClick={shut} />
        <span>
          <h2>{at ? chapterName(at.book, at.chapter) : ' '}</h2>
          <small className="b-soft">
            {v.credit} · {v.translation}
          </small>
        </span>
        <IconBtn icon="close" says="Stop listening" onClick={stop} />
      </header>
      {words?.key === key && key ? <Lines words={words.is} /> : <div className="hear-lines" />}
      <footer>
        {problem ? (
          <p className="b-error b-note" role="alert">
            {problem}
          </p>
        ) : null}
        <Scrubber />
        <div className="hear-does">
          <Menu says={`Speed: ${speed} times`} words={`${speed}×`} items={SPEEDS.map((s) => ({ label: `${s}×`, on: s === speed, act: () => setSpeed(s) }))} icon="up" />
          <span>
            <IconBtn icon="left" says="The chapter before" size={24} onClick={() => another(-1)} />
            <button type="button" className="b-icon hear-skip" aria-label="Back 15 seconds" title="Back 15 seconds" onClick={() => skip(-15)}>
              −15
            </button>
            <PlayButton size={30} />
            <button type="button" className="b-icon hear-skip" aria-label="Forward 15 seconds" title="Forward 15 seconds" onClick={() => skip(15)}>
              +15
            </button>
            <IconBtn icon="right" says="The next chapter" size={24} onClick={() => another(1)} />
          </span>
          <Menu says={`Voice: ${v.credit}`} words={v.translation} items={VOICES.map((x) => ({ label: `${x.credit} (${x.translation})`, on: x.id === voice, act: () => setVoice(x.id) }))} icon="up" />
        </div>
      </footer>
    </div>
  );
}

/** What's on, small, while you're somewhere else in the window. */
export function Small() {
  const at = usePlayer((s) => s.at);
  const open = usePlayer((s) => s.open);
  const rest = usePlayer((s) => s.rest);
  const line = useRef<HTMLElement>(null);
  useFollow(() => void (line.current && (line.current.style.transform = `scaleX(${length() ? now() / length() : 0})`)), [at, open]);
  if (!at || open) return null;
  return (
    <section className="b b-night hear-small" aria-label="Listening">
      <PlayButton size={18} />
      <button type="button" onClick={openPage}>
        <b>
          {chapterName(at.book, at.chapter)}
          {rest ? `:${rest.verse}` : ''}
        </b>
        <small>{rest ? 'Go on listening' : 'Open the words'}</small>
      </button>
      <IconBtn icon="close" says={rest ? 'Put it away' : 'Stop listening'} size={16} onClick={stop} />
      <i ref={line} />
    </section>
  );
}

/** At the top of the page: hear it. */
export function ListenButton() {
  const on = usePlayer((s) => s.at !== null && !s.rest);
  return <IconBtn icon="listen" says={on ? 'Open what’s playing' : 'Listen to this chapter'} on={on} onClick={listen} />;
}

/** For as long as the window is open: holds out where you stopped listening, on any device, and sends where you are when you look away. */
export function useGoingAlong(): void {
  useEffect(() => {
    void knowVoice();
    const look = () => void pickUp().catch(() => undefined);
    look();
    const off = onNews((n) => n.kind === 'changed' && (n.topics === 'any' || n.topics.includes('places')) && look());
    // what came while the page with the words was open
    const shut = usePlayer.subscribe((s, was) => was.open && !s.open && look());
    const hidden = () => document.visibilityState === 'hidden' && leaving();
    window.addEventListener('blur', leaving);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      off();
      shut();
      window.removeEventListener('blur', leaving);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);
}
