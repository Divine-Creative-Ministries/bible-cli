/**
 * Apple and Google, as far as logging in goes: where to send someone, and how
 * to be sure of the answer. Both sign a token that says who it is. It has to be
 * signed by them, made for us, still good, and carry the nonce this try sent.
 * A person is their `sub`, which never changes; an address can.
 *
 * https://developer.apple.com/documentation/signinwithapple/verifying-a-user
 * https://developers.google.com/identity/openid-connect/openid-connect
 */
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT, type JWTPayload } from 'jose';
import type { AppleGrant } from './login-book.ts';
import { origin, type Env } from './env.ts';
import { tidyEmail } from './email-codes.ts';
import { safeEqual } from './util.ts';

export const APPLE_APP = 'org.biblecli.app';
/** Apple's name for us anywhere but in the iPhone app: the Services ID. */
export const APPLE_WEB = 'org.biblecli.signin';

/** A refusal we can explain. Anything else that's thrown is ours to fix. */
export class NotProven extends Error {}
/** Apple or Google are down, or slow. It says nothing about the person either way. */
export class NotReached extends Error {}

/** For local testing only: a stand-in for Apple, Google and the post. Never outside localhost. */
export const standIn = (env: Env): string | null => (env.LOGIN_HOST && /^http:\/\/localhost(:\d+)?$/.test(origin(env)) ? env.LOGIN_HOST : null);

const APPLE = 'https://appleid.apple.com';
const apple = (env: Env, path: 'authorize' | 'token' | 'revoke' | 'keys') => `${standIn(env) ? `${standIn(env)}/apple` : APPLE}/auth/${path}`;
const google = (env: Env) =>
  standIn(env)
    ? { ask: `${standIn(env)}/google/auth`, token: `${standIn(env)}/google/token`, keys: `${standIn(env)}/google/certs` }
    : { ask: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', keys: 'https://www.googleapis.com/oauth2/v3/certs' };

export const appleReady = (env: Env): boolean => !!(env.APPLE_LOGIN_KEY && env.APPLE_LOGIN_KEY_ID && env.APPLE_TEAM_ID);
export const googleReady = (env: Env): boolean => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

/** Their public keys, fetched once and again when they change. */
const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
const keysAt = (url: string) => {
  const have = keySets.get(url) ?? createRemoteJWKSet(new URL(url));
  keySets.set(url, have);
  return have;
};

export interface Person {
  sub: string;
  email: string | null;
}

export async function checkToken(token: string, want: { keys: Parameters<typeof jwtVerify>[1] | string; issuer: string[]; audience: string; nonce: string }): Promise<Person> {
  let said: JWTPayload;
  try {
    const keys = typeof want.keys === 'string' ? keysAt(want.keys) : want.keys;
    said = (await jwtVerify(token, keys as ReturnType<typeof createRemoteJWKSet>, { issuer: want.issuer, audience: want.audience, algorithms: ['RS256', 'ES256'], requiredClaims: ['sub', 'exp', 'iat'], clockTolerance: 30 })).payload;
  } catch (e) {
    // the keys couldn't be fetched: that's not about the person
    if ((e as { code?: string }).code === 'ERR_JWKS_TIMEOUT' || e instanceof TypeError) throw new NotReached('no keys to check a login with', { cause: e });
    throw new NotProven('That login couldn’t be checked. Please try again.');
  }
  if (typeof said.nonce !== 'string' || !(await safeEqual(said.nonce, want.nonce))) throw new NotProven('That login was for something else. Please try again.');
  return { sub: said.sub!, email: tidyEmail(said.email) };
}

export const checkApple = (env: Env, token: string, clientId: string, nonce: string) => checkToken(token, { keys: apple(env, 'keys'), issuer: [APPLE], audience: clientId, nonce });
const checkGoogle = (env: Env, token: string, nonce: string) => checkToken(token, { keys: google(env).keys, issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: env.GOOGLE_CLIENT_ID!, nonce });

/** What Apple takes as our password: a short-lived note we sign ourselves. */
async function appleSecret(env: Env, clientId: string): Promise<string> {
  const key = await importPKCS8(env.APPLE_LOGIN_KEY!.replace(/\\n/g, '\n'), 'ES256');
  return new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: env.APPLE_LOGIN_KEY_ID! }).setIssuer(env.APPLE_TEAM_ID!).setSubject(clientId).setAudience(APPLE).setIssuedAt().setExpirationTime('5m').sign(key);
}

const post = (url: string, form: Record<string, string>) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(form), signal: AbortSignal.timeout(10_000) });

/** Trades Apple's one-time code for the token that can end this login later. */
export async function appleTrade(env: Env, code: string, clientId: string): Promise<{ idToken: string | null; grant: AppleGrant | null }> {
  const res = await post(apple(env, 'token'), {
    client_id: clientId, client_secret: await appleSecret(env, clientId), code, grant_type: 'authorization_code', ...(clientId === APPLE_WEB ? { redirect_uri: appleReturn(env) } : {}),
  });
  if (!res.ok) return { idToken: null, grant: null };
  const j = (await res.json()) as { id_token?: string; refresh_token?: string };
  return { idToken: j.id_token ?? null, grant: j.refresh_token ? { token: j.refresh_token, clientId } : null };
}

/** Ends the login at Apple, so it's gone from the list in the person's Apple Account too. */
export async function appleRevoke(env: Env, grant: AppleGrant): Promise<boolean> {
  if (!appleReady(env)) return false;
  try {
    const res = await post(apple(env, 'revoke'), { client_id: grant.clientId, client_secret: await appleSecret(env, grant.clientId), token: grant.token, token_type_hint: 'refresh_token' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function googleTrade(env: Env, code: string, nonce: string): Promise<Person> {
  const res = await post(google(env).token, { client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, code, grant_type: 'authorization_code', redirect_uri: googleReturn(env) });
  const j = (await res.json().catch(() => ({}))) as { id_token?: string };
  if (!res.ok || !j.id_token) throw new NotProven('Google didn’t finish that login. Please try again.');
  return checkGoogle(env, j.id_token, nonce);
}

/** Where someone's browser goes to say who they are. */
export const askOrigin = (env: Env, way: 'apple' | 'google'): string => new URL(way === 'apple' ? apple(env, 'authorize') : google(env).ask).origin;

export const appleReturn = (env: Env) => `${origin(env)}/login/apple`;
export const googleReturn = (env: Env) => `${origin(env)}/login/google`;

/** The page to send someone to. We ask for their address and nothing else: not their name, not their picture. */
export function askAt(env: Env, way: 'apple' | 'google', state: string, nonce: string): string {
  const q: Record<string, string> =
    way === 'apple'
      ? { client_id: APPLE_WEB, redirect_uri: appleReturn(env), response_type: 'code id_token', response_mode: 'form_post', scope: 'email', state, nonce }
      : { client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: googleReturn(env), response_type: 'code', scope: 'openid email', state, nonce, prompt: 'select_account' };
  return `${way === 'apple' ? apple(env, 'authorize') : google(env).ask}?${new URLSearchParams(q).toString().replace(/\+/g, '%20')}`;
}
