/**
 * Logging in (contract: @bible-cli/api-schema login.ts). Nobody has to. The app
 * works without, on a private account this phone is the key to. A login is for
 * getting back in when the phone is gone, or in on a new one.
 *
 * Whichever way someone logs in, `settle` ends it: this phone is let in to the
 * account the login opens, or the login is added to the account it's on. The
 * study saved there is locked, and the gateway hands its key to a phone that was
 * logged in on, unless they'd rather it kept none (devices.ts).
 */
import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { CryptoDigestAlgorithm, CryptoEncoding, digestStringAsync, getRandomBytes } from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { LOGIN_WAYS, type Login, type LoginAsk, type LoginProof, type LoginResult, type LoginStart, type LoginWay, type LoginWays } from '@bible-cli/api-schema';
import { saySaving, settings, updateSettings } from '@/data/settings';
import { toText } from '@/data/user';
import { createStore } from '@/lib/store';
import Passkey, { CANCELED, HAVE_ONE } from '../../modules/passkey';
import { isLocked, keepStudy, onlyWayIn, openStudy } from './devices';
import { api, comeIn, deviceId, deviceLabel, GatewayError, isLinked, linkState, refreshStatus, whenUnlinked, type LinkState } from './gateway';
import { bringHere } from './parting';

/** Where a login in the browser comes back to. src/app/+native-intent.ts keeps the router out of it. */
const BACK = 'biblecli://signed-in';

/** The ways that work on this phone, as far as is known. Null until the gateway has said. */
export const loginWays = createStore<LoginWay[] | null>(null);
export async function askWays(): Promise<LoginWay[]> {
  try {
    const { ways } = await api<LoginWays>('GET', '/app/v1/login', undefined, { auth: false });
    loginWays.set(LOGIN_WAYS.filter((w) => ways.includes(w) && (w !== 'passkey' || !!Passkey)));
  } catch (e) {
    // a gateway from before there were logins has none
    if (!(e instanceof GatewayError) || e.status !== 404) throw e;
    loginWays.set([]);
  }
  return loginWays.get()!;
}

/** The ways into this account. Null until they've been read. */
export const logins = createStore<Login[] | null>(null);
export async function loadLogins(): Promise<void> {
  logins.set((await api<{ logins: Login[] }>('GET', '/app/v1/logins')).logins);
}
export async function removeLogin(id: string): Promise<void> {
  await api('DELETE', `/app/v1/logins/${id}`);
  logins.set((all) => all?.filter((l) => l.id !== id) ?? null);
  linkState.set((s) => (s.status === 'linked' && s.logins ? { ...s, logins: s.logins - 1 } : s));
}
whenUnlinked(() => logins.set(null));

export type Outcome =
  /** `made`: the account is new. `still`: this phone was on it all along. */
  | { is: 'in'; made: boolean; still?: boolean }
  /** `opened`: the study was locked here until now. */
  | { is: 'added'; login: Login; opened: boolean }
  /** Two questions, and nothing has changed yet. `yes` goes on. */
  | { is: 'elsewhere' | 'unknown'; name: string | null; yes: () => Promise<Outcome> };

async function settle(proof: LoginProof, go?: 'join' | 'make'): Promise<Outcome> {
  // whether anyone else can still open the account this phone would leave, asked while nothing has changed
  if (go === 'join') await refreshStatus();
  const before = onlyWayIn(linkState.get()) ? 'erase' : 'leave';
  if (go === 'join' && before === 'erase') await bringHere();
  const locked = isLocked();
  // sign-in.tsx says under every way to log in that we keep the key, so a first login is a yes to it
  const r = await api<LoginResult>('POST', '/app/v1/login/finish', { ...proof, ...(go ? { go } : {}), keep_key: true, device: { device_id: deviceId(), device_label: deviceLabel(), kind: 'phone' } } satisfies LoginProof, { auth: isLinked() && go !== 'join' });
  switch (r.status) {
    case 'elsewhere':
      return { is: 'elsewhere', name: r.name, yes: () => settle(proof, 'join') };
    case 'unknown':
      return { is: 'unknown', name: r.name, yes: () => settle(proof, 'make') };
    case 'added':
      await Promise.all([refreshStatus(), loadLogins()]).catch(() => undefined);
      return { is: 'added', login: r.login, opened: locked && (await openStudy().catch(() => false)) };
    case 'in':
      await comeIn(r, before);
      await Promise.all([refreshStatus().catch(() => undefined), loadLogins().catch(() => undefined)]);
      await settleIn();
      return { is: 'in', made: r.made };
  }
}
/** Coming back is for having your study here, and a new account is for keeping it, unless you've said no to that. */
async function settleIn(): Promise<void> {
  const link = linkState.get();
  if ((link.status === 'linked' && link.studyKey) || !settings.get().savingOff) saySaving(true);
  updateSettings({ loginOffered: true, onboarded: true });
  await openStudy().catch(() => undefined);
  if (!isLocked()) void keepStudy();
}

/** iOS keeps the login of an app that's removed, so with the app put back, this phone can be on its account before anyone logs in. */
export const neverLeft = (link: LinkState) => link.status === 'linked' && (!!link.logins || !!link.others);
export async function goOn(): Promise<Outcome> {
  await settleIn();
  return { is: 'in', made: false, still: true };
}

const start = (ask: LoginAsk) => api<LoginStart>('POST', '/app/v1/login/start', ask, { auth: ask.way === 'passkey' && !!ask.make });
const codeOf = (e: unknown) => (e as { code?: unknown } | null)?.code;

/** Apple, with the iPhone's own sheet, or in a browser anywhere else. Null when you turned back. */
export async function withApple(): Promise<Outcome | null> {
  if (Platform.OS !== 'ios') return inBrowser('apple');
  const s = await start({ way: 'apple' });
  let said: AppleAuthentication.AppleAuthenticationCredential;
  try {
    said = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL], nonce: s.nonce });
  } catch (e) {
    if (codeOf(e) === 'ERR_REQUEST_CANCELED') return null;
    throw new GatewayError('Apple couldn’t log you in just now. Check that this iPhone is signed in to an Apple Account, or use another way.', 0);
  }
  if (!said.identityToken) throw new GatewayError('Apple didn’t finish. Please try again.', 0);
  return settle({ try: s.try, apple: { id_token: said.identityToken, code: said.authorizationCode } });
}

export const withGoogle = () => inBrowser('google');

/** The secret stays in this app, so the address the browser comes back to is no use to anyone who sees it. */
async function inBrowser(way: 'apple' | 'google'): Promise<Outcome | null> {
  const verifier = toText(getRandomBytes(32));
  const challenge = (await digestStringAsync(CryptoDigestAlgorithm.SHA256, verifier, { encoding: CryptoEncoding.BASE64 })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const s = await start({ way, browser: { return_to: BACK, challenge } });
  const r = await WebBrowser.openAuthSessionAsync(s.url!, BACK);
  if (r.type !== 'success') return null;
  const back = new Map((r.url.split('?')[1] ?? '').split('&').map((p) => p.split('=').map(decodeURIComponent) as [string, string]));
  if (back.has('cancelled') || back.get('try') !== s.try) return null;
  const ticket = back.get('ticket');
  if (!ticket) throw new GatewayError(`${way === 'apple' ? 'Apple' : 'Google'} couldn’t log you in just now. Please try again, or use another way.`, 0);
  return settle({ try: s.try, browser: { ticket, verifier } });
}

/** Emails a code. `ask` says what the person types next. */
export const emailCode = (email: string) => start({ way: 'email', email });
export const withCode = (s: LoginStart, secret: string) => settle({ try: s.try, secret });

export async function withPasskey(): Promise<Outcome | null> {
  const s = await start({ way: 'passkey' });
  try {
    return await settle({ try: s.try, passkey: await Passkey!.use(s.passkey as never) });
  } catch (e) {
    return passkeyTrouble(e);
  }
}
/** A new one for the account this phone is on. */
export async function makePasskey(): Promise<Outcome | null> {
  const s = await start({ way: 'passkey', make: true });
  try {
    return await settle({ try: s.try, passkey: await Passkey!.make(s.passkey as never) });
  } catch (e) {
    return passkeyTrouble(e);
  }
}
function passkeyTrouble(e: unknown): null {
  if (e instanceof GatewayError) throw e;
  if (codeOf(e) === CANCELED) return null;
  throw new GatewayError(codeOf(e) === HAVE_ONE ? 'This phone already has a passkey for your account.' : 'The passkey didn’t work just now. Please try again, or use another way.', 0);
}

/** Logging in is waiting to be offered, once the screen you're on is out of the way (_layout.tsx). */
export const offering = createStore(false);
/** After a note is saved. It asks once, ever, and never of someone who already has a login. */
export async function offerLogin(): Promise<void> {
  if (settings.get().loginOffered) return;
  const link = linkState.get();
  if (link.status === 'linked' && link.logins) return updateSettings({ loginOffered: true });
  // offline, or with nothing to offer yet, it waits for another note
  if ((await askWays().catch(() => [])).some((w) => w !== 'passkey')) offering.set(true);
}
