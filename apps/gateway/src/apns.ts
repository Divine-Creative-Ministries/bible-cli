/**
 * Pushes to a live card on an iPhone, through Apple (APNs). Off until the key
 * is set: APNS_KEY (the text of the .p8 file), APNS_KEY_ID and APNS_TEAM_ID.
 *
 * https://developer.apple.com/documentation/activitykit/starting-and-updating-live-activities-with-activitykit-push-notifications
 */
import type { Env } from './env.ts';
import { base64url } from './util.ts';

const APPLE = 'https://api.push.apple.com';
const APPLE_SANDBOX = 'https://api.sandbox.push.apple.com';
const BUNDLE_ID = 'org.biblecli.app';

/** Apple turns away a key token older than an hour, and one that changes more than every 20 minutes. */
const TOKEN_MS = 45 * 60_000;
const TOKEN_KEY = 'apns:token';

export const pushReady = (env: Env): boolean => !!(env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID);

/** The signed token that says who's asking: ES256 over {iss, iat}. */
export async function signToken(env: Pick<Env, 'APNS_KEY' | 'APNS_KEY_ID' | 'APNS_TEAM_ID'>, now: number): Promise<string> {
  const pem = env.APNS_KEY!.replace(/-----[A-Z ]+-----|\\n|\s/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = (o: object) => base64url(new TextEncoder().encode(JSON.stringify(o)));
  const body = `${part({ alg: 'ES256', kid: env.APNS_KEY_ID })}.${part({ iss: env.APNS_TEAM_ID, iat: Math.floor(now / 1000) })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body));
  return `${body}.${base64url(new Uint8Array(signature))}`;
}

/** One token for every account's pushes, kept in KV so they don't each make their own. */
async function token(env: Env, now: number): Promise<string> {
  const id = `${env.APNS_TEAM_ID}.${env.APNS_KEY_ID}`;
  const kept = await env.OAUTH_KV.get<{ id: string; token: string; at: number }>(TOKEN_KEY, 'json');
  if (kept && kept.id === id && now - kept.at < TOKEN_MS) return kept.token;
  const made = await signToken(env, now);
  await env.OAUTH_KV.put(TOKEN_KEY, JSON.stringify({ id, token: made, at: now }), { expirationTtl: TOKEN_MS / 1000 });
  return made;
}

export interface Push {
  to: string;
  /** the phone runs a test build, which has its own server at Apple */
  sandbox: boolean;
  /** 10 goes now. 5 can wait for a good moment, and doesn't use up the phone's allowance. */
  priority: 5 | 10;
  body: object;
}
export type Pushed =
  /** `sandbox`: which of Apple's servers knew the phone */
  | { ok: true; sandbox: boolean }
  /** `gone`: Apple says this address will never work again */
  | { ok: false; gone: boolean; reason: string };

/** What Apple says about an address that's no good, rather than about us or the moment. */
const GONE = new Set(['BadDeviceToken', 'Unregistered', 'ExpiredToken', 'DeviceTokenNotForTopic']);

export async function push(env: Env, p: Push, now: number): Promise<Pushed> {
  const send = async (sandbox: boolean): Promise<Pushed> => {
    try {
      const res = await fetch(`${env.APNS_HOST ?? (sandbox ? APPLE_SANDBOX : APPLE)}/3/device/${p.to}`, {
        method: 'POST',
        headers: {
          authorization: `bearer ${await token(env, now)}`,
          'apns-push-type': 'liveactivity',
          'apns-topic': `${BUNDLE_ID}.push-type.liveactivity`,
          'apns-priority': String(p.priority),
          // a card is about right now: a phone that's off doesn't need it later
          'apns-expiration': String(Math.floor(now / 1000) + 300),
        },
        body: JSON.stringify(p.body),
      });
      const said = await res.text();
      if (res.ok) return { ok: true, sandbox };
      let reason = `HTTP ${res.status}`;
      try {
        reason = (JSON.parse(said) as { reason?: string }).reason ?? reason;
      } catch {
        /* no reason given */
      }
      return { ok: false, gone: res.status === 410 || GONE.has(reason), reason };
    } catch (e) {
      return { ok: false, gone: false, reason: e instanceof Error ? e.message : 'network' };
    }
  };
  const first = await send(p.sandbox);
  // a test build's address means nothing to the everyday server, and the other way around
  if (first.ok || first.reason !== 'BadDeviceToken') return first;
  const second = await send(!p.sandbox);
  return second.ok ? second : first;
}
