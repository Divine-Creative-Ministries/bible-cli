/**
 * Personal access tokens (plan §5.5 B): `bcli_pat_<43 url-safe chars>` (32
 * random bytes). Only the SHA-256 hash and the last 4 characters are stored.
 * The prefix lets the gateway tell token types apart and enables secret
 * scanning (register it with GitHub secret scanning before launch).
 */
import { base64url, sha256Hex } from './util.ts';

export const PAT_PREFIX = 'bcli_pat_';
const PAT_RE = /^bcli_pat_[A-Za-z0-9_-]{32,}$/;

export interface MintedPat {
  token: string;
  hash: string;
  last4: string;
}

export async function mintPat(): Promise<MintedPat> {
  const token = PAT_PREFIX + base64url(crypto.getRandomValues(new Uint8Array(32)));
  return { token, hash: await hashPat(token), last4: token.slice(-4) };
}

export const isPatShaped = (token: string): boolean => PAT_RE.test(token);
export const hashPat = (token: string): Promise<string> => sha256Hex(token);

/** KV key for the hash → user index (the Durable Object holds the authoritative record). */
export const patKvKey = (hash: string): string => `pat:${hash}`;

/** Allowed expiries: Never (null) or 30/90/365 days. */
export const PAT_EXPIRY_DAYS = [30, 90, 365] as const;
