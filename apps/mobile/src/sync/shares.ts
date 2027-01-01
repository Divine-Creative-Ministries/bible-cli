/**
 * Passages sent to an agent through the gateway. The chat app gets a short
 * message with a tag in it; the agent looks the tag up, and that lookup is how
 * we can tell you it was picked up, what it read and what it saved.
 */
import type { Share, ShareCreate } from '@bible-cli/api-schema';
import { kvGet, kvSet } from '@/data/user';
import type { ProviderId } from '@bible-cli/study/providers';
import { bump } from '@/lib/store';
import { api } from './gateway';

/** Kept on this phone so the Agents tab can list them without asking. */
export interface SentShare {
  id: string;
  /** "John 15:4–5", or the question when there's no passage */
  title: string;
  agent: string;
  provider: ProviderId | null;
  at: number;
}
const KEEP = 20;

export async function createShare(input: ShareCreate, about: Omit<SentShare, 'id' | 'at'>): Promise<Share> {
  const { share } = await api<{ share: Share }>('POST', '/app/v1/shares', input);
  const sent = (await kvGet<SentShare[]>('recentShares')) ?? [];
  await kvSet('recentShares', [{ ...about, id: share.id, at: share.created_at }, ...sent].slice(0, KEEP));
  bump('shares');
  return share;
}

export const recentShares = async () => (await kvGet<SentShare[]>('recentShares')) ?? [];
export const loadShare = async (id: string) => (await api<{ share: Share }>('GET', `/app/v1/shares/${id}`)).share;
/** What the agent looks for in a message. */
export const shareTag = (id: string) => `[bible-cli share ${id}]`;
