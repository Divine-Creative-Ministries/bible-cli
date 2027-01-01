/** Asking an agent, and which talk it goes to. */
import { scopeProjectRef } from '@t3tools/client-runtime/environment';
import type { ProjectId } from '@t3tools/contracts';
import { useNavigate } from '@tanstack/react-router';
import { useNewThreadHandler } from '~/hooks/useHandleNewThread';
import { useShownThreadRouteTarget } from '~/hooks/useShownThreadRouteTarget';
import { readPrimaryEnvironmentId } from '~/state/environments';
import { waitForProject } from '~/state/entities';
import { useTalking, type Matter } from './about';
import { desk, says } from './desk';
import { tell } from './state';
import { wasGiven } from './unsent';

const box = () => document.querySelector<HTMLElement>('[data-chat-composer-form="true"] [contenteditable="true"]');
/** Puts the cursor where you type, as soon as that's there. */
export function toComposer(): void {
  let tries = 0;
  const go = () => {
    const el = box();
    if (el) el.focus();
    else if (tries++ < 60) setTimeout(go, 50);
  };
  go();
}

export interface Asking {
  /** in a talk of its own, even with one open */
  fresh?: boolean;
  /** already typed for you */
  prompt?: string;
  /** a question from the board, and what it's about */
  about?: { question: string; ref: string; translation: string; verses?: number[] };
}
export function useAsk(): (how?: Asking) => Promise<void> {
  const start = useNewThreadHandler();
  const { shownTarget } = useShownThreadRouteTarget();
  return async ({ fresh, prompt, about } = {}) => {
    if (shownTarget && !fresh && !prompt && !about) return toComposer();
    try {
      const environment = readPrimaryEnvironmentId();
      if (!environment) throw new Error('The agents are still starting. Try again in a moment.');
      const ref = scopeProjectRef(environment, (await desk.desk()).project as ProjectId);
      await waitForProject(ref);
      const made = await start(ref, prompt ? { prompt } : {});
      if (made && prompt) wasGiven(made.draftId, prompt);
      if (made && about) {
        const m: Matter = { key: `${about.question} ${about.ref}`, ref: about.ref, translation: about.translation, question: about.question, ...(about.verses?.length ? { verses: about.verses } : null) };
        useTalking.setState((t) => ({ pinned: { ...t.pinned, [made.threadId]: m } }));
      }
      toComposer();
    } catch (e) {
      tell(says(e));
    }
  };
}
/** Puts the talk away. It's still in the list. */
export function useCloseTalk(): () => void {
  const navigate = useNavigate();
  return () => void navigate({ to: '/' });
}
