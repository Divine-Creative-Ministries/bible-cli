/** The terminal, the diff and the files have no buttons here: a study has none of them. */
import type { ComponentProps } from 'react';
import type * as Theirs from './PanelLayoutControls.upstream';

export type PanelLayoutControlsProps = Theirs.PanelLayoutControlsProps;
export const PanelLayoutControls = (_: PanelLayoutControlsProps) => null;
export const RightPanelMaximizeControl = (_: ComponentProps<typeof Theirs.RightPanelMaximizeControl>) => null;
export const ThreadPanelHeaderControl = (_: PanelLayoutControlsProps) => null;
export const WorkspaceTitlebarControls = (_: ComponentProps<typeof Theirs.WorkspaceTitlebarControls>) => null;
