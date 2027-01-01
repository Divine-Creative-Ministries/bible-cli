/**
 * The copy of someone's study key that makes logging in all it takes.
 *
 * It's kept wrapped, in the account's own Durable Object, with a key made from
 * STUDY_KEY_SECRET and the account's id. The secret isn't in the database, so
 * whoever got hold of that alone couldn't open anything, and one account's copy
 * is no use in another's place. It's unwrapped in one place: the answer to a
 * device of that account that came in with a login (app-api.ts, GET study-key).
 * Nothing else here opens a study, and what agents read is still only what was
 * agreed to (companion.ts). Never log it.
 */
import type { StudyKeyPush } from '@bible-cli/api-schema';
import type { Env } from './env.ts';
import { InputError } from './study.ts';
import { base64url, sha256Hex } from './util.ts';

export interface KeptKey {
  /** which study key it is (vault.ts, keyId) */
  key_id: string;
  /** which secret it's wrapped with. After a change of secret the copy counts as gone, and a device that has the key sends it again */
  by: string;
  iv: string;
  box: string;
  at: number;
}

export const NO_KEY_HERE = 'Bible CLI hasn’t got the key to this study.';

const utf8 = (s: string) => new TextEncoder().encode(s);
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const secretOf = (env: Pick<Env, 'STUDY_KEY_SECRET'>): string | null => (env.STUDY_KEY_SECRET && env.STUDY_KEY_SECRET.length >= 32 ? env.STUDY_KEY_SECRET : null);
/** Which secret this gateway wraps with now. Null when it has none, and then it keeps no keys. */
export async function wrapsWith(env: Pick<Env, 'STUDY_KEY_SECRET'>): Promise<string | null> {
  const secret = secretOf(env);
  return secret && (await sha256Hex(`bible-cli study key secret v1:${secret}`)).slice(0, 12);
}

/** The same name the devices give it, so a copy is never kept under a wrong one. */
export async function keyIdOf(key: string): Promise<string> {
  const told = utf8('bible-cli study key id v1');
  const all = new Uint8Array(told.length + 32);
  all.set(told);
  all.set(bytes(key), told.length);
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', all))).slice(0, 16);
}

export function validateStudyKey(raw: unknown): Required<StudyKeyPush> {
  const b = raw as Partial<Record<keyof StudyKeyPush, unknown>> | null | undefined;
  // 43 letters are 32 bytes, and the last one has two bits to spare
  if (!b || typeof b !== 'object' || typeof b.key !== 'string' || !/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(b.key)) throw new InputError("'key' must be 32 bytes in base64url.");
  return { key: b.key, by_itself: b.by_itself !== undefined && b.by_itself !== false };
}

async function wrapper(secret: string, userId: string): Promise<CryptoKey> {
  const from = await crypto.subtle.importKey('raw', utf8(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf8(userId), info: utf8('bible-cli kept study key v1') }, from, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const about = (userId: string, keyId: string) => utf8(`${userId}|${keyId}`);

export async function wrapKey(env: Pick<Env, 'STUDY_KEY_SECRET'>, userId: string, key: string): Promise<KeptKey | null> {
  const secret = secretOf(env);
  if (!secret) return null;
  const key_id = await keyIdOf(key);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: about(userId, key_id) }, await wrapper(secret, userId), bytes(key));
  return { key_id, by: (await wrapsWith(env))!, iv: base64url(iv), box: base64url(new Uint8Array(box)), at: Date.now() };
}
/** Null when it can't be opened: the secret has changed, or it isn't this account's. */
export async function unwrapKey(env: Pick<Env, 'STUDY_KEY_SECRET'>, userId: string, kept: KeptKey): Promise<string | null> {
  const secret = secretOf(env);
  if (!secret) return null;
  try {
    return base64url(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(kept.iv), additionalData: about(userId, kept.key_id) }, await wrapper(secret, userId), bytes(kept.box))));
  } catch {
    return null;
  }
}
