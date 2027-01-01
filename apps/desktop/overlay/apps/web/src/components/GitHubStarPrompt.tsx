/** Nobody studying is asked to star a repository. The rest of the app still calls these. */
import type { EnvironmentId } from '@t3tools/contracts';

export function startGitHubStarPromptSync(): () => void {
  return () => undefined;
}
export async function recordPromptSent(_environmentId: EnvironmentId): Promise<void> {}
