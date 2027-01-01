/**
 * One Durable Object per try at logging in, addressed by a random id. It holds
 * what the answer has to match, then who it turned out to be, for ten minutes
 * and for one use.
 */
import { DurableObject } from 'cloudflare:workers';
import type { LoginWay } from '@bible-cli/api-schema';
import type { AppleGrant, PasskeyKept } from './login-book.ts';
import { TRY_TTL_MS } from './email-codes.ts';
import type { Env } from './env.ts';
import { sameDigest } from './util.ts';

/** Where a try that goes through a browser ends up. */
export type Ends =
  /** back in the app that opened it, which holds the secret behind `challenge` */
  | { at: 'app'; returnTo: string; challenge: string }
  /** on one of our own pages, signed in there */
  | { at: 'authorize'; query: string }
  | { at: 'account' };

export interface Try {
  way: LoginWay;
  /** goes out with the question and has to come back inside the signed answer */
  nonce: string;
  ends?: Ends;
  /** the browser that started it, by a hash of its cookie */
  browser?: string;
  /** the address a code went to */
  email?: string;
  /** this address uses a password: the one app reviewers have */
  password?: boolean;
  /** making a passkey, for this account */
  making?: { userId: string };
  until: number;
  proven?: Proven;
  /** hash of what the browser is carrying now */
  ticket?: string;
}

/** Who it is, once that's been checked. */
export interface Proven {
  way: LoginWay;
  /** the login's own Durable Object */
  who: string;
  name: string | null;
  apple?: AppleGrant;
  passkey?: PasskeyKept;
}

const KEY = 'try';

export class LoginTry extends DurableObject<Env> {
  async start(t: Omit<Try, 'until'>): Promise<void> {
    await this.ctx.storage.put<Try>(KEY, { ...t, until: Date.now() + TRY_TTL_MS });
    await this.ctx.storage.setAlarm(Date.now() + TRY_TTL_MS);
  }

  async read(): Promise<Try | null> {
    const t = await this.ctx.storage.get<Try>(KEY);
    return t && t.until > Date.now() ? t : null;
  }

  /** Remembers who it was. Once: a second answer to the same question is refused. */
  async prove(proven: Proven): Promise<boolean> {
    const t = await this.read();
    if (!t || t.proven) return false;
    await this.ctx.storage.put<Try>(KEY, { ...t, proven });
    return true;
  }

  /** The browser that opened it, by a hash of its cookie. The first one, and no other after it. */
  async bind(browser: string): Promise<Try | null> {
    const t = await this.read();
    if (!t || (t.browser && !sameDigest(t.browser, browser))) return null;
    const bound = { ...t, browser };
    await this.ctx.storage.put<Try>(KEY, bound);
    return bound;
  }

  /**
   * Each step of a browser's way through carries a ticket from the step before.
   * Someone who starts a login and gets another person to finish it has the
   * start and never the ticket, so it's no use to them. The first step has none.
   */
  async pass(was: string | null, next: string): Promise<boolean> {
    const t = await this.read();
    if (!t?.proven || (was === null ? t.ticket !== undefined : !t.ticket || !sameDigest(t.ticket, was))) return false;
    await this.ctx.storage.put<Try>(KEY, { ...t, ticket: next });
    return true;
  }
  async ticketIs(hash: string): Promise<boolean> {
    const t = await this.read();
    return !!t?.ticket && sameDigest(t.ticket, hash);
  }

  /** Spends it. True for one caller only. */
  async spend(): Promise<boolean> {
    const t = await this.read();
    if (!t?.proven) return false;
    await this.ctx.storage.deleteAll();
    return true;
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
