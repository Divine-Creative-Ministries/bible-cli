import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import { FOLDER, keep, kept } from '@bible-cli/agents/node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// a terminal that never got an engine of its own
vi.mock('../src/engine/home.ts', async (real) => ({ ...(await real<typeof import('../src/engine/home.ts')>()), program: () => null }));
const { dial, lent } = await import('../src/engine/server.ts');
const { unsettled } = await import('../src/engine/install.ts');

let app: Server;
let asked: string[];
let let_in = true;
beforeEach(async () => {
  asked = [];
  let_in = true;
  app = createServer((q, r) => {
    if (q.url !== '/api/auth/websocket-ticket') return void r.end('ok');
    asked.push(String(q.headers.authorization));
    r.statusCode = let_in ? 200 : 401;
    r.end(JSON.stringify({ ticket: 'T' }));
  });
  await new Promise<void>((ok) => app.listen(0, '127.0.0.1', ok));
  const { port } = app.address() as { port: number };
  mkdirSync(join(FOLDER, 'userdata'), { recursive: true });
  writeFileSync(join(FOLDER, 'userdata', 'server-runtime.json'), JSON.stringify({ pid: process.pid, origin: `http://127.0.0.1:${port}` }));
  keep({ lent: 'the-app', session: undefined });
});
const close = () => new Promise<void>((ok) => (app.closeAllConnections(), app.close(() => ok())));
afterEach(async () => {
  await close();
  rmSync(FOLDER, { recursive: true, force: true });
});

describe('a terminal without an engine of its own', () => {
  it('uses the desktop app’s while it’s open, and downloads nothing', async () => {
    expect((await unsettled()).engine).toBe(false);
    expect(await dial()).toMatch(/^ws:\/\/127\.0\.0\.1:\d+\/ws\?.*wsTicket=T/);
    expect(asked).toEqual(['Bearer the-app']);
  });
  it('says so when the app has closed', async () => {
    await close();
    expect(await lent()).toBeNull();
    expect((await unsettled()).engine).toBe(true);
    await expect(dial()).rejects.toThrow('it isn’t open any more');
  });
  it('forgets a way in that has stopped working', async () => {
    let_in = false;
    await expect(dial()).rejects.toThrow('Try again in a moment');
    expect(kept().lent).toBeUndefined();
  });
  it('never takes a way in for an engine nobody lent it', async () => {
    keep({ lent: undefined });
    expect(await lent()).toBeNull();
    expect((await unsettled()).engine).toBe(true);
  });
});
