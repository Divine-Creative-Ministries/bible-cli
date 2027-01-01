/** Starting the engine, and letting it go when nobody's using it. */
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { alive, answers, clean, DESK, keep, kept, running, socketAt } from '@bible-cli/agents/node';
import { Problem } from '../commands/args.ts';
import { IN_USE, LOG, program } from './home.ts';

const freePort = () =>
  new Promise<number>((ok, no) => {
    const s = createServer();
    s.once('error', no);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** `bible __engine`: outlives the window that started it, and stops the engine ten minutes after the last one closes. */
const IDLE_MS = 10 * 60_000;
export async function keeper(): Promise<void> {
  const file = program();
  const now = running();
  if (!file || (now && (await answers(now.origin)))) return;
  mkdirSync(DESK, { recursive: true });
  const log = openSync(LOG, 'w', 0o600);
  const child = spawn(file, ['serve', '--host', '127.0.0.1', '--port', String(await freePort()), '--no-browser', DESK], { cwd: DESK, env: clean(), stdio: ['ignore', log, log], windowsHide: true });
  closeSync(log);
  let over = false;
  child.once('exit', () => (over = true));
  child.once('error', () => (over = true));
  const stop = () => void child.kill('SIGTERM');
  process.on('SIGTERM', stop);
  process.on('SIGHUP', () => undefined);
  let since = Date.now();
  while (!over) {
    await pause(1000);
    if (users()) since = Date.now();
    else if (Date.now() - since > IDLE_MS) stop();
  }
}
/** How many windows are using it. Ones that went away without saying so are tidied up. */
function users(): number {
  if (!existsSync(IN_USE)) return 0;
  return readdirSync(IN_USE).filter((name) => {
    if (alive(Number(name))) return true;
    rmSync(join(IN_USE, name), { force: true });
    return false;
  }).length;
}

let using = false;
function use(): void {
  if (using) return;
  using = true;
  mkdirSync(IN_USE, { recursive: true });
  const mine = join(IN_USE, String(process.pid));
  writeFileSync(mine, '');
  process.once('exit', () => rmSync(mine, { force: true }));
}

/** The desktop app is open, and lets this window use the engine it's running. */
export async function lent(): Promise<string | null> {
  const now = running();
  return (now && kept().lent && (await answers(now.origin)) && kept().lent) || null;
}

const lastWords = (): string => {
  try {
    return readFileSync(LOG, 'utf8').replace(/\x1b\[[\d;]*m/g, '').trim().split('\n').slice(-3).join('\n');
  } catch {
    return '';
  }
};

/** Makes sure it's running, and says where. */
async function start(): Promise<string> {
  use();
  let started = false;
  if (!program() && !(await lent())) throw new Problem('Your agents were running in the Bible CLI app, and it isn’t open any more. Open it again, or ask again here to get what a terminal needs to run them itself.');
  for (let i = 0; i < 175; i++) {
    const r = running();
    if (r && (await answers(r.origin))) return r.origin;
    // one that's on its way out gets five seconds to go
    if (!started && (!r || i >= 25)) {
      started = true;
      spawn(process.execPath, [process.argv[1]!, '__engine'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    }
    await pause(200);
  }
  throw new Problem(`The engine that runs your agents didn’t start. ${lastWords()}`.trim());
}

/** A one-time ticket for the engine's socket. */
async function ticket(origin: string): Promise<string> {
  const mine = program();
  for (const again of [true, false]) {
    let { session } = kept();
    if (!session && !mine) session = kept().lent;
    if (!session) {
      if (!mine) throw new Problem('The Bible CLI app is starting. Try again in a moment.');
      const out = spawnSync(mine, ['auth', 'session', 'issue', '--token-only', '--label', 'Bible CLI'], { env: clean(), encoding: 'utf8', timeout: 20_000, windowsHide: true });
      session = out.stdout?.trim();
      if (!session) throw new Problem(`Bible CLI couldn’t sign in to its own engine. ${out.stderr?.trim().split('\n').at(-1) ?? ''}`.trim());
      keep({ session });
    }
    const res = await fetch(`${origin}/api/auth/websocket-ticket`, { method: 'POST', headers: { authorization: `Bearer ${session}` } }).catch(() => {
      throw new Problem('The engine that runs your agents stopped answering. Try again in a moment.');
    });
    if (res.ok) return ((await res.json()) as { ticket: string }).ticket;
    if (res.status !== 401 || !again) throw new Problem(`The engine that runs your agents turned this window away (${res.status}).`);
    keep(kept().session ? { session: undefined } : { lent: undefined });
  }
  throw new Error('unreachable');
}

/** Where to reach it, with a ticket to get in. Starts it when it isn't running. */
export async function dial(): Promise<string> {
  const origin = await start();
  return socketAt(origin, await ticket(origin));
}
