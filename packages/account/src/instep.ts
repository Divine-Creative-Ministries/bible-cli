/** Staying in step while a window is open: hears about changes as they happen, and sends the ones made here. */
import type { OpenAsk } from '@bible-cli/api-schema';
import { saidBy, type Arrival } from '@bible-cli/study';
import type { Account } from './account.ts';

const DID: Record<Arrival['kind'], string> = { note: 'saved a note', research: 'saved research', plan: 'made a reading plan', guide: 'added to your plan', answer: 'answered', question: 'asked', widget: 'made you a widget', edit: 'changed' };
/** A widget is only of use on a phone, so it says where to look for it. */
export const arrived = (a: Arrival): string => a.kind === 'edit' ? saidBy(a.agent, a.title) : `${a.agent} ${a.report ? 'made a report' : a.laid ? 'laid out your note' : DID[a.kind]}: ${a.title}${a.kind === 'widget' ? '. It’s on your phone, under My widgets.' : ''}`;

export interface InStep {
  /** something was changed here */
  changed(): void;
  /** Something small was, that can wait half a minute: how far down the page you are. */
  soon(): void;
  /** Nobody may be looking at this for a while, so what's still to go goes now. */
  leaving(): void;
  /** Stops listening. True when what was changed here has gone out. */
  end(): Promise<boolean>;
}
/** For a window that agents may ask to open something. */
export interface Opens {
  /** it's on the screen */
  can(): boolean;
  /** what's asked for now. Null when that's been opened somewhere else, or it's too late */
  asked(a: OpenAsk | null): void;
}
export function keepInStep(account: Account, news: (a: Arrival) => void, heard: (reached: boolean) => void = () => undefined, opens?: Opens): InStep {
  const stop = new AbortController();
  let opening = '';
  let timer: ReturnType<typeof setTimeout> | null = null;
  let sending: Promise<unknown> = Promise.resolve();
  let owed = false;
  let changes = 0;
  // the first look didn't get through, so there may be changes from an earlier time that are still to go
  let behind = false;
  const send = () => {
    timer = null;
    let sent = 0;
    sending = sending.then(() => ((sent = changes), account.step(stop.signal))).then((s) => {
      // something changed since it began is still to go
      owed = changes !== sent;
      behind = false;
      heard(true);
      s.arrived.forEach(news);
    }, () => undefined);
    return sending;
  };
  void (async () => {
    let fails = 0;
    // listening takes a while to say anything, so this is the first word on whether there's a connection
    if (account.signedIn) await account.step(stop.signal).then((s) => (heard(true), s.arrived.forEach(news)), () => void (behind = true));
    while (account.signedIn && !stop.signal.aborted) {
      // what couldn't be sent when it was changed, now that there may be a connection
      if ((owed || behind) && !timer) await send();
      try {
        const r = await account.hear(25, stop.signal, opens?.can() ? opening : undefined);
        r.arrived.forEach(news);
        // a window that was closed meanwhile hasn't heard of it, and is told when it's open again
        if (opens?.can() && r.feed.open !== undefined && (r.feed.open?.id ?? '') !== opening) {
          opening = r.feed.open?.id ?? '';
          opens.asked(r.feed.open);
        }
        fails = 0;
        heard(true);
      } catch {
        if (stop.signal.aborted) return;
        heard(false);
        await new Promise((r) => {
          const t: unknown = setTimeout(r, Math.min(60, 3 * 2 ** fails++) * 1000);
          // on a computer this mustn't keep the program running. A browser's is only a number
          (t as { unref?: () => void }).unref?.();
        });
      }
    }
  })();
  return {
    changed() {
      if (!account.signedIn) return;
      owed = true;
      changes++;
      if (timer) clearTimeout(timer);
      timer = setTimeout(send, 1500);
    },
    soon() {
      if (!account.signedIn) return;
      owed = true;
      changes++;
    },
    leaving() {
      if (!owed || !account.signedIn) return;
      if (timer) clearTimeout(timer);
      // on its way already: this waits for that, and finds nothing left
      void send();
    },
    async end() {
      if (timer) clearTimeout(timer);
      stop.abort(new Error('closed'));
      await sending;
      return !owed;
    },
  };
}
