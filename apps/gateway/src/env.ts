import type { ConnectBroker } from './connect-broker.ts';
import type { LinkBroker } from './link-broker.ts';
import type { LoginBook } from './login-book.ts';
import type { LoginTry } from './login-try.ts';
import type { Meter } from './meter.ts';
import type { SharedPage } from './shared-links.ts';
import type { UserStore } from './user-store.ts';
import { hmac } from './util.ts';

interface Limiter {
  limit(opts: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  /** OAuth provider storage (grants, tokens, clients — hashed) + `pat:<sha256>` → user id index. */
  OAUTH_KV: KVNamespace;
  /** One SQLite-backed Durable Object per user: agents, token hashes, consent, saved items, activity. */
  USER_STORE: DurableObjectNamespace<UserStore>;
  /** One Durable Object per pending device link (idFromName(code)): strongly consistent across locations. */
  LINK_BROKER: DurableObjectNamespace<LinkBroker>;
  /** One Durable Object per agent waiting for a phone to approve it (idFromName(code)). */
  CONNECT_BROKER: DurableObjectNamespace<ConnectBroker>;
  /** One Durable Object per login (idFromName(a keyed hash of who it is)): which account it opens. */
  LOGIN_BOOK: DurableObjectNamespace<LoginBook>;
  /** One Durable Object per try at logging in (idFromName(a random id)). */
  LOGIN_TRY: DurableObjectNamespace<LoginTry>;
  /** One Durable Object per link someone has shared (idFromName(its id)): a copy only the link can open. */
  SHARED_PAGE: DurableObjectNamespace<SharedPage>;
  /** One Durable Object per thing counted for a day (limits.ts). Without it, only the limits per minute hold. */
  METER?: DurableObjectNamespace<Meter>;
  /** The limits for a day, times this. "0" takes them away, if they ever turn out to be in someone's way. */
  DAY_LIMITS?: string;

  /** What's in public/: the Bible dictionary and the study notes are read from here (library.ts). Without it, nobody gets a paragraph about them. */
  ASSETS?: { fetch(url: string): Promise<Response> };
  /** Cloudflare's models, for finding things in a study by what they mean (find.ts). Without it, searches go by words only. */
  AI?: { run(model: string, input: Record<string, unknown>): Promise<unknown> };

  /** Canonical origin, e.g. https://my.biblecli.org (http://localhost:8787 in dev). */
  PUBLIC_ORIGIN: string;
  /** The web app's own address (apps/web), and the only site that may call /app/v1 from a page. Without it, none may. */
  WEB_ORIGIN?: string;
  /** Public Scripture MCP server whose tools are forwarded. */
  UPSTREAM_MCP_URL: string;

  // ---- logins (login.ts). A way that isn't set up isn't offered. ----
  /** Sends the emailed code. EMAIL_ON is "1" once the domain may send. */
  EMAIL?: { send(mail: { from: { email: string; name: string }; to: string; subject: string; text: string; html: string }): Promise<unknown> };
  EMAIL_ON?: string;
  /** The site passkeys belong to: biblecli.org. It can't change without losing every one made before. */
  PASSKEY_SITE?: string;
  /** Google's name for us, and its secret. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Sign in with Apple: the text of the .p8 key, its id, and the team's id. */
  APPLE_LOGIN_KEY?: string;
  APPLE_LOGIN_KEY_ID?: string;
  APPLE_TEAM_ID?: string;
  /** The one address with a password (20+ characters, random), for the people who review the app. */
  REVIEWER_EMAIL?: string;
  REVIEWER_PASSWORD?: string;
  /** Local testing only: where the recordings are, when it isn't audio.biblecli.org. */
  AUDIO_ORIGIN?: string;
  /** Local testing only: stands in for Apple, Google and the post. */
  LOGIN_HOST?: string;

  // ---- secrets (wrangler secret put / .dev.vars) ----
  /** Sent as X-Bible-Gateway on forwarded calls so upstream can rate-limit the gateway separately. */
  GATEWAY_UPSTREAM_SECRET?: string;
  /** Local testing only: turns on a password sign-in to one demo account. Leave unset in production, where phones approve. */
  DEMO_PASSWORD?: string;
  /** HMAC key (32+ chars) for device tokens and the demo sign-in cookie. */
  SESSION_SECRET?: string;
  /** Wraps the copies of study keys that make logging in all it takes (study-key.ts), 32+ chars. Without it none are kept. Changing it makes every copy useless, and devices send theirs again. */
  STUDY_KEY_SECRET?: string;
  /** Enables /dev/* routes (token minting etc.). Leave unset in production. */
  DEV_ADMIN_SECRET?: string;
  /** Apple push, for live cards on iPhones: the text of the .p8 key, its id, and the team's id. Without all three there are no cards. */
  APNS_KEY?: string;
  APNS_KEY_ID?: string;
  APNS_TEAM_ID?: string;
  /** Local testing only: stands in for Apple's servers. */
  APNS_HOST?: string;
  /** Workers Rate Limiting bindings (optional: absent → no limiting, e.g. older local setups). By connection: */
  LINK_LIMITER?: Limiter;
  SIGNIN_LIMITER?: Limiter;
  ACCOUNT_LIMITER?: Limiter;
  LOGIN_LIMITER?: Limiter;
  PAGE_LIMITER?: Limiter;
  /** and by account: everything its devices ask, and everything its agents do */
  DEVICE_LIMITER?: Limiter;
  AGENT_LIMITER?: Limiter;
}

/** The local testing account (DEMO_PASSWORD). */
export const DEMO_USER_ID = 'usr_demo';
export const DEMO_USER_NAME = 'Demo account';

/** A name for an account nobody has given a login: "Private account ·7F3K" tells two of them apart and says nothing about anyone. */
export const userDisplay = (userId: string): string =>
  userId === DEMO_USER_ID ? DEMO_USER_NAME : /^usr_[0-9A-HJKMNP-TV-Z]{26}$/.test(userId) ? `Private account ·${userId.slice(-4)}` : `Dev user ${userId}`;

export const resourceUrl = (env: Env): string => `${origin(env)}/mcp`;
export const origin = (env: Env): string => env.PUBLIC_ORIGIN.replace(/\/+$/, '');

/** Whose connection it is. One home or phone gets a whole /64 of IPv6 addresses, so those count as one. */
export function network(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.toLowerCase().split('::');
  const a = head ? head.split(':') : [];
  const b = tail ? tail.split(':') : [];
  const all = tail === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}

export const cameFrom = (request: Request): string => network(request.headers.get('CF-Connecting-IP') ?? 'local');

/** A name that says nothing about what it's made from, and that nobody without our secret can work out. */
export async function keyed(env: Env, what: string): Promise<string> {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET missing');
  return hmac(env.SESSION_SECRET, what);
}

/** So many a minute; true = allowed. `who`: an account's id, or the request, for the connection it came from. */
export async function allow(limiter: Limiter | undefined, who: Request | string): Promise<boolean> {
  if (!limiter) return true;
  const { success } = await limiter.limit({ key: typeof who === 'string' ? who : cameFrom(who) });
  return success;
}
