/**
 * Telling what somebody wrote or did themselves, on a page in a chat, from what
 * the agent did. Both reach us through the agent's own tools. So a page comes
 * with a key, in the part of a result a chat hands to the page and not to the
 * model, and the page sends it along with what's done on it. All it decides is
 * whose name goes on it. What this agent may do is checked just the same, and
 * without a key it's the agent's, as before.
 */
import { PAGE_KEY } from '@bible-cli/api-schema';
import type { Env } from './env.ts';
import type { McpCaller } from './mcp.ts';
import { hmac, safeEqual } from './util.ts';

/** People come back to a chat days later, and the page in it is the same one. */
const KEPT_S = 30 * 86_400;

const sign = (env: Env, { userId, agent }: McpCaller, until: string) => hmac(env.SESSION_SECRET!, `page:${userId}:${agent.agentId}:${until}`);

/** What goes beside a page that something can be done on. */
export async function pageMeta(env: Env, caller: McpCaller): Promise<{ _meta?: Record<string, string> }> {
  if (!env.SESSION_SECRET || caller.agent.mode === 'read_only') return {};
  const until = String(Math.floor(Date.now() / 1000) + KEPT_S);
  return { _meta: { [PAGE_KEY]: `${until}.${await sign(env, caller, until)}` } };
}

/** Whether this call came from a page we made for this person and this agent. */
export async function byHand(args: Record<string, unknown>, env: Env, caller: McpCaller): Promise<boolean> {
  const [until, sig, more] = typeof args.page_key === 'string' ? args.page_key.split('.') : [];
  if (!env.SESSION_SECRET || !until || !sig || more !== undefined || !(Number(until) > Date.now() / 1000)) return false;
  return safeEqual(sig, await sign(env, caller, until));
}
