/** The agents on this computer. T3 Code's part starts the engine; this gets it ready for the Bible. */
import { alive, answers, Engine, keep, letThrough, running, socketAt } from '@bible-cli/agents/node';
import { account } from './study.ts';

let at: { origin: string; token: string } | null = null;

async function dial(): Promise<string> {
  if (!at) throw new Error('The engine isn’t running yet.');
  const res = await fetch(`${at.origin}/api/auth/websocket-ticket`, { method: 'POST', headers: { authorization: `Bearer ${at.token}` } });
  if (!res.ok) throw new Error(`The engine turned this window away (${res.status}).`);
  return socketAt(at.origin, ((await res.json()) as { ticket: string }).ticket);
}
const engine = new Engine(dial, account);

let tries = 0;
let trying: ReturnType<typeof setTimeout> | null = null;
let stop: (() => void) | null = null;
let ready = false;
const waiting = new Set<() => void>();

async function connect(): Promise<void> {
  trying = null;
  try {
    await engine.open();
    await engine.project();
    stop = letThrough(engine.wire, (e) => console.warn('[bible] a Bible tool couldn’t be let through:', e.message));
    tries = 0;
    ready = true;
    waiting.forEach((f) => f());
    waiting.clear();
  } catch (e) {
    console.warn('[bible] the engine isn’t ready:', e instanceof Error ? e.message : e);
    again();
  }
}
function again(): void {
  stop?.();
  stop = null;
  ready = false;
  trying ??= setTimeout(() => void connect(), Math.min(15_000, 250 * 2 ** tries++));
}
engine.wire.onLost = again;

/** T3 Code's part has started the engine, and this is the way in. */
export function found(origin: string, token: string): void {
  at = { origin, token };
  keep({ lent: token });
  if (trying) clearTimeout(trying);
  void connect();
  // a program started from the Dock learns where somebody's own programs are a little later, and with that which agents they have
  for (const s of [20, 90]) setTimeout(() => void retool(), s * 1000).unref();
}
/** After signing in or out: the Bible tools the agents are given change with it. */
export const retool = async (): Promise<void> => {
  if (ready) await engine.retool().catch(() => undefined);
};

/** Where talks are kept, once the engine is up. */
export async function desk(): Promise<{ project: string }> {
  if (!ready) await new Promise<void>((ok) => waiting.add(ok));
  return { project: await engine.project() };
}

/**
 * Only one engine can use this folder. A terminal may have started one, and it
 * goes on with this one by itself. This is called when it's certain that no
 * other window of this app is open.
 */
export async function makeWay(): Promise<void> {
  const now = running();
  if (!now || now.pid === process.pid || !(await answers(now.origin))) return;
  try {
    process.kill(now.pid, 'SIGTERM');
  } catch {
    return;
  }
  for (let i = 0; i < 60 && alive(now.pid); i++) await new Promise((r) => setTimeout(r, 100));
}
