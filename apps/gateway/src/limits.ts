/**
 * What one day may cost us. The limits per minute (wrangler.jsonc) stop a
 * burst, and each Cloudflare location counts those by itself. They don't stop
 * someone patient: ten codes a minute, all day, is fourteen thousand emails.
 * So whatever costs money or room is also counted for a whole day, in one place.
 *
 * They're set for a full church on one Wi-Fi, or a phone company that puts
 * thousands of people behind one address, and nobody using the app should ever
 * meet one. What a person may do with their own account is counted in the
 * account itself (sync.ts, find.ts, user-store.ts).
 *
 * A connection is only known here by a keyed hash, a different one for each
 * thing that's counted, and the count is gone a day after it started (meter.ts).
 */
import { cameFrom, keyed, type Env } from './env.ts';

/** `each`: from one connection. `all`: from everyone together, so that many connections at once can't either. */
export const A_DAY = {
  /** codes emailed. They cost money, and too many to strangers gets the address marked as spam */
  codes: { each: 200, all: 5_000 },
  /** accounts opened without a login. An empty one takes some room, and nobody has to say who they are */
  accounts: { each: 200, all: 20_000 },
  /** AI apps that register to connect. ChatGPT does it from a handful of addresses, for everyone */
  apps: { each: 5_000, all: 100_000 },
  /** bytes of study sent to be kept: 500 people's first day on one connection. Not counted for everyone, or a good day would stop it */
  bytes: { each: 5_000_000_000, all: null },
} as const;
export type Counted = keyof typeof A_DAY;

/** Smaller than this isn't counted: it's most of what devices send, and it could never fill anything. */
export const SMALL = 1024;

const DAY = 86_400_000;
export interface Count {
  n: number;
  /** a day after the first one */
  until: number;
}
/** The count with this on it, or null when it doesn't fit any more. */
export function add(was: Count | null, n: number, most: number, now: number): Count | null {
  const c = was && was.until > now ? was : { n: 0, until: now + DAY };
  return c.n + n > most ? null : { n: c.n + n, until: c.until };
}

/** DAY_LIMITS makes them all larger or smaller, and "0" takes them away. */
function times(env: Pick<Env, 'DAY_LIMITS'>): number {
  const x = Number(env.DAY_LIMITS ?? 1);
  return Number.isFinite(x) && x >= 0 ? x : 1;
}

/**
 * Is there room for this today? It's counted when there is. What's refused for
 * one connection never counts for everyone, or one could use up the day for all.
 * `from`: whose connection it is (env.ts, `cameFrom`).
 */
export async function roomToday(env: Env, what: Counted, from: string, n = 1): Promise<boolean> {
  const by = times(env);
  if (!env.METER || !by) return true;
  const meter = env.METER;
  const fits = async (name: string, most: number): Promise<boolean> => {
    try {
      return await meter.get(meter.idFromName(name)).take(n, Math.ceil(most * by));
    } catch (e) {
      // swamped is what it's there for. Anything else wrong with it mustn't keep people out
      if ((e as { overloaded?: boolean }).overloaded) return false;
      console.error('a day’s count couldn’t be kept', what, e instanceof Error ? e.name : '');
      return true;
    }
  };
  const { each, all } = A_DAY[what];
  if (!(await fits(await keyed(env, `today:${what}:${from}`), each))) return false;
  if (all === null || (await fits(`everyone:${what}`, all))) return true;
  console.error('today’s limit for everyone has been reached', what);
  return false;
}
export const roomTodayFor = (env: Env, what: Counted, request: Request, n?: number): Promise<boolean> => roomToday(env, what, cameFrom(request), n);
