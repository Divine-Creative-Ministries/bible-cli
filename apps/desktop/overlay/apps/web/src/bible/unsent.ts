/** A question typed in a talk that never started. A talk isn't in the list until something's been said in it, so without this the question would be nowhere. It goes on the board, where every other question waits. */
import { useEffect, useRef } from 'react';
import { type DraftId, useComposerDraftStore } from '~/composerDraftStore';
import type { ThreadRouteTarget } from '~/threadRoutes';
import { aboutNow } from './about';
import { desk, says } from './desk';
import { anchorsIn } from './refs';
import { spans, tell } from './state';
import { STARTERS } from './starters';

/** What was typed for them, by draft: a question from the board, or the start of one. Left as it was, it's nobody's question. It's kept as long as the drafts are, which outlive the window. */
const GIVEN = 'bible-cli:given';
const given = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(GIVEN) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
};
export const wasGiven = (draft: string, prompt: string): void => localStorage.setItem(GIVEN, JSON.stringify({ ...given(), [draft]: prompt.trim() }));
const forget = (draft: string): void => {
  const { [draft]: _, ...rest } = given();
  localStorage.setItem(GIVEN, JSON.stringify(rest));
};

interface Typed {
  text: string;
  /** what they were looking at as they typed it. By the time it's left they may be on their way to another page */
  on: Array<{ start: number; end: number }>;
}
async function keepUnsent(draft: DraftId, typed: Typed | null): Promise<void> {
  const store = useComposerDraftStore.getState();
  const text = (store.getComposerDraft(draft)?.prompt ?? '').trim();
  const own = text !== given()[draft] && !STARTERS.includes(text);
  forget(draft);
  // it was sent, so it's in the talk it became
  if (!text || store.getDraftSession(draft)?.promotedTo) return;
  try {
    const id = own ? await desk.ask(text, typed?.text === text ? typed.on : []) : null;
    useComposerDraftStore.getState().setPrompt(draft, '');
    if (id) tell('You hadn’t sent that, so it’s kept with your questions', { room: 'questions', id });
  } catch (e) {
    tell(says(e));
  }
}

export function useUnsent(target: ThreadRouteTarget | null): void {
  const draft = target?.kind === 'draft' ? target.draftId : null;
  const typed = useRef<Typed | null>(null);
  const shown = useRef(draft);
  useEffect(() => {
    const was = shown.current;
    shown.current = draft;
    if (was && was !== draft) void keepUnsent(was, typed.current);
    typed.current = null;
    if (!draft) return;
    const look = () => {
      const s = useComposerDraftStore.getState();
      const text = (s.getComposerDraft(draft)?.prompt ?? '').trim();
      if (!text || text === typed.current?.text) return;
      const m = aboutNow(s.getDraftSession(draft)?.threadId ?? '');
      typed.current = { text, on: m?.verses ? spans(m.verses) : m?.ref ? anchorsIn(m.ref) : [] };
    };
    look();
    return useComposerDraftStore.subscribe(look);
  }, [draft]);
  // the window was closed on some
  useEffect(() => {
    for (const d of Object.keys(useComposerDraftStore.getState().draftThreadsByThreadKey)) if (d !== shown.current) void keepUnsent(d as DraftId, null);
  }, []);
}
