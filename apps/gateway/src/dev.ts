/**
 * DEV-ONLY routes (M0). Enabled only when the DEV_ADMIN_SECRET secret is set
 * (404 otherwise) and guarded by `Authorization: Bearer <DEV_ADMIN_SECRET>`.
 * In the product, tokens are created in the app (Agents → Create token); this
 * path exists so the prototype can be exercised without the app.
 *
 * Every route acts on the demo user unless it gets a `user_id` (JSON body, or
 * `?user_id=` on GET/DELETE), so isolation between users can be tested.
 */
import { CONSENT_TEXT_VERSION } from '@bible-cli/study/consent';
import type { AgentMode } from '@bible-cli/api-schema';
import { DeviceInputError, mintDeviceToken, normalizeLinkCode, USER_ID_RE, validateDeviceId, validateDeviceLabel } from './device.ts';
import { DEMO_USER_ID, type Env, userDisplay } from './env.ts';
import { mintPat, patKvKey, PAT_EXPIRY_DAYS } from './pat.ts';
import { isValidTimeZone, json, safeEqual } from './util.ts';
import { validateQuestionWrite, ValidationError } from './validate.ts';

const MODES: readonly AgentMode[] = ['full', 'approval', 'read_only'];

export async function handleDev(request: Request, env: Env, url: URL): Promise<Response> {
  if (!env.DEV_ADMIN_SECRET) return new Response('Not found', { status: 404 });
  const auth = request.headers.get('Authorization') ?? '';
  const presented = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!presented || !(await safeEqual(presented, env.DEV_ADMIN_SECRET))) {
    return json({ error: 'unauthorized' }, { status: 401 });
  }
  const path = url.pathname;
  // POST bodies are read once here; user_id picks the user (default: the demo account).
  const body =
    request.method === 'POST' ? ((await request.json().catch(() => null)) as Record<string, unknown> | null) : null;
  const userIdRaw = body?.user_id ?? url.searchParams.get('user_id') ?? DEMO_USER_ID;
  if (typeof userIdRaw !== 'string' || !USER_ID_RE.test(userIdRaw)) {
    return json({ error: "'user_id' must be 1-64 characters of A-Z, a-z, 0-9, '_' or '-'" }, { status: 400 });
  }
  const userId = userIdRaw;
  const store = env.USER_STORE.get(env.USER_STORE.idFromName(userId));

  if (path === '/dev/tokens' && request.method === 'POST') {
    if (!body) return json({ error: 'body must be JSON' }, { status: 400 });
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : null;
    if (!name) return json({ error: "'name' is required" }, { status: 400 });
    const mode = (body.mode ?? 'full') as AgentMode;
    if (!MODES.includes(mode)) return json({ error: `'mode' must be one of ${MODES.join(', ')}` }, { status: 400 });

    let expiresAt: number | null = null;
    if (body.expires_days !== undefined && body.expires_days !== null) {
      if (!(PAT_EXPIRY_DAYS as readonly unknown[]).includes(body.expires_days)) {
        return json({ error: `'expires_days' must be null (never) or one of ${PAT_EXPIRY_DAYS.join(', ')}` }, { status: 400 });
      }
      expiresAt = Date.now() + (body.expires_days as number) * 86_400_000;
    }
    // Test hook (dev only): short expiry to exercise the expired-token 401.
    if (typeof body.expires_in_seconds === 'number' && body.expires_in_seconds > 0) {
      expiresAt = Date.now() + body.expires_in_seconds * 1000;
    }
    // Test hook (dev only): override the 100/day limit; null turns it off.
    let dailyLimit: number | null | undefined;
    if (body.daily_limit === null) dailyLimit = null;
    else if (typeof body.daily_limit === 'number' && Number.isInteger(body.daily_limit) && body.daily_limit >= 0) dailyLimit = body.daily_limit;

    const pat = await mintPat();
    const { agentId, createdAt } = await store.createTokenAgent({
      name, mode, hash: pat.hash, last4: pat.last4, expiresAt, dailyLimit,
    });
    await env.OAUTH_KV.put(patKvKey(pat.hash), JSON.stringify({ userId }));
    return json(
      {
        token: pat.token, // shown once; only its hash is stored
        agent_id: agentId,
        user_id: userId,
        name,
        mode,
        last4: pat.last4,
        daily_limit: dailyLimit === undefined ? 100 : dailyLimit,
        created_at: new Date(createdAt).toISOString(),
        expires_at: expiresAt === null ? null : new Date(expiresAt).toISOString(),
      },
      { status: 201 },
    );
  }

  const del = path.match(/^\/dev\/tokens\/([^/]+)$/);
  if (del && request.method === 'DELETE') {
    const key = decodeURIComponent(del[1]!);
    const out = await store.revokeToken(key);
    if (out.ambiguous) return json({ error: `More than one token ends in '${key}'; revoke by agent id.` }, { status: 409 });
    if (out.revoked.length === 0) return json({ error: 'no active token matches' }, { status: 404 });
    await Promise.all(out.hashes.map((h) => env.OAUTH_KV.delete(patKvKey(h))));
    return json({ revoked: out.revoked });
  }

  // Skips the browser half of device linking: mints a device token directly.
  if (path === '/dev/devices' && request.method === 'POST') {
    if (!body) return json({ error: 'body must be JSON' }, { status: 400 });
    try {
      const deviceId = validateDeviceId(body.device_id);
      const label = validateDeviceLabel(body.device_label);
      const minted = await mintDeviceToken(userId, env.SESSION_SECRET ?? '');
      await store.registerDevice({ deviceId, label, tokenHash: minted.hash });
      return json({ device_token: minted.token, device_id: deviceId, device_label: label, user_id: userId, user_display: userDisplay(userId) }, { status: 201 });
    } catch (err) {
      if (err instanceof DeviceInputError) return json({ error: err.message }, { status: 400 });
      throw err;
    }
  }

  if (path === '/dev/devices' && request.method === 'DELETE') {
    return json({ unlinked: await store.devUnlinkAllDevices() });
  }

  // Test hook: expire a pending link code now.
  if (path === '/dev/link/expire' && request.method === 'POST') {
    const code = normalizeLinkCode(body?.code);
    if (!code) return json({ error: "'code' must be a link code" }, { status: 400 });
    const found = await env.LINK_BROKER.get(env.LINK_BROKER.idFromName(code)).devExpire();
    return found ? json({ expired: true }) : json({ error: 'no such code' }, { status: 404 });
  }

  // Stand-in for the app's per-agent data-access toggles.
  const da = path.match(/^\/dev\/agents\/([^/]+)\/data-access$/);
  if (da && request.method === 'POST') {
    if (!body) return json({ error: 'body must be JSON' }, { status: 400 });
    const { user_id: _ignored, ...patch } = body;
    const next = await store.devSetDataAccess(decodeURIComponent(da[1]!), patch as Record<string, boolean>);
    return next ? json({ data_access: next }) : json({ error: 'no active agent with that id' }, { status: 404 });
  }

  if (path === '/dev/consent' && request.method === 'POST') {
    if (typeof body?.granted !== 'boolean') return json({ error: "'granted' must be a boolean" }, { status: 400 });
    return json(await store.setConsent(body.granted, `dev:${CONSENT_TEXT_VERSION}`));
  }

  if (path === '/dev/settings' && request.method === 'POST') {
    if (typeof body?.keep_reports === 'boolean') {
      await store.setKeepReports(body.keep_reports);
      return json({ keep_reports: body.keep_reports });
    }
    if (typeof body?.tz !== 'string' || !isValidTimeZone(body.tz)) return json({ error: "'tz' must be an IANA time zone" }, { status: 400 });
    await store.setTimeZone(body.tz);
    return json({ tz: body.tz });
  }

  // Stand-in for a user-authored question arriving via app sync (M2).
  if (path === '/dev/questions' && request.method === 'POST') {
    if (!body) return json({ error: 'body must be JSON' }, { status: 400 });
    const status = body.status ?? 'inbox';
    // 'answered' needs an answer; seed it open and answer it with answer_question.
    if (status !== 'inbox' && status !== 'researching') {
      return json({ error: "'status' must be inbox or researching" }, { status: 400 });
    }
    try {
      const v = validateQuestionWrite('create_question', { text: body.text, refs: body.refs });
      if (v.tool !== 'create_question') throw new Error('unreachable');
      const question = await store.devInsertUserQuestion({ text: v.text, anchors: v.anchors, refs: v.refs, status });
      return json({ question }, { status: 201 });
    } catch (err) {
      if (err instanceof ValidationError) return json({ error: err.message }, { status: 400 });
      throw err;
    }
  }

  if (path === '/dev/agents' && request.method === 'GET') {
    return json({ agents: await store.listAgents(), consent: await store.isConsentGranted(), activity: await store.recentActivity(50) });
  }

  return json({ error: 'not found' }, { status: 404 });
}
