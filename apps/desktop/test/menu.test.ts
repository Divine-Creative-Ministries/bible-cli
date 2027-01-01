import { describe, expect, it } from 'vitest';
import type { Does } from '@bible-cli/asks';
import { goMenu, undoItem } from '../main/menu.ts';

describe('the menus', () => {
  it('asks the window for each thing in them', () => {
    const asked: Does[] = [];
    const does = (what: Does) => void asked.push(what);
    const click = (item: { click?: unknown }) => (item.click as () => void)();
    for (const item of goMenu(does).submenu as Array<{ type?: string; click?: unknown }>) if (item.type !== 'separator') click(item);
    click(undoItem(does)('undo', 'Undo'));
    click(undoItem(does)('redo', 'Redo'));
    expect(asked).toEqual(['find', 'passage', 'talk', 'bible', 'journal', 'questions', 'plans', 'agents', 'back', 'undo', 'redo']);
  });
  // the computer's own Undo knows nothing of what's written in a note, so it can't be one of its roles
  it('does the undoing itself', () => {
    expect(undoItem(() => undefined)('undo', 'Undo')).not.toHaveProperty('role');
  });
});
