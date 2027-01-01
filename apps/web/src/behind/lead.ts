/**
 * Only one tab can have your study open, so one of them leads: it answers for
 * all of them, and tells them what changed. The others ask it, over a channel
 * that only this site's tabs are on. Whoever holds the lock leads. A tab that
 * nobody is looking at lets go of it, because a browser may stop such a tab at
 * any moment, and then nobody could get in.
 */
import type { Heard } from '@bible-cli/asks';

export type Answer = { ok: unknown } | { no: string; code: string | null };
type Note =
  | { is: 'leading' }
  /** is anybody leading? */
  | { is: 'there?' }
  | { is: 'here' }
  | { is: 'ask'; from: string; n: number; name: string; args: unknown[] }
  | { is: 'answer'; to: string; n: number; answer: Answer }
  | { is: 'news'; news: Heard };

export interface Work {
  /** opens the study, and starts keeping it in step */
  open(): Promise<void>;
  /** stops, and lets go of the study once nothing is being written */
  close(): Promise<void>;
  run(name: string, args: unknown[]): Promise<Answer>;
  /** something would be lost if it let go now */
  busy(): boolean;
}
export interface Waits {
  /** a tab that's put away may be back in a moment */
  idle: number;
  /** how long the one that leads has to say it's there */
  silence: number;
  /** what the last one said may still be on its way */
  late: number;
  /** between tries, while another tab is letting go */
  again: number;
}
const WAITS: Waits = { idle: 500, silence: 4000, late: 80, again: 400 };

const SHUT = 'Your study is open in another tab that isn’t answering. Close that tab, or reload this page.';
const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
type Waiting = { name: string; args: unknown[]; sent: boolean; done: (a: Answer) => void };

export class Lead {
  private readonly me = crypto.randomUUID();
  private readonly channel: BroadcastChannel;
  private readonly waits: Waits;
  private n = 0;
  /** what this tab's window has asked, and hasn't been answered */
  private readonly waiting = new Map<number, Waiting>();
  private leading = false;
  /** it's this tab's turn, and the study isn't open yet */
  private opening = false;
  private standing: AbortController | null = null;
  private letGo: (() => void) | null = null;
  /** what's being worked on, here or for another tab */
  private readonly atWork = new Set<Promise<unknown>>();
  private shown = true;
  private heardAt = 0;
  private listening: ReturnType<typeof setTimeout> | null = null;
  private resting: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly work: Work, private readonly tell: (n: Heard) => void, private readonly name = 'bible-cli study', waits: Partial<Waits> = {}) {
    this.waits = { ...WAITS, ...waits };
    this.channel = new BroadcastChannel(name);
    this.channel.onmessage = (e: MessageEvent) => this.hear(e.data as Note);
    this.stand();
  }

  get leads(): boolean {
    return this.leading;
  }

  ask(name: string, args: unknown[]): Promise<Answer> {
    return new Promise((done) => {
      const n = ++this.n;
      const w: Waiting = { name, args, sent: false, done };
      this.waiting.set(n, w);
      if (this.leading) return this.mine(n, w);
      this.send(n, w);
      this.stand();
      this.listen();
    });
  }
  /** Said by the asks of the tab that leads, which is this one. */
  news(n: Heard): void {
    this.tell(n);
    // an agent asks for one window to open something, not for all of them
    if (n.kind !== 'opening') this.post({ is: 'news', news: n });
  }
  /** Is somebody looking at this tab? */
  look(shown: boolean): void {
    const was = this.shown;
    this.shown = shown;
    if (!shown) {
      // a tab that's been stopped could be given the lead without knowing
      if (!this.leading && !this.waiting.size) this.standing?.abort(), (this.standing = null);
      return this.rest();
    }
    this.stand();
    // a tab that was put away may have missed what was said
    if (!was) this.tell({ kind: 'changed', topics: 'any' }), this.tell({ kind: 'account' });
  }

  private post(n: Note): void {
    this.channel.postMessage(n);
  }
  private send(n: number, w: Waiting): void {
    w.sent = true;
    this.post({ is: 'ask', from: this.me, n, name: w.name, args: w.args });
  }
  private hear(note: Note): void {
    switch (note.is) {
      case 'ask':
        if (this.leading) this.doing(this.work.run(note.name, note.args).then((answer) => this.post({ is: 'answer', to: note.from, n: note.n, answer })));
        return;
      case 'there?':
        if (this.leading) this.post({ is: 'here' });
        return;
      case 'answer':
        this.heardAt = Date.now();
        if (note.to === this.me) this.answered(note.n, note.answer);
        return;
      case 'news':
        this.heardAt = Date.now();
        // one tab asks whether you'd like to log in, and it's the one you're looking at
        if (note.news.kind !== 'offerLogin' || this.shown) this.tell(note.news);
        return;
      case 'here':
        this.heardAt = Date.now();
        return;
      case 'leading':
        this.heardAt = Date.now();
        // the last one may have gone before it got to these
        if (!this.leading) for (const [n, w] of this.waiting) this.send(n, w);
    }
  }
  private answered(n: number, answer: Answer): void {
    const w = this.waiting.get(n);
    this.waiting.delete(n);
    w?.done(answer);
    this.rest();
  }
  private mine(n: number, w: Waiting): void {
    this.doing(this.work.run(w.name, w.args).then((a) => this.answered(n, a)));
  }
  private doing(p: Promise<unknown>): void {
    const all = p.catch(() => undefined).finally(() => (this.atWork.delete(all), this.rest()));
    this.atWork.add(all);
  }

  /** Stands in line to lead. `now` takes it from a tab that no longer answers. */
  private stand(now = false): void {
    if (this.leading || (this.standing && !now)) return;
    this.standing?.abort();
    const mine = (this.standing = new AbortController());
    const over = () => {
      if (this.standing === mine) this.standing = null;
    };
    navigator.locks.request(this.name, now ? { steal: true } : { signal: mine.signal }, () => this.lead(over)).then(
      () => {
        over();
        // it let go because nobody needed it, and by now somebody may
        if (this.shown || this.waiting.size) this.stand();
      },
      () => {
        over();
        if (mine.signal.aborted) return;
        // taken by a tab that heard nothing from this one
        this.letGo?.();
        void this.turn.then(() => this.shown && this.stand());
      },
    );
  }
  private turn: Promise<void> = Promise.resolve();
  private lead(got: () => void): Promise<void> {
    got();
    return (this.turn = this.myTurn().finally(() => (this.opening = false)));
  }
  private async myTurn(): Promise<void> {
    if (!this.shown && !this.waiting.size) return;
    this.opening = true;
    let opened = false;
    let said = SHUT;
    for (let i = 0; i < 6 && !opened; i++) {
      if (i) await wait(this.waits.again);
      await this.work.open().then(
        () => (opened = true),
        (e: unknown) => (said = isShut(e) ? SHUT : e instanceof Error ? e.message : String(e)),
      );
    }
    if (!opened) {
      for (const [n] of [...this.waiting]) this.answered(n, { no: said, code: 'study_shut' });
      await wait(this.waits.silence);
      return;
    }
    const gone = new Promise<void>((ok) => (this.letGo = ok));
    this.leading = true;
    this.opening = false;
    this.post({ is: 'leading' });
    if (this.listening) clearTimeout(this.listening);
    this.listening = null;
    // the last one answers everything it took on before it lets go
    if ([...this.waiting.values()].some((w) => w.sent)) await wait(this.waits.late);
    for (const [n, w] of [...this.waiting]) this.mine(n, w);
    this.rest();
    await gone;
    // from here on they're for whoever's next
    this.leading = false;
    this.letGo = null;
    await Promise.race([Promise.all(this.atWork), wait(this.waits.silence / 2)]);
    await this.work.close();
  }
  /** Lets go once nobody is looking at this tab and nothing is under way. */
  private rest(): void {
    if (this.resting) clearTimeout(this.resting);
    this.resting = null;
    if (this.shown || !this.leading) return;
    this.resting = setTimeout(() => {
      if (this.shown || !this.leading) return;
      if (this.waiting.size || this.atWork.size || this.work.busy()) return this.rest();
      this.letGo?.();
    }, this.waits.idle);
  }
  /** Something was asked of the tab that leads. If it says nothing at all, it has been stopped, and this one takes over. */
  private listen(): void {
    if (this.listening) return;
    const from = Date.now();
    this.post({ is: 'there?' });
    this.listening = setTimeout(() => {
      this.listening = null;
      if (this.leading || !this.waiting.size) return;
      if (this.opening || this.heardAt >= from) return this.listen();
      this.stand(true);
    }, this.waits.silence);
  }
}
/** Another tab still has the files. */
const isShut = (e: unknown): boolean => e instanceof DOMException && ['NoModificationAllowedError', 'InvalidStateError', 'NotReadableError'].includes(e.name);
