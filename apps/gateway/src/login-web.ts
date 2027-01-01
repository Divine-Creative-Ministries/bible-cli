/**
 * Logging in on a page of ours: the browser half of Apple and Google for the
 * apps, and the whole of it for connecting an agent without a phone and for the
 * account page.
 *
 *   GET  /login?to=authorize&q=… | ?to=account   the ways in
 *   POST /login/start                            starts one
 *   GET  /login/go?try=…                         where an app sends its browser
 *   GET  /login/google, POST /login/apple        where Google and Apple send people back
 *   GET  /login/done                             and on to where they were going
 *   POST /login/code, /login/make                the emailed code; a new account
 *   GET  /account, POST /account                 what's on the account, signing out, deleting it
 *
 * A cookie ties each try to the browser that started it, and a ticket is handed
 * from step to step (login-try.ts, `pass`). Both are needed: one alone is what
 * somebody would have who started a login and sent it to another person.
 */
import { LOGIN_WAYS, type LoginWay } from '@bible-cli/api-schema';
import { newPollToken } from './device.ts';
import { tidyEmail } from './email-codes.ts';
import { allow, cameFrom, origin, userDisplay, type Env } from './env.ts';
import { eraseAccount } from './erase.ts';
import { accountPage, codePage, errorPage, htmlResponse, linkResultPage, loginPage, noSuchLoginPage, type LoginTo } from './html.ts';
import { accountOf, accountStore, appleGrant, check, enter, LoginRefused, open, TRY_ID, tryAt, waysIn, whoIs } from './login.ts';
import type { Ends, Proven, Try } from './login-try.ts';
import { APPLE_WEB, askAt, askOrigin, checkApple, googleTrade, NotProven } from './providers.ts';
import { noSession, readCookie, readSession, sessionCookies, type Session } from './session.ts';
import { hmac, safeEqual, sameDigest, sha256Hex } from './util.ts';

const COOKIE = 'bcli_login';
const cookie = (env: Env, value: string, maxAge = 900) => `${COOKIE}=${value}; Path=/login; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${origin(env).startsWith('https:') ? '; Secure' : ''}`;

const goTo = (location: string, setCookies: string[] = []): Response => {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  for (const c of setCookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 303, headers });
};
const stop = (status: number, title: string, message: string) => htmlResponse(errorPage(title, message, 'Close this window and try again from where you started.'), { status });
const stale = () => stop(410, 'Please start again', 'That login has expired, or was already used.');
const tooMany = () => stop(429, 'Too many attempts', 'Wait a minute first.');

const toEnds = (to: LoginTo): Ends => (to.to === 'authorize' ? { at: 'authorize', query: to.q } : { at: 'account' });
const toLogin = (ends: Ends): LoginTo => (ends.at === 'authorize' ? { to: 'authorize', q: ends.query } : { to: 'account', q: '' });
const readTo = (x: { get(k: string): unknown }): LoginTo => (x.get('to') === 'authorize' ? { to: 'authorize', q: String(x.get('q') ?? '').replace(/^\?/, '').slice(0, 6000) } : { to: 'account', q: '' });
/** Can someone log in on a page here at all? */
export const canLogInHere = (env: Env): boolean => waysIn(env).ways.some((w) => w !== 'passkey');
/** The login page, for someone in the middle of connecting an agent. */
export const loginHref = (authorizeQuery: string) => `/login?${new URLSearchParams({ to: 'authorize', q: authorizeQuery.replace(/^\?/, '') })}`;

const showLogin = (env: Env, to: LoginTo, opts: { error?: string; email?: string } = {}, status = 200) =>
  htmlResponse(loginPage({ ...opts, to, ways: waysIn(env).ways }), {
    status,
    // the form is answered by a redirect to Apple or Google, and browsers hold that to form-action too
    headers: { 'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${askOrigin(env, 'apple')} ${askOrigin(env, 'google')}; frame-ancestors 'none'; base-uri 'none'` },
  });

export async function handleLogin(request: Request, env: Env, url: URL): Promise<Response> {
  if (!env.SESSION_SECRET) return stop(503, 'Not ready yet', 'Logging in here isn’t set up.');
  const route = `${request.method} ${url.pathname}`;
  if (route === 'GET /login') return showLogin(env, readTo(url.searchParams));
  if (!(await allow(env.LOGIN_LIMITER, request))) return tooMany();
  switch (route) {
    case 'POST /login/start':
      return start(request, env);
    case 'GET /login/go':
      return go(request, env, url);
    case 'GET /login/google':
      return cameBack(env, 'google', url.searchParams);
    case 'POST /login/apple':
      return cameBack(env, 'apple', await request.formData());
    case 'GET /login/done':
      return done(request, env, url);
    case 'POST /login/code':
      return code(request, env);
    case 'POST /login/make':
      return make(request, env);
  }
  return stop(404, 'Nothing here', 'That page doesn’t exist.');
}

async function start(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const to = readTo(form);
  const way = form.get('way') as LoginWay;
  if (!LOGIN_WAYS.includes(way) || way === 'passkey' || !waysIn(env).ways.includes(way)) return showLogin(env, to, { error: 'That way of logging in isn’t ready yet.' }, 503);
  const typed = String(form.get('email') ?? '').slice(0, 254);
  const email = tidyEmail(typed) ?? undefined;
  if (way === 'email' && !email) return showLogin(env, to, { error: 'That doesn’t look like an email address.', email: typed }, 400);
  if (way === 'email' && !(await allow(env.SIGNIN_LIMITER, request))) return tooMany();
  const browser = readCookie(request, COOKIE) ?? newPollToken();
  try {
    const started = await open(env, { way, from: cameFrom(request), email, ends: toEnds(to), browser: await sha256Hex(browser) });
    const sets = { 'Set-Cookie': cookie(env, browser) };
    if (way === 'email') return htmlResponse(codePage({ to, try: started.try, email: email!, ask: started.ask! }), { headers: sets });
    const t = (await tryAt(env, started.try).read()) as Try;
    return goTo(askAt(env, way, started.try, t.nonce), [cookie(env, browser)]);
  } catch (e) {
    if (e instanceof LoginRefused) return showLogin(env, to, { error: e.message, email: typed }, e.status);
    throw e;
  }
}

/** An app's own browser window starts here, so that it's this browser the answer has to come back to. */
async function go(request: Request, env: Env, url: URL): Promise<Response> {
  const id = url.searchParams.get('try') ?? '';
  if (!TRY_ID.test(id)) return stale();
  const browser = readCookie(request, COOKIE) ?? newPollToken();
  const t = (await tryAt(env, id).bind(await sha256Hex(browser))) as Try | null;
  if (!t || t.ends?.at !== 'app' || (t.way !== 'apple' && t.way !== 'google')) return stale();
  return goTo(askAt(env, t.way, id, t.nonce), [cookie(env, browser)]);
}

const backToApp = (ends: Extract<Ends, { at: 'app' }>, q: Record<string, string>) => goTo(`${ends.returnTo}?${new URLSearchParams(q)}`);

/** Google's answer comes in the address, and Apple's as a form from its own page, which our cookie doesn't travel with. */
async function cameBack(env: Env, way: 'apple' | 'google', said: { get(k: string): unknown }): Promise<Response> {
  const id = String(said.get('state') ?? '');
  const t = TRY_ID.test(id) ? ((await tryAt(env, id).read()) as Try | null) : null;
  if (!t || t.way !== way || !t.ends || !t.browser || t.proven) return stale();
  const given = said.get('code');
  if (said.get('error') || typeof given !== 'string' || !given) return t.ends.at === 'app' ? backToApp(t.ends, { try: id, cancelled: '1' }) : showLogin(env, toLogin(t.ends));
  let who: Proven;
  try {
    if (way === 'google') {
      const p = await googleTrade(env, given, t.nonce);
      who = { way, who: await whoIs(env, way, p.sub), name: p.email };
    } else {
      const p = await checkApple(env, String(said.get('id_token') ?? ''), APPLE_WEB, t.nonce);
      const it = await whoIs(env, way, p.sub);
      who = { way, who: it, name: p.email, apple: await appleGrant(env, it, given, APPLE_WEB) };
    }
  } catch (e) {
    // they can be down too, and whoever is waiting for them still needs a way on
    const down = !(e instanceof NotProven);
    if (down) console.error(`${way} couldn’t be asked`, e);
    if (t.ends.at === 'app') return backToApp(t.ends, { try: id, failed: '1' });
    return showLogin(env, toLogin(t.ends), { error: down ? `${way === 'apple' ? 'Apple' : 'Google'} couldn’t be reached just now. Please try again, or use another way.` : e.message }, down ? 502 : 403);
  }
  const ticket = newPollToken();
  if (!(await tryAt(env, id).prove(who)) || !(await tryAt(env, id).pass(null, await sha256Hex(ticket)))) return stale();
  return goTo(`/login/done?${new URLSearchParams({ try: id, ticket })}`);
}

/** The try, if this is the browser that started it. */
async function mine(request: Request, env: Env, id: string): Promise<(Try & { ends: Ends }) | null> {
  const browser = readCookie(request, COOKIE);
  const t = browser && TRY_ID.test(id) ? ((await tryAt(env, id).read()) as Try | null) : null;
  return t?.ends && t.browser && sameDigest(t.browser, await sha256Hex(browser!)) ? { ...t, ends: t.ends } : null;
}

async function done(request: Request, env: Env, url: URL): Promise<Response> {
  const id = url.searchParams.get('try') ?? '';
  const t = await mine(request, env, id);
  if (!t?.proven) return stale();
  const was = await sha256Hex(url.searchParams.get('ticket') ?? '');
  if (t.ends.at !== 'app') return arrive(env, id, t, t.proven, was);
  const ticket = newPollToken();
  return (await tryAt(env, id).pass(was, await sha256Hex(ticket))) ? backToApp(t.ends, { try: id, ticket }) : stale();
}

/** Logged in on a page of ours. An account that isn't there is only made if that's what they want. */
async function arrive(env: Env, id: string, t: { ends: Ends }, who: Proven, was: string | null): Promise<Response> {
  const ticket = newPollToken();
  if (!(await tryAt(env, id).pass(was, await sha256Hex(ticket)))) return stale();
  if (await accountOf(env, who)) return signIn(env, id, t.ends, who);
  return htmlResponse(noSuchLoginPage({ to: toLogin(t.ends), try: id, ticket, name: who.name }));
}

async function signIn(env: Env, id: string, ends: Ends, who: Proven): Promise<Response> {
  if (!(await tryAt(env, id).spend())) return stale();
  const { userId, login } = await enter(env, who);
  // only ever on to our own pages
  const to = ends.at === 'authorize' ? `/authorize?${new URLSearchParams(ends.query)}` : '/account';
  return goTo(to, [...(await sessionCookies(env, userId, login.id)), cookie(env, '', 0)]);
}

async function code(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const id = String(form.get('try') ?? '');
  const t = await mine(request, env, id);
  if (!t || t.way !== 'email' || t.ends.at === 'app' || t.proven) return stale();
  try {
    const who = await check(env, id, t, { secret: String(form.get('secret') ?? '').slice(0, 200) }, cameFrom(request));
    return (await tryAt(env, id).prove(who)) ? await arrive(env, id, t, who, null) : stale();
  } catch (e) {
    if (!(e instanceof LoginRefused)) throw e;
    // a code that's worn out can't be fixed by typing it again
    if (e.code === 'expired' || e.code === 'too_many_guesses') return showLogin(env, toLogin(t.ends), { error: e.message, email: t.email }, e.status);
    return htmlResponse(codePage({ to: toLogin(t.ends), try: id, email: t.email!, ask: t.password ? 'password' : 'code', error: e.message }), { status: e.status });
  }
}

async function make(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const id = String(form.get('try') ?? '');
  const t = await mine(request, env, id);
  // there's nothing to look at or delete on an account that was made just now
  if (!t?.proven || t.ends.at !== 'authorize' || !(await tryAt(env, id).ticketIs(await sha256Hex(String(form.get('ticket') ?? ''))))) return stale();
  return signIn(env, id, t.ends, t.proven);
}

// --------------------------------------------------------------- /account

const csrfFor = (env: Env, session: Session) => hmac(env.SESSION_SECRET!, `account-csrf:${session.id}`);

export async function handleAccount(request: Request, env: Env): Promise<Response> {
  const session = await readSession(request, env);
  if (!session) return goTo('/login?to=account');
  const show = async (error?: string) => {
    const has = await accountStore(env, session.userId).atAGlance(session.loginId);
    if (!has) return goTo('/login?to=account', noSession(env));
    return htmlResponse(accountPage({ ...has, name: await accountStore(env, session.userId).display(userDisplay(session.userId)), csrf: await csrfFor(env, session), error }), { status: error ? 400 : 200 });
  };
  if (request.method === 'GET') return show();
  const form = await request.formData();
  if (!(await safeEqual(String(form.get('csrf') ?? ''), await csrfFor(env, session)))) return show('That page was out of date. Please try again.');
  if (form.get('do') !== 'delete') return goTo('/login?to=account', noSession(env));
  if (form.get('sure') !== '1') return show('Tick the box first, so an account is never deleted by accident.');
  const r = await eraseAccount(env, session.userId, { loginId: session.loginId });
  if (r.kind !== 'ok') return goTo('/login?to=account', noSession(env));
  const res = htmlResponse(linkResultPage('Your account is deleted', 'Everything on it is gone from our side, and your devices and agents are signed out of it. What’s saved on a phone or computer stays there until you delete the app.'));
  for (const c of noSession(env)) res.headers.append('Set-Cookie', c);
  return res;
}
