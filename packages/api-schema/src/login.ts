/**
 * App ⇄ gateway: logins, so someone can get back into their account from a new
 * device. Nobody needs one. An account starts private, with the devices on it
 * as its only keys, and a login is one more key.
 *
 *   GET    /app/v1/login                      → LoginWays     (no auth)
 *   POST   /app/v1/login/start    LoginAsk    → LoginStart    (a device token only to make a passkey)
 *   POST   /app/v1/login/finish   LoginProof  → LoginResult   (with a device token it adds the login to that account; without, it lets this device in)
 *   GET    /app/v1/logins                     → {logins: Login[]}
 *   DELETE /app/v1/logins/:id                 → {ok}
 *
 * However someone logs in, it ends the way letting a device in always has: with
 * one device token (sync.ts). The study is locked, and its key is a separate thing.
 * So that logging in is all it takes, the gateway keeps a copy of the key, wrapped
 * with a secret of its own, and gives it to a device that came in with a login:
 *
 *   GET    /app/v1/study-key                  → StudyKey   `log_in` for a device that was let in by another one
 *   PUT    /app/v1/study-key      StudyKeyPush → {ok}
 *   DELETE /app/v1/study-key                  → {ok}       erases it: only the person's own devices have the key from then on
 *
 * Whoever would rather keep the key to themselves gets it from the phone's own
 * backup, from another device, or from a recovery code:
 *
 *   PUT    /app/v1/recovery       RecoveryBox → {ok}   the study key, locked with a code only the person has
 *   GET    /app/v1/recovery                   → RecoveryBox
 *   DELETE /app/v1/recovery                   → {ok}
 */
import type { LinkAsk } from './sync.ts';

export const LOGIN_WAYS = ['apple', 'google', 'email', 'passkey'] as const;
export type LoginWay = (typeof LOGIN_WAYS)[number];

/** What this gateway is set up for. A way that isn't here isn't offered. */
export interface LoginWays {
  ways: LoginWay[];
}

/** One way into an account. */
export interface Login {
  id: string;
  way: LoginWay;
  /** the address it goes by, or the device a passkey was made on */
  name: string | null;
  added_at: number;
  used_at: number;
}

/** Where a browser goes when it's done, and the S256 challenge for the secret only the app that opened it has. */
export interface BrowserAsk {
  return_to: string;
  challenge: string;
}

export type LoginAsk =
  /** without `browser`, it's the iPhone's own sheet */
  | { way: 'apple' | 'google'; browser?: BrowserAsk }
  | { way: 'email'; email: string }
  /** `make` a new one, for the account this device is on */
  | { way: 'passkey'; make?: boolean };

export interface LoginStart {
  /** names this try. A secret: whoever has it, and the proof, gets in */
  try: string;
  expires_in: number; // seconds
  /** for Apple's own sheet: it comes back inside the signed answer */
  nonce?: string;
  /** the page to open, when it's done in a browser */
  url?: string;
  /** what the person types next. A password is for the one address app reviewers use */
  ask?: 'code' | 'password';
  /** what the phone needs to make or use a passkey (WebAuthn JSON) */
  passkey?: Record<string, unknown>;
}

export interface LoginProof {
  try: string;
  /** what came of it: one of these the first time, whichever way it was */
  apple?: { id_token: string; code: string | null };
  browser?: { ticket: string; verifier: string };
  secret?: string;
  passkey?: Record<string, unknown>;
  /** yes to the question the last answer asked: `join` after `elsewhere`, `make` after `unknown` */
  go?: 'join' | 'make';
  /** the device that's coming in */
  device?: LinkAsk;
  /** The page they logged in on said that the gateway keeps the key, so for an account's first login it's a yes. An app from before that doesn't say so, and then they're asked. */
  keep_key?: true;
}

/**
 * The copy of the study key that makes logging in all it takes. `here`: the
 * gateway has it. `login`: it has, and this device has to log in to be given it.
 * `send`: it may have it, and doesn't yet. `ask`: nobody has said, and they were
 * told once that we can't open their study. `mine`: no, only their own devices
 * have it.
 */
export type KeyCopy = 'here' | 'login' | 'send' | 'ask' | 'mine';
export interface StudyKey {
  /** 32 bytes, base64url */
  key: string;
}
export interface StudyKeyPush extends StudyKey {
  /** nobody asked for it just now, so it's refused where there's no yes to it */
  by_itself?: boolean;
}

export type LoginResult =
  | { status: 'in'; /** an account that didn't exist a moment ago */ made: boolean; device_token: string; device_id: string; user_display: string }
  | { status: 'added'; login: Login }
  /** it opens a different account from the one this device is on. Nothing has changed yet */
  | { status: 'elsewhere'; name: string | null }
  /** no account has it. Nothing has changed yet */
  | { status: 'unknown'; name: string | null };

export interface RecoveryBox {
  /** which study key is inside (vault.ts, keyId) */
  key_id: string;
  box: string;
  made_at?: number;
}
export const CODE_LENGTH = 6;
