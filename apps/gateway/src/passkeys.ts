/**
 * Passkeys: Face ID or a fingerprint instead of a code. The phone keeps a
 * private key and signs our challenge with it, so there's nothing here worth
 * stealing. SimpleWebAuthn does the checking.
 *
 * They belong to biblecli.org (PASSKEY_SITE). The website says which app may use
 * them, in /.well-known/apple-app-site-association, and that can't move later
 * without losing every passkey made before.
 */
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from '@simplewebauthn/server';
import type { Env } from './env.ts';
import type { PasskeyKept } from './login-book.ts';
import { NotProven } from './providers.ts';
import { base64url } from './util.ts';

export const passkeysReady = (env: Env): boolean => !!env.PASSKEY_SITE;
/** The page a passkey's answer says it came from. The iPhone app answers as the site itself. */
const from = (env: Env) => [`https://${env.PASSKEY_SITE}`];

const bytes = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const words = (s: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>;

export async function askForPasskey(env: Env, challenge: string): Promise<Record<string, unknown>> {
  return { ...(await generateAuthenticationOptions({ rpID: env.PASSKEY_SITE!, challenge: words(challenge), userVerification: 'required' })) };
}

export async function askToMakePasskey(env: Env, challenge: string, who: { id: string; name: string; have: string[] }): Promise<Record<string, unknown>> {
  return {
    ...(await generateRegistrationOptions({
      rpName: 'Bible CLI',
      rpID: env.PASSKEY_SITE!,
      challenge: words(challenge),
      // the passkey carries this around, so it isn't the account's own id
      userID: words(who.id),
      userName: who.name,
      userDisplayName: who.name,
      attestationType: 'none',
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      excludeCredentials: who.have.map((id) => ({ id })),
    })),
  };
}

const said = (challenge: string) => base64url(words(challenge));
const wrong = () => new NotProven('That passkey couldn’t be checked. Please try again.');

export async function checkNewPasskey(env: Env, response: unknown, challenge: string): Promise<PasskeyKept> {
  const r = await verifyRegistrationResponse({ response: response as RegistrationResponseJSON, expectedChallenge: said(challenge), expectedOrigin: from(env), expectedRPID: env.PASSKEY_SITE!, requireUserVerification: true }).catch(() => null);
  if (!r?.verified || !r.registrationInfo) throw wrong();
  const { id, publicKey, counter } = r.registrationInfo.credential;
  return { id, publicKey: base64url(publicKey), counter };
}

/** Gives the counter to remember. */
export async function checkPasskey(env: Env, response: unknown, challenge: string, kept: PasskeyKept): Promise<number> {
  const r = await verifyAuthenticationResponse({
    response: response as AuthenticationResponseJSON, expectedChallenge: said(challenge), expectedOrigin: from(env), expectedRPID: env.PASSKEY_SITE!, requireUserVerification: true,
    credential: { id: kept.id, publicKey: bytes(kept.publicKey), counter: kept.counter },
  }).catch(() => null);
  if (!r?.verified) throw wrong();
  return r.authenticationInfo.newCounter;
}

/** Which passkey an answer is from. It proves nothing until it's checked. */
export const passkeyId = (response: unknown): string | null => {
  const id = (response as { id?: unknown } | null)?.id;
  return typeof id === 'string' && /^[A-Za-z0-9_-]{16,1400}$/.test(id) ? id : null;
};
