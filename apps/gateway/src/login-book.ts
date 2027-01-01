/**
 * One Durable Object per login, addressed by a keyed hash of who it is (login.ts,
 * `whoIs`), so its name says nothing. It holds which account the login opens.
 * An object rather than KV, because two new phones can log in at the same
 * moment and must end up on the same account.
 */
import { DurableObject } from 'cloudflare:workers';
import { addCode, codesUntil, guess, NO_CODES, type Codes, type Guess } from './email-codes.ts';
import type { Env } from './env.ts';
import { appleRevoke } from './providers.ts';

/** What ends the login at Apple too. It belongs to the client id it was given to. */
export interface AppleGrant {
  token: string;
  clientId: string;
}
export interface PasskeyKept {
  id: string;
  /** base64url, COSE */
  publicKey: string;
  counter: number;
}
export interface Opens {
  userId: string;
  at: number;
  apple?: AppleGrant;
  passkey?: PasskeyKept;
}
type Extra = Pick<Opens, 'apple' | 'passkey'>;

const OPENS = 'opens';
const CODES = 'codes';
/** a login that's over here, and that Apple hasn't been told about yet */
const ENDING = 'ending';
const HOUR = 3_600_000;
/** Four days of trying, once an hour. */
const TELL_APPLE_TIMES = 96;

export class LoginBook extends DurableObject<Env> {
  async opens(): Promise<Opens | null> {
    return (await this.ctx.storage.get<Opens>(OPENS)) ?? null;
  }

  /** Makes it open this account, unless it already opens one. Gives the one it opens now. */
  async claim(userId: string, extra: Extra = {}): Promise<string> {
    const was = await this.opens();
    if (was && was.userId !== userId) return was.userId;
    await this.ctx.storage.put<Opens>(OPENS, { ...was, userId, at: was?.at ?? Date.now(), ...extra });
    return userId;
  }

  /** What changes when a login is used: Apple's token the first time there is one, and a passkey's counter. */
  async note(extra: Extra): Promise<void> {
    const was = await this.opens();
    if (was) await this.ctx.storage.put<Opens>(OPENS, { ...was, ...extra });
  }

  /**
   * It opens nothing from now on, and Apple is told. Only for the account it
   * opens, so an old account can't take a login from a newer one.
   */
  async letGo(userId: string): Promise<void> {
    const was = await this.opens();
    if (!was || was.userId !== userId) return;
    await this.ctx.storage.delete(OPENS);
    if (was.apple) {
      await this.ctx.storage.put(ENDING, { grant: was.apple, left: TELL_APPLE_TIMES });
      await this.tellApple();
    }
    await this.tidy();
  }

  /** Apple may be down at that moment, so it's tried again until it's said. */
  private async tellApple(): Promise<void> {
    const ending = await this.ctx.storage.get<{ grant: AppleGrant; left: number }>(ENDING);
    if (!ending) return;
    if (await appleRevoke(this.env, ending.grant)) await this.ctx.storage.delete(ENDING);
    else if (ending.left > 1) await this.ctx.storage.put(ENDING, { ...ending, left: ending.left - 1 });
    else {
      console.error('an Apple login could not be ended at Apple');
      await this.ctx.storage.delete(ENDING);
    }
  }

  // ------------------------------------------------- the emailed code

  private async codes(): Promise<Codes> {
    return (await this.ctx.storage.get<Codes>(CODES)) ?? NO_CODES;
  }

  /** False when this address has been sent enough for now, or `by` has asked enough. */
  async addCode(tryId: string, hash: string, by: string): Promise<boolean> {
    const next = addCode(await this.codes(), tryId, hash, by, Date.now());
    if (!next) return false;
    await this.ctx.storage.put(CODES, next);
    await this.tidy();
    return true;
  }

  async guess(tryId: string, hash: string, by: string): Promise<Guess> {
    const r = guess(await this.codes(), tryId, hash, by, Date.now());
    await this.ctx.storage.put(CODES, r.codes);
    return r.guess;
  }

  /** An address somebody typed once doesn't stay here. */
  private async tidy(): Promise<void> {
    const now = Date.now();
    const codes = codesUntil(await this.codes());
    const ending = !!(await this.ctx.storage.get(ENDING));
    if (codes <= now && !ending && !(await this.opens())) return this.ctx.storage.deleteAll();
    if (codes <= now) await this.ctx.storage.delete(CODES);
    const next = Math.min(codes > now ? codes : Infinity, ending ? now + HOUR : Infinity);
    if (Number.isFinite(next)) await this.ctx.storage.setAlarm(next);
  }

  async alarm(): Promise<void> {
    await this.tellApple();
    await this.tidy();
  }
}
