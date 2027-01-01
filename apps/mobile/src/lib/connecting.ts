import { router } from 'expo-router';
import type { ProviderId } from '@bible-cli/study/providers';
import { settings } from '@/data/settings';

/** To an app's steps. The first time, by way of what an agent can do. */
export function startConnecting(id: ProviderId): void {
  if (settings.get().tourSeen) router.push({ pathname: '/connect/[id]', params: { id } });
  else router.push({ pathname: '/tour', params: { to: id } });
}
