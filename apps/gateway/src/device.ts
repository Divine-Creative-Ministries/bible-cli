/**
 * Device linking primitives (pure: unit-tested in Node).
 *
 * Device tokens: `bcli_dev_<b64url(userId)>_<mac>_<43 url-safe chars>` (32
 * random bytes). The user id is a routing hint so the gateway can go straight
 * to that user's Durable Object (strongly consistent; no KV index). The hint
 * is authenticated by `mac` = HMAC-SHA256(secret, "bcli-device-hint:" + userId)
 * truncated to 16 bytes, checked BEFORE routing — so a forged hint never
 * reaches (or instantiates) a Durable Object. The DO stays authoritative for
 * the token itself: it stores just the SHA-256 hash and checks revocation.
 *
 * Link codes: 8 characters from an alphabet with no look-alikes (no 0/O,
 * 1/I/L), shown as XXXX-XXXX.
 */
import { DEVICE_KINDS, DEVICE_TOKEN_PREFIX, type DeviceKind } from '@bible-cli/api-schema';
import { base64url, sha256Hex } from './util.ts';

export { DEVICE_TOKEN_PREFIX };

/** Users ids we route to (usr_demo, dev users). Kept tight: it names a Durable Object. */
export const USER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const DEVICE_TOKEN_RE = /^bcli_dev_([A-Za-z0-9_-]{2,88})_([A-Za-z0-9_-]{22})_([A-Za-z0-9_-]{43})$/;

async function hintMac(secret: string, userId: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`bcli-device-hint:${userId}`)));
  return base64url(sig.slice(0, 16));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const fromBase64url = (s: string): string | null => {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
    // userIds are ASCII; reject anything that doesn't round-trip exactly.
    return base64url(Uint8Array.from(bin, (c) => c.charCodeAt(0))) === s ? bin : null;
  } catch {
    return null;
  }
};

export interface MintedDeviceToken {
  token: string;
  hash: string;
}

export async function mintDeviceToken(userId: string, secret: string): Promise<MintedDeviceToken> {
  if (!USER_ID_RE.test(userId)) throw new Error('invalid user id for a device token');
  if (!secret || secret.length < 32) throw new Error('device token secret missing');
  const hint = base64url(new TextEncoder().encode(userId));
  const token = `${DEVICE_TOKEN_PREFIX}${hint}_${await hintMac(secret, userId)}_${base64url(crypto.getRandomValues(new Uint8Array(32)))}`;
  return { token, hash: await hashDeviceToken(token) };
}

/**
 * The authenticated routing hint, or null when the token isn't device-token
 * shaped or its hint MAC doesn't verify. Does NOT authenticate the token itself
 * (the user's DO checks the hash + revocation).
 */
export async function parseDeviceToken(token: string, secret: string): Promise<{ userId: string } | null> {
  const m = DEVICE_TOKEN_RE.exec(token);
  if (!m || !secret) return null;
  const userId = fromBase64url(m[1]!);
  if (userId === null || !USER_ID_RE.test(userId)) return null;
  return constantTimeEqual(m[2]!, await hintMac(secret, userId)) ? { userId } : null;
}

export const isDeviceTokenPrefixed = (token: string): boolean => token.startsWith(DEVICE_TOKEN_PREFIX);
export const hashDeviceToken = (token: string): Promise<string> => sha256Hex(token);

// ------------------------------------------------------------- link codes

export const LINK_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const LINK_CODE_TTL_S = 600;
export const LINK_POLL_INTERVAL_S = 3;

/** 8 uniformly random characters (rejection sampling, so no modulo bias). */
export function newLinkCode(): string {
  const n = LINK_CODE_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = '';
  while (out.length < 8) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < limit && out.length < 8) out += LINK_CODE_ALPHABET[b % n];
    }
  }
  return out;
}

/** "k7qf 2m9x", "K7QF-2M9X" → "K7QF2M9X"; null when it can't be a code we issued. */
export function normalizeLinkCode(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 32) return null;
  const s = input.toUpperCase().replace(/[\s-]/g, '');
  if (s.length !== 8) return null;
  for (const ch of s) if (!LINK_CODE_ALPHABET.includes(ch)) return null;
  return s;
}

export const displayLinkCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;

export const newPollToken = (): string => base64url(crypto.getRandomValues(new Uint8Array(32)));

// ------------------------------------------------------- request validation

export class DeviceInputError extends Error {}

const DEVICE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const MAX_DEVICE_LABEL = 40;

export function validateDeviceId(v: unknown): string {
  if (typeof v !== 'string' || !DEVICE_ID_RE.test(v)) {
    throw new DeviceInputError(`'device_id' must be 1-64 characters of A-Z, a-z, 0-9, '_' or '-'.`);
  }
  return v;
}

export function validateDeviceLabel(v: unknown): string {
  if (typeof v !== 'string') throw new DeviceInputError(`'device_label' must be a string.`);
  // Collapse whitespace/control characters: the label is shown on pages and to agents.
  const label = v.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
  if (!label) throw new DeviceInputError(`'device_label' must not be empty.`);
  if (label.length > MAX_DEVICE_LABEL) {
    throw new DeviceInputError(`'device_label' is ${label.length} characters; the limit is ${MAX_DEVICE_LABEL}.`);
  }
  return label;
}

export interface Asking {
  deviceId: string;
  deviceLabel: string;
  kind: DeviceKind;
  publicKey: string | null;
}
export function validateLinkStart(raw: unknown): Asking {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new DeviceInputError('Body must be a JSON object.');
  const body = raw as Record<string, unknown>;
  const key = body.public_key ?? null;
  if (key !== null && !(typeof key === 'string' && /^[A-Za-z0-9_-]{43}$/.test(key))) throw new DeviceInputError(`'public_key' must be 32 bytes in base64url.`);
  const kind = body.kind ?? 'phone';
  if (!DEVICE_KINDS.includes(kind as DeviceKind)) throw new DeviceInputError(`'kind' must be one of: ${DEVICE_KINDS.join(', ')}.`);
  return { deviceId: validateDeviceId(body.device_id), deviceLabel: validateDeviceLabel(body.device_label), kind: kind as DeviceKind, publicKey: key };
}
/** The study key, locked for one device by the one that let it in. */
export const isSealedKey = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{60,300}$/.test(x);
