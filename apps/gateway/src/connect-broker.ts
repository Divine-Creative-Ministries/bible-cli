/**
 * One Durable Object per agent waiting to connect, addressed by idFromName(code).
 * The phone is the key: a browser holds the agent's OAuth request open, and the
 * Bible CLI app on the owner's phone approves it. Nobody types a password.
 *
 *   start   (browser)  pending; holds SHA-256(wait token), who's asking and where from
 *   view    (app)      what the approval sheet shows
 *   decide  (app)      pending → approved (with the account and the chosen access) | denied
 *   look    (browser)  has it been decided yet?
 *   claim   (browser)  approved → finished; hands over the decision exactly once
 *
 * The risk with any flow like this is a stranger sending you their own request
 * to approve. Three things stand in the way: the sheet says what is asking and
 * from where; approving means tapping the number that browser is showing, out
 * of three; and one wrong tap ends the request. The number is always needed.
 * Skipping it when both sides share an address would trust everyone on the
 * same church Wi-Fi.
 */
import { DurableObject } from 'cloudflare:workers';
import type { AccessKey, AgentMode } from '@bible-cli/api-schema';
import type { Env } from './env.ts';
import { sameDigest } from './util.ts';

interface ConnectState {
  waitHash: string;
  clientName: string;
  clientDomain: string | null;
  redirectHost: string;
  loopback: boolean;
  startedFrom: string | null;
  number: number;
  numbers: number[];
  expiresAt: number;
  status: 'pending' | 'approved' | 'denied' | 'finished';
  grant?: ConnectGrant;
}

export interface ConnectGrant {
  userId: string;
  mode: AgentMode;
  dataAccess: Partial<Record<AccessKey, boolean>>;
}

export interface ConnectStart {
  waitHash: string;
  clientName: string;
  clientDomain: string | null;
  redirectHost: string;
  loopback: boolean;
  startedFrom: string | null;
  numbers: number[];
  number: number;
  ttlMs: number;
}

export interface ConnectView {
  status: ConnectState['status'];
  clientName: string;
  clientDomain: string | null;
  redirectHost: string;
  loopback: boolean;
  startedFrom: string | null;
  numbers: number[];
  expiresAt: number;
}

export type ConnectOutcome = 'ok' | 'expired' | 'already_decided' | 'number_needed' | 'wrong_number';

const KEY = 'connect';
/** Late polls still get a clear answer for a minute after the end. */
const GRACE_MS = 60_000;

export class ConnectBroker extends DurableObject<Env> {
  private async live(): Promise<ConnectState | null> {
    const s = await this.ctx.storage.get<ConnectState>(KEY);
    return s && s.expiresAt > Date.now() ? s : null;
  }

  /** False if the code is taken; the caller picks another. */
  async start(input: ConnectStart): Promise<boolean> {
    const existing = await this.ctx.storage.get<ConnectState>(KEY);
    if (existing && existing.expiresAt + GRACE_MS > Date.now()) return false;
    const { ttlMs, ...rest } = input;
    const expiresAt = Date.now() + ttlMs;
    await this.ctx.storage.put<ConnectState>(KEY, { ...rest, expiresAt, status: 'pending' });
    await this.ctx.storage.setAlarm(expiresAt + GRACE_MS);
    return true;
  }

  async view(): Promise<ConnectView | null> {
    const s = await this.live();
    if (!s) return null;
    return {
      status: s.status,
      clientName: s.clientName,
      clientDomain: s.clientDomain,
      redirectHost: s.redirectHost,
      loopback: s.loopback,
      startedFrom: s.startedFrom,
      numbers: s.numbers,
      expiresAt: s.expiresAt,
    };
  }

  async decide(input: { grant: ConnectGrant | null; number: number | null }): Promise<ConnectOutcome> {
    const s = await this.live();
    if (!s) return 'expired';
    if (s.status !== 'pending') return 'already_decided';
    if (!input.grant) {
      await this.ctx.storage.put<ConnectState>(KEY, { ...s, status: 'denied' });
      return 'ok';
    }
    if (input.number === null) return 'number_needed';
    if (input.number !== s.number) {
      await this.ctx.storage.put<ConnectState>(KEY, { ...s, status: 'denied' });
      return 'wrong_number';
    }
    await this.ctx.storage.put<ConnectState>(KEY, { ...s, status: 'approved', grant: input.grant });
    return 'ok';
  }

  /** The waiting page's poll. A wrong wait token always reads as pending. */
  async look(waitHash: string): Promise<'pending' | 'approved' | 'denied' | 'expired'> {
    const s = await this.live();
    if (!s) return 'expired';
    if (!sameDigest(waitHash, s.waitHash) || s.status === 'pending') return 'pending';
    return s.status === 'finished' ? 'expired' : s.status;
  }

  /** Take the decision, once. No await sits between the read and the write, so two claims can't both win. */
  async claim(waitHash: string): Promise<ConnectGrant | 'denied' | null> {
    const s = await this.live();
    if (!s || !sameDigest(waitHash, s.waitHash)) return null;
    if (s.status === 'denied') return 'denied';
    if (s.status !== 'approved' || !s.grant) return null;
    await this.ctx.storage.put<ConnectState>(KEY, { ...s, status: 'finished', grant: undefined });
    return s.grant;
  }

  /** DEV ONLY: end it now, to check the expired paths. */
  async devExpire(): Promise<boolean> {
    const s = await this.ctx.storage.get<ConnectState>(KEY);
    if (!s) return false;
    await this.ctx.storage.put<ConnectState>(KEY, { ...s, expiresAt: Date.now() - 1 });
    return true;
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
