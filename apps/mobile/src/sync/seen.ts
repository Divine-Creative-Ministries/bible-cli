/** What agents can see right now, for the screens that say so. */
import { useSettings } from '@/data/settings';
import { saidYes, whatTheySee, type Seen } from '@/lib/seen';
import { useStore } from '@/lib/store';
import { agentsStore } from './agents';
import { linkState } from './gateway';
import { shareStatus } from './readingContext';

export function useSeen(): { seen: Seen; yes: boolean } {
  const page = useStore(shareStatus, (s) => s.state);
  const agents = useStore(agentsStore, (s) => s.agents);
  const yes = saidYes(useStore(linkState), useSettings((s) => !!s.consent?.granted));
  return { seen: whatTheySee(page, yes, agents), yes };
}
