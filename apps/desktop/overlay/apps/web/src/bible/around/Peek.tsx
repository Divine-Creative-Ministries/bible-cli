/** What a passage says, over the page that led to it: a note points to many, and going to each would lose your place. */
import { passageName } from '@bible-cli/scripture/names';
import { useLayoutEffect, useRef } from 'react';
import { Btn, IconBtn, Trouble } from '../art';
import { desk } from '../desk';
import { useRoom } from '../state';
import type { Range } from './stops';
import { useGot, useWay } from './way';

/** A long passage only opens here. The Bible has the rest. */
const MOST = 6;

export function Peek({ at: { start, end }, close }: { at: Range; close: () => void }) {
  const { go, read } = useWay();
  const translation = useRoom((s) => s.translation);
  const name = passageName(start, end);
  const { got, trouble } = useGot(`${name} ${translation}`, async () => (await desk.verses(translation, start, end)).slice(0, MOST));
  const box = useRef<HTMLDivElement>(null);
  const before = useRef<Element | null>(null);
  useLayoutEffect(() => {
    before.current ??= document.activeElement;
    box.current!.focus({ preventScroll: true });
    // whatever was pressed has the focus again when this is put away, unless it was put away for another page
    return () => {
      const el = before.current;
      if (el instanceof HTMLElement && (!document.activeElement || document.activeElement === document.body)) el.focus({ preventScroll: true });
    };
  }, []);
  // Escape puts away this, and not what's under it
  useLayoutEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || document.querySelector('.b-over')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const el = before.current;
      if (el instanceof HTMLElement && el.isConnected) el.focus({ preventScroll: true });
      close();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [close]);
  return (
    <div ref={box} className="b-night b-peek" role="dialog" aria-label={name} tabIndex={-1}>
      <div className="b-peek-top">
        <h2>{name}</h2>
        <IconBtn icon="close" says="Close" onClick={close} />
      </div>
      <Trouble says={trouble} />
      <p className="b-quote b-scroll" aria-live="polite">
        {got && !got.length ? `The ${translation} doesn’t have ${start === end ? 'this verse' : 'these verses'}.` : null}
        {got?.map((r) => (
          <span key={r.verse_id}>
            {got.length > 1 ? <span className="b-num">{r.verse}</span> : null}
            {r.text}{' '}
          </span>
        ))}
      </p>
      <div className="b-line">
        <Btn kind="gold" small icon="bible" onClick={() => read(start, end)}>
          Read it
        </Btn>
        <Btn
          small
          icon="around"
          onClick={() => {
            close();
            go({ at: 'verses', verses: { start, end } });
          }}
        >
          Around it
        </Btn>
      </div>
    </div>
  );
}
