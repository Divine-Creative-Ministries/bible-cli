/**
 * Looking up a code takes an account, and this computer may be what starts one.
 * Such an account is on trial until something comes of it. If nothing does it
 * goes away again, so a mistyped code doesn't leave this computer on an account
 * of its own.
 */
import type { Account } from './account.ts';

export class Trial {
  /** what the account made for this answers to. By now this computer may be on another one */
  private made: string | null = null;
  private line: Promise<unknown> = Promise.resolve();
  constructor(private readonly account: Account) {}

  /** This computer is signed in only because something is being looked up. */
  get on(): boolean {
    return this.made !== null && this.account.isOn(this.made);
  }

  /** Something that needs an account. When it works, the account waits for what's next. */
  during<T>(work: () => Promise<T>): Promise<T> {
    return this.next(async () => {
      this.made = (await this.account.start()) ?? this.made;
      try {
        return await work();
      } catch (e) {
        await this.takeBack();
        throw e;
      }
    });
  }
  /** Something that makes it worth having, so the account stays. True when it was made for this. */
  keeping(work: () => Promise<unknown>): Promise<boolean> {
    let first = false;
    return this.during(async () => {
      await work();
      first = this.on;
      this.made = null;
    }).then(() => first);
  }
  /** It was put away without an answer. */
  end(): Promise<void> {
    return this.next(() => this.takeBack());
  }

  private async takeBack(): Promise<void> {
    const { made } = this;
    this.made = null;
    if (made) await this.account.takeBack(made).catch(() => undefined);
  }
  /** One at a time: closing the dialog waits for what it asked, and never pulls the account out from under it. */
  private next<T>(work: () => Promise<T>): Promise<T> {
    const mine = this.line.then(work);
    this.line = mine.catch(() => undefined);
    return mine;
  }
}
