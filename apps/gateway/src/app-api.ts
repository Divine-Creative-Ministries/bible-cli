/**
 * The app ⇄ gateway API (@bible-cli/api-schema sync.ts) and the browser half
 * of device linking.
 *
 *   POST   /app/v1/link/start        {device_id, device_label}        → LinkStart       (no auth)
 *   POST   /app/v1/link/poll         {code, poll_token}               → LinkPoll        (no auth)
 *   GET    /app/v1/status                                             → DeviceStatus    (device token)
 *   PUT    /app/v1/reading-context   ReadingContextUpdate             → ReadingContextAck
 *   DELETE /app/v1/reading-context   [{seq}]                          → {ok}
 *   POST   /app/v1/unlink                                             → {ok}
 *   PUT    /app/v1/consent           ConsentUpdate                    → {ok}
 *   POST   /app/v1/sync, DELETE /app/v1/sync, GET /app/v1/link, /app/v1/devices   your study on each of your devices
 *   the rest (accounts, approving agents, feed, sending, study data)  see @bible-cli/api-schema app.ts
 *   GET    /app/v1/login, POST login/start, login/finish; GET /app/v1/logins, DELETE logins/:id; /app/v1/study-key, /app/v1/recovery
 *                                    logging in, and what opens the study then (@bible-cli/api-schema login.ts)
 *   GET    /app/v1/shared-links, POST shared-links; PUT, DELETE shared-links/:id   links you've shared (@bible-cli/api-schema shared.ts)
 *   GET    /link[?code=…]            code entry / sign-in / approval page
 *   POST   /link                     code + decision + csrf           → result page
 *
 * /app/v1/* accepts device tokens (bcli_dev_…) only; PATs and OAuth tokens get
 * 401 here, and device tokens get 401 on /mcp. No CORS: the caller is the
 * native app.
 */
import type { AccountCreated, AgentMade, ConnectedAgent, ConnectRequest, LinkPoll, LinkRequest, LinkStart, LoginAsk, OpenAnswer, StudyKey } from '@bible-cli/api-schema';
import { CONSENT_TEXT_VERSION } from '@bible-cli/study/consent';
import {
  DeviceInputError,
  displayLinkCode,
  hashDeviceToken,
  isSealedKey,
  LINK_CODE_TTL_S,
  LINK_POLL_INTERVAL_S,
  mintDeviceToken,
  newLinkCode,
  newPollToken,
  normalizeLinkCode,
  parseDeviceToken,
  validateLinkStart,
} from './device.ts';
import { allow, cameFrom, origin, userDisplay, type Env } from './env.ts';
import { APP_SCHEME, buttonFor } from './connect.ts';
import { eraseAccount } from './erase.ts';
import { htmlResponse, linkApprovalPage, linkCodeEntryPage, linkResultPage, openInAppPage, signInPage } from './html.ts';
import type { LinkBroker } from './link-broker.ts';
import { roomTodayFor, SMALL } from './limits.ts';
import { validateLive } from './live.ts';
import { begin, finish, LoginRefused, removeLogin, waysIn, type On } from './login.ts';
import { configured, connectBroker, endGrants } from './oauth.ts';
import { mintPat, patKvKey } from './pat.ts';
import { NotProven, NotReached } from './providers.ts';
import { readSession, type Session } from './session.ts';
import { renewLink, shareLink, stopLink } from './shared-links.ts';
import { validateSharedPush } from './shared-list.ts';
import { InputError, validateAgentAsk, validateAgentPatch, validateDecision, validateSettings, validateShare, validateStudy } from './study.ts';
import { NO_KEY_HERE, unwrapKey, validateStudyKey, wrapKey, wrapsWith, type KeptKey } from './study-key.ts';
import { KEY_ID, validateSync } from './sync.ts';
import type { DeviceResult, UserStore } from './user-store.ts';
import { hmac, json, readCapped, safeEqual, sha256Hex, ulid } from './util.ts';

export const MAX_APP_BODY_BYTES = 8 * 1024;
/** Study data comes in batches, and a note can be long. */
export const MAX_STUDY_BODY_BYTES = 2 * 1024 * 1024;
const LONG = new Set(['POST study', 'POST sync', 'POST shared-links', 'PUT shared-links/:id']);

const broker = (env: Env, code: string): DurableObjectStub<LinkBroker> => env.LINK_BROKER.get(env.LINK_BROKER.idFromName(code));
const userStore = (env: Env, userId: string): DurableObjectStub<UserStore> => env.USER_STORE.get(env.USER_STORE.idFromName(userId));

const err = (status: number, error: string, message: string) => json({ error, message }, { status, headers: { 'Cache-Control': 'no-store' } });
const ok = (body: unknown, status = 200) => json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** `size`: how long it was, near enough. */
async function readJson(request: Request, max = MAX_APP_BODY_BYTES): Promise<{ body: unknown; size: number } | Response> {
  const tooLarge = () => err(413, 'too_large', `Body is larger than ${max / 1024} KB.`);
  if (Number(request.headers.get('Content-Length') ?? 0) > max) return tooLarge();
  const raw = await readCapped(request, max);
  if (raw === null) return tooLarge();
  if (!raw.trim()) return { body: undefined, size: 0 };
  try {
    return { body: JSON.parse(raw) as unknown, size: raw.length };
  } catch {
    return err(400, 'invalid_request', 'Body must be JSON.');
  }
}

// --------------------------------------------------------------- /app/v1

/** Every path and what it answers to. `:id` is one path segment. */
const ROUTES: Record<string, readonly string[]> = {
  '/app/v1/link/start': ['POST'],
  '/app/v1/link/poll': ['POST'],
  '/app/v1/link': ['GET'],
  '/app/v1/link/approve': ['POST'],
  '/app/v1/devices': ['GET'],
  '/app/v1/devices/:id': ['DELETE'],
  '/app/v1/sync': ['POST', 'DELETE'],
  '/app/v1/account': ['POST', 'DELETE'],
  '/app/v1/login': ['GET'],
  '/app/v1/login/start': ['POST'],
  '/app/v1/login/finish': ['POST'],
  '/app/v1/logins': ['GET'],
  '/app/v1/logins/:id': ['DELETE'],
  '/app/v1/recovery': ['GET', 'PUT', 'DELETE'],
  '/app/v1/study-key': ['GET', 'PUT', 'DELETE'],
  '/app/v1/status': ['GET'],
  '/app/v1/reading-context': ['PUT', 'DELETE'],
  '/app/v1/settings': ['PUT'],
  '/app/v1/live': ['PUT', 'DELETE'],
  '/app/v1/unlink': ['POST'],
  '/app/v1/consent': ['PUT'],
  '/app/v1/connect': ['GET', 'POST'],
  '/app/v1/agents': ['GET', 'POST'],
  '/app/v1/agents/:id': ['PATCH', 'DELETE'],
  '/app/v1/feed': ['GET'],
  '/app/v1/opening': ['POST'],
  '/app/v1/pending': ['GET'],
  '/app/v1/items/:id': ['POST'],
  '/app/v1/shares': ['POST'],
  '/app/v1/shares/:id': ['GET'],
  '/app/v1/study': ['POST'],
  '/app/v1/shared-links': ['GET', 'POST'],
  '/app/v1/shared-links/:id': ['PUT', 'DELETE'],
};

export async function handleApp(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;
  const nested = path.match(/^(\/app\/v1\/(?:agents|items|shares|shared-links|devices|logins))\/([A-Za-z0-9_-]{1,64})$/);
  const pattern = nested ? `${nested[1]}/:id` : path;
  const methods = ROUTES[pattern];
  if (!methods) return err(404, 'not_found', 'No such endpoint.');
  if (!methods.includes(request.method)) return err(405, 'method_not_allowed', `${request.method} is not supported on ${path}.`);
  const route = `${request.method} ${pattern.slice('/app/v1/'.length)}`;
  switch (route) {
    case 'POST link/start':
      return linkStart(request, env);
    case 'POST link/poll':
      return linkPoll(request, env);
    case 'POST account':
      return createAccount(request, env);
    case 'GET login':
      return ok(waysIn(env));
    case 'POST login/start':
    case 'POST login/finish':
      return login(route === 'POST login/start' ? 'start' : 'finish', request, env);
    default:
      try {
        return await deviceCall(route, nested?.[2] ?? '', request, env, url);
      } catch (e) {
        if (e instanceof InputError) return err(400, 'invalid_request', e.message);
        throw e;
      }
  }
}

/**
 * Logging in, with or without a device token. With one, the login is added to
 * the account that device is on; a token that doesn't work any more is refused
 * rather than ignored, so nobody ends up with a second account by surprise.
 */
async function login(step: 'start' | 'finish', request: Request, env: Env): Promise<Response> {
  if (!(await allow(env.LOGIN_LIMITER, request))) return err(429, 'rate_limited', 'Too many attempts. Wait a minute and try again.');
  const parsed = await readJson(request, 16 * 1024);
  if (parsed instanceof Response) return parsed;
  try {
    const header = request.headers.get('Authorization');
    let on: (On & { passkeys: string[] }) | null = null;
    if (header) {
      const token = header.match(/^Bearer\s+(\S+)\s*$/i)?.[1] ?? '';
      const hint = await parseDeviceToken(token, env.SESSION_SECRET ?? '');
      if (!hint) return deviceUnauthorized(true);
      const hash = await hashDeviceToken(token);
      const r = (await userStore(env, hint.userId).adding(hash)) as unknown as DeviceResult<{ label: string; passkeys: string[]; leftOut: boolean }>;
      if (r.kind !== 'ok') return toResponse(r);
      on = { userId: hint.userId, hash, ...r.body };
    }
    if (step === 'finish') return ok(await finish(env, parsed.body, on, cameFrom(request)));
    const ask = parsed.body as Partial<LoginAsk> | undefined;
    // each one costs an email to an address somebody only says is theirs
    if (ask?.way === 'email' && !(await allow(env.SIGNIN_LIMITER, request))) return err(429, 'rate_limited', 'Too many codes from here. Wait a minute and try again.');
    return ok(await begin(env, ask, cameFrom(request), on ? { userId: on.userId, name: await userStore(env, on.userId).display(userDisplay(on.userId)), passkeys: on.passkeys } : undefined), 201);
  } catch (e) {
    if (e instanceof LoginRefused) return err(e.status, e.code, e.message);
    if (e instanceof NotProven) return err(403, 'not_proven', e.message);
    // the only one that's checked from here is the iPhone's own sheet
    if (e instanceof NotReached) return err(502, 'not_reached', 'Apple couldn’t be reached just now. Please try again, or use another way.');
    if (e instanceof DeviceInputError) return err(400, 'invalid_request', e.message);
    throw e;
  }
}

/**
 * A private account for the phone that asks: no name, no email, no login. The
 * token in its keychain is the only key until its owner adds a login, and it's
 * what approves agents later.
 */
async function createAccount(request: Request, env: Env): Promise<Response> {
  if (!(await allow(env.ACCOUNT_LIMITER, request))) return err(429, 'rate_limited', 'Too many attempts. Wait a minute and try again.');
  const parsed = await readJson(request);
  if (parsed instanceof Response) return parsed;
  let input;
  try {
    input = validateLinkStart(parsed.body);
  } catch (e) {
    if (e instanceof DeviceInputError) return err(400, 'invalid_request', e.message);
    throw e;
  }
  if (!(await roomTodayFor(env, 'accounts', request))) return err(429, 'rate_limited', 'A lot of accounts have been opened today. Try again tomorrow.');
  const userId = `usr_${ulid()}`;
  const minted = await mintDeviceToken(userId, env.SESSION_SECRET ?? '');
  await userStore(env, userId).registerDevice({ deviceId: input.deviceId, label: input.deviceLabel, tokenHash: minted.hash, owner: true, kind: input.kind });
  return ok({ device_token: minted.token, device_id: input.deviceId, user_display: userDisplay(userId) } satisfies AccountCreated, 201);
}

async function linkStart(request: Request, env: Env): Promise<Response> {
  if (!(await allow(env.LINK_LIMITER, request))) return err(429, 'rate_limited', 'Too many link attempts. Wait a minute and try again.');
  const parsed = await readJson(request);
  if (parsed instanceof Response) return parsed;
  let input;
  try {
    input = validateLinkStart(parsed.body);
  } catch (e) {
    if (e instanceof DeviceInputError) return err(400, 'invalid_request', e.message);
    throw e;
  }
  const pollToken = newPollToken();
  const pollHash = await sha256Hex(pollToken);
  // ~8.5e11 codes; a collision with a live link is vanishingly rare, but retry anyway.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newLinkCode();
    const claimed = await broker(env, code).start({
      pollHash, deviceId: input.deviceId, deviceLabel: input.deviceLabel, kind: input.kind, publicKey: input.publicKey, ttlMs: LINK_CODE_TTL_S * 1000,
    });
    if (!claimed) continue;
    const shown = displayLinkCode(code);
    const body: LinkStart = {
      code: shown,
      poll_token: pollToken,
      verification_url: `${origin(env)}/link?code=${shown}`,
      expires_in: LINK_CODE_TTL_S,
      interval: LINK_POLL_INTERVAL_S,
    };
    return ok(body, 201);
  }
  return err(503, 'unavailable', 'Could not allocate a link code; try again.');
}

async function linkPoll(request: Request, env: Env): Promise<Response> {
  const parsed = await readJson(request);
  if (parsed instanceof Response) return parsed;
  const body = (parsed.body ?? {}) as Record<string, unknown>;
  const code = normalizeLinkCode(body.code);
  const pollToken = body.poll_token;
  if (typeof pollToken !== 'string' || !pollToken || pollToken.length > 128) {
    return err(400, 'invalid_request', "'poll_token' is required.");
  }
  if (!code) return ok({ status: 'expired' } satisfies LinkPoll);
  const result = await broker(env, code).poll(await sha256Hex(pollToken));
  if (result.status !== 'approved') return ok({ status: result.status } satisfies LinkPoll);

  // Approved, and this poll won the one-time claim: mint now, store only the hash.
  const minted = await mintDeviceToken(result.userId, env.SESSION_SECRET ?? '');
  await userStore(env, result.userId).registerDevice({ deviceId: result.deviceId, label: result.deviceLabel, tokenHash: minted.hash, owner: result.owner, kind: result.kind, leftOut: result.leftOut });
  const out: LinkPoll = {
    status: 'approved', device_token: minted.token, device_id: result.deviceId, user_display: await userStore(env, result.userId).display(userDisplay(result.userId)), ...(result.sealedKey ? { sealed_key: result.sealedKey } : {}),
  };
  return ok(out);
}

function deviceUnauthorized(presented: boolean): Response {
  return json(
    { error: presented ? 'invalid_token' : 'unauthorized', message: 'A Bible CLI device token is required. Link this device again from the app.' },
    { status: 401, headers: { 'WWW-Authenticate': presented ? 'Bearer error="invalid_token"' : 'Bearer', 'Cache-Control': 'no-store' } },
  );
}

function toResponse<T>(r: DeviceResult<T>): Response {
  switch (r.kind) {
    case 'ok':
      return ok(r.body);
    case 'unauthorized':
      return deviceUnauthorized(true);
    case 'invalid':
      return err(400, 'invalid_request', r.message);
    case 'forbidden':
      return err(403, r.error ?? 'forbidden', r.message);
    case 'missing':
      return err(404, 'not_found', r.message);
  }
}

/** The device behind a code, for one of the account's own that may let it in. */
async function asking(env: Env, store: DurableObjectStub<UserStore>, hash: string, typed: unknown) {
  const allowed = (await store.ownerCheck(hash)) as unknown as DeviceResult<{ ok: true }>;
  if (allowed.kind !== 'ok') return { refused: toResponse(allowed) } as const;
  const code = normalizeLinkCode(typed);
  const link = code && (await broker(env, code).describe());
  if (!link) return { refused: err(404, 'not_found', 'That code has expired, or was never one of ours.') } as const;
  if (link.status !== 'pending') return { refused: err(409, 'already_decided', 'That code was already used.') } as const;
  return { code, link, refused: null } as const;
}

async function deviceCall(route: string, id: string, request: Request, env: Env, url: URL): Promise<Response> {
  const m = (request.headers.get('Authorization') ?? '').match(/^Bearer\s+(\S+)\s*$/i);
  if (!m) return deviceUnauthorized(false);
  const token = m[1]!;
  // Only device tokens: a PAT or OAuth access token is never accepted here.
  // MAC-checked routing hint: a forged hint is rejected before any DO is touched.
  const hint = await parseDeviceToken(token, env.SESSION_SECRET ?? '');
  if (!hint) return deviceUnauthorized(true);
  if (!(await allow(env.DEVICE_LIMITER, hint.userId))) return err(429, 'rate_limited', 'That’s a lot at once. Wait a minute and try again.');
  const hash = await hashDeviceToken(token);
  const store = userStore(env, hint.userId);
  // RPC stub typing can't narrow the DeviceResult union; it is plain JSON.
  const call = async <T>(p: Promise<unknown>) => toResponse((await p) as DeviceResult<T>);
  const number = (key: string, max: number) => Math.min(max, Math.max(0, Math.trunc(Number(url.searchParams.get(key)) || 0)));

  switch (route) {
    case 'GET status':
      return call(store.deviceStatus(hash, userDisplay(hint.userId), await wrapsWith(env)));
    case 'POST unlink':
      return call(store.unlinkDevice(hash));
    case 'GET agents':
      return call(store.connectedAgents(hash));
    case 'GET devices':
      return call(store.ownDevices(hash));
    case 'DELETE devices/:id':
      return call(store.removeDevice(hash, id));
    case 'DELETE sync':
      return call(store.clearSync(hash, url.searchParams.get('again') === '1'));
    case 'GET link': {
      const { link, refused } = await asking(env, store, hash, url.searchParams.get('code'));
      if (refused) return refused;
      return ok({ device_label: link.deviceLabel, kind: link.kind, public_key: link.publicKey } satisfies LinkRequest);
    }
    case 'GET logins':
      return call(store.logins(hash));
    case 'DELETE logins/:id':
      return toResponse(await removeLogin(env, hint.userId, hash, id));
    case 'GET shared-links':
      return call(store.sharedLinks(hash));
    case 'DELETE shared-links/:id':
      return toResponse(await stopLink(env, store, hash, hint.userId, id));
    case 'GET recovery':
      return call(store.getRecovery(hash));
    case 'DELETE recovery':
      return call(store.clearRecovery(hash));
    case 'GET study-key': {
      const r = (await store.keptKey(hash)) as unknown as DeviceResult<KeptKey>;
      if (r.kind !== 'ok') return toResponse(r);
      const key = await unwrapKey(env, hint.userId, r.body);
      return key ? ok({ key } satisfies StudyKey) : err(404, 'not_found', NO_KEY_HERE);
    }
    case 'DELETE study-key':
      return call(store.eraseKey(hash));
    case 'DELETE live':
      return call(store.clearLive(hash));
    case 'GET pending':
      return call(store.pendingItems(hash));
    case 'GET shares/:id':
      return call(store.shareStatus(hash, id));
    case 'GET feed':
      return call(store.feed(hash, { after: number('after', Number.MAX_SAFE_INTEGER), changesAfter: number('changes_after', Number.MAX_SAFE_INTEGER), syncAfter: url.searchParams.has('sync_after') ? number('sync_after', Number.MAX_SAFE_INTEGER) : null, waitMs: number('wait', 25) * 1000, open: url.searchParams.get('open') }));
    case 'DELETE agents/:id': {
      const r = (await store.revokeAgent(hash, id)) as unknown as DeviceResult<{ ok: true; hashes: string[] }>;
      if (r.kind !== 'ok') return toResponse(r);
      // the agent is already shut out by now; this clears what's left of its keys
      await Promise.all([endGrants(env, hint.userId, id), ...r.body.hashes.map((h) => env.OAUTH_KV.delete(patKvKey(h)))]);
      return ok({ ok: true });
    }
    case 'DELETE account': {
      return toResponse(await eraseAccount(env, hint.userId, { hash }));
    }
    case 'GET connect': {
      const allowed = (await store.ownerCheck(hash)) as unknown as DeviceResult<{ ok: true }>;
      if (allowed.kind !== 'ok') return toResponse(allowed);
      const code = normalizeLinkCode(url.searchParams.get('code'));
      const view = code && (await connectBroker(env, code).view());
      if (!view) return err(404, 'not_found', 'That code has expired, or was never one of ours. Start connecting again to get a new one.');
      return ok({
        code: displayLinkCode(code), status: view.status, client_name: view.clientName, client_domain: view.clientDomain, redirect_host: view.redirectHost,
        loopback: view.loopback, started_from: view.startedFrom, numbers: view.numbers, expires_at: view.expiresAt,
      } satisfies ConnectRequest);
    }
  }

  const parsed = await readJson(request, LONG.has(route) ? MAX_STUDY_BODY_BYTES : undefined);
  if (parsed instanceof Response) return parsed;
  const { body, size } = parsed;
  if (LONG.has(route) && size >= SMALL && !(await roomTodayFor(env, 'bytes', request, size))) return err(429, 'rate_limited', 'A lot has been sent from this connection today. The rest can go tomorrow.');
  switch (route) {
    case 'PUT reading-context':
      return call(store.putReadingContext(hash, body as never));
    case 'PUT settings':
      return call(store.putSettings(hash, validateSettings(body)));
    case 'PUT live': {
      const tokens = validateLive(body);
      if (!tokens) return err(400, 'invalid_request', "Body must have 'start_token' or 'update_token', in hex.");
      return call(store.putLive(hash, tokens));
    }
    case 'PUT recovery': {
      const b = body as { key_id?: unknown; box?: unknown } | undefined;
      if (typeof b?.key_id !== 'string' || !KEY_ID.test(b.key_id) || !isSealedKey(b.box)) return err(400, 'invalid_request', "Body must be {key_id, box}: the study key, locked with a recovery code.");
      return call(store.putRecovery(hash, { key_id: b.key_id, box: b.box }));
    }
    case 'PUT study-key': {
      const { key, by_itself } = validateStudyKey(body);
      const kept = await wrapKey(env, hint.userId, key);
      return kept ? call(store.keepKey(hash, kept, by_itself)) : err(503, 'not_ready', 'Bible CLI can’t keep the key just now.');
    }
    case 'POST agents': {
      const ask = validateAgentAsk(body);
      const pat = await mintPat();
      const r = (await store.addAgent(hash, { ...ask, hash: pat.hash, last4: pat.last4 })) as unknown as DeviceResult<{ agent: ConnectedAgent }>;
      if (r.kind !== 'ok') return toResponse(r);
      await env.OAUTH_KV.put(patKvKey(pat.hash), JSON.stringify({ userId: hint.userId }));
      return ok({ agent: r.body.agent, token: pat.token } satisfies AgentMade, 201);
    }
    case 'PATCH agents/:id':
      return call(store.patchAgent(hash, id, validateAgentPatch(body)));
    case 'POST shares':
      return call(store.createShare(hash, validateShare(body)));
    case 'POST study':
      return call(store.putStudy(hash, validateStudy(body)));
    case 'POST sync':
      return call(store.sync(hash, validateSync(body)));
    case 'POST shared-links':
      return toResponse(await shareLink(env, store, hash, hint.userId, validateSharedPush(body)));
    case 'PUT shared-links/:id':
      return toResponse(await renewLink(env, store, hash, hint.userId, id, validateSharedPush(body)));
    case 'POST items/:id': {
      const action = (body as { action?: unknown } | undefined)?.action;
      if (action !== 'approve' && action !== 'reject') return err(400, 'invalid_request', "'action' must be approve or reject.");
      return call(store.actOnItem(hash, id, action));
    }
    case 'POST opening': {
      const b = body as Partial<OpenAnswer> | undefined;
      if (typeof b?.id !== 'string' || !['itself', 'asked', 'tapped'].includes(b.how!)) return err(400, 'invalid_request', 'Body must be {id, how: "itself", "asked" or "tapped"}.');
      return call(store.answerOpening(hash, b.id, b.how!));
    }
    case 'POST connect': {
      const d = validateDecision(body);
      const allowed = (await store.ownerCheck(hash)) as unknown as DeviceResult<{ ok: true }>;
      if (allowed.kind !== 'ok') return toResponse(allowed);
      const code = normalizeLinkCode(d.code);
      const outcome = code
        ? await connectBroker(env, code).decide({
            grant: d.approve ? { userId: hint.userId, mode: d.mode, dataAccess: d.dataAccess } : null,
            number: d.number,
          })
        : 'expired';
      switch (outcome) {
        case 'ok':
          return ok({ ok: true });
        case 'expired':
          return err(404, 'not_found', 'That code has expired. Start connecting again to get a new one.');
        case 'already_decided':
          return err(409, 'already_decided', 'That request was already answered.');
        case 'number_needed':
          return err(400, 'number_needed', 'Pick the number shown on the page.');
        case 'wrong_number':
          return err(403, 'wrong_number', 'That wasn’t the number on the page, so nothing was connected. If you started this yourself, connect again.');
      }
      return err(500, 'unavailable', 'Try again.');
    }
    case 'POST link/approve': {
      const b = body as { code?: unknown; sealed_key?: unknown } | undefined;
      const sealed = b?.sealed_key ?? undefined;
      if (sealed !== undefined && !isSealedKey(sealed)) return err(400, 'invalid_request', "'sealed_key' isn't one.");
      const { code, link, refused } = await asking(env, store, hash, b?.code);
      if (refused) return refused;
      const outcome = await broker(env, code).decide(hint.userId, 'approve', true, sealed, !sealed || (await store.leftOut(hash)));
      return outcome === 'ok' ? ok({ ok: true, device_label: link.deviceLabel }) : err(409, 'already_decided', 'That code was already used.');
    }
    case 'PUT consent': {
      // The consent given or withdrawn in the app (GDPR Art. 9): agents' personal-data reads follow it.
      // Any device can WITHDRAW it. Only the account's own phone can give it; a device linked with a
      // code can't, since codes can be phished (user-store.ts setConsentFromDevice).
      const b = body as { granted?: unknown; text_version?: unknown; at?: unknown } | undefined;
      if (!b || typeof b.granted !== 'boolean' || typeof b.text_version !== 'string' || b.text_version.length > 40 || typeof b.at !== 'number') {
        return err(400, 'invalid_request', 'Body must be {granted: boolean, text_version: string (≤40), at: number}.');
      }
      return call(store.setConsentFromDevice(hash, b.granted, b.text_version));
    }
    case 'DELETE reading-context': {
      // optional {seq} so a delayed older PUT can't turn sharing back on
      const seqRaw = (body as { seq?: unknown } | undefined)?.seq;
      if (seqRaw !== undefined && !(typeof seqRaw === 'number' && Number.isSafeInteger(seqRaw) && seqRaw > 0)) {
        return err(400, 'invalid_request', "'seq' must be a positive integer when present.");
      }
      return call(store.clearReadingContext(hash, (seqRaw as number | undefined) ?? null));
    }
  }
  return err(404, 'not_found', 'No such endpoint.');
}

// ----------------------------------------------------------------- /link

const csrfFor = (env: Env, session: Session, code: string) => hmac(env.SESSION_SECRET!, `link-csrf:${session.id}:${code}`);

const expiredPage = () =>
  htmlResponse(linkResultPage('This code has expired', "That link code isn't valid any more. Codes last 10 minutes and work once.", { retry: true }), {
    status: 404,
  });

export async function handleLinkGet(request: Request, env: Env, url: URL): Promise<Response> {
  if (!env.DEMO_PASSWORD) {
    // Outside local testing, a device that already has the account lets a new one in. The code isn't
    // repeated here: whoever approves it has to read it off the new device's own screen.
    const asked = normalizeLinkCode(url.searchParams.get('code'));
    return htmlResponse(
      openInAppPage({
        title: 'Add this device to Bible CLI',
        body: 'Open the app on a phone that already has your study, and it asks whether to let the new one in. Only go on if the new one is yours and in front of you.',
        href: buttonFor(url, `${APP_SCHEME}://${asked ? `add-device?code=${displayLinkCode(asked)}` : 'devices'}`, request.headers.get('User-Agent')),
      }),
    );
  }
  const notReady = configured(env);
  if (notReady) return notReady;
  const rawCode = url.searchParams.get('code');
  if (rawCode === null || !rawCode.trim()) return htmlResponse(linkCodeEntryPage());
  const code = normalizeLinkCode(rawCode);
  if (!code) {
    return htmlResponse(linkCodeEntryPage({ error: "That doesn't look like a link code. It's 8 letters and numbers, like K7QF-2M9X.", value: rawCode.slice(0, 9) }), { status: 400 });
  }
  const link = await broker(env, code).describe();
  if (!link) return expiredPage();
  if (link.status !== 'pending') {
    return htmlResponse(linkResultPage('This code was already used', 'This device link was already approved or cancelled.', { retry: true }), { status: 409 });
  }
  const session = await readSession(request, env);
  if (!session) return htmlResponse(signInPage({ clientName: 'this device', continueQuery: '', linkCode: displayLinkCode(code) }));
  return htmlResponse(
    linkApprovalPage({
      code: displayLinkCode(code),
      deviceLabel: link.deviceLabel,
      userName: userDisplay(session.userId),
      csrf: await csrfFor(env, session, code),
      minutesLeft: Math.max(1, Math.ceil((link.expiresAt - Date.now()) / 60_000)),
    }),
  );
}

export async function handleLinkPost(request: Request, env: Env): Promise<Response> {
  const notReady = configured(env);
  if (notReady) return notReady;
  const session = await readSession(request, env);
  if (!session) {
    return htmlResponse(linkResultPage('Your sign-in expired', 'Open the link from the app again and sign in.', { retry: true }), { status: 401 });
  }
  const form = await request.formData();
  const code = normalizeLinkCode(String(form.get('code') ?? ''));
  const csrf = String(form.get('csrf') ?? '');
  if (!code || !csrf || !(await safeEqual(csrf, await csrfFor(env, session, code)))) {
    return htmlResponse(linkResultPage("This request couldn't be verified", 'Reload the link page from the app and try again.', { retry: true }), { status: 403 });
  }
  const approve = form.get('decision') === 'approve';
  const outcome = await broker(env, code).decide(session.userId, approve ? 'approve' : 'deny');
  if (outcome === 'expired') return expiredPage();
  if (outcome === 'already_decided') {
    return htmlResponse(linkResultPage('This code was already used', 'This device link was already approved or cancelled.', { retry: true }), { status: 409 });
  }
  // Account-wide consent (GDPR Art. 9) is only GRANTED here, by the signed-in
  // user ticking an unticked box — never by a device token (codes can be phished).
  if (approve && form.get('allow_personal_data') === '1') await userStore(env, session.userId).setConsent(true, `link_page:${CONSENT_TEXT_VERSION}`);
  return approve
    ? htmlResponse(linkResultPage('Device linked', 'Return to the Bible CLI app; it will finish linking in a few seconds. You can close this page.'))
    : htmlResponse(linkResultPage('Not linked', "The device wasn't linked. You can close this page."));
}
