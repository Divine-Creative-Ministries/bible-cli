/**
 * Logging in on a computer or in a browser (contract: @bible-cli/api-schema
 * login.ts). It's the phone's apps/mobile/src/sync/logins.ts, without the parts
 * only a phone has: Apple and Google log in on a page (door.ts has the way back
 * from it for a program on a computer), and there are no passkeys here yet.
 *
 * Whichever way someone logs in, `settle` ends it: this computer is let in to
 * the account the login opens, or the login is added to the account it's on.
 * The study saved there opens too, where the gateway keeps its key, and that's
 * `Account`.
 */
import type { Login, LoginAsk, LoginProof, LoginResult, LoginStart, LoginWay, LoginWays } from '@bible-cli/api-schema';
import { WAY } from '@bible-cli/study';
import type { Account } from './account.ts';
import { call, GatewayError } from './gateway.ts';

/** The ones that work on a computer, in the order they're offered. */
export const COMPUTER_WAYS = ['apple', 'google', 'email'] as const satisfies readonly LoginWay[];
export type ComputerWay = (typeof COMPUTER_WAYS)[number];

export async function loginWays(account: Account): Promise<ComputerWay[]> {
  try {
    const { ways } = await call<LoginWays>(account.url, 'GET', '/app/v1/login');
    return COMPUTER_WAYS.filter((w) => ways.includes(w));
  } catch (e) {
    // a gateway from before there were logins has none
    if (e instanceof GatewayError && e.status === 404) return [];
    throw e;
  }
}

export type Outcome =
  /** `made`: the account is new */
  | { is: 'in'; made: boolean }
  | { is: 'added'; login: Login }
  /** Two questions, and nothing has changed yet. `yes` goes on. */
  | { is: 'elsewhere' | 'unknown'; name: string | null; yes: () => Promise<Outcome> };

async function settle(account: Account, proof: LoginProof, go?: 'join' | 'make'): Promise<Outcome> {
  let before: 'erase' | 'leave' = 'leave';
  if (go === 'join' && account.signedIn) {
    // whether anyone else can still open the account this computer would leave, asked while nothing has changed
    await account.refresh();
    if (account.onlyWayIn) {
      await account.bringHere();
      before = 'erase';
    }
  }
  // every page that ends here says that the key is kept (loginWords.ts, weAsk)
  const body: LoginProof = { ...proof, ...(go ? { go } : {}), keep_key: true, device: account.thisOne() };
  // signed in, it's for the account this computer is on. Saying yes to the other one is for that one
  const r = account.signedIn && go !== 'join' ? await account.api<LoginResult>('POST', '/app/v1/login/finish', body) : await call<LoginResult>(account.url, 'POST', '/app/v1/login/finish', { body });
  switch (r.status) {
    case 'elsewhere':
      return { is: 'elsewhere', name: r.name, yes: () => settle(account, proof, 'join') };
    case 'unknown':
      return { is: 'unknown', name: r.name, yes: () => settle(account, proof, 'make') };
    case 'added':
      await account.refresh().catch(() => undefined);
      return { is: 'added', login: r.login };
    case 'in':
      await account.comeIn(r, before);
      // the login worked, whatever comes next: a study that couldn't start now is started by the next step that can
      await openUp(account).catch(() => undefined);
      return { is: 'in', made: r.made };
  }
}
/** A new account is for keeping your study, and one with nothing saved in it can start with what's here, unless you've said no to that. One that's locked is opened by the `refresh`, or needs its key first. */
async function openUp(account: Account): Promise<void> {
  const { study_key } = await account.refresh();
  if (!study_key && !(await account.saidNo())) await account.turnOnSync(true);
}

const start = (account: Account, ask: LoginAsk) => call<LoginStart>(account.url, 'POST', '/app/v1/login/start', { body: ask });

/** Emails a code. `ask` in what comes back says what to type next. */
export const emailCode = (account: Account, email: string): Promise<LoginStart> => start(account, { way: 'email', email });
export const withCode = (account: Account, s: LoginStart, secret: string): Promise<Outcome> => settle(account, { try: s.try, secret });

/** Starts Apple or Google. `challenge` is the hash of a secret that never leaves here, and `url` is the page to open. */
export async function startOnPage(account: Account, way: 'apple' | 'google', browser: { return_to: string; challenge: string }): Promise<LoginStart & { url: string }> {
  const s = await start(account, { way, browser });
  // it's handed on to be opened, so a page and nothing else: not a file, and not another app
  if (!/^https?:\/\//.test(s.url ?? '')) throw new GatewayError('That login couldn’t be started. Please try again, or use another way.', 0);
  return { ...s, url: s.url! };
}
/** What the page brought back: a ticket that's no use without the secret. Null when you turned back. */
export async function backFromPage(account: Account, way: 'apple' | 'google', id: string, back: URLSearchParams, verifier: string): Promise<Outcome | null> {
  if (back.has('cancelled')) return null;
  const ticket = back.get('ticket');
  if (!ticket) throw new GatewayError(`${WAY[way]} couldn’t log you in just now. Please try again, or use another way.`, 0);
  return await settle(account, { try: id, browser: { ticket, verifier } });
}
