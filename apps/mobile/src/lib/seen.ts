/**
 * What agents can see right now, worked out in one place so every screen that
 * says it says the same. The gateway gives an agent the page you're on only
 * when all of this is so: you've agreed that agents may read your study,
 * sharing is on, and "What I'm reading now" is on for that agent.
 */
import type { ConnectedAgent } from '@bible-cli/api-schema';
import type { LinkState } from '@/sync/gateway';
import type { ShareStatus } from '@/sync/readingContext';

/**
 * - `none`: no agent is connected
 * - `off`: you turned sharing your page off
 * - `ask`: you haven't agreed that agents may read your study, so they get only what you send, and the page stays here
 * - `hidden`: it's turned off for every agent you have
 * - `live`, `offline`, `error`: they may see it, and this is how sending it is going
 */
export type Seen = 'none' | 'off' | 'ask' | 'hidden' | 'live' | 'offline' | 'error';

/** `agents` is null until the gateway has said who they are, and then nothing is claimed about them. */
export function whatTheySee(page: ShareStatus['state'], yes: boolean, agents: ReadonlyArray<Pick<ConnectedAgent, 'data_access'>> | null): Seen {
  if (page === 'unlinked' || agents?.length === 0) return 'none';
  if (page === 'off') return 'off';
  if (!yes || page === 'waiting') return 'ask';
  if (agents && !agents.some((a) => a.data_access.current_reading)) return 'hidden';
  return page === 'offline' || page === 'error' ? page : 'live';
}

/** The gateway's word on your yes is the one that counts: it's what agents are held to. Until it's been heard, what you chose here. */
export const saidYes = (link: LinkState, here: boolean): boolean => link.status === 'linked' && (link.consent ?? here);
