/**
 * OAuth 2.1 authorization server (@cloudflare/workers-oauth-provider, split
 * roles in one Worker) + the app-owned /authorize sign-in and consent pages.
 *
 * - authorization_code + PKCE S256 only (library-enforced), rotating refresh tokens.
 * - DCR at /register; CIMD enabled (needs the global_fetch_strictly_public flag).
 * - RFC 8707: tokens are audience-bound to <origin>/mcp; validateToken checks it.
 *
 * The Bible CLI app makes a private account for the phone it's on, and that phone
 * approves agents (connect-broker.ts). The page here holds the agent's request
 * open, then finishes it once the phone says yes. Someone who has put a login on
 * their account can log in on the page instead (login-web.ts), and then it's the
 * page that asks what the agent may do.
 *
 * For local testing there is also a demo account with a password sign-in, only
 * when the DEMO_PASSWORD secret is set.
 */
import {
  AuthorizationError,
  CimdFetchError,
  OAuthAuthorizationServer,
  type AuthRequest,
} from '@cloudflare/workers-oauth-provider';
import type { AccessKey, AgentMode } from '@bible-cli/api-schema';
import { CONSENT_TEXT_VERSION } from '@bible-cli/study/consent';
import { renderSVG } from 'uqr';
import { APP_SCHEME, buttonFor, CONNECT_TTL_S, pickNumbers, startedFrom } from './connect.ts';
import type { ConnectBroker } from './connect-broker.ts';
import { allow, DEMO_USER_ID, origin, resourceUrl, userDisplay, type Env } from './env.ts';
import { connectPage, consentPage, errorPage, htmlResponse, openInAppPage, signInPage } from './html.ts';
import { canLogInHere, loginHref } from './login-web.ts';
import { DEMO_LOGIN, readSession, sessionCookies } from './session.ts';
import { displayLinkCode, newLinkCode, newPollToken, normalizeLinkCode } from './device.ts';
import { base64url, json, readCapped, safeEqual, sha256Hex } from './util.ts';

export const GRANTED_SCOPE = 'mcp';
export const AUTHORIZE_PATH = '/authorize';
export const TOKEN_PATH = '/token';
export const REGISTER_PATH = '/register';

/** What the access token carries to /mcp (encrypted at rest by the library). */
export interface GrantProps {
  userId: string;
  agentId: string;
}

let server: { origin: string; instance: OAuthAuthorizationServer<Env> } | null = null;

export function authServer(env: Env): OAuthAuthorizationServer<Env> {
  const o = origin(env);
  if (server?.origin !== o) {
    server = {
      origin: o,
      instance: new OAuthAuthorizationServer<Env>({
        issuer: o,
        resources: [resourceUrl(env)],
        authorizeEndpoint: AUTHORIZE_PATH,
        tokenEndpoint: TOKEN_PATH,
        clientRegistrationEndpoint: REGISTER_PATH,
        scopesSupported: [GRANTED_SCOPE, 'offline_access'],
        clientIdMetadataDocumentEnabled: true,
        accessTokenTTL: 3600,
        // Grants live while used: each refresh (which rotates the refresh token) slides expiry 30 days.
        refreshTokenTTL: 30 * 86400,
        refreshTokenIdleTTL: 30 * 86400,
      }),
    };
  }
  return server.instance;
}

/** RFC 9728 protected-resource metadata (served at both the root and the path-inserted URL). */
export function protectedResourceMetadata(env: Env) {
  return {
    resource: resourceUrl(env),
    authorization_servers: [origin(env)],
    scopes_supported: [GRANTED_SCOPE],
    bearer_methods_supported: ['header'],
    resource_name: 'Bible CLI',
    resource_documentation: 'https://biblecli.org',
  };
}

export const resourceMetadataUrl = (env: Env) => `${origin(env)}/.well-known/oauth-protected-resource`;

// ---------------------------------------------------------------- handlers

function renderAuthError(err: unknown): Response {
  if (err instanceof AuthorizationError && err.redirectTo) return Response.redirect(err.redirectTo, 302);
  if (err instanceof AuthorizationError) {
    return htmlResponse(errorPage("This connection can't continue", err.description || 'The authorization request is invalid or expired.'), { status: 400 });
  }
  if (err instanceof CimdFetchError) {
    return htmlResponse(errorPage("This app couldn't be verified", "We couldn't load this app's client metadata document."), { status: 400 });
  }
  throw err;
}

const keyed = (env: Env) => !!env.SESSION_SECRET && env.SESSION_SECRET.length >= 32;

/** The demo account's password sign-in, for local testing. */
export function configured(env: Env): Response | null {
  if (!env.DEMO_PASSWORD || !keyed(env)) {
    return htmlResponse(errorPage('Sign-in is not configured', 'Set the DEMO_PASSWORD and SESSION_SECRET (32+ characters) secrets.'), { status: 503 });
  }
  return null;
}

export const connectBroker = (env: Env, code: string): DurableObjectStub<ConnectBroker> => env.CONNECT_BROKER.get(env.CONNECT_BROKER.idFromName(code));

/** Ask for the demo password instead of the phone. Local testing only. */
const PASSWORD_PARAM = 'bcli_password';

/** GET /authorize: check the request, then hold it open while the phone decides. */
export async function handleAuthorizeGet(request: Request, env: Env): Promise<Response> {
  if (!keyed(env)) return htmlResponse(errorPage('Not ready yet', 'Set the SESSION_SECRET secret (32+ characters).'), { status: 503 });
  const oauth = authServer(env).getOAuthApi(env);
  let authRequest: AuthRequest;
  try {
    authRequest = await oauth.parseAuthRequest(request);
  } catch (err) {
    return renderAuthError(err);
  }
  try {
    const details = await oauth.describeConsent(authRequest);
    const url = new URL(request.url);
    const session = await readSession(request, env);
    if (!session) {
      if (env.DEMO_PASSWORD && url.searchParams.has(PASSWORD_PARAM)) return htmlResponse(signInPage({ clientName: details.clientName, continueQuery: url.search }));
      return askThePhone(request, env, oauth, authRequest, details);
    }
    const store = env.USER_STORE.get(env.USER_STORE.idFromName(session.userId));
    const consentGiven = await store.isConsentGranted();
    const mayChange = await store.mayChange();
    const consent = await oauth.beginConsent(authRequest);
    const headers = mergeHtmlHeaders(consent.headers);
    headers.set('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${agentSource(authRequest)}; frame-ancestors 'none'; base-uri 'none'`);
    return htmlResponse(
      consentPage({ details, handle: consent.handle, userName: await store.display(userDisplay(session.userId)), consentGiven, mayChange, otherLoginHref: canLogInHere(env) ? loginHref(url.search) : null }),
      { headers },
    );
  } catch (err) {
    return renderAuthError(err);
  }
}

/** A form here is answered by a redirect to the agent, and browsers hold the redirect to form-action too. */
function agentSource(authRequest: AuthRequest): string {
  const to = new URL(authRequest.redirectUri);
  return /^https?:$/.test(to.protocol) ? to.origin : to.protocol;
}

type OAuthApi = ReturnType<OAuthAuthorizationServer<Env>['getOAuthApi']>;

async function askThePhone(request: Request, env: Env, oauth: OAuthApi, authRequest: AuthRequest, details: Awaited<ReturnType<OAuthApi['describeConsent']>>): Promise<Response> {
  if (!(await allow(env.LINK_LIMITER, request))) return htmlResponse(errorPage('Too many attempts', 'Wait a minute, then connect again.'), { status: 429 });
  const wait = newPollToken();
  const waitHash = await sha256Hex(wait);
  const { numbers, number } = pickNumbers();
  let code: string | null = null;
  for (let attempt = 0; attempt < 5 && !code; attempt++) {
    const tryCode = newLinkCode();
    const taken = await connectBroker(env, tryCode).start({
      waitHash, numbers, number,
      clientName: details.clientName.slice(0, 80),
      clientDomain: details.clientDomain ?? null,
      redirectHost: details.redirectHost,
      loopback: details.redirectIsLoopback,
      startedFrom: startedFrom(request.headers.get('User-Agent'), request.cf as { city?: unknown; country?: unknown } | undefined),
      ttlMs: CONNECT_TTL_S * 1000,
    });
    if (taken) code = tryCode;
  }
  if (!code) return htmlResponse(errorPage('Something went wrong', 'Please start connecting again.'), { status: 503 });
  const consent = await oauth.beginConsent(authRequest);
  const shown = displayLinkCode(code);
  const nonce = base64url(crypto.getRandomValues(new Uint8Array(16)));
  const headers = mergeHtmlHeaders(consent.headers);
  headers.set(
    'Content-Security-Policy',
    `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self' ${agentSource(authRequest)}; frame-ancestors 'none'; base-uri 'none'`,
  );
  const password = new URL(request.url);
  password.searchParams.set(PASSWORD_PARAM, '1');
  return htmlResponse(
    connectPage({
      details, code: shown, number, wait, nonce, handle: consent.handle,
      appHref: `${APP_SCHEME}://approve?code=${shown}`,
      qr: renderSVG(`${origin(env)}/connect?code=${shown}`, { border: 2, blackColor: '#12131c', whiteColor: '#fbf7ec' }),
      loginHref: canLogInHere(env) ? loginHref(new URL(request.url).search) : null,
      passwordHref: env.DEMO_PASSWORD ? `${password.pathname}${password.search}` : null,
    }),
    { headers },
  );
}

/** Where the QR code leads when the phone didn't open the app by itself: a page whose one button does. */
export function handleConnectPage(request: Request, url: URL): Response {
  const code = normalizeLinkCode(url.searchParams.get('code'));
  if (!code) return htmlResponse(errorPage('That code isn’t right', 'Scan the code on your computer again.'), { status: 400 });
  const shown = displayLinkCode(code);
  return htmlResponse(
    openInAppPage({
      title: 'Approve this in Bible CLI',
      body: 'The app shows what is asking to connect, and you decide what it can read. Only go on if you just started this yourself.',
      href: buttonFor(url, `${APP_SCHEME}://approve?code=${shown}`, request.headers.get('User-Agent')),
      code: shown,
    }),
  );
}

const noStore = { headers: { 'Cache-Control': 'no-store' } };

/** POST /authorize/wait {code, wait}: has the phone decided yet? */
export async function handleWait(request: Request, env: Env): Promise<Response> {
  let body: { code?: unknown; wait?: unknown } = {};
  try {
    body = JSON.parse((await readCapped(request, 1024)) ?? '{}') as typeof body;
  } catch {
    /* falls through to expired */
  }
  const code = normalizeLinkCode(body.code);
  if (!code || typeof body.wait !== 'string') return json({ status: 'expired' }, noStore);
  return json({ status: await connectBroker(env, code).look(await sha256Hex(body.wait)) }, noStore);
}

/**
 * POST /authorize/finish (the waiting page, once the phone has decided): turn the
 * decision into an authorization code, or into access_denied. The page asks for
 * JSON and follows `redirect_to` itself; without scripts it's a plain form post.
 */
export async function handleFinish(request: Request, env: Env): Promise<Response> {
  const wantsJson = (request.headers.get('Accept') ?? '').includes('application/json');
  const form = await request.formData();
  const code = normalizeLinkCode(String(form.get('code') ?? ''));
  const waitHash = await sha256Hex(String(form.get('wait') ?? ''));
  const handle = String(form.get('handle') ?? '');
  const stop = (status: number, title: string, message: string) => (wantsJson ? json({ error: message }, { status, ...noStore }) : htmlResponse(errorPage(title, message), { status }));
  const go = (headers: Headers) => {
    const to = headers.get('Location')!;
    if (!wantsJson) return new Response(null, { status: 302, headers });
    headers.delete('Location');
    headers.set('Cache-Control', 'no-store');
    return json({ redirect_to: to }, { headers });
  };
  if (!code) return stop(400, 'That code isn’t right', 'Please start connecting again.');
  const broker = connectBroker(env, code);
  const state = await broker.look(waitHash);
  if (state === 'pending') return stop(409, 'Still waiting for your phone', 'Approve it in the Bible CLI app first, then try again.');
  if (state === 'expired') return stop(410, 'This has expired', 'Please start connecting again.');
  const oauth = authServer(env).getOAuthApi(env);
  try {
    if (state === 'denied') return go((await oauth.denyConsent(request, handle)).headers);
    // This browser has to be the one that started the request, before the decision is spent.
    const approved = await oauth.approveConsent(request, handle, { scope: [GRANTED_SCOPE] });
    const grant = await broker.claim(waitHash);
    if (!grant || grant === 'denied') return stop(410, 'This has expired', 'Please start connecting again.');
    return go(await completeFor(env, oauth, approved, grant));
  } catch (err) {
    if (wantsJson && err instanceof AuthorizationError) return stop(400, '', 'This connection can’t continue. Please start again.');
    return renderAuthError(err);
  }
}

/** Create or refresh the agent, then finish its OAuth request. Returns the headers that send the browser back. */
async function completeFor(
  env: Env,
  oauth: OAuthApi,
  approved: Awaited<ReturnType<OAuthApi['approveConsent']>>,
  grant: { userId: string; mode: AgentMode; dataAccess?: Partial<Record<AccessKey, boolean>> },
): Promise<Headers> {
  const { clientId } = approved.request;
  const client = await oauth.lookupClient(clientId);
  const displayName = (client?.clientName || clientId).slice(0, 80);
  const store = env.USER_STORE.get(env.USER_STORE.idFromName(grant.userId));
  const agentId = await store.upsertOAuthAgent({ clientId, displayName, mode: grant.mode, dataAccess: grant.dataAccess });
  const { redirectTo } = await oauth.completeAuthorization({
    request: approved.request,
    userId: grant.userId,
    metadata: { agentId, clientName: displayName },
    scope: [GRANTED_SCOPE],
    props: { userId: grant.userId, agentId } satisfies GrantProps,
  });
  approved.headers.set('Location', redirectTo);
  approved.headers.set('Cache-Control', 'no-store');
  return approved.headers;
}

/** End every OAuth grant an agent holds, so its tokens stop working and can't be refreshed. */
export async function endGrants(env: Env, userId: string, agentId: string | 'all'): Promise<void> {
  const oauth = authServer(env).getOAuthApi(env);
  let cursor: string | undefined;
  do {
    const page = await oauth.listUserGrants(userId, { cursor });
    for (const g of page.items) {
      if (agentId === 'all' || (g.metadata as { agentId?: string } | undefined)?.agentId === agentId) await oauth.revokeGrant(g.id, userId);
    }
    cursor = page.cursor;
  } while (cursor);
}

function mergeHtmlHeaders(headers: Headers): Headers {
  // Keep the library's binding cookie + anti-framing headers; htmlResponse adds the rest.
  const h = new Headers(headers);
  h.delete('Content-Type');
  return h;
}

/**
 * POST /authorize/sign-in: check the demo password, set the session, and go
 * back to /authorize (OAuth) or to /link (device approval, when link_code is set).
 */
export async function handleSignIn(request: Request, env: Env): Promise<Response> {
  const notReady = configured(env);
  if (notReady) return notReady;
  if (!(await allow(env.SIGNIN_LIMITER, request))) {
    return htmlResponse(errorPage('Too many attempts', 'Wait a minute, then try signing in again.'), { status: 429 });
  }
  const form = await request.formData();
  const continueQuery = String(form.get('continue') ?? '');
  const linkCode = normalizeLinkCode(String(form.get('link_code') ?? ''));
  // Only ever return to /authorize with the original query, or to /link with a
  // well-formed code (no open redirect).
  const back = linkCode
    ? `/link?code=${displayLinkCode(linkCode)}`
    : `${AUTHORIZE_PATH}?${new URLSearchParams(continueQuery.replace(/^\?/, '')).toString()}`;
  const password = String(form.get('password') ?? '');
  if (!(await safeEqual(password, env.DEMO_PASSWORD!))) {
    return htmlResponse(
      signInPage({ clientName: linkCode ? 'this device' : 'your agent', continueQuery, linkCode: linkCode ?? undefined, error: "That password isn't right." }),
      { status: 401 },
    );
  }
  const headers = new Headers({ Location: back, 'Cache-Control': 'no-store' });
  for (const c of await sessionCookies(env, DEMO_USER_ID, DEMO_LOGIN)) headers.append('Set-Cookie', c);
  return new Response(null, { status: 303, headers });
}

const MODES: readonly AgentMode[] = ['full', 'approval', 'read_only'];

/** POST /authorize: Allow → create/refresh the agent record, complete; Cancel → access_denied. */
export async function handleAuthorizePost(request: Request, env: Env): Promise<Response> {
  const userId = (await readSession(request, env))?.userId;
  if (!userId) return htmlResponse(errorPage('Your sign-in expired', 'Please start connecting again.'), { status: 401 });
  const oauth = authServer(env).getOAuthApi(env);
  const form = await request.formData();
  const handle = String(form.get('handle') ?? '');
  try {
    if (form.get('decision') !== 'allow') {
      const denied = await oauth.denyConsent(request, handle);
      return new Response(null, { status: 302, headers: denied.headers });
    }
    const modeRaw = String(form.get('mode') ?? 'full');
    const mode = (MODES as readonly string[]).includes(modeRaw) ? (modeRaw as AgentMode) : 'full';
    const approved = await oauth.approveConsent(request, handle, { scope: [GRANTED_SCOPE] });
    if (form.get('allow_personal_data') === '1') await env.USER_STORE.get(env.USER_STORE.idFromName(userId)).setConsent(true, `oauth_consent_screen:${CONSENT_TEXT_VERSION}`);
    return new Response(null, { status: 302, headers: await completeFor(env, oauth, approved, { userId, mode }) });
  } catch (err) {
    return renderAuthError(err);
  }
}
