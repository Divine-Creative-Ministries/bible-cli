/** Deleting an account: everything of it, everywhere it is. */
import type { Env } from './env.ts';
import { accountStore, endLogins } from './login.ts';
import { endGrants } from './oauth.ts';
import { patKvKey } from './pat.ts';
import { stopAll } from './shared-links.ts';
import type { DeviceResult } from './user-store.ts';

/**
 * Its logins go first. If something breaks after that, the devices still open
 * the account and it can be deleted again; the other way round, a login would be
 * left opening an account that's gone. What it shared goes before the list of it
 * does, for the same reason.
 */
export async function eraseAccount(env: Env, userId: string, by: { hash: string } | { loginId: string }): Promise<DeviceResult<{ ok: true }>> {
  const store = accountStore(env, userId);
  const r = (await store.toErase(by)) as unknown as DeviceResult<{ logins: string[]; shared: string[] }>;
  if (r.kind !== 'ok') return r;
  await endLogins(env, userId, r.body.logins);
  await stopAll(env, userId, r.body.shared);
  const { hashes, shared } = await store.erase();
  // the second time for one that another device shared in between
  await Promise.all([stopAll(env, userId, shared), endGrants(env, userId, 'all'), ...hashes.map((h) => env.OAUTH_KV.delete(patKvKey(h)))]);
  return { kind: 'ok', body: { ok: true } };
}
