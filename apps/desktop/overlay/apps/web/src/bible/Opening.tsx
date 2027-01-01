/** An agent asks to have something open (open_in_app). The window goes there when that takes nothing out of your hands, and asks you when it might. */
import { useEffect, useRef } from 'react';
import { desk, onNews, type Heard } from './desk';
import { follow } from './follow';
import { back, useRoom } from './state';

type Asked = NonNullable<Extract<Heard, { kind: 'opening' }>['ask']>;

const typing = () => document.activeElement instanceof HTMLElement && !document.activeElement.closest('[data-talk]') && (document.activeElement.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName));
/** Something of yours is open that going somewhere would close. */
const busy = () => useRoom.getState().over !== null || !!document.querySelector('[role="dialog"][data-open], .b-over') || typing();

/** `covering`: a talk has the whole window, and would be put away. */
export function useOpening(covering: boolean): void {
  const covers = useRef(covering);
  covers.current = covering;
  useEffect(() => {
    /** you're being asked about one */
    let waits = false;
    const word = (text: string, does: string, open: () => void) => useRoom.setState({ word_: { text, does, open } });
    const went = (a: Asked) => {
      const before = useRoom.getState().past.length;
      follow(a.link);
      // the same chapter, or something laid over the page, is nowhere to come back from
      if (useRoom.getState().past.length > before) word(`${a.agent} opened ${a.name}`, 'Back', back);
    };
    const ask = (a: Asked) => {
      waits = true;
      void desk.answerOpening(a.id, 'asked').catch(() => undefined);
      word(`${a.agent} wants to open ${a.name}`, 'Open it', () => {
        waits = false;
        void desk.answerOpening(a.id, 'tapped').catch(() => undefined);
        went(a);
      });
    };
    return onNews((n) => {
      if (n.kind !== 'opening') return;
      const a = n.ask;
      if (!a) {
        // opened on another device, or too late
        if (waits && useRoom.getState().word_?.does === 'Open it') useRoom.setState({ word_: null });
        waits = false;
      } else if (a.go && !covers.current && !busy()) void desk.answerOpening(a.id, 'itself').then((r) => (r.yours ? went(a) : r.still ? ask(a) : undefined), () => undefined);
      else ask(a);
    });
  }, []);
}
