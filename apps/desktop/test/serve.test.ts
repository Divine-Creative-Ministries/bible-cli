import { GatewayError, OFFLINE } from '@bible-cli/account';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>;
const at = vi.hoisted(() => ({ ask: null as unknown, windows: [] as unknown[], hear: null as unknown }));
vi.mock('electron', () => ({
  ipcMain: { handle: (_: string, f: unknown) => void (at.ask = f) },
  BrowserWindow: { getAllWindows: () => at.windows },
}));
vi.mock('../main/desk.ts', () => ({
  desk: {
    add: async (a: number, b: number) => a + b,
    fails: async () => {
      throw Object.assign(new Error('Nothing is showing that code.'), { code: 'no_such' });
    },
    offline: async () => {
      throw new GatewayError('fetch failed', null, 'offline');
    },
  },
  news: (f: unknown) => void (at.hear = f),
}));
const { serve } = await import('../main/serve.ts');
const from = (url: string | null) => ({ senderFrame: url === null ? null : { url } });
const ask = (url: string | null, ...args: unknown[]) => (at.ask as Handler)(from(url), ...args);

describe('what the window can ask for', () => {
  beforeEach(serve);

  it('answers our own page', async () => {
    expect(await ask('biblecli://app/', 'add', [1, 2])).toEqual({ ok: 3 });
    expect(await ask('biblecli://app/desk/01JH?x=1#y', 'add', [1, 2])).toEqual({ ok: 3 });
  });
  it('turns every other page away', async () => {
    for (const url of [null, '', 'about:blank', 'https://biblecli.org/', 'https://app/', 'http://localhost:5733/', 'biblecli://app.evil.com/', 'biblecli://evil/app', 'file:///biblecli://app/', 'data:text/html,biblecli://app/'])
      await expect(ask(url, 'add', [1, 2]), String(url)).rejects.toThrow('Not allowed.');
  });
  it('only does what’s on the list', async () => {
    for (const name of ['nothing', 'constructor', 'toString', '__proto__', 'hasOwnProperty', '', 7, null]) await expect(ask('biblecli://app/', name, []), String(name)).rejects.toThrow('There’s no');
    await expect(ask('biblecli://app/', 'add', 'not a list')).rejects.toThrow('There’s no');
  });
  it('says what went wrong in its own words', async () => {
    expect(await ask('biblecli://app/', 'fails', [])).toEqual({ no: 'Nothing is showing that code.', code: 'no_such' });
  });
  it('says Bible CLI can’t be reached, and not what the computer calls it', async () => {
    expect(await ask('biblecli://app/', 'offline', [])).toEqual({ no: OFFLINE, code: 'offline' });
  });
  it('tells news to our pages and nobody else', () => {
    const sent: string[] = [];
    const page = (url: string, gone = false) => ({ webContents: { isDestroyed: () => gone, getURL: () => url, send: () => void sent.push(url) } });
    at.windows = [page('biblecli://app/'), page('https://example.com/'), page('biblecli://app/gone', true)];
    (at.hear as (n: unknown) => void)({ kind: 'account' });
    expect(sent).toEqual(['biblecli://app/']);
  });
});
