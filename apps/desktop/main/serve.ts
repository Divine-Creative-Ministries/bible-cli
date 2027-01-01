/** The window asks, this answers. Only our own page can ask, and only for what's in desk.ts. */
import { trouble } from '@bible-cli/account';
import { BrowserWindow, ipcMain } from 'electron';
import { desk, news, type Heard } from './desk.ts';

const OURS = ['biblecli://app', 'biblecli-dev://app', ...(process.env.VITE_DEV_SERVER_URL ? [new URL(process.env.VITE_DEV_SERVER_URL).origin] : [])];
const isOurs = (url: string | undefined): boolean => {
  if (!url) return false;
  try {
    const { protocol, host } = new URL(url);
    return OURS.includes(`${protocol}//${host}`);
  } catch {
    return false;
  }
};

export function serve(): void {
  ipcMain.handle('bible:ask', async (event, name, args) => {
    if (!isOurs(event.senderFrame?.url)) throw new Error('Not allowed.');
    if (typeof name !== 'string' || !Object.hasOwn(desk, name) || !Array.isArray(args)) throw new Error(`There’s no “${String(name)}”.`);
    try {
      return { ok: await (desk[name as keyof typeof desk] as (...a: unknown[]) => unknown)(...args) };
    } catch (e) {
      // Electron would put its own words in front of these
      return { no: trouble(e), code: (e as { code?: string }).code ?? null };
    }
  });
  news((n: Heard) => {
    for (const w of BrowserWindow.getAllWindows()) if (!w.webContents.isDestroyed() && isOurs(w.webContents.getURL())) w.webContents.send('bible:news', n);
  });
}
