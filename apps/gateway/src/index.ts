/**
 * Bible CLI agent gateway — my.biblecli.org (plan §5).
 *
 *   POST /mcp                                   MCP (streamable HTTP, JSON). OAuth access token OR bcli_pat_… token.
 *   /.well-known/oauth-protected-resource[/mcp] RFC 9728
 *   /.well-known/oauth-authorization-server     RFC 8414 (library)
 *   /register  /token                           DCR (RFC 7591), token + refresh + revocation (library)
 *   /authorize                                  "approve this in the app" page, held open while the phone decides
 *   /authorize/wait  /authorize/finish          that page's poll, and the end of the OAuth request
 *   /authorize/sign-in                          password sign-in to the demo account (local testing, DEMO_PASSWORD)
 *   /connect                                    where the page's QR code leads: opens the app to approve
 *   /app/v1/*                                   app API (bcli_dev_… tokens only; see app-api.ts)
 *   /app/<kind>/<id>                            opens something an agent saved, in the app
 *   /shared-links/<id>                          a copy someone shared, still locked; anyone with the link (shared-links.ts)
 *   /login*  /account                           logging in on a page, and the account behind it (login-web.ts)
 *   /link                                       browser half of device linking (sign-in + approve)
 *   /app/<kind>/<id>                            a page that opens one of your things in the app
 *   /.well-known/apple-app-site-association     which of these iPhones open in the app without coming here
 *   /dev/*                                      dev-only token minting etc. (DEV_ADMIN_SECRET)
 *   /healthz
 */
import { allow, origin, resourceUrl, type Env } from './env.ts';
import { handleApp, handleLinkGet, handleLinkPost } from './app-api.ts';
import { appleAppLinks, appLink, buttonFor } from './connect.ts';
import { isDeviceTokenPrefixed } from './device.ts';
import { handleDev } from './dev.ts';
import { errorPage, htmlResponse, landingPage, openInAppPage } from './html.ts';
import { roomTodayFor } from './limits.ts';
import { handleAccount, handleLogin } from './login-web.ts';
import { handleMcpPost, type McpCaller } from './mcp.ts';
import {
  authServer,
  AUTHORIZE_PATH,
  handleAuthorizeGet,
  handleAuthorizePost,
  handleConnectPage,
  handleFinish,
  handleSignIn,
  handleWait,
  protectedResourceMetadata,
  REGISTER_PATH,
  resourceMetadataUrl,
  TOKEN_PATH,
  type GrantProps,
} from './oauth.ts';
import { hashPat, isPatShaped, patKvKey, PAT_PREFIX } from './pat.ts';
import { handleSharedLink } from './shared-links.ts';
import { json } from './util.ts';
import { forTheWeb } from './web.ts';
import { OPENS_WHAT } from '@bible-cli/study/openLinks';

export { UserStore } from './user-store.ts';
export { LinkBroker } from './link-broker.ts';
export { ConnectBroker } from './connect-broker.ts';
export { LoginBook } from './login-book.ts';
export { LoginTry } from './login-try.ts';
export { SharedPage } from './shared-links.ts';
export { Meter } from './meter.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
  'Access-Control-Max-Age': '86400',
};

function withCors(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  return out;
}

/** The 401 discovery contract (plan §5.5): same response for missing, bad, revoked or expired credentials. */
function unauthorized(env: Env, presented: boolean): Response {
  const challenge = presented
    ? `Bearer resource_metadata="${resourceMetadataUrl(env)}", error="invalid_token", error_description="The access token is invalid, expired or revoked"`
    : `Bearer resource_metadata="${resourceMetadataUrl(env)}"`;
  return json(
    { error: presented ? 'invalid_token' : 'unauthorized', error_description: 'Authentication required. Sign in via OAuth or use a Bible CLI personal access token.' },
    { status: 401, headers: { 'WWW-Authenticate': challenge } },
  );
}

/** Resolve the bearer credential to a user + agent, or null (→ 401). */
async function authenticate(request: Request, env: Env): Promise<McpCaller | 'missing' | null> {
  const header = request.headers.get('Authorization') ?? '';
  const m = header.match(/^Bearer\s+(\S+)\s*$/i);
  if (!m) return 'missing';
  const token = m[1]!;

  // Device tokens belong to the app API only; they never act as an agent.
  if (isDeviceTokenPrefixed(token)) return null;

  if (token.startsWith(PAT_PREFIX)) {
    if (!isPatShaped(token)) return null;
    const hash = await hashPat(token);
    // KV is only an index (hash → user); the Durable Object is authoritative for
    // revocation/expiry, so a revoke is effective immediately despite KV caching.
    const entry = await env.OAUTH_KV.get<{ userId: string }>(patKvKey(hash), 'json');
    if (!entry?.userId) return null;
    const store = env.USER_STORE.get(env.USER_STORE.idFromName(entry.userId));
    const agent = await store.resolvePat(hash);
    return agent ? { userId: entry.userId, agent, store } : null;
  }

  const validated = await authServer(env).validateToken<GrantProps>(resourceUrl(env), token, env);
  if (!validated?.props?.agentId || !validated.props.userId) return null;
  const store = env.USER_STORE.get(env.USER_STORE.idFromName(validated.props.userId));
  const agent = await store.getAgentContext(validated.props.agentId);
  return agent ? { userId: validated.props.userId, agent, store } : null;
}

async function handleMcp(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const caller = await authenticate(request, env);
  if (caller === 'missing') return unauthorized(env, false);
  if (caller === null) return unauthorized(env, true);
  if (!(await allow(env.AGENT_LIMITER, caller.userId))) {
    return json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Too many calls at once. Wait a minute, then carry on.' } }, { status: 429, headers: { 'Retry-After': '60' } });
  }
  if (request.method === 'POST') return handleMcpPost(request, env, ctx, caller);
  // Stateless JSON server: no SSE stream to open, no session to end.
  if (request.method === 'DELETE') return new Response(null, { status: 204 });
  return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST, DELETE' } });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS' && (path === '/mcp' || path.startsWith('/.well-known/'))) {
      return new Response(null, { status: 204, headers: CORS });
    }

    if (path === '/mcp') return withCors(await handleMcp(request, env, ctx));

    if (path === '/.well-known/oauth-protected-resource' || path === '/.well-known/oauth-protected-resource/mcp') {
      return withCors(json(protectedResourceMetadata(env), { headers: { 'Cache-Control': 'public, max-age=3600' } }));
    }

    if (path === '/.well-known/apple-app-site-association') return json(appleAppLinks(), { headers: { 'Cache-Control': 'public, max-age=3600' } });

    if (path === AUTHORIZE_PATH && request.method === 'GET') return handleAuthorizeGet(request, env);
    if (path === AUTHORIZE_PATH && request.method === 'POST') return handleAuthorizePost(request, env);
    if (path === `${AUTHORIZE_PATH}/sign-in` && request.method === 'POST') return handleSignIn(request, env);
    if (path === `${AUTHORIZE_PATH}/wait` && request.method === 'POST') return handleWait(request, env);
    if (path === `${AUTHORIZE_PATH}/finish` && request.method === 'POST') return handleFinish(request, env);
    if (path === '/connect' && request.method === 'GET') return handleConnectPage(request, url);

    if (path === REGISTER_PATH && request.method === 'POST' && !(await roomTodayFor(env, 'apps', request))) {
      return withCors(json({ error: 'rate_limited', error_description: 'Too many apps have registered today. Try again tomorrow.' }, { status: 429, headers: { 'Cache-Control': 'no-store' } }));
    }
    if (path.startsWith('/.well-known/oauth-authorization-server') || path === TOKEN_PATH || path === REGISTER_PATH) {
      return authServer(env).fetch(request, env, ctx);
    }

    if (path.startsWith('/app/v1/')) return forTheWeb(request, env, () => handleApp(request, env, url));
    if (path.startsWith('/shared-links/')) return handleSharedLink(request, env, path.slice('/shared-links/'.length));
    const opens = request.method === 'GET' && path.match(/^\/app\/([a-z]+)\/([^/]+)$/);
    if (opens) {
      const [, kind, id] = opens as unknown as [string, string, string];
      const to = appLink(kind, id);
      return to ? htmlResponse(openInAppPage({ title: `Open ${OPENS_WHAT[kind]} in Bible CLI`, body: kind === 'search' ? 'Every verse that says it, and how many each book has.' : 'It’s in your study, on your own devices.', href: buttonFor(url, to, request.headers.get('User-Agent')) })) : htmlResponse(errorPage('Nothing here', 'That link isn’t one Bible CLI makes.'), { status: 404 });
    }
    if (path === '/login' || path.startsWith('/login/')) return handleLogin(request, env, url);
    if (path === '/account' && (request.method === 'GET' || request.method === 'POST')) return handleAccount(request, env);
    if (path === '/link' && request.method === 'GET') return handleLinkGet(request, env, url);
    if (path === '/link' && request.method === 'POST') return handleLinkPost(request, env);

    if (path.startsWith('/dev/')) return handleDev(request, env, url);

    if (path === '/healthz') {
      return json({ ok: true, service: 'bible-cli-gateway', version: '0.0.0', issuer: origin(env), resource: resourceUrl(env), upstream: env.UPSTREAM_MCP_URL });
    }

    if (path === '/' && request.method === 'GET') return htmlResponse(landingPage(resourceUrl(env)));

    return json({ error: 'not_found' }, { status: 404 });
  },
} satisfies ExportedHandler<Env>;

