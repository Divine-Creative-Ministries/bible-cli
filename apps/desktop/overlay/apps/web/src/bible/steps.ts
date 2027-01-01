/** What one of our own tools did, in plain words. Null for anybody else's, which keep the engine's. */
import { step, toolOf } from '@bible-cli/agents';

type Call = Parameters<typeof step>[0];
export const bibleStep = (call: { toolName?: string | null; title?: string | null; input?: unknown }): string | null =>
  toolOf(call as Call).ours ? step(call as Call) : null;
