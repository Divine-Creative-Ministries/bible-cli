/** The last thing you asked an agent to try. It's kept while the app is open, so stepping out to agree to something, or to the agent's own app, doesn't lose it. */
import { createStore } from '@/lib/store';
import { agentsStore } from './agents';

export interface Asked {
  agentId: string;
  tryId: string;
  /** where the log stood when you asked. Anything after it is an answer to this. */
  after: number;
}
export const asked = createStore<Asked | null>(null);

export function askedFor(agentId: string, tryId: string): void {
  const now = asked.get();
  // asking the same thing again (it wasn't typed in, or the app was closed) doesn't forget what's happened since
  if (now?.agentId === agentId && now.tryId === tryId) return;
  asked.set({ agentId, tryId, after: agentsStore.get().activity[0]?.seq ?? 0 });
}
