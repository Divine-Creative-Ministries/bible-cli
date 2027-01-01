/**
 * One Durable Object per pending device link, addressed by idFromName(code).
 * A DO (not KV) because the app's polls and the browser's approval can land
 * in different Cloudflare locations and must see the same state at once.
 *
 *   start   (app)      pending, holds SHA-256(poll_token) + the device's id/label
 *   decide  (browser, or the account's own phone)
 *                      pending → approved (with the user id) | denied
 *   poll    (app)      approved → claimable until expiry; each claim mints a new token
 *                      (the previous one for that device is revoked); the worker then mints
 *                      the device token, so no plaintext token is ever at rest
 *
 * Everything is wiped by an alarm shortly after expiry.
 */
import { DurableObject } from 'cloudflare:workers';
import type { DeviceKind } from '@bible-cli/api-schema';
import type { Env } from './env.ts';
import { sameDigest } from './util.ts';

type LinkStatus = 'pending' | 'approved' | 'denied' | 'consumed';

interface LinkState {
  pollHash: string;
  deviceId: string;
  deviceLabel: string;
  createdAt: number;
  expiresAt: number;
  status: LinkStatus;
  userId?: string;
  /** let in by the account's own phone, so it's one of that person's devices too */
  owner?: boolean;
  kind: DeviceKind;
  publicKey: string | null;
  /** the study key, which only the new device can open */
  sealedKey?: string;
  /** let in without the study */
  leftOut?: boolean;
}

export type BrokerPoll =
  | { status: 'pending' | 'denied' | 'expired' }
  | { status: 'approved'; userId: string; deviceId: string; deviceLabel: string; owner: boolean; kind: DeviceKind; sealedKey: string | null; leftOut: boolean };

export interface BrokerView {
  status: LinkStatus;
  deviceLabel: string;
  expiresAt: number;
  kind: DeviceKind;
  publicKey: string | null;
}

const KEY = 'link';
/** Keep consumed/denied state a little past expiry so late polls get a clear answer. */
const CLEANUP_GRACE_MS = 60_000;

export class LinkBroker extends DurableObject<Env> {
  private async live(): Promise<LinkState | null> {
    const s = await this.ctx.storage.get<LinkState>(KEY);
    return s && s.expiresAt > Date.now() ? s : null;
  }

  /** Claim this code for a new link. False if the code is already in use (caller picks another). */
  async start(input: { pollHash: string; deviceId: string; deviceLabel: string; ttlMs: number; kind: DeviceKind; publicKey: string | null }): Promise<boolean> {
    const existing = await this.ctx.storage.get<LinkState>(KEY);
    if (existing && existing.expiresAt + CLEANUP_GRACE_MS > Date.now()) return false;
    const now = Date.now();
    const state: LinkState = {
      pollHash: input.pollHash, deviceId: input.deviceId, deviceLabel: input.deviceLabel, kind: input.kind, publicKey: input.publicKey,
      createdAt: now, expiresAt: now + input.ttlMs, status: 'pending',
    };
    await this.ctx.storage.put(KEY, state);
    await this.ctx.storage.setAlarm(state.expiresAt + CLEANUP_GRACE_MS);
    return true;
  }

  /** What the approval page shows; null when unknown or expired. */
  async describe(): Promise<BrokerView | null> {
    const s = await this.live();
    return s ? { status: s.status, deviceLabel: s.deviceLabel, expiresAt: s.expiresAt, kind: s.kind, publicKey: s.publicKey } : null;
  }

  /** Approve (binding the link to userId) or deny. Only a pending link can be decided. */
  async decide(userId: string, decision: 'approve' | 'deny', owner = false, sealedKey?: string, leftOut = !sealedKey): Promise<'ok' | 'expired' | 'already_decided'> {
    const s = await this.live();
    if (!s) return 'expired';
    if (s.status !== 'pending') return 'already_decided';
    await this.ctx.storage.put(KEY, decision === 'approve' ? { ...s, status: 'approved', userId, owner, sealedKey, leftOut } : { ...s, status: 'denied' });
    return 'ok';
  }

  /**
   * The app's poll. A wrong poll_token always reads as pending, so it learns
   * nothing about the real state; an approved link is handed out once
   * (status → consumed before returning, with no await between the read and the
   * write, so concurrent polls can't both win).
   */
  async poll(pollHash: string): Promise<BrokerPoll> {
    const s = await this.live();
    if (!s) return { status: 'expired' };
    if (!sameDigest(pollHash, s.pollHash)) return { status: 'pending' };
    if (s.status === 'pending' || s.status === 'denied') return { status: s.status };
    if (s.status === 'consumed' || !s.userId) return { status: 'expired' };
    // Approved links stay claimable until they expire: each claim mints a fresh
    // token and registerDevice revokes the device's previous one, so a dropped
    // response (or a failed registration) never strands the device.
    return { status: 'approved', userId: s.userId, deviceId: s.deviceId, deviceLabel: s.deviceLabel, owner: s.owner === true, kind: s.kind, sealedKey: s.sealedKey ?? null, leftOut: s.leftOut === true };
  }

  /** DEV ONLY: make the link expire now (smoke test for the expired-code paths). */
  async devExpire(): Promise<boolean> {
    const s = await this.ctx.storage.get<LinkState>(KEY);
    if (!s) return false;
    await this.ctx.storage.put(KEY, { ...s, expiresAt: Date.now() - 1 });
    return true;
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
