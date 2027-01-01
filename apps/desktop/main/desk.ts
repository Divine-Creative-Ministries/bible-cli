/**
 * Everything the window can ask for. It's a list, not a door: the window has
 * no other way to a file, a key or the network from here. Most of it is
 * @bible-cli/asks, which the web app answers too. What's here is what takes a
 * computer.
 */
import { app, autoUpdater, BrowserWindow, net, shell } from 'electron';
import type { OpenAnswer } from '@bible-cli/api-schema';
import { inBrowser } from '@bible-cli/account';
import { makeAsks, type Does, type Heard } from '@bible-cli/asks';
import { fetchPack } from '@bible-cli/scripture/node';
import * as Agents from './agents.ts';
import { cameBy, onLink } from './links.ts';
import { account, onChange, PACKS_FOLDER, PACKS_URL, watchOthers } from './study.ts';
import { makeUpdates } from './updates.ts';

export type { Heard, LoggedIn } from '@bible-cli/asks';

/** ours, from package.json: make.mjs writes it in */
declare const VERSION: string;

/** Windows someone could be looking at. */
const onScreen = () => BrowserWindow.getAllWindows().filter((w) => w.isVisible() && !w.isMinimized());

const { asks, say, news, begin, end } = makeAsks({
  account,
  here: 'computer',
  getPack: (id, done) => fetchPack(id, PACKS_FOLDER, PACKS_URL, done),
  logInWith: (way, stop) => inBrowser(account, way, (url) => shell.openExternal(url), stop),
  seen: () => onScreen().length > 0,
  moved: () => Agents.retool(),
});
export { news };
export const does = (what: Does): void => say({ kind: 'menu', does: what } satisfies Heard);

/** BIBLE_CLI_UPDATES is for trying this out with a file of your own. What it brings still has to be signed by us. */
const kind = ({ darwin: 'mac', win32: 'win' } as Record<string, string>)[process.platform] ?? process.platform;
const feed = process.env.BIBLE_CLI_UPDATES || (app.isPackaged ? `https://biblecli.org/desktop/${kind}-${process.arch}.json` : null);
const updates = makeUpdates({
  version: VERSION,
  feed,
  updater: process.platform === 'darwin' && app.isPackaged ? autoUpdater : null,
  off: async () => (await asks.setting('updates')) === false,
  fetch: (url) => net.fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) }),
  told: (says) => say({ kind: 'update', ...(says && { says }) }),
});
export const lookForUpdate = (): void => void updates.look(true);
/** The engine and the talks are put down the usual way first. Then, instead of being gone, the newer one starts. */
let startsAgain = false;
function restart(): void {
  startsAgain = true;
  // if something keeps it open after all, the next time it's closed it stays closed
  setTimeout(() => (startsAgain = false), 60_000).unref();
  app.quit();
}

app.on('will-quit', (event) => {
  void end();
  if (!startsAgain) return;
  startsAgain = false;
  event.preventDefault();
  autoUpdater.quitAndInstall();
});
onLink((link) => say({ kind: 'link', link }));
void app.whenReady().then(() => {
  onChange((topics) => say({ kind: 'changed', topics }));
  watchOthers();
  begin();
  if (!feed) return;
  setTimeout(() => void updates.look(), 20_000);
  setInterval(() => void updates.look(), 6 * 3600_000);
});

export const desk = {
  ...asks,

  // ------------------------------------------------------------- the window
  version: async () => VERSION,
  /** a newer one, if there is one, and how far along it is */
  update: async () => updates.now(),
  restart: async () => {
    if (updates.now().is === 'ready') restart();
  },
  /** where talks are kept. Waits until the engine is up */
  desk: () => Agents.desk(),
  /** the link that opened the app, if there was one */
  cameBy: async () => cameBy(),
  /** What's done with what an agent asked to have open. The window comes to the front to show it, and what you're typing in keeps the keyboard. */
  answerOpening: async (id: string, how: OpenAnswer['how']) => {
    const r = await account.answerOpening(id, how);
    if (r.yours && how === 'itself') onScreen()[0]?.showInactive();
    return r;
  },
  open: async (url: string) => {
    if (/^https:\/\//.test(url)) await shell.openExternal(url);
  },
};
export type Desk = typeof desk;
