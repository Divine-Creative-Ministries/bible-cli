import type { Source } from '@bible-cli/api-schema';

/**
 * Whose something is, for showing it. What you wrote or did on a page in an
 * agent's chat came here by way of that agent, and goes back to the server the
 * same way, but it's yours.
 */
export function whose(source: string): Source {
  const s = JSON.parse(source) as Source;
  return s.kind === 'agent' && s.yours ? { kind: 'user' } : s;
}
