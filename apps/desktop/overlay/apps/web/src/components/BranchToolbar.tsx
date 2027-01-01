/** Under where you type: the passage that goes along, where {{T3 Code}} has the branch. */
import { type ComponentProps, useImperativeHandle } from 'react';
import { AboutStrip } from '~/bible/Talk';
import type { BranchToolbar as Theirs, BranchToolbarHandle } from './BranchToolbar.upstream';

export type { BranchToolbarHandle };
export function BranchToolbar({ ref, threadId, layout }: ComponentProps<typeof Theirs>) {
  useImperativeHandle(ref, (): BranchToolbarHandle => ({ openBranchPicker: () => undefined, usePreviousWorktree: () => undefined }), []);
  return layout === 'panel' ? null : <AboutStrip thread={threadId} />;
}
