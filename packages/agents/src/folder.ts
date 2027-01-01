/**
 * The folder the engine lives in, on this computer. The terminal and the
 * desktop app use the same one, so a talk started in either is in both. It
 * never touches a T3 Code somebody uses themselves.
 */
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inHome } from '@bible-cli/account';
import type { Choice } from './agent.ts';

export const FOLDER = inHome('agents');
/** Where the agents work: an empty folder with our instructions in it, so nobody's code or files are in view. */
export const DESK = join(FOLDER, 'bible');

export const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};
/** The engine that's running for this folder, whoever started it: the terminal or the desktop app. */
export function running(): { pid: number; origin: string } | null {
  try {
    const r = JSON.parse(readFileSync(join(FOLDER, 'userdata', 'server-runtime.json'), 'utf8')) as { pid: number; origin: string };
    return alive(r.pid) ? r : null;
  } catch {
    return null;
  }
}
/** It's there and answering. One that's shutting down is still a process for a moment, and a number left from before a restart can be anybody's. */
export const answers = (origin: string): Promise<boolean> => fetch(origin, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false);

// what one of those tells the programs it starts about itself. Somebody's own settings, such as CLAUDE_CODE_USE_BEDROCK, stay
const THEIRS = /^(T3CODE_|BIBLE_CLI_|CODEX_COMPANION_|CLAUDECODE$|CLAUDE_(PID|EFFORT|PLUGIN_DATA|AGENT_SDK_VERSION)$|CLAUDE_CODE_(CHILD|ENTRYPOINT|EXECPATH|MESSAGING|SESSION|STARTER|TASK_LIST|ARTIFACT|MCP_APPS))/;
/** Whether this is something a T3 Code or a Claude Code says about itself. None of it may leak into ours when it's started inside of one. */
export const isTheirs = (name: string): boolean => THEIRS.test(name);
export function clean(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const out = Object.fromEntries(Object.entries(env).filter(([k]) => !isTheirs(k)));
  return { ...out, T3CODE_HOME: FOLDER, T3CODE_TELEMETRY_ENABLED: 'false' };
}

interface Kept {
  /** opens the engine on this computer for the terminal, and nothing else */
  session?: string;
  /** the desktop app's own way in, good for as long as it's open: a terminal without an engine of its own uses the app's */
  lent?: string;
  /** the settings it starts with have been given once; after that they're the person's */
  settled?: boolean;
  /** which Bible tools it was given, so they're only sent again when they change */
  tools?: string;
  model?: Choice;
}
const FILE = join(FOLDER, 'terminal.json');
export function kept(): Kept {
  try {
    return JSON.parse(readFileSync(FILE, 'utf8')) as Kept;
  } catch {
    return {};
  }
}
export function keep(change: Kept): void {
  mkdirSync(FOLDER, { recursive: true, mode: 0o700 });
  const next = `${FILE}.${process.pid}`;
  writeFileSync(next, `${JSON.stringify({ ...kept(), ...change }, null, 2)}\n`, { mode: 0o600 });
  chmodSync(next, 0o600);
  renameSync(next, FILE);
}
