/**
 * Being signed in on our own pages, for half an hour: a signed cookie that says
 * which account, and by which login. Removing that login ends it at once. The
 * demo account's (local testing) goes by the test password instead.
 */
import { DEMO_USER_ID, origin, type Env } from './env.ts';
import { accountStore } from './login.ts';
import { hmac, safeEqual } from './util.ts';

const COOKIE = 'bcli_session';
const TTL_S = 30 * 60;
/** Only the pages that need it get it. */
const PATHS = ['/authorize', '/link', '/account'] as const;
export const DEMO_LOGIN = 'demo';

const cookies = (env: Env, value: string, maxAge: number) =>
  PATHS.map((path) => `${COOKIE}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${origin(env).startsWith('https:') ? '; Secure' : ''}`);

export async function sessionCookies(env: Env, userId: string, loginId: string): Promise<string[]> {
  const id = `${userId}.${loginId}.${Math.floor(Date.now() / 1000) + TTL_S}`;
  return cookies(env, `${id}.${await hmac(env.SESSION_SECRET!, `session:${id}`)}`, TTL_S);
}
export const noSession = (env: Env): string[] => cookies(env, '', 0);

export interface Session {
  userId: string;
  loginId: string;
  /** ties a page's CSRF token to this session */
  id: string;
}

export function readCookie(request: Request, name: string): string | null {
  return (request.headers.get('Cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) || null;
}

export async function readSession(request: Request, env: Env): Promise<Session | null> {
  const [userId, loginId, exp, sig] = readCookie(request, COOKIE)?.split('.') ?? [];
  if (!env.SESSION_SECRET || !userId || !loginId || !exp || !sig || !(Number(exp) > Date.now() / 1000)) return null;
  const id = `${userId}.${loginId}.${exp}`;
  if (!(await safeEqual(sig, await hmac(env.SESSION_SECRET, `session:${id}`)))) return null;
  const good = loginId === DEMO_LOGIN ? !!env.DEMO_PASSWORD && userId === DEMO_USER_ID : await accountStore(env, userId).hasLogin(loginId);
  return good ? { userId, loginId, id } : null;
}
