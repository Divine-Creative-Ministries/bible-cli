/** The Go menu: the rooms, and the ways between them. The window does the going, the same as for its own keys. */
import type { Does } from '@bible-cli/asks';
import type { MenuItemConstructorOptions } from 'electron';

/** Undo and Redo. What you write in keeps its own list of what to take back, which the computer's own way of undoing knows nothing of. So the window does these too. */
export const undoItem = (does: (what: Does) => void) => (what: 'undo' | 'redo', label: string): MenuItemConstructorOptions => ({
  label,
  accelerator: what === 'undo' ? 'CmdOrCtrl+Z' : process.platform === 'win32' ? 'Ctrl+Y' : 'Shift+CmdOrCtrl+Z',
  click: () => does(what),
});

export const goMenu = (does: (what: Does) => void): MenuItemConstructorOptions => {
  // the window hears these keys first. Here they only say what they are, wherever a menu can do that
  const item = (label: string, key: string, what: Does): MenuItemConstructorOptions => ({ label, accelerator: `CmdOrCtrl+${key}`, registerAccelerator: false, click: () => does(what) });
  return {
    label: 'Go',
    submenu: [
      item('Find Anything…', 'K', 'find'),
      item('Go to a Passage…', 'L', 'passage'),
      item('New Talk', 'N', 'talk'),
      { type: 'separator' },
      item('Bible', '1', 'bible'),
      item('Journal', '2', 'journal'),
      item('Questions', '3', 'questions'),
      item('Plans', '4', 'plans'),
      item('Agents', '5', 'agents'),
      { type: 'separator' },
      item('Back', '[', 'back'),
    ],
  };
};
