/**
 * Links someone has shared: a copy of a note, a report, a plan or a question,
 * locked on their device with a key that's only in the link. What's kept here
 * is the locked box, for whoever has the link, and nobody here can open it.
 *
 *   GET /shared-links/:id        anyone with the link           → SharedBox
 *   /app/v1/shared-links[/:id]   the devices of whoever made it (app-api.ts)
 *
 * One Durable Object per link, so stopping one is at once and everywhere. The
 * list of them is in the account (shared-list.ts), and goes with it.
 */
import { DurableObject } from 'cloudflare:workers';
import { SHARED_ID, type SharedBox } from '@bible-cli/api-schema';
import { allow, type Env } from './env.ts';
import type { CleanPush } from './shared-list.ts';
import type { DeviceResult, UserStore } from './user-store.ts';
import { base64url, json } from './util.ts';

interface Page {
  /** the account it belongs to */
  owner: string;
  box: string;
  at: number;
}
const PAGE = 'page';

export class SharedPage extends DurableObject<Env> {
  async write(owner: string, box: string): Promise<void> {
    await this.ctx.storage.put(PAGE, { owner, box, at: Date.now() } satisfies Page);
  }
  async read(): Promise<SharedBox | null> {
    const p = await this.ctx.storage.get<Page>(PAGE);
    return p ? { box: p.box, at: p.at } : null;
  }
  async remove(owner: string): Promise<void> {
    const p = await this.ctx.storage.get<Page>(PAGE);
    if (p?.owner === owner) await this.ctx.storage.deleteAll();
  }
}

const page = (env: Env, id: string): DurableObjectStub<SharedPage> => env.SHARED_PAGE.get(env.SHARED_PAGE.idFromName(id));
type Account = DurableObjectStub<UserStore>;

/** Another device may have stopped it, or deleted the account, while the copy was on its way. Then that wins, and it comes down again. */
async function putUp(env: Env, store: Account, hash: string, userId: string, id: string, box: string): Promise<DeviceResult<{ id: string }>> {
  await page(env, id).write(userId, box);
  const still = (await store.ownsSharedLink(hash, id)) as unknown as DeviceResult<{ ok: true }>;
  if (still.kind === 'ok') return { kind: 'ok', body: { id } };
  await page(env, id).remove(userId);
  return still;
}

/**
 * It's on the account's list before it's up, and off the list after it's down.
 * So if something breaks in between, there's never a page up that its owner
 * can't see and stop.
 */
export async function shareLink(env: Env, store: Account, hash: string, userId: string, push: CleanPush): Promise<DeviceResult<{ id: string }>> {
  const id = base64url(crypto.getRandomValues(new Uint8Array(16)));
  const r = (await store.addSharedLink(hash, id, push.box.length, push.label)) as unknown as DeviceResult<{ ok: true }>;
  return r.kind === 'ok' ? putUp(env, store, hash, userId, id, push.box) : r;
}
export async function renewLink(env: Env, store: Account, hash: string, userId: string, id: string, push: CleanPush): Promise<DeviceResult<{ id: string }>> {
  const r = (await store.renewSharedLink(hash, id, push.box.length, push.label)) as unknown as DeviceResult<{ ok: true }>;
  return r.kind === 'ok' ? putUp(env, store, hash, userId, id, push.box) : r;
}
export async function stopLink(env: Env, store: Account, hash: string, userId: string, id: string): Promise<DeviceResult<{ ok: true }>> {
  const r = (await store.ownsSharedLink(hash, id)) as unknown as DeviceResult<{ ok: true }>;
  if (r.kind !== 'ok') return r;
  await page(env, id).remove(userId);
  const gone = (await store.dropSharedLink(hash, id)) as unknown as DeviceResult<{ ok: true }>;
  // a new copy may have gone up while it was still on the list (putUp)
  await page(env, id).remove(userId);
  return gone;
}
/** The account is going, and so is everything it shared. */
export const stopAll = (env: Env, userId: string, ids: string[]): Promise<unknown> => Promise.all(ids.map((id) => page(env, id).remove(userId)));

/** Set by hand when a page has been reported and shouldn't be up (README, "Taking down a shared page"). It works without anyone here being able to read it. */
const takenDown = (id: string) => `taken-down:${id}`;

const HEADERS = { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'X-Robots-Tag': 'noindex' };

/** What the website and the app open, each on the device it's being read on. */
export async function handleSharedLink(request: Request, env: Env, id: string): Promise<Response> {
  const no = (status: number, error: string, message: string) => json({ error, message }, { status, headers: HEADERS });
  if (request.method !== 'GET') return no(405, 'method_not_allowed', 'This only answers GET.');
  if (!(await allow(env.PAGE_LIMITER, request))) return no(429, 'rate_limited', 'Too many tries. Wait a minute and try again.');
  const up = SHARED_ID.test(id) && !(await env.OAUTH_KV.get(takenDown(id))) ? await page(env, id).read() : null;
  return up ? json(up, { headers: HEADERS }) : no(404, 'not_found', 'This isn’t shared any more, or the link has a mistake in it.');
}
