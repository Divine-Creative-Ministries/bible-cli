/**
 * Logging in (contract: @bible-cli/api-schema login.ts). Every way in comes to
 * the same two steps: `begin` asks the question and `settle` acts on a checked
 * answer. The phone's API and our own web pages (login-web.ts) both use them.
 *
 * A login opens an account. The study in it is locked, and a device that came in
 * with a login is given the key, where its owner lets us keep one (study-key.ts).
 */
import type { Login, LoginAsk, LoginProof, LoginResult, LoginStart, LoginWay, LoginWays } from '@bible-cli/api-schema';
import { mintDeviceToken, newPollToken, validateLinkStart } from './device.ts';
import { sixDigits, tidyDigits, tidyEmail, TRY_TTL_MS } from './email-codes.ts';
import { keyed, origin, userDisplay, type Env } from './env.ts';
import { roomToday } from './limits.ts';
import type { AppleGrant, LoginBook, PasskeyKept } from './login-book.ts';
import type { Ends, LoginTry, Proven, Try } from './login-try.ts';
import { askForPasskey, askToMakePasskey, checkNewPasskey, checkPasskey, passkeyId, passkeysReady } from './passkeys.ts';
import { postReady, sendCode } from './post.ts';
import { APPLE_APP, appleReady, appleTrade, checkApple, googleReady } from './providers.ts';
import type { DeviceResult, UserStore } from './user-store.ts';
import { base64url, safeEqual, sha256Hex, ulid } from './util.ts';

export const waysIn = (env: Env): LoginWays => ({
  ways: [...(appleReady(env) ? (['apple'] as const) : []), ...(googleReady(env) ? (['google'] as const) : []), ...(postReady(env) ? (['email'] as const) : []), ...(passkeysReady(env) ? (['passkey'] as const) : [])],
});

/** A refusal the person can read, with the word the app goes by. */
export class LoginRefused extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
const expired = () => new LoginRefused(410, 'expired', 'That took too long, so it has to start again.');
const bad = (message: string) => new LoginRefused(400, 'invalid_request', message);

export const TRY_ID = /^[A-Za-z0-9_-]{43}$/;
export const tryAt = (env: Env, id: string): DurableObjectStub<LoginTry> => env.LOGIN_TRY.get(env.LOGIN_TRY.idFromName(id));
const book = (env: Env, who: string): DurableObjectStub<LoginBook> => env.LOGIN_BOOK.get(env.LOGIN_BOOK.idFromName(who));
export const accountStore = (env: Env, userId: string): DurableObjectStub<UserStore> => env.USER_STORE.get(env.USER_STORE.idFromName(userId));

/** The name a login goes by in here: a keyed hash, so a list of them says nothing about anyone. */
export const whoIs = (env: Env, way: LoginWay, subject: string) => keyed(env, `login:${way}:${subject}`);
const codeHash = (env: Env, tryId: string, code: string) => keyed(env, `login-code:${tryId}:${code}`);
/** Which connection asks for codes to an address and guesses them. It's made with the address, so nobody can be followed from one to another. */
const asker = (env: Env, email: string, from: string) => keyed(env, `login-from:${email}:${from}`);

// ------------------------------------------------------------ the question

/** Only back into our own app, the web app's own page for it, or a program on the same computer. Never to another website. */
export function returnsTo(x: unknown, web?: string): string | null {
  if (x === 'biblecli://signed-in' || (web && x === `${web}/signed-in`)) return x as string;
  return typeof x === 'string' && /^http:\/\/127\.0\.0\.1:(?:[1-9]\d{3,4})\/signed-in$/.test(x) ? x : null;
}

function readAsk(raw: unknown, web?: string): LoginAsk {
  const a = (raw ?? {}) as Record<string, unknown>;
  switch (a.way) {
    case 'apple':
    case 'google': {
      if (a.browser === undefined && a.way === 'apple') return { way: 'apple' };
      const b = (a.browser ?? {}) as Record<string, unknown>;
      const return_to = returnsTo(b.return_to, web);
      if (!return_to || typeof b.challenge !== 'string' || !TRY_ID.test(b.challenge)) throw bad("'browser' needs a 'return_to' of ours and an S256 'challenge'.");
      return { way: a.way, browser: { return_to, challenge: b.challenge } };
    }
    case 'email': {
      const email = tidyEmail(a.email);
      if (!email) throw new LoginRefused(400, 'not_an_address', 'That doesn’t look like an email address.');
      return { way: 'email', email };
    }
    case 'passkey':
      return { way: 'passkey', make: a.make === true };
    default:
      throw bad("'way' must be apple, google, email or passkey.");
  }
}

/** The one address that uses a password, for the people who review the app: they can't open its mail. The password is ours, long and random. */
const forReviewers = (env: Env, email: string) => !!env.REVIEWER_EMAIL && !!env.REVIEWER_PASSWORD && env.REVIEWER_PASSWORD.length >= 20 && email === env.REVIEWER_EMAIL.toLowerCase();

/** Making a passkey: whose it will be, and the ones they have. */
export interface Making {
  userId: string;
  name: string;
  /** the logins' own objects */
  passkeys: string[];
}

/** `from`: the connection it came from (env.ts, `cameFrom`). */
export async function begin(env: Env, raw: unknown, from: string, making?: Making): Promise<LoginStart> {
  const ask = readAsk(raw, env.WEB_ORIGIN);
  if (!waysIn(env).ways.includes(ask.way)) throw new LoginRefused(503, 'not_ready', 'That way of logging in isn’t ready yet.');
  switch (ask.way) {
    case 'email':
      return open(env, { way: 'email', from, email: ask.email });
    case 'passkey':
      if (ask.make && !making) throw bad('A passkey is made from a device that’s already in.');
      return open(env, { way: 'passkey', from, making: ask.make ? making : undefined });
    default:
      return open(env, { way: ask.way, from, ends: ask.browser && { at: 'app', returnTo: ask.browser.return_to, challenge: ask.browser.challenge } });
  }
}

/** Starts a try: from the API, or from a page of ours, which brings its own `ends` and browser. */
export async function open(env: Env, ask: { way: LoginWay; from: string; email?: string; ends?: Ends; browser?: string; making?: Making }): Promise<LoginStart> {
  const id = newPollToken();
  const nonce = newPollToken();
  const start: LoginStart = { try: id, expires_in: TRY_TTL_MS / 1000 };
  const t: Omit<Try, 'until'> = { way: ask.way, nonce, ends: ask.ends, browser: ask.browser };
  if (ask.way === 'email') {
    t.email = ask.email!;
    t.password = forReviewers(env, t.email);
    start.ask = t.password ? 'password' : 'code';
    if (!t.password) {
      const code = sixDigits();
      if (!(await book(env, await whoIs(env, 'email', t.email)).addCode(id, await codeHash(env, id, code), await asker(env, t.email, ask.from)))) {
        throw new LoginRefused(429, 'too_many_codes', 'We’ve sent that address several codes already. Wait a while, or log in another way.');
      }
      if (!(await roomToday(env, 'codes', ask.from))) throw new LoginRefused(429, 'too_many_codes', 'We can’t email any more codes today. Log in another way, or try again tomorrow.');
      if (!(await sendCode(env, t.email, code))) throw new LoginRefused(502, 'not_sent', 'The email couldn’t be sent. Check the address, or try again in a minute.');
    }
  } else if (ask.way === 'passkey') {
    if (ask.making) t.making = { userId: ask.making.userId };
    start.passkey = ask.making
      ? await askToMakePasskey(env, nonce, { id: await keyed(env, `passkey-user:${ask.making.userId}`), name: ask.making.name, have: await passkeyIds(env, ask.making.passkeys) })
      : await askForPasskey(env, nonce);
  } else if (ask.ends?.at === 'app') start.url = `${origin(env)}/login/go?try=${id}`;
  else start.nonce = nonce;
  await tryAt(env, id).start(t);
  return start;
}

// -------------------------------------------------------------- the answer

/** Checks what came back. Throws when it doesn't hold up. */
export async function check(env: Env, id: string, t: Try, p: Pick<LoginProof, 'apple' | 'secret' | 'passkey'>, from: string): Promise<Proven> {
  switch (t.way) {
    case 'apple': {
      if (t.ends || typeof p.apple?.id_token !== 'string' || p.apple.id_token.length > 4096) throw bad("'apple' is required.");
      const person = await checkApple(env, p.apple.id_token, APPLE_APP, t.nonce);
      const who = await whoIs(env, 'apple', person.sub);
      return { way: 'apple', who, name: person.email, apple: await appleGrant(env, who, p.apple.code, APPLE_APP) };
    }
    case 'email': {
      const who = await whoIs(env, 'email', t.email!);
      if (t.password) {
        if (typeof p.secret !== 'string' || !(await safeEqual(p.secret, env.REVIEWER_PASSWORD!))) throw new LoginRefused(403, 'wrong_password', 'That password isn’t right.');
        return { way: 'email', who, name: t.email! };
      }
      const code = tidyDigits(p.secret);
      if (!code) throw new LoginRefused(400, 'wrong_code', 'The code is six digits.');
      const g = await book(env, who).guess(id, await codeHash(env, id, code), await asker(env, t.email!, from));
      if (g.is === 'wrong') throw new LoginRefused(403, 'wrong_code', `That isn’t the code we sent. ${g.left === 1 ? 'One more try' : `${g.left} more tries`}, then you’ll need a new one.`);
      if (g.is === 'expired') throw new LoginRefused(410, 'expired', 'That code doesn’t work any more. Get a new one.');
      if (g.is === 'too_many') throw new LoginRefused(429, 'too_many_guesses', 'Too many wrong codes for this address today. Try tomorrow, or log in another way.');
      return { way: 'email', who, name: t.email! };
    }
    case 'passkey': {
      if (t.making) {
        const passkey = await checkNewPasskey(env, p.passkey, t.nonce);
        return { way: 'passkey', who: await whoIs(env, 'passkey', passkey.id), name: null, passkey };
      }
      const pid = passkeyId(p.passkey);
      const who = pid && (await whoIs(env, 'passkey', pid));
      const kept = who ? await book(env, who).opens() : null;
      if (!who || !kept?.passkey) throw new LoginRefused(404, 'no_such_passkey', 'That passkey isn’t on an account any more. Log in another way.');
      return { way: 'passkey', who, name: null, passkey: { ...kept.passkey, counter: await checkPasskey(env, p.passkey, t.nonce, kept.passkey) } };
    }
    case 'google':
      throw bad('Google logs in through a browser.');
  }
}

/** Apple gives a new one-time code each time. We need what it buys only once. */
export async function appleGrant(env: Env, who: string, code: string | null | undefined, clientId: string): Promise<AppleGrant | undefined> {
  if (typeof code !== 'string' || !code || code.length > 1024 || (await book(env, who).opens())?.apple) return undefined;
  return (await appleTrade(env, code, clientId).catch(() => null))?.grant ?? undefined;
}

const extra = (p: Proven): { apple?: AppleGrant; passkey?: PasskeyKept } => ({ ...(p.apple ? { apple: p.apple } : {}), ...(p.passkey ? { passkey: p.passkey } : {}) });

/** The account a checked login opens, if there is one. */
export const accountOf = async (env: Env, p: Proven): Promise<string | null> => (await book(env, p.who).opens())?.userId ?? null;

/** Opens the account, making one when there's none, and writes down that the login was used. */
export async function enter(env: Env, p: Proven, toldOfKey = false): Promise<{ userId: string; made: boolean; login: Login }> {
  const fresh = `usr_${ulid()}`;
  const userId = await book(env, p.who).claim((await accountOf(env, p)) ?? fresh, extra(p));
  const login = (await accountStore(env, userId).keepLogin({ way: p.way, who: p.who, name: p.name }, toldOfKey)) as Login;
  return { userId, made: userId === fresh, login };
}

/** The account a device is on, the device's token (hashed), and what it's called there. */
export interface On {
  userId: string;
  hash: string;
  label: string;
  /** it was let in without the study */
  leftOut: boolean;
}

/**
 * POST /app/v1/login/finish. `on` is the account the device is on, when it sent
 * its token. A question back (`elsewhere`, `unknown`) leaves the try open, so
 * the person answers without logging in twice.
 */
export async function finish(env: Env, raw: unknown, on: On | null, from: string): Promise<LoginResult> {
  const p = (raw ?? {}) as LoginProof;
  if (typeof p.try !== 'string' || !TRY_ID.test(p.try)) throw bad("'try' is required.");
  const tries = tryAt(env, p.try);
  const t = (await tries.read()) as Try | null;
  if (!t) throw expired();
  if (t.making && t.making.userId !== on?.userId) throw bad('That passkey was for another account.');

  if (t.ends) {
    // the ticket came through the person's own browser, and the verifier never left the app that opened it
    const { ticket, verifier } = p.browser ?? {};
    if (t.ends.at !== 'app' || !t.proven || !(await isTicket(tries, ticket)) || typeof verifier !== 'string' || verifier.length > 128 || !(await safeEqual(await challengeOf(verifier), t.ends.challenge))) {
      throw new LoginRefused(403, 'not_yours', 'That login wasn’t started here. Please start again.');
    }
  } else if (!t.proven) {
    const proven = await check(env, p.try, t, p, from);
    if (!(await tries.prove(proven))) throw expired();
    t.proven = proven;
  }
  const who = t.proven!;
  const opens = await accountOf(env, who);

  if (on) {
    if (opens && opens !== on.userId) return { status: 'elsewhere', name: who.name };
    // a new login is given the key to the study, so it can't come from a device that was meant not to have it
    if (!opens && on.leftOut) throw new LoginRefused(403, 'left_out', 'That isn’t one of this account’s logins. To add it, use a device that has your study: this one was let in without it.');
    if (!(await tries.spend())) throw expired();
    // somebody else may have taken it in this same moment
    if ((await book(env, who.who).claim(on.userId, extra(who))) !== on.userId) return { status: 'elsewhere', name: who.name };
    const store = accountStore(env, on.userId);
    const login = (await store.keepLogin({ way: who.way, who: who.who, name: who.name ?? (t.making ? on.label : null) }, p.keep_key === true)) as Login;
    // it was a login of this account already, so this device has now come in with one
    if (opens) await store.cameByLogin(on.hash);
    return { status: 'added', login };
  }

  const device = validateLinkStart(p.device);
  if (!opens && p.go !== 'make') return { status: 'unknown', name: who.name };
  if (!(await tries.spend())) throw expired();
  const { userId, made } = await enter(env, who, p.keep_key === true);
  const minted = await mintDeviceToken(userId, env.SESSION_SECRET ?? '');
  await accountStore(env, userId).registerDevice({ deviceId: device.deviceId, label: device.deviceLabel, kind: device.kind, tokenHash: minted.hash, owner: true, byLogin: true });
  return { status: 'in', made, device_token: minted.token, device_id: device.deviceId, user_display: await accountStore(env, userId).display(userDisplay(userId)) };
}

/** Is this what the last step handed over? */
const isTicket = async (tries: DurableObjectStub<LoginTry>, x: unknown): Promise<boolean> => typeof x === 'string' && TRY_ID.test(x) && tries.ticketIs(await sha256Hex(x));

export async function challengeOf(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

/** Ends logins for good: they open nothing here, and Apple is told too. */
export async function endLogins(env: Env, userId: string, whos: string[]): Promise<void> {
  await Promise.all(whos.map((who) => book(env, who).letGo(userId)));
}

/** DELETE /app/v1/logins/:id. It stops working before it goes from the list, so nothing on the list is ever a lie. */
export async function removeLogin(env: Env, userId: string, hash: string, id: string): Promise<DeviceResult<{ ok: true }>> {
  const r = (await accountStore(env, userId).loginToEnd(hash, id)) as unknown as DeviceResult<{ who: string }>;
  if (r.kind !== 'ok') return r;
  await endLogins(env, userId, [r.body.who]);
  await accountStore(env, userId).dropLogin(id);
  return { kind: 'ok', body: { ok: true } };
}

const passkeyIds = async (env: Env, whos: string[]): Promise<string[]> => (await Promise.all(whos.map(async (who) => (await book(env, who).opens())?.passkey?.id))).filter((x) => x !== undefined);
