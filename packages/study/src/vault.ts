/**
 * The lock on your study while it's away from your devices.
 *
 * One key, made on your first device. Every
 * record is locked with it before it leaves (XChaCha20-Poly1305), and the
 * record's name and time are sealed in, so a box can't be passed off as another
 * record or as a later change. A device you add gets the key from the one that
 * lets it in: locked to a key pair the new device made for that (X25519). For
 * whoever has a login, the gateway keeps the key as well and gives it to a device
 * they log in on, unless they'd rather it didn't (apps/gateway/src/study-key.ts).
 * It can also be locked with a recovery code they've written down.
 */
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { theHost } from './host.ts';

const NONCE = 24;
const utf8 = (s: string) => new TextEncoder().encode(s);
const join = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) (out.set(p, at), (at += p.length));
  return out;
};

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** base64url by hand: Hermes, Node and Workers don't agree on a built-in one. */
export function toText(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += ALPHABET[n >> 18]! + ALPHABET[(n >> 12) & 63]! + (i + 1 < bytes.length ? ALPHABET[(n >> 6) & 63]! : '') + (i + 2 < bytes.length ? ALPHABET[n & 63]! : '');
  }
  return out;
}
const VALUES = new Map([...ALPHABET].map((c, i) => [c, i]));
export function toBytes(text: string): Uint8Array {
  const out = new Uint8Array(Math.floor((text.length * 3) / 4));
  let acc = 0;
  let bits = 0;
  let at = 0;
  for (const c of text) {
    const v = VALUES.get(c);
    if (v === undefined) throw new Error('Not base64url.');
    acc = ((acc << 6) | v) & 0xffffff;
    bits += 6;
    if (bits >= 8) out[at++] = (acc >> (bits -= 8)) & 255;
  }
  return out;
}

export const newKey = (): string => toText(theHost().randomBytes(32));
/** Tells two keys apart, and says nothing about either. */
export const keyId = (key: string): string => toText(sha256(join(utf8('bible-cli study key id v1'), toBytes(key)))).slice(0, 16);

const about = (k: string, at: number) => utf8(`${k}|${at}`);

export function lock(key: string, k: string, at: number, data: unknown): string {
  const nonce = theHost().randomBytes(NONCE);
  return toText(join(nonce, xchacha20poly1305(toBytes(key), nonce, about(k, at)).encrypt(utf8(JSON.stringify(data)))));
}
/** Throws when it isn't ours, or has been tampered with. */
export function unlock(key: string, k: string, at: number, box: string): unknown {
  const b = toBytes(box);
  return JSON.parse(new TextDecoder().decode(xchacha20poly1305(toBytes(key), b.subarray(0, NONCE), about(k, at)).decrypt(b.subarray(NONCE)))) as unknown;
}

/** What a new device makes before asking to be let in. The secret stays on it. */
export function newPair(): { secret: string; public: string } {
  const secret = theHost().randomBytes(32);
  return { secret: toText(secret), public: toText(x25519.getPublicKey(secret)) };
}
const between = (shared: Uint8Array, from: Uint8Array, to: Uint8Array) => hkdf(sha256, shared, join(from, to), utf8('bible-cli study key handover v1'), 32);

/** Locks the study key so only the device that made `publicKey` can open it. */
export function handOver(key: string, publicKey: string): string {
  const to = toBytes(publicKey);
  const mine = theHost().randomBytes(32);
  const from = x25519.getPublicKey(mine);
  const nonce = theHost().randomBytes(NONCE);
  return toText(join(from, nonce, xchacha20poly1305(between(x25519.getSharedSecret(mine, to), from, to), nonce).encrypt(toBytes(key))));
}
export function takeOver(sealed: string, secret: string): string {
  const b = toBytes(sealed);
  const mine = toBytes(secret);
  const from = b.subarray(0, 32);
  return toText(xchacha20poly1305(between(x25519.getSharedSecret(mine, from), from, x25519.getPublicKey(mine)), b.subarray(32, 32 + NONCE)).decrypt(b.subarray(32 + NONCE)));
}

// ------------------------------------------------------- the recovery code

/** No 0 or O, 1, I or L: it's read off paper. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
/** 20 letters are 99 bits. Nobody guesses that, so it needs no slow hashing to protect it. */
const CODE_LENGTH = 20;

/** A new recovery code, in fives: "K7QFM-2M9XT-…". Only the person has it: we keep the box it locks and never the code. */
export function newRecoveryCode(): string {
  const n = CODE_LETTERS.length;
  let out = '';
  // a byte past the last whole round of the alphabet would favor the first letters, so it's thrown away
  while (out.length < CODE_LENGTH) for (const b of theHost().randomBytes(CODE_LENGTH)) if (b < 256 - (256 % n) && out.length < CODE_LENGTH) out += CODE_LETTERS[b % n];
  return out.match(/.{5}/g)!.join('-');
}
/** What someone typed, as the code it is. Null when it can't be one. */
export function tidyRecoveryCode(typed: string): string | null {
  const s = typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length === CODE_LENGTH && [...s].every((c) => CODE_LETTERS.includes(c)) ? s.match(/.{5}/g)!.join('-') : null;
}

const RECOVERY = 'bible-cli recovery code v1';
const codeKey = (code: string, nonce: Uint8Array) => hkdf(sha256, utf8(code.replace(/-/g, '')), nonce, utf8(RECOVERY), 32);

/** Locks the study key with a recovery code. */
export function lockWithCode(key: string, code: string): string {
  const nonce = theHost().randomBytes(NONCE);
  return toText(join(nonce, xchacha20poly1305(codeKey(code, nonce), nonce, utf8(RECOVERY)).encrypt(toBytes(key))));
}
/** The study key, or null when it isn't the code. */
export function openWithCode(box: string, typed: string): string | null {
  const code = tidyRecoveryCode(typed);
  if (!code) return null;
  try {
    const b = toBytes(box);
    const nonce = b.subarray(0, NONCE);
    return toText(xchacha20poly1305(codeKey(code, nonce), nonce, utf8(RECOVERY)).decrypt(b.subarray(NONCE)));
  } catch {
    return null;
  }
}
