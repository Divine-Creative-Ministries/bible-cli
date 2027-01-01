/** What can be done with a talk: the parts of {{T3 Code}}'s list that aren't about code. */
import { mSource } from 'gt-react';
import * as Theirs from './threadActionMenu.logic.upstream';

export * from './threadActionMenu.logic.upstream';

const OURS: ReadonlySet<string> = new Set(['find', 'rename', 'regenerate-title', 'copy', 'copy-thread', 'mark-unread', 'archive', 'delete']);
type Items = ReturnType<typeof Theirs.buildThreadActionMenuItems>;
const ours = (items: Items): Items =>
  items
    .filter((i) => OURS.has(i.id))
    .map((i) => (i.children ? { ...i, children: ours(i.children as Items) } : i) as Items[number])
    .filter((i) => !i.children || i.children.length > 0);

export const buildThreadActionMenuItems: typeof Theirs.buildThreadActionMenuItems = (state, resolve = mSource) => ours(Theirs.buildThreadActionMenuItems(state, resolve));
